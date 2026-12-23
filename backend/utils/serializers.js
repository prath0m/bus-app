// The shapes the API returns for schools and students, in one place so every
// route (create, list, get, update) agrees on the fields.

const serializeSchool = (school) => ({
  id: school._id,
  schoolName: school.schoolName,
  schoolAddress: school.schoolAddress,
  timing: school.timing,
  shift: school.shift,
  formattedTiming: school.getFormattedTiming ? school.getFormattedTiming() : `${school.timing} (${school.shift})`,
  createdAt: school.createdAt,
  updatedAt: school.updatedAt
});

// `student.schoolId` may be populated (a School document) or a bare id
const serializeStudentSchool = (schoolRef) => {
  if (!schoolRef || !schoolRef._id) return null;
  return {
    id: schoolRef._id,
    schoolName: schoolRef.schoolName,
    schoolAddress: schoolRef.schoolAddress,
    timing: schoolRef.timing,
    shift: schoolRef.shift
  };
};

const serializeStudent = (student) => ({
  id: student._id,
  name: student.name,
  dateOfJoining: student.dateOfJoining,
  formattedJoiningDate: student.getFormattedJoiningDate(),
  school: serializeStudentSchool(student.schoolId),
  contactNumber: student.contactNumber,
  paymentMode: student.paymentMode,
  paymentPeriod: student.paymentPeriod,
  totalYearlyPayment: student.totalYearlyPayment,
  paymentAmount: student.getPaymentAmount(),
  isActive: student.isActive,
  createdAt: student.createdAt,
  updatedAt: student.updatedAt
});

module.exports = { serializeSchool, serializeStudent };
