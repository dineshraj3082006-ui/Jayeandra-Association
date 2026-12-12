export const CURRENT_STATUS_OPTIONS = [
  'Student',
  'Employee',
  'Self-employed / Business Owner',
  'Entrepreneur',
  'Freelancer',
  'Looking for Opportunities',
  'Other',
];

export const YEAR_OF_STUDY_OPTIONS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
  'Postgraduate / Final Year',
  'Other',
];

export const SCHOOL_GROUPS = [
  'Computer Science',
  'Commerce',
  'Bio Maths',
  'Pure Science',
];

/**
 * Exact field definitions per professional status.
 * Hidden fields from other statuses are cleared on sanitization/submission.
 */
export const STATUS_FIELD_CONFIG = {
  Student: [
    { name: 'institutionName', dbColumn: 'institution_name', label: 'Currently Studying College / Institution Name', required: true, placeholder: 'e.g. Anna University / PSG College of Technology', type: 'text' },
    { name: 'degree', dbColumn: 'degree', label: 'Degree / Course', required: true, placeholder: 'e.g. B.E. / B.Tech / B.Sc / MBA', type: 'text' },
    { name: 'department', dbColumn: 'department', label: 'Department / Specialization', required: true, placeholder: 'e.g. Computer Science & Engineering', type: 'text' },
    { name: 'currentYearOfStudy', dbColumn: 'current_year_of_study', label: 'Current Year of Study', required: true, placeholder: 'Select year', type: 'select', options: YEAR_OF_STUDY_OPTIONS },
    { name: 'expectedGraduationYear', dbColumn: 'expected_graduation_year', label: 'Expected Graduation Year', required: true, placeholder: 'e.g. 2027', type: 'year' },
    { name: 'registerNumber', dbColumn: 'register_number', label: 'Register Number', required: false, placeholder: 'Optional college roll / register no.', type: 'text' },
    { name: 'collegeLocation', dbColumn: 'college_location', label: 'College Location', required: false, placeholder: 'e.g. Chennai, Tamil Nadu', type: 'text' },
  ],
  Employee: [
    { name: 'companyName', dbColumn: 'company_name', label: 'Company / Organization Name', required: true, placeholder: 'e.g. TCS / Zoho Corporation', type: 'text' },
    { name: 'jobTitle', dbColumn: 'job_title', label: 'Current Job Title / Designation', required: true, placeholder: 'e.g. Software Engineer / Analyst', type: 'text' },
    { name: 'industry', dbColumn: 'industry', label: 'Industry / Domain', required: true, placeholder: 'e.g. Information Technology / Finance / Manufacturing', type: 'text' },
    { name: 'workLocation', dbColumn: 'work_location', label: 'Work Location', required: false, placeholder: 'e.g. Bengaluru / Chennai / Remote', type: 'text' },
  ],
  'Self-employed / Business Owner': [
    { name: 'businessName', dbColumn: 'business_name', label: 'Business / Organization Name', required: true, placeholder: 'e.g. Sri Murugan Enterprises', type: 'text' },
    { name: 'businessCategory', dbColumn: 'business_category', label: 'Business Category / Industry', required: true, placeholder: 'e.g. Retail / Construction / Trading / Services', type: 'text' },
    { name: 'profession', dbColumn: 'profession', label: 'Your Role / Profession', required: true, placeholder: 'e.g. Managing Partner / Proprietor', type: 'text' },
    { name: 'workLocation', dbColumn: 'work_location', label: 'Business Location', required: false, placeholder: 'e.g. Villupuram / Puducherry', type: 'text' },
  ],
  Entrepreneur: [
    { name: 'startupName', dbColumn: 'startup_name', label: 'Startup / Venture Name', required: true, placeholder: 'e.g. GreenGrid Labs', type: 'text' },
    { name: 'industry', dbColumn: 'industry', label: 'Industry / Domain', required: true, placeholder: 'e.g. EdTech / CleanTech / SaaS / Retail', type: 'text' },
    { name: 'profession', dbColumn: 'profession', label: 'Your Role', required: true, placeholder: 'e.g. Co-Founder / CEO', type: 'text' },
    { name: 'professionalWebsite', dbColumn: 'professional_website', label: 'Website', required: false, placeholder: 'https://yourventure.com', type: 'url' },
  ],
  Freelancer: [
    { name: 'specialization', dbColumn: 'specialization', label: 'Area of Specialization', required: true, placeholder: 'e.g. UI/UX Design, Full-Stack Web Development, Video Editing', type: 'text' },
    { name: 'skills', dbColumn: 'skills', label: 'Professional Skills', required: false, placeholder: 'e.g. React, Figma, Node.js, SEO', type: 'text' },
    { name: 'professionalWebsite', dbColumn: 'professional_website', label: 'Portfolio / Website', required: false, placeholder: 'https://yourportfolio.com', type: 'url' },
  ],
  'Looking for Opportunities': [
    { name: 'preferredJobDomain', dbColumn: 'preferred_job_domain', label: 'Preferred Job Domain', required: true, placeholder: 'e.g. Software Development / Banking / Core Mechanical', type: 'text' },
    { name: 'skills', dbColumn: 'skills', label: 'Skills / Area of Interest', required: false, placeholder: 'e.g. Java, Python, Accounting, Digital Marketing', type: 'text' },
  ],
  Other: [
    { name: 'currentOccupation', dbColumn: 'current_occupation', label: 'Current Occupation / Status', required: true, placeholder: 'e.g. Preparing for Civil Services / Higher Studies Abroad / Homemaker', type: 'text' },
    { name: 'additionalDescription', dbColumn: 'additional_description', label: 'Additional Description', required: false, placeholder: 'Share any additional career or academic details (optional)', type: 'textarea' },
  ],
};

export const ALL_CONDITIONAL_FIELDS = [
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

const ACADEMIC_KEEP_FOR_NON_STUDENT = [
  'institutionName',
  'degree',
  'department',
  'expectedGraduationYear',
  'registerNumber',
];

function cleanStr(val) {
  return typeof val === 'string' ? val.trim() : val === null || val === undefined ? '' : String(val).trim();
}

export function isValidOptionalUrl(value) {
  const s = cleanStr(value);
  if (!s) return true;
  try {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    const parsed = new URL(withProto);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeWebsiteUrl(value) {
  const s = cleanStr(value);
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

/**
 * Clears any conditional fields that do not apply to the selected status.
 * Preserves Section 2 academic details for non-Student alumni.
 */
export function sanitizeProfileByStatus(form) {
  const status = cleanStr(form.currentStatus);
  const activeFieldNames = new Set(
    (STATUS_FIELD_CONFIG[status] || []).map((f) => f.name)
  );

  // Academic section fields are also preserved for non-Student members if filled
  if (status && status !== 'Student') {
    ACADEMIC_KEEP_FOR_NON_STUDENT.forEach((f) => activeFieldNames.add(f));
  }

  const sanitized = {
    ...form,
    currentStatus: status,
  };

  for (const fieldName of ALL_CONDITIONAL_FIELDS) {
    if (!activeFieldNames.has(fieldName)) {
      sanitized[fieldName] = '';
    } else if (fieldName === 'professionalWebsite') {
      sanitized[fieldName] = normalizeWebsiteUrl(form[fieldName]);
    } else {
      sanitized[fieldName] = cleanStr(form[fieldName]);
    }
  }

  return sanitized;
}

/**
 * Validates Personal, Academic, Conditional Professional, and (optionally) Account sections.
 * Returns { valid: boolean, errors: Record<string, string>, sanitized: object }.
 */
export function validateMemberProfileForm(
  rawForm,
  { requirePassword = false, requireStatus = true, requireBatch = true } = {}
) {
  const form = sanitizeProfileByStatus(rawForm);
  const errors = {};

  // Section 1: Personal
  if (!cleanStr(form.name)) {
    errors.name = 'Full name is required.';
  }

  const email = cleanStr(form.email).toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Please enter a valid email address.';
  }

  const digitsPhone = cleanStr(form.phone).replace(/[\s\-+]/g, '');
  if (!digitsPhone) {
    errors.phone = 'Mobile number is required.';
  } else if (!/^\d{10,13}$/.test(digitsPhone)) {
    errors.phone = 'Please enter a valid 10-digit mobile number.';
  }

  if (cleanStr(form.dateOfBirth)) {
    const dob = new Date(form.dateOfBirth);
    const today = new Date();
    if (Number.isNaN(dob.getTime()) || dob > today) {
      errors.dateOfBirth = 'Please enter a valid date of birth in the past.';
    }
  }

  // Section 2: Academic
  if (requireBatch && !cleanStr(form.batch)) {
    errors.batch = 'Please select your school batch.';
  }
  if (form.batch === 'other' && !cleanStr(form.customBatch)) {
    errors.customBatch = 'Please specify your custom batch.';
  }
  if (!cleanStr(form.group)) {
    errors.group = 'Please select your school group.';
  }

  // Section 3: Current Professional Status & conditional fields
  const status = cleanStr(form.currentStatus);
  if (requireStatus && !status) {
    errors.currentStatus = 'Please select your current professional status.';
  } else if (status && !CURRENT_STATUS_OPTIONS.includes(status)) {
    errors.currentStatus = 'Please choose a valid professional status.';
  }

  const activeConfig = STATUS_FIELD_CONFIG[status] || [];
  for (const field of activeConfig) {
    const val = cleanStr(form[field.name]);
    if (field.required && !val) {
      errors[field.name] = `${field.label} is required.`;
      continue;
    }
    if (field.type === 'year' && val && !/^(19|20)\d{2}$/.test(val)) {
      errors[field.name] = 'Enter a valid 4-digit year (e.g. 2027).';
    }
    if (field.type === 'url' && val && !isValidOptionalUrl(val)) {
      errors[field.name] = 'Enter a valid URL (e.g. https://example.com).';
    }
  }

  if (status && status !== 'Student' && cleanStr(form.expectedGraduationYear)) {
    if (!/^(19|20)\d{2}$/.test(cleanStr(form.expectedGraduationYear))) {
      errors.expectedGraduationYear = 'Enter a valid 4-digit graduation year (e.g. 2022).';
    }
  }

  // Section 4: Account (Registration only)
  if (requirePassword) {
    const pwd = String(form.password || '');
    const confirmPwd = String(form.confirmPassword || '');
    if (pwd.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }
    if (pwd !== confirmPwd) {
      errors.confirmPassword = 'Passwords do not match.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: form,
  };
}

/**
 * Returns a concise 1-line summary of the member's professional status for tables/cards.
 */
export function getMemberHeadline(member) {
  if (!member) return '—';
  switch (member.currentStatus) {
    case 'Student':
      return [member.degree, member.department, member.institutionName].filter(Boolean).join(' • ') || 'Student';
    case 'Employee':
      return [member.jobTitle, member.companyName].filter(Boolean).join(' at ') || 'Employee';
    case 'Self-employed / Business Owner':
      return [member.profession, member.businessName].filter(Boolean).join(' • ') || 'Business Owner';
    case 'Entrepreneur':
      return [member.profession, member.startupName].filter(Boolean).join(' • ') || 'Entrepreneur';
    case 'Freelancer':
      return member.specialization || 'Freelancer';
    case 'Looking for Opportunities':
      return member.preferredJobDomain ? `Seeking: ${member.preferredJobDomain}` : 'Looking for Opportunities';
    case 'Other':
      return member.currentOccupation || member.notes || 'Other';
    default:
      return member.notes || 'Alumni Member';
  }
}
