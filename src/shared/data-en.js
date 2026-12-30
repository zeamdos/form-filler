(function (root) {
  'use strict';

  const FIRST_NAMES = [
    'Alex', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Liam', 'Noah',
    'Emma', 'Olivia', 'Sophia', 'Maya', 'Daniel', 'Samuel', 'Hannah', 'Grace',
    'Ethan', 'Lucas', 'Chloe', 'Aria', 'Nathan', 'Caleb', 'Zoe', 'Elena'
  ];

  const LAST_NAMES = [
    'Anderson', 'Bennett', 'Carter', 'Davidson', 'Edwards', 'Foster', 'Garcia',
    'Harrison', 'Jenkins', 'Keller', 'Lawson', 'Mitchell', 'Nelson', 'Owens',
    'Parker', 'Reynolds', 'Sullivan', 'Turner', 'Walker', 'wright', 'Brooks', 'Reed'
  ].map((s) => s.charAt(0).toUpperCase() + s.slice(1));

  const CITIES = [
    'Seattle', 'Austin', 'Denver', 'Boston', 'Chicago', 'Portland',
    'San Diego', 'Atlanta', 'Minneapolis', 'Raleigh', 'Phoenix', 'Toronto'
  ];

  const REGIONS = [
    'Washington', 'Texas', 'Colorado', 'Massachusetts', 'Illinois',
    'Oregon', 'California', 'Georgia', 'Minnesota', 'North Carolina'
  ];

  const COUNTRIES = [
    'United States', 'Canada', 'United Kingdom', 'Ethiopia', 'Germany', 'Australia'
  ];

  const STREETS = [
    'Oakridge Ave', 'Maple Street', 'Cedar Lane', 'Pinecrest Blvd',
    'Highland Drive', 'Willow Way', 'Riverview Rd', 'Summit Terrace'
  ];

  const COMPANIES = [
    'Northstar Systems', 'Brightleaf Labs', 'Apex CloudWorks', 'BlueWave Tech',
    'Horizon Digital', 'Summit Analytics', 'Veridian Solutions', 'CoreBridge Inc.'
  ];

  const BANKS = [
    'Commercial Bank of Ethiopia', 'Awash Bank', 'Dashen Bank', 'Bank of Abyssinia',
    'Zemen Bank', 'Chase Bank', 'Bank of America', 'Citibank'
  ];

  const UNIVERSITIES = [
    'Addis Ababa University', 'Stanford University', 'MIT', 'University of Oxford',
    'Bahir Dar University', 'Jimma University', 'UC Berkeley', 'University of Toronto'
  ];

  const JOB_TITLES = [
    'Senior Software Engineer', 'Product Manager', 'QA Automation Lead',
    'UX Designer', 'Data Analyst', 'Solutions Architect', 'Operations Manager'
  ];

  const SUBJECTS = [
    'Account verification inquiry',
    'Feedback on the new dashboard',
    'Partnership and integration request',
    'Technical support follow-up',
    'Application submission details'
  ];

  const EDUCATIONS = [
    'B.Sc. in Computer Science, Addis Ababa University',
    'B.A. in Business Administration',
    'B.Sc. in Software Engineering',
    'M.Sc. in Information Systems'
  ];

  const SKILLS = [
    'JavaScript, TypeScript, React, Node.js, and SQL',
    'Project management, QA automation, and data analysis',
    'Python, API design, cloud deployment, and UI/UX testing'
  ];

  const EXPERIENCES = [
    '3+ years building and testing web applications in agile teams.',
    '4 years of experience in software engineering and system integration.',
    '2 years in product operations, QA, and customer onboarding.'
  ];

  const MOTIVATIONS = [
    'I am excited to contribute my technical skills, learn from the team, and help deliver reliable products.',
    'This aligns closely with my background and long-term career goals in building impactful tools.'
  ];

  const REFERRALS = [
    'LinkedIn',
    'Friend or colleague',
    'Google Search',
    'Telegram channel'
  ];

  const SENTENCES = [
    'Looking forward to testing the updated workflow across all environments.',
    'Please review the attached details and let us know if anything else is needed.',
    'This submission was generated for automated form validation and QA testing.',
    'We appreciate your prompt response regarding the upcoming release schedule.',
    'Everything looks ready for deployment after completing the final checks.'
  ];

  const PARAGRAPHS = [
    'We are currently evaluating the end-to-end user onboarding flow to ensure every required field validates cleanly. Please reach out if additional documentation or test credentials are needed.',
    'Thank you for reviewing this request. Our team has verified the input constraints, responsive layout behavior, and accessibility labels across desktop and mobile viewports.',
    'This sample description is provided for form testing purposes. It demonstrates multi-sentence English text handling with proper punctuation and natural phrasing.'
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function createPersona(options = {}) {
    const first = pick(FIRST_NAMES);
    const middle = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const domain = (options.emailDomain || 'example.com').replace(/^@/, '');
    const suffix = randInt(10, 99);
    return {
      first,
      middle,
      last,
      fullName: `${first} ${last}`,
      username: `${first.toLowerCase()}.${last.toLowerCase()}${suffix}`,
      email: `${first.toLowerCase()}.${last.toLowerCase()}${suffix}@${domain}`
    };
  }

  function generate(type, options = {}, persona = null) {
    const p = persona || createPersona(options);

    switch (type) {
      case 'firstName':
        return p.first;
      case 'middleName':
        return p.middle;
      case 'lastName':
        return p.last;
      case 'fullName':
        return p.fullName;
      case 'username':
        return p.username;
      case 'email':
        return p.email;
      case 'phone':
        return `+1${randInt(201, 989)}${randInt(200, 999)}${randInt(1000, 9999)}`;
      case 'url':
        return `https://www.${p.last.toLowerCase()}labs.example.com`;
      case 'city':
        return pick(CITIES);
      case 'subcity':
        return `Downtown ${pick(CITIES)}`;
      case 'woreda':
        return `District ${randInt(1, 14)}`;
      case 'kebele':
        return `Ward ${randInt(1, 20)}`;
      case 'region':
        return pick(REGIONS);
      case 'zone':
        return `Zone ${randInt(1, 12)}`;
      case 'country':
        return pick(COUNTRIES);
      case 'zipCode':
        return String(randInt(10001, 99950));
      case 'streetAddress':
        return `${randInt(100, 9899)} ${pick(STREETS)}`;
      case 'address':
        return `${randInt(100, 9899)} ${pick(STREETS)}, ${pick(CITIES)}, ${pick(REGIONS)} ${randInt(10001, 99950)}`;
      case 'company':
        return pick(COMPANIES);
      case 'bank':
        return pick(BANKS);
      case 'university':
        return pick(UNIVERSITIES);
      case 'jobTitle':
        return pick(JOB_TITLES);
      case 'nationalId':
        return `ID-${randInt(10000000, 99999999)}`;
      case 'tin':
        return `${randInt(10, 99)}-${randInt(1000000, 9999999)}`;
      case 'licensePlate':
        return `AA-${randInt(1, 3)}-${String.fromCharCode(65 + randInt(0, 25))}${randInt(10000, 99999)}`;
      case 'age':
        return String(randInt(20, 58));
      case 'salary':
      case 'amount':
        return String(randInt(45, 165) * 1000);
      case 'telegram':
        return `@${p.username.replace('.', '_')}`;
      case 'linkedin':
        return `https://www.linkedin.com/in/${p.first.toLowerCase()}-${p.last.toLowerCase()}`;
      case 'github':
        return `https://github.com/${p.first.toLowerCase()}-${p.last.toLowerCase()}`;
      case 'subject':
        return pick(SUBJECTS);
      case 'education':
        return pick(EDUCATIONS);
      case 'skills':
        return pick(SKILLS);
      case 'experience':
        return pick(EXPERIENCES);
      case 'motivation':
        return pick(MOTIVATIONS);
      case 'referral':
        return pick(REFERRALS);
      case 'sentence':
        return pick(SENTENCES);
      case 'paragraph':
      case 'bio':
        return pick(PARAGRAPHS);
      case 'word':
        return p.first.toLowerCase();
      default:
        return pick(SENTENCES);
    }
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.dataEn = {
    FIRST_NAMES,
    LAST_NAMES,
    CITIES,
    REGIONS,
    COUNTRIES,
    STREETS,
    COMPANIES,
    JOB_TITLES,
    SUBJECTS,
    SENTENCES,
    PARAGRAPHS,
    createPersona,
    generate
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.dataEn;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
