// Shared test setup: an in-memory MongoDB (never your real database) plus
// helpers to create users and get tokens.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

const mongoose = require('mongoose');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/User');

let mongo;

const startDb = async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
};

const stopDb = async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
};

const clearDb = async () => {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  require('../routes/auth').authLimiter.reset();
};

let counter = 0;
const createUser = async (overrides = {}) => {
  counter += 1;
  const password = overrides.password || 'secret123';
  const user = await User.create({
    firstName: 'Test',
    lastName: `User${counter}`,
    email: `user${counter}@example.com`,
    mobileNumber: `98765${String(counter).padStart(5, '0')}`,
    role: 'owner',
    ...overrides,
    password
  });
  const res = await request(app).post('/api/auth/login').send({ email: user.email, password });
  if (res.status !== 200) throw new Error(`login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return { user, token: res.body.data.token, id: String(user._id) };
};

// supertest agent bound to a token
const as = (token) => {
  const withAuth = (req) => req.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => withAuth(request(app).get(url)),
    post: (url) => withAuth(request(app).post(url)),
    put: (url) => withAuth(request(app).put(url)),
    delete: (url) => withAuth(request(app).delete(url))
  };
};

// Mid-month day `offset` months from now, as YYYY-MM-DD (mid-month so the
// date lands in the same month in any server timezone)
const monthStart = (offset) => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth() + offset, 15);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-15`;
};

const createSchool = async (client, overrides = {}) => {
  const res = await client.post('/api/schools/create').send({
    schoolName: 'Green Valley',
    schoolAddress: '12 MG Road',
    timing: '8:00 AM - 2:00 PM',
    shift: 'Morning',
    ...overrides
  });
  if (res.status !== 201) throw new Error(`school create failed: ${JSON.stringify(res.body)}`);
  return res.body.data.school;
};

let studentCounter = 0;
const createStudent = async (client, schoolId, overrides = {}) => {
  studentCounter += 1;
  const res = await client.post('/api/students/create').send({
    name: `Student ${studentCounter}`,
    schoolId,
    contactNumber: `91234${String(studentCounter).padStart(5, '0')}`,
    paymentMode: 'Cash',
    paymentPeriod: 'Monthly',
    totalYearlyPayment: 12000,
    dateOfJoining: monthStart(0),
    ...overrides
  });
  if (res.status !== 201) throw new Error(`student create failed: ${JSON.stringify(res.body)}`);
  return res.body.data.student;
};

module.exports = { app, request, startDb, stopDb, clearDb, createUser, as, monthStart, createSchool, createStudent };
