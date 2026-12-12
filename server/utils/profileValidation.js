const CURRENT_STATUS_OPTIONS = [
  'Student',
  'Employee',
  'Self-employed / Business Owner',
  'Entrepreneur',
  'Freelancer',
  'Looking for Opportunities',
  'Other',
];

const STATUS_REQUIRED_FIELDS = {
  Student: ['institutionName', 'degree', 'department', 'currentYearOfStudy', 'expectedGraduationYear'],
  Employee: ['companyName', 'jobTitle', 'industry'],
  'Self-employed / Business Owner': ['businessName', 'businessCategory', 'profession'],
  Entrepreneur: ['startupName', 'industry', 'profession'],
  Freelancer: ['specialization'],
  'Looking for Opportunities': ['preferredJobDomain'],
  Other: ['currentOccupation'],
};

const STATUS_ALLOWED_FIELDS = {
  Student: ['institutionName', 'degree', 'department', 'currentYearOfStudy', 'expectedGraduationYear', 'registerNumber', 'collegeLocation'],
  Employee: ['companyName', 'jobTitle', 'industry', 'workLocation'],
  'Self-employed / Business Owner': ['businessName', 'businessCategory', 'profession', 'workLocation'],
  Entrepreneur: ['startupName', 'industry', 'profession', 'professionalWebsite'],
  Freelancer: ['specialization', 'skills', 'professionalWebsite'],
  'Looking for Opportunities': ['preferredJobDomain', 'skills'],
  Other: ['currentOccupation', 'additionalDescription'],
};

const NON_STUDENT_ACADEMIC_FIELDS = [
  'institutionName',
  'degree',
  'department',
  'expectedGraduationYear',
  'registerNumber',
];

const ALL_STATUS_FIELDS = [
  'institutionName',
  'degree',
  'department',
  'currentYearOfStudy',
  'expectedGraduationYear',
  'registerNumber',
  'collegeLocation',
  'companyName',
  'jobTitle',
  'industry',
  'workLocation',
  'businessName',
  'businessCategory',
  'profession',
  'startupName',
  'specialization',
  'skills',
  'preferredJobDomain',
  'currentOccupation',
  'additionalDescription',
  'professionalWebsite',
];

const PROTECTED_ADMIN_FIELDS = [
  'role',
  'isActive',
  'is_active',
  'memberId',
  'member_id',
  'userId',
  'user_id',
  'id',
  'email',
  'joiningDate',
  'joining_date',
  'createdAt',
  'created_at',
];

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim();
}

function findProtectedFieldsAttempt(body) {
  if (!body || typeof body !== 'object') return [];
  return PROTECTED_ADMIN_FIELDS.filter((key) => Object.prototype.hasOwnProperty.call(body, key));
}

function validateAndSanitizeMemberProfile(input, { requireStatus = true } = {}) {
  const errors = [];
  const name = cleanString(input?.name);
  const phone = cleanString(input?.phone).replace(/[\s\-+]/g, '');
  const batch = cleanString(input?.batch);
  const group = cleanString(input?.group || input?.school_group);
  const dateOfBirth = cleanString(input?.dateOfBirth || input?.date_of_birth);
  const currentStatus = cleanString(input?.currentStatus || input?.current_status);
  const notes = cleanString(input?.notes);

  if (!name) errors.push('Full name is required.');
  if (!phone || !/^\d{10,13}$/.test(phone)) {
    errors.push('Valid 10-digit mobile number is required.');
  }

  if (requireStatus && !currentStatus) {
    errors.push('Current professional status is required.');
  } else if (currentStatus && !CURRENT_STATUS_OPTIONS.includes(currentStatus)) {
    errors.push('Invalid current professional status.');
  }

  const allowedSet = new Set(STATUS_ALLOWED_FIELDS[currentStatus] || []);
  if (currentStatus && currentStatus !== 'Student') {
    NON_STUDENT_ACADEMIC_FIELDS.forEach((f) => allowedSet.add(f));
  }

  const normalized = {
    name,
    phone,
    ...(batch ? { batch } : {}),
    ...(group ? { school_group: group } : {}),
    date_of_birth: dateOfBirth || null,
    current_status: currentStatus || null,
    notes,
  };

  const requiredForStatus = STATUS_REQUIRED_FIELDS[currentStatus] || [];
  for (const field of requiredForStatus) {
    const val = cleanString(input?.[field]);
    if (!val) {
      errors.push(`${field} is required for status '${currentStatus}'.`);
    }
  }

  const columnMap = {
    institutionName: 'institution_name',
    degree: 'degree',
    department: 'department',
    currentYearOfStudy: 'current_year_of_study',
    expectedGraduationYear: 'expected_graduation_year',
    registerNumber: 'register_number',
    collegeLocation: 'college_location',
    companyName: 'company_name',
    jobTitle: 'job_title',
    industry: 'industry',
    workLocation: 'work_location',
    businessName: 'business_name',
    businessCategory: 'business_category',
    profession: 'profession',
    startupName: 'startup_name',
    specialization: 'specialization',
    skills: 'skills',
    preferredJobDomain: 'preferred_job_domain',
    currentOccupation: 'current_occupation',
    additionalDescription: 'additional_description',
    professionalWebsite: 'professional_website',
  };

  for (const field of ALL_STATUS_FIELDS) {
    const col = columnMap[field];
    if (!allowedSet.has(field)) {
      normalized[col] = null;
    } else {
      const val = cleanString(input?.[field]);
      normalized[col] = val || null;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    dbPayload: normalized,
  };
}

module.exports = {
  CURRENT_STATUS_OPTIONS,
  STATUS_REQUIRED_FIELDS,
  PROTECTED_ADMIN_FIELDS,
  findProtectedFieldsAttempt,
  validateAndSanitizeMemberProfile,
};
