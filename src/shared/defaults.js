(function (root) {
  'use strict';

  const EMPTY_PROFILE_DATA = {
    firstName: '',
    middleName: '',
    lastName: '',
    email: '',
    phone: '',
    birthDate: '',
    age: '',
    nationalId: '',
    country: '',
    region: '',
    city: '',
    subcity: '',
    woreda: '',
    kebele: '',
    streetAddress: '',
    zipCode: '',
    company: '',
    jobTitle: '',
    username: '',
    url: '',
    bio: ''
  };

  const DEFAULT_SETTINGS = {
    languageMode: 'auto', // 'auto' | 'am' | 'en'
    overwriteExisting: true,
    ignoreHiddenFields: true,
    ignoreFieldsRegex: 'captcha|recaptcha|hcaptcha|turnstile|honeypot|csrf|__requestverificationtoken',
    ignoredDomains: ['mail.google.com', 'accounts.google.com'],
    ethiopianPhoneFormat: 'local', // 'local' (09...) | 'intl' (+2519...)
    passwordLength: 12,
    defaultPassword: '',
    emailDomain: 'example.com',
    triggerEvents: true,
    showToast: true,
    fillCheckboxesAndRadios: true,
    fillSelects: true,
    fillCustomComboboxes: true,
    askForUnknownFields: true,
    savedAnswers: {},
    savedQuestionMeta: {},
    aiMode: 'hybrid', // 'local' | 'hybrid'
    aiProvider: 'gemini', // 'gemini' | 'openai'
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    openaiApiKey: '',
    openaiModel: 'gpt-4o-mini',
    localOnlyDomains: [
      '*.bank.*',
      '*.gov.*',
      '*.mil.*',
      'accounts.*',
      'auth.*',
      'login.*',
      'signin.*',
      'cbe.com.et',
      'combanketh.et',
      'dashenbanksc.com',
      'bankofabyssinia.com',
      'awashbank.com',
      'telebirr.et',
      'paypal.com',
      'stripe.com'
    ],
    profileOnboarded: false,
    useCustomProfile: false,
    activeProfileId: 'personal',
    profiles: [
      { id: 'personal', name: 'Personal', data: { ...EMPTY_PROFILE_DATA } },
      { id: 'work', name: 'Work', data: { ...EMPTY_PROFILE_DATA } }
    ],
    customProfile: { ...EMPTY_PROFILE_DATA }
  };

  // Ordered from most specific to most generic (Fake Filler priority model).
  // Matchers are normalized (lowercased, punctuation/spaces stripped for Latin,
  // spaces stripped for Ethiopic) or evaluated as /regex/ when wrapped in slashes.
  const DEFAULT_RULES = [
    {
      id: 'rule-confirm-password',
      name: 'Confirm Password',
      type: 'confirmPassword',
      matchers: ['confirmpassword', 'passwordconfirm', 'retypepassword', 'repeatpassword', 'passwd2', 'የይለፍቃልአረጋግጥ', 'ድጋሚየይለፍቃል'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-password',
      name: 'Password',
      type: 'password',
      matchers: ['password', 'passwd', 'passcode', 'pwd', 'secretkey', 'የይለፍቃል', 'ሚስጥርቁጥር'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-confirm-email',
      name: 'Confirm Email',
      type: 'confirmEmail',
      matchers: ['confirmemail', 'emailconfirm', 'retypeemail', 'repeatemail', 'verifyemail', 'ኢሜይልአረጋግጥ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-email',
      name: 'Email Address',
      type: 'email',
      matchers: ['email', 'emailaddress', 'e-mail', 'usermail', 'contactemail', 'workemail', 'personalemail', 'emailid', 'gmail', 'ኢሜይል', 'ኢሜል', 'የኢሜይልአድራሻ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-phone',
      name: 'Phone / Mobile',
      type: 'phone',
      matchers: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'telephone', 'tel', 'cell', 'contactnumber', 'whatsapp', 'ስልክ', 'ስልክቁጥር', 'ሞባይል', 'የስልክቁጥር'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-telegram',
      name: 'Telegram Handle',
      type: 'telegram',
      matchers: ['telegram', 'telegramhandle', 'tme', 'ቴሌግራም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-linkedin',
      name: 'LinkedIn Profile',
      type: 'linkedin',
      matchers: ['linkedin', 'linkedinurl', 'ሊንክድኢን'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-github',
      name: 'GitHub Profile',
      type: 'github',
      matchers: ['github', 'githuburl', 'gitprofile'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-salary',
      name: 'Salary / Amount',
      type: 'salary',
      matchers: ['salary', 'expectedsalary', 'income', 'budget', 'amount', 'price', 'ደመወዝ', 'ገቢ', 'መጠን', 'ዋጋ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-url',
      name: 'Website / URL',
      type: 'url',
      matchers: ['website', 'url', 'homepage', 'webaddress', 'portfolio', 'linkedin', 'github', 'ድረገጽ', 'ድህረገጽ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-username',
      name: 'Username',
      type: 'username',
      matchers: ['username', 'userid', 'userhandle', 'loginname', 'screenname', 'accountname', 'የተጠቃሚስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-full-name',
      name: 'Full Name',
      type: 'fullName',
      matchers: ['fullname', 'yourname', 'contactname', 'applicantname', 'customername', 'ሙሉስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-first-name',
      name: 'First Name',
      type: 'firstName',
      matchers: ['firstname', 'fname', 'givenname', 'forename', 'yourfirstname', 'የመጀመሪያስም', 'ስምዎ', 'የራስስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-middle-name',
      name: 'Middle / Father Name',
      type: 'middleName',
      matchers: ['middlename', 'mname', 'fathername', 'fathersname', 'የአባትስም', 'መካከለኛስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-last-name',
      name: 'Last / Grandfather Name',
      type: 'lastName',
      matchers: ['lastname', 'lname', 'surname', 'familyname', 'grandfathername', 'የአያትስም', 'የቤተሰብስም', 'የመጨረሻስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-subcity',
      name: 'Subcity (ክፍለ ከተማ)',
      type: 'subcity',
      matchers: ['subcity', 'kifleketema', 'sub_city', 'ክፍለከተማ', 'ክ/ከተማ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-woreda',
      name: 'Woreda (ወረዳ)',
      type: 'woreda',
      matchers: ['woreda', 'wereda', 'ወረዳ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-kebele',
      name: 'Kebele (ቀበሌ)',
      type: 'kebele',
      matchers: ['kebele', 'qebele', 'ቀበሌ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-zone',
      name: 'Zone (ዞን)',
      type: 'zone',
      matchers: ['zone', 'ዞን'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-region',
      name: 'Region / State',
      type: 'region',
      matchers: ['region', 'state', 'province', 'kilil', 'ክልል'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-city',
      name: 'City / Town',
      type: 'city',
      matchers: ['city', 'town', 'municipality', 'ketema', 'ከተማ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-zip',
      name: 'Postal / ZIP Code',
      type: 'zipCode',
      matchers: ['zipcode', 'zip', 'postalcode', 'postcode', 'pobox', 'ፖስታሳጥን', 'ፖስታቁጥር'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-card-cvv',
      name: 'Card CVV / CVC (QA Test)',
      type: 'cardCvv',
      matchers: ['cvv', 'cvc', 'cardcode', 'securitycode'],
      enabled: true,
      language: 'en'
    },
    {
      id: 'rule-card-expiry',
      name: 'Card Expiry (MM/YY)',
      type: 'cardExpiry',
      matchers: ['cardexpiry', 'expdate', 'expirationdate', 'expirydate', 'mmyy'],
      enabled: true,
      language: 'en'
    },
    {
      id: 'rule-card-number',
      name: 'Card Number (QA Test)',
      type: 'cardNumber',
      matchers: ['cardnumber', 'ccnumber', 'creditcard', 'debitcard', 'የካርድቁጥር'],
      enabled: true,
      language: 'en'
    },
    {
      id: 'rule-tin',
      name: 'TIN / Tax ID (ግብር ከፋይ መለያ)',
      type: 'tin',
      matchers: ['tin', 'tinnumber', 'taxid', 'vatnumber', 'የግብርከፋይመለያ', 'ቲን'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-license-plate',
      name: 'License Plate (ታርጋ)',
      type: 'licensePlate',
      matchers: ['licenseplate', 'platenumber', 'vehiclenumber', 'ታርጋ', 'የሰሌዳቁጥር'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-national-id',
      name: 'National ID / FAN',
      type: 'nationalId',
      matchers: ['nationalid', 'fayda', 'fan', 'idnumber', 'ssn', 'passport', 'መታወቂያ', 'የመታወቂያቁጥር', 'ፋይዳ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-country',
      name: 'Country',
      type: 'country',
      matchers: ['country', 'nation', 'nationality', 'ሀገር', 'አገር', 'ዜግነት'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-street',
      name: 'Street / Address Line',
      type: 'streetAddress',
      matchers: ['street', 'streetaddress', 'address1', 'addressline1', 'housenumber', 'መንገድ', 'የቤትቁጥር', 'ሰፈር'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-address',
      name: 'Full Address',
      type: 'address',
      matchers: ['address', 'fulladdress', 'location', 'አድራሻ', 'መኖሪያአድራሻ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-bank',
      name: 'Bank Name (ባንክ)',
      type: 'bank',
      matchers: ['bankname', 'bank', 'ባንክ', 'የባንክስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-university',
      name: 'University / College (ዩኒቨርሲቲ)',
      type: 'university',
      matchers: ['university', 'college', 'institution', 'campus', 'ዩኒቨርሲቲ', 'ኮሌጅ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-company',
      name: 'Company / Organization',
      type: 'company',
      matchers: ['company', 'organization', 'organisation', 'employer', 'businessname', 'companyname', 'ድርጅት', 'የድርጅትስም', 'መስሪያቤት'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-job-title',
      name: 'Job Title / Position',
      type: 'jobTitle',
      matchers: ['jobtitle', 'position', 'role', 'occupation', 'designation', 'profession', 'የሥራመደብ', 'የስራመደብ', 'ሙያ', 'ኃላፊነት'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-ethiopian-date',
      name: 'Ethiopian Calendar Date (ዓ.ም)',
      type: 'ethiopianDate',
      matchers: ['ethiopiandate', 'ecdate', 'ethdate', 'ቀንወርዓም', 'በኢትዮጵያአቆጣጠር', 'ዓም'],
      enabled: true,
      language: 'am'
    },
    {
      id: 'rule-birth-date',
      name: 'Birth Date',
      type: 'birthDate',
      matchers: ['birthdate', 'dob', 'dateofbirth', 'birthday', 'የትውልድቀን', 'የልደትቀን'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-age',
      name: 'Age',
      type: 'age',
      matchers: ['age', 'yourage', 'ዕድሜ', 'እድሜ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-education',
      name: 'Education / University',
      type: 'education',
      matchers: ['university', 'college', 'school', 'degree', 'education', 'major', 'fieldofstudy', 'ዩኒቨርሲቲ', 'ትምህርት', 'ዲግሪ', 'ኮሌጅ', 'የትምህርትደረጃ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-skills',
      name: 'Skills / Expertise',
      type: 'skills',
      matchers: ['skills', 'skill', 'technologies', 'expertise', 'competency', 'ክህሎት', 'ችሎታ', 'ሙያዊክህሎት'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-experience',
      name: 'Work Experience',
      type: 'experience',
      matchers: ['experience', 'workhistory', 'background', 'ልምድ', 'የሥራልምድ', 'የስራልምድ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-motivation',
      name: 'Why / Motivation / Reason',
      type: 'motivation',
      matchers: ['why', 'motivation', 'reason', 'purpose', 'goal', 'ለምን', 'ምክንያት', 'ዓላማ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-referral',
      name: 'How Did You Hear About Us',
      type: 'referral',
      matchers: ['howdidyouhear', 'referral', 'foundus', 'እንዴትአወቁን', 'ከየትሰሙ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-subject',
      name: 'Subject / Title',
      type: 'subject',
      matchers: ['subject', 'title', 'headline', 'topic', 'reason', 'ርዕስ', 'ጉዳዩ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-generic-name',
      name: 'Generic Name',
      type: 'fullName',
      matchers: ['name', 'ስም'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-bio',
      name: 'Message / Bio / Comment',
      type: 'paragraph',
      matchers: ['message', 'comment', 'comments', 'description', 'bio', 'about', 'notes', 'summary', 'feedback', 'details', 'መልእክት', 'መልዕክት', 'አስተያየት', 'ማብራሪያ', 'ዝርዝር', 'መግለጫ'],
      enabled: true,
      language: 'auto'
    },
    {
      id: 'rule-search',
      name: 'Search Query',
      type: 'sentence',
      matchers: ['search', 'query', 'keyword', 'q', 'ፈልግ', 'መፈለጊያ'],
      enabled: true,
      language: 'auto'
    }
  ];

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.EMPTY_PROFILE_DATA = EMPTY_PROFILE_DATA;
  ns.DEFAULT_SETTINGS = DEFAULT_SETTINGS;
  ns.DEFAULT_RULES = DEFAULT_RULES;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { EMPTY_PROFILE_DATA, DEFAULT_SETTINGS, DEFAULT_RULES };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
