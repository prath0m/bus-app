const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const {
  app, request, startDb, stopDb, clearDb, createUser, as, monthStart, createSchool, createStudent
} = require('./helpers');
const User = require('../models/User');
const Payment = require('../models/Payment');
const Student = require('../models/Student');
const { phoneMatchQuery, normalizePhone } = require('../utils/phone');
const { repairLedger } = require('../scripts/repairLedger');

before(startDb);
after(stopDb);
beforeEach(clearDb);

const historyOf = async (client, studentId) => {
  const res = await client.get(`/api/payments/student/${studentId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.data.payments;
};

describe('app basics', () => {
  test('health check responds', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'OK');
  });

  test('unknown routes return JSON 404', async () => {
    const res = await request(app).get('/api/nope');
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /Route not found/);
  });

  test('malformed JSON returns 400 JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    assert.equal(res.status, 400);
    assert.equal(res.body.message, 'Request body is not valid JSON');
  });
});

describe('authentication and ownership', () => {
  test('owner data routes require a token', async () => {
    for (const [method, url] of [
      ['get', '/api/students'],
      ['get', '/api/schools/user/123'],
      ['get', '/api/payments/dashboard/123'],
      ['put', '/api/payments/123/mark-paid'],
      ['delete', '/api/schools/123']
    ]) {
      const res = await request(app)[method](url);
      assert.equal(res.status, 401, `${method.toUpperCase()} ${url} should need auth`);
    }
  });

  test('parents cannot use owner routes', async () => {
    const owner = await createUser();
    const school = await createSchool(as(owner.token));
    await createStudent(as(owner.token), school.id, { contactNumber: '9000000001' });
    const parent = await createUser({ role: 'parent', mobileNumber: '9000000001' });
    const res = await as(parent.token).get('/api/students');
    assert.equal(res.status, 403);
  });

  test("an owner cannot read or change another owner's data", async () => {
    const a = await createUser();
    const b = await createUser();
    const school = await createSchool(as(a.token));
    const student = await createStudent(as(a.token), school.id);
    const [payment] = await historyOf(as(a.token), student.id);

    const B = as(b.token);
    assert.equal((await B.get(`/api/students/user/${a.id}`)).status, 403);
    assert.equal((await B.get(`/api/schools/user/${a.id}`)).status, 403);
    assert.equal((await B.get(`/api/payments/dashboard/${a.id}`)).status, 403);
    assert.equal((await B.get(`/api/students/${student.id}`)).status, 404);
    assert.equal((await B.get(`/api/payments/student/${student.id}`)).status, 404);
    assert.equal((await B.put(`/api/payments/${payment.id}/mark-paid`)).status, 404);
    assert.equal((await B.delete(`/api/schools/${school.id}`)).status, 404);
    assert.equal((await B.post('/api/students/create').send({
      name: 'Intruder', schoolId: school.id, contactNumber: '9123456780',
      paymentMode: 'Cash', paymentPeriod: 'Monthly', totalYearlyPayment: 1000
    })).status, 404);

    // Owner B's own list is empty
    const own = await B.get('/api/students');
    assert.equal(own.body.data.count, 0);
  });

  test('a short parent number never matches every student', () => {
    assert.deepEqual(phoneMatchQuery('5'), { $in: [] });
    assert.deepEqual(phoneMatchQuery(''), { $in: [] });
    assert.deepEqual(phoneMatchQuery('+91 98765 43210'), { $regex: '9876543210$' });
  });

  test('phone numbers are normalized', () => {
    assert.equal(normalizePhone('+91 98765 43210'), '9876543210');
    assert.equal(normalizePhone('098765-43210'), '9876543210');
    assert.equal(normalizePhone('919876543210'), '9876543210');
    assert.equal(normalizePhone('+1 415 555 0100'), '+14155550100');
  });
});

describe('login', () => {
  test('owners whose Gmail address has dots can log in', async () => {
    await User.create({
      firstName: 'Ramesh', lastName: 'Patil', email: 'ramesh.patil@gmail.com',
      mobileNumber: '9876500001', password: 'secret123', role: 'owner'
    });
    const res = await request(app).post('/api/auth/login').send({ email: 'Ramesh.Patil@gmail.com', password: 'secret123' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.user.email, 'ramesh.patil@gmail.com');
  });

  test('older accounts stored without Gmail dots still log in', async () => {
    await User.create({
      firstName: 'John', lastName: 'Doe', email: 'johndoe@gmail.com',
      mobileNumber: '9876500002', password: 'secret123', role: 'parent'
    });
    const res = await request(app).post('/api/auth/login').send({ email: 'john.doe@gmail.com', password: 'secret123' });
    assert.equal(res.status, 200);
  });

  test('login picks the exact address over a look-alike', async () => {
    // Yahoo "-tags" normalize to the same legacy spelling as the bare address
    await User.create({
      firstName: 'John', lastName: 'One', email: 'john@yahoo.com',
      mobileNumber: '9876500003', password: 'first-pass', role: 'parent'
    });
    await User.create({
      firstName: 'John', lastName: 'Smith', email: 'john-smith@yahoo.com',
      mobileNumber: '9876500004', password: 'second-pass', role: 'parent'
    });
    const res = await request(app).post('/api/auth/login').send({ email: 'john-smith@yahoo.com', password: 'second-pass' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.user.email, 'john-smith@yahoo.com');
  });

  test('long top-level domains are accepted', async () => {
    const u = await User.create({
      firstName: 'A', lastName: 'B', email: 'owner@bus.online',
      mobileNumber: '9876500003', password: 'secret123', role: 'owner'
    });
    assert.equal(u.email, 'owner@bus.online');
  });

  test('wrong password is rejected and repeated attempts are rate limited', async () => {
    await createUser({ email: 'limit@example.com' }); // uses 1 attempt
    const { RATE_LIMIT_MAX_REQUESTS } = require('../config');
    let last;
    for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
      last = await request(app).post('/api/auth/login').send({ email: 'limit@example.com', password: 'wrong' });
      if (i === 0) assert.equal(last.status, 401);
    }
    assert.equal(last.status, 429);
  });

  test('verify returns the current user', async () => {
    const owner = await createUser();
    const res = await as(owner.token).post('/api/auth/verify');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.id, owner.id);
  });
});

describe('billing schedule', () => {
  let owner;
  let client;
  let school;
  beforeEach(async () => {
    owner = await createUser();
    client = as(owner.token);
    school = await createSchool(client);
  });

  test('monthly students are billed every month at a twelfth of the yearly fee', async () => {
    const s = await createStudent(client, school.id, { paymentPeriod: 'Monthly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-3) });
    const rows = await historyOf(client, s.id);
    assert.equal(rows.length, 4);
    assert.ok(rows.every((r) => r.amountDue === 1000));
  });

  test('quarterly students are billed once a quarter, not every month', async () => {
    const s = await createStudent(client, school.id, { paymentPeriod: 'Quarterly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-4) });
    const rows = await historyOf(client, s.id);
    assert.equal(rows.length, 2, 'joined 4 months ago: billed at join and 3 months later');
    assert.ok(rows.every((r) => r.amountDue === 3000));
  });

  test('yearly students are billed once a year', async () => {
    const s = await createStudent(client, school.id, { paymentPeriod: 'Yearly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-2) });
    const rows = await historyOf(client, s.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].amountDue, 12000);
  });

  test('custom-term students are only billed for their term months', async () => {
    const s = await createStudent(client, school.id, { paymentPeriod: 'Custom', totalYearlyPayment: 5000, dateOfJoining: monthStart(-3) });
    assert.equal((await historyOf(client, s.id)).length, 0, 'no automatic rows without a term');

    const start = new Date();
    start.setDate(1);
    start.setMonth(start.getMonth() - 3);
    const term = await client.post('/api/payments/create-term').send({
      studentId: s.id, startYear: start.getFullYear(), startMonth: start.getMonth() + 1, durationMonths: 2, totalAmount: 5000
    });
    assert.equal(term.status, 201, JSON.stringify(term.body));

    // The term ended last month; loading this month must not bill the full total again
    const dash = await client.get(`/api/payments/dashboard/${owner.id}`);
    assert.equal(dash.body.data.students.length, 0);
    const rows = await historyOf(client, s.id);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.amountDue).sort(), [2500, 2500]);
  });

  test("changing a student's fee updates their unpaid bills from this month on", async () => {
    const s = await createStudent(client, school.id, { totalYearlyPayment: 12000, dateOfJoining: monthStart(-1) });
    const before = await historyOf(client, s.id);
    // Pay last month so it must be preserved
    const lastMonth = before.find((r) => r.id !== before[0].id);
    await client.put(`/api/payments/${lastMonth.id}/mark-paid`);

    const res = await client.put(`/api/students/${s.id}`).send({ totalYearlyPayment: 24000 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = await historyOf(client, s.id);
    assert.equal(after.length, 2);
    assert.equal(after[0].amountDue, 2000, 'current month uses the new fee');
    assert.equal(after[1].amountDue, 1000, 'paid month keeps its amount');
    assert.equal(after[1].status, 'Paid');
  });

  test('editing only the name leaves the bills alone', async () => {
    // No join date given, so the stored one carries a time of day
    const s = await createStudent(client, school.id, { dateOfJoining: undefined });
    const [row] = await historyOf(client, s.id);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const res = await client.put(`/api/students/${s.id}`).send({ name: 'Renamed Student', dateOfJoining: today });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const [after] = await historyOf(client, s.id);
    assert.equal(after.id, row.id, 'the bill was not regenerated');
  });

  test('payment terms and edited amounts survive fee changes', async () => {
    const now = new Date();
    const quarterly = await createStudent(client, school.id, { paymentPeriod: 'Quarterly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-1) });
    await historyOf(client, quarterly.id); // bills are created when first loaded
    const term = await client.post('/api/payments/create-term').send({
      studentId: quarterly.id, startYear: now.getFullYear(), startMonth: now.getMonth() + 1, durationMonths: 2, totalAmount: 5000
    });
    assert.equal(term.status, 201, JSON.stringify(term.body));

    let res = await client.put(`/api/students/${quarterly.id}`).send({ totalYearlyPayment: 24000 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const rows = await historyOf(client, quarterly.id);
    assert.deepEqual(rows.map((r) => r.amountDue), [2500, 2500, 3000], 'both term months kept; past bill untouched');

    const monthly = await createStudent(client, school.id, { totalYearlyPayment: 12000 });
    const [bill] = await historyOf(client, monthly.id);
    res = await client.put(`/api/payments/${bill.id}`).send({ amountDue: 800 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    res = await client.put(`/api/students/${monthly.id}`).send({ totalYearlyPayment: 24000 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await historyOf(client, monthly.id))[0].amountDue, 800, 'the owner’s edited amount is kept');
  });

  test('switching a student to Custom clears the old schedule’s open bill', async () => {
    const s = await createStudent(client, school.id, { totalYearlyPayment: 12000, dateOfJoining: monthStart(-1) });
    const [current, previous] = await historyOf(client, s.id);
    await client.put(`/api/payments/${previous.id}/mark-paid`);

    const res = await client.put(`/api/students/${s.id}`).send({ paymentPeriod: 'Custom', totalYearlyPayment: 6000 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const rows = await historyOf(client, s.id);
    assert.equal(rows.length, 1, 'only the paid bill is left');
    assert.equal(rows[0].id, previous.id);
    assert.notEqual(rows[0].id, current.id);
  });
});

describe('recording payments', () => {
  test('partial payments, mode defaulting, full payment and undo', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    const s = await createStudent(client, school.id, { paymentMode: 'Online', totalYearlyPayment: 12000 });
    const [row] = await historyOf(client, s.id);

    let res = await client.put(`/api/payments/${row.id}/mark-paid`).send({ amount: 400 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.payment.amountPaid, 400);
    assert.notEqual(res.body.data.payment.status, 'Paid');
    assert.equal(res.body.data.payment.paymentMode, 'Online', "defaults to the student's own mode");

    res = await client.put(`/api/payments/${row.id}/mark-paid`).send({ amount: 700 });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /600/);

    res = await client.put(`/api/payments/${row.id}/mark-paid`).send({ paymentMode: 'Cash' });
    assert.equal(res.body.data.payment.status, 'Paid');
    assert.equal(res.body.data.payment.amountPaid, 1000);
    assert.equal(res.body.data.payment.paymentMode, 'Cash');

    res = await client.put(`/api/payments/${row.id}/mark-unpaid`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.payment.amountPaid, 0);
    assert.equal(res.body.data.payment.paidDate, undefined);
  });

  test('dashboard and trend summarise the month', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    const a = await createStudent(client, school.id, { totalYearlyPayment: 12000 });
    await createStudent(client, school.id, { totalYearlyPayment: 6000 });
    const [rowA] = await historyOf(client, a.id);
    await client.put(`/api/payments/${rowA.id}/mark-paid`);

    const dash = await client.get(`/api/payments/dashboard/${owner.id}`);
    assert.equal(dash.body.data.totalStudents, 2);
    assert.equal(dash.body.data.paidCount, 1);
    assert.equal(dash.body.data.totalCollected, 1000);
    assert.equal(dash.body.data.totalPending, 500);

    const trend = await client.get(`/api/payments/trend/${owner.id}?months=6`);
    assert.equal(trend.status, 200);
    assert.equal(trend.body.data.months.length, 6);
    const current = trend.body.data.months[5];
    assert.equal(current.billed, 1500);
    assert.equal(current.collected, 1000);
  });

  test('bulk mark paid only touches the caller’s rows', async () => {
    const a = await createUser();
    const b = await createUser();
    const school = await createSchool(as(a.token));
    const s = await createStudent(as(a.token), school.id);
    const [row] = await historyOf(as(a.token), s.id);
    const res = await as(b.token).post('/api/payments/bulk-mark-paid').send({ paymentIds: [row.id] });
    assert.equal(res.body.data.updatedCount, 0);
  });
});

describe('schools and students', () => {
  test('a school with active students cannot be deleted', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    const s = await createStudent(client, school.id);

    let res = await client.delete(`/api/schools/${school.id}`);
    assert.equal(res.status, 409);
    assert.match(res.body.message, /1 student/);

    await client.delete(`/api/students/${s.id}`);
    res = await client.delete(`/api/schools/${school.id}`);
    assert.equal(res.status, 200);
  });

  test('schools list includes student counts and duplicates are rejected', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    await createStudent(client, school.id);
    const dup = await client.post('/api/schools/create').send({
      schoolName: 'green valley', schoolAddress: 'x', timing: '9-1', shift: 'Morning'
    });
    assert.equal(dup.status, 409);
    const list = await client.get(`/api/schools/user/${owner.id}`);
    assert.equal(list.body.data.schools[0].studentCount, 1);
  });

  test('students can move to another school and get validated input', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const s1 = await createSchool(client);
    const s2 = await createSchool(client, { schoolName: 'Sunrise' });
    const student = await createStudent(client, s1.id, { contactNumber: '+91 98765 11111' });
    assert.equal(student.contactNumber, '9876511111');

    const moved = await client.put(`/api/students/${student.id}`).send({ schoolId: s2.id });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.student.school.schoolName, 'Sunrise');

    const bad = await client.put(`/api/students/${student.id}`).send({ dateOfJoining: 'not-a-date' });
    assert.equal(bad.status, 400);
    assert.match(bad.body.message, /valid date/);
  });
});

describe('profile', () => {
  test('email changes are saved and duplicates rejected', async () => {
    const a = await createUser();
    const b = await createUser();
    let res = await as(a.token).put('/api/users/profile').send({ email: 'New.Email@Example.com' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.email, 'new.email@example.com');

    res = await as(b.token).put('/api/users/profile').send({ email: 'new.email@example.com' });
    assert.equal(res.status, 409);
  });

  test('parents cannot change the mobile number that links their children', async () => {
    const owner = await createUser();
    const school = await createSchool(as(owner.token));
    await createStudent(as(owner.token), school.id, { contactNumber: '9000000002' });
    const parent = await createUser({ role: 'parent', mobileNumber: '9000000002' });
    const res = await as(parent.token).put('/api/users/profile').send({ mobileNumber: '9000000003' });
    assert.equal(res.status, 403);
  });

  test('password change needs the current password', async () => {
    const owner = await createUser({ email: 'pw@example.com' });
    let res = await as(owner.token).put('/api/users/password').send({ currentPassword: 'nope', newPassword: 'newpass1' });
    assert.equal(res.status, 400);
    res = await as(owner.token).put('/api/users/password').send({ currentPassword: 'secret123', newPassword: 'newpass1' });
    assert.equal(res.status, 200);
    const login = await request(app).post('/api/auth/login').send({ email: 'pw@example.com', password: 'newpass1' });
    assert.equal(login.status, 200);
  });
});

describe('parents', () => {
  test('signup requires a linked number and parents see their children', async () => {
    const owner = await createUser();
    const school = await createSchool(as(owner.token));
    await createStudent(as(owner.token), school.id, { name: 'Aarav', contactNumber: '9000000004', paymentPeriod: 'Quarterly', dateOfJoining: monthStart(-1) });

    let res = await request(app).post('/api/auth/signup').send({
      firstName: 'P', lastName: 'Q', email: 'parent@example.com', mobileNumber: '9000000099', password: 'secret123'
    });
    assert.equal(res.status, 403);

    res = await request(app).post('/api/auth/signup').send({
      firstName: 'P', lastName: 'Q', email: 'parent@example.com', mobileNumber: '+91 90000 00004', password: 'secret123'
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));

    const children = await as(res.body.data.token).get('/api/parent/children');
    assert.equal(children.status, 200);
    const [child] = children.body.data.children;
    assert.equal(child.name, 'Aarav');
    // Joined last month on a quarterly plan: nothing billed this month,
    // next bill two months from now
    assert.equal(child.currentPayment, null);
    assert.ok(child.nextPayment);
    assert.equal(child.nextPayment.amount, 3000);
    assert.equal(child.outstanding, 3000);
  });
});

describe('repair script', () => {
  test('removes unpaid off-schedule rows left by the old billing bug', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    const s = await createStudent(client, school.id, { paymentPeriod: 'Quarterly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-4) });
    await historyOf(client, s.id); // creates the 2 correct rows

    // Simulate what the old code created for the in-between months
    const student = await Student.findById(s.id);
    const now = new Date();
    const extra = [-3, -2, 0].map((offset, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 5);
      return {
        studentId: student._id, userId: student.userId, year: d.getFullYear(), month: d.getMonth() + 1,
        amountDue: 3000, amountPaid: i === 0 ? 3000 : 0, dueDate: d
      };
    });
    await Payment.insertMany(extra);

    const dry = await repairLedger({ apply: false, log: () => {} });
    assert.equal(dry.removed, 2);
    assert.equal(await Payment.countDocuments({ studentId: student._id }), 5, 'dry run changes nothing');

    const applied = await repairLedger({ apply: true, log: () => {} });
    assert.equal(applied.removed, 2);
    assert.equal(applied.keptPaid.length, 1, 'rows with money recorded are kept');
    assert.equal(await Payment.countDocuments({ studentId: student._id }), 3);
  });

  test('keeps payment terms and edited amounts', async () => {
    const owner = await createUser();
    const client = as(owner.token);
    const school = await createSchool(client);
    const s = await createStudent(client, school.id, { paymentPeriod: 'Quarterly', totalYearlyPayment: 12000, dateOfJoining: monthStart(-4) });
    await historyOf(client, s.id); // billing months -4 and -1

    // Rows saved by the old code have no `source`; insert them raw
    const student = await Student.findById(s.id);
    const legacyRow = (offset, amountDue) => {
      const d = new Date(new Date().getFullYear(), new Date().getMonth() + offset, 5);
      return { studentId: student._id, userId: student.userId, year: d.getFullYear(), month: d.getMonth() + 1, amountDue, amountPaid: 0, dueDate: d };
    };
    await Payment.collection.insertMany([legacyRow(-3, 3000), legacyRow(-2, 2000)]);
    const now = new Date();
    const term = await client.post('/api/payments/create-term').send({
      studentId: s.id, startYear: now.getFullYear(), startMonth: now.getMonth() + 1, durationMonths: 1, totalAmount: 1500
    });
    assert.equal(term.status, 201, JSON.stringify(term.body));

    const report = await repairLedger({ apply: true, log: () => {} });
    assert.equal(report.removed, 1, 'only the old-bug row at the scheduled amount goes');
    assert.equal(report.keptEdited.length, 2, 'the edited amount and the term row stay');
    assert.equal(await Payment.countDocuments({ studentId: student._id }), 4);
  });
});
