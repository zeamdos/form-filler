'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { DEFAULT_SETTINGS, DEFAULT_RULES } = require('../src/shared/defaults');
const storage = require('../src/shared/storage');
const transliterate = require('../src/shared/transliterate');
const localML = require('../src/shared/local-ml');
const detector = require('../src/shared/detector');
const matcher = require('../src/shared/matcher');

test('detector identifies Ethiopic script and Amharic forms even with Latin field names', () => {
  assert.equal(detector.hasEthiopic('የመጀመሪያ ስም'), true);
  assert.equal(detector.hasEthiopic('First Name'), false);

  // Field-level Amharic label
  const lang1 = detector.detectLanguage(
    { name: 'firstName', label: 'የመጀመሪያ ስም', placeholder: '' },
    {},
    'auto'
  );
  assert.equal(lang1, 'am');

  // Form-level Amharic context with Latin field name & no field label
  const lang2 = detector.detectLanguage(
    { name: 'city', label: '', placeholder: '' },
    { formText: 'የተጠቃሚ መመዝገቢያ ቅጽ የመጀመሪያ ስም የአባት ስም ከተማ ወረዳ ቀበሌ', formLang: '' },
    'auto'
  );
  assert.equal(lang2, 'am');

  // Explicit mode override
  const lang3 = detector.detectLanguage(
    { name: 'firstName', label: 'የመጀመሪያ ስም' },
    {},
    'en'
  );
  assert.equal(lang3, 'en');

  // Ethiopic label must still win even when <html lang="en"> or formLang="en"
  const lang4 = detector.detectLanguage(
    { name: 'firstName', label: 'የመጀመሪያ ስም', lang: 'en' },
    { pageLang: 'en' },
    'auto'
  );
  assert.equal(lang4, 'am');
});

test('matcher respects rule priority and matches both English and Amharic fields', () => {
  const confirmRule = matcher.matchRule({ name: 'confirm_password', label: 'Confirm Password' }, DEFAULT_RULES);
  assert.equal(confirmRule.type, 'confirmPassword');

  const amSubcityRule = matcher.matchRule({ name: 'field_12', label: 'ክፍለ ከተማ' }, DEFAULT_RULES);
  assert.equal(amSubcityRule.type, 'subcity');

  const amFirstNameRule = matcher.matchRule({ name: 'x1', placeholder: 'የመጀመሪያ ስም' }, DEFAULT_RULES);
  assert.equal(amFirstNameRule.type, 'firstName');

  const autocompleteRule = matcher.matchRule({ name: 'foo', autocomplete: 'postal-code' }, DEFAULT_RULES);
  assert.equal(autocompleteRule.type, 'zipCode');
});

test('matcher skips CAPTCHA, hidden, disabled, and readonly fields', () => {
  assert.equal(matcher.isIgnoredField({ type: 'hidden' }, DEFAULT_SETTINGS), true);
  assert.equal(matcher.isIgnoredField({ type: 'text', disabled: true }, DEFAULT_SETTINGS), true);
  assert.equal(matcher.isIgnoredField({ type: 'text', readOnly: true }, DEFAULT_SETTINGS), true);
  assert.equal(matcher.isIgnoredField({ type: 'text', name: 'g-recaptcha-response' }, DEFAULT_SETTINGS), true);
  assert.equal(matcher.isIgnoredField({ type: 'text', name: 'firstName' }, DEFAULT_SETTINGS), false);
});

test('value generation produces authentic Amharic & English values and obeys constraints', () => {
  const amName = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'firstName', label: 'የመጀመሪያ ስም' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    {}
  );
  assert.equal(detector.hasEthiopic(amName), true);

  const amPhoneLocal = matcher.generateValueForField(
    { tagName: 'input', type: 'tel', name: 'phone' },
    'am',
    { ...DEFAULT_SETTINGS, ethiopianPhoneFormat: 'local' },
    DEFAULT_RULES,
    {}
  );
  assert.match(amPhoneLocal, /^0[79]\d{8}$/);

  const amPhoneIntl = matcher.generateValueForField(
    { tagName: 'input', type: 'tel', name: 'phone' },
    'am',
    { ...DEFAULT_SETTINGS, ethiopianPhoneFormat: 'intl' },
    DEFAULT_RULES,
    {}
  );
  assert.match(amPhoneIntl, /^\+251[79]\d{8}$/);

  const amEmail = matcher.generateValueForField(
    { tagName: 'input', type: 'email', name: 'email' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    {}
  );
  assert.match(amEmail, /^[a-z]+\.[a-z]+\d+@example\.com$/);

  // Password + Confirm Password share state within the same fill pass
  const ctx = {};
  const pwd = matcher.generateValueForField(
    { tagName: 'input', type: 'password', name: 'password' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  const confirmPwd = matcher.generateValueForField(
    { tagName: 'input', type: 'password', name: 'confirmPassword' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  assert.equal(pwd, confirmPwd);
  assert.ok(pwd.length >= 12);

  // maxLength constraint
  const shortText = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'bio', maxLength: 10 },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    {}
  );
  assert.ok(shortText.length <= 10);

  // Number min/max/step constraint
  const num = Number(
    matcher.generateValueForField(
      { tagName: 'input', type: 'number', min: '10', max: '20', step: '5' },
      'en',
      DEFAULT_SETTINGS,
      DEFAULT_RULES,
      {}
    )
  );
  assert.ok([10, 15, 20].includes(num));
});

test('fill context keeps persona, confirmEmail, ethiopianDate, pattern, and ignoredDomains consistent', () => {
  const ctx = matcher.createFillContext(DEFAULT_SETTINGS);

  const fn = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'firstName' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  const ln = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'lastName' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  const full = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'fullName' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  assert.equal(full, `${fn} ${ln}`);

  const email = matcher.generateValueForField(
    { tagName: 'input', type: 'email', name: 'email' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  const confirmEmail = matcher.generateValueForField(
    { tagName: 'input', type: 'email', name: 'confirmEmail' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  assert.equal(email, confirmEmail);

  const ethDate = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'ecDate', label: 'ቀን/ወር/ዓ.ም' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  assert.match(ethDate, /^\d{2}\/\d{2}\/\d{4}$/);

  const patVal = matcher.generateValueForField(
    { tagName: 'input', type: 'text', name: 'customCode', pattern: '[A-Z]{3}-\\d{4}' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    ctx
  );
  assert.match(patVal, /^[A-Z]{3}-\d{4}$/);

  assert.equal(matcher.isDomainIgnored('mail.google.com', ['mail.google.com', '*.bank.et']), true);
  assert.equal(matcher.isDomainIgnored('portal.bank.et', ['mail.google.com', '*.bank.et']), true);
  assert.equal(matcher.isDomainIgnored('example.com', ['mail.google.com', '*.bank.et']), false);
});

test('weighted detector handles mixed Google-Forms-style questions and boilerplate', () => {
  const mixedFormScope = {
    formLang: 'en',
    formText: 'Registration Form Required Your answer First Name Email Address Phone Number',
    pageLang: 'en'
  };

  // Amharic question inside an English-headed form with "* Required" boilerplate
  const amQuestionLang = detector.detectLanguage(
    { label: '*', nearbyText: 'የመጀመሪያ ስም * Required', placeholder: 'Your answer' },
    mixedFormScope,
    'auto'
  );
  assert.equal(amQuestionLang, 'am');

  // English question inside the same form
  const enQuestionLang = detector.detectLanguage(
    { label: 'University or College *', nearbyText: 'University or College * Required', placeholder: 'Your answer' },
    mixedFormScope,
    'auto'
  );
  assert.equal(enQuestionLang, 'en');
});

test('question-intent rules and custom user profile work in both English and Amharic', () => {
  const amSkills = matcher.generateValueForField(
    { tagName: 'textarea', type: 'textarea', label: 'ክህሎትዎ ምንድን ነው?' },
    'am',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    {}
  );
  assert.equal(detector.hasEthiopic(amSkills), true);

  const enMotivation = matcher.generateValueForField(
    { tagName: 'textarea', type: 'textarea', label: 'Why do you want to join?' },
    'en',
    DEFAULT_SETTINGS,
    DEFAULT_RULES,
    {}
  );
  assert.ok(enMotivation.length > 20);

  const profileSettings = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    customProfile: {
      ...DEFAULT_SETTINGS.customProfile,
      firstName: 'Nardos',
      lastName: 'Regassa',
      email: 'nardos@example.com'
    }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'firstName' }, 'en', profileSettings, DEFAULT_RULES, {}),
    'Nardos'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'fullName' }, 'en', profileSettings, DEFAULT_RULES, {}),
    'Nardos Regassa'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'email', name: 'email' }, 'en', profileSettings, DEFAULT_RULES, {}),
    'nardos@example.com'
  );
});

test('extended custom profile fields, text email, address, url, and birthDate work and can be updated', () => {
  assert.equal(DEFAULT_SETTINGS.profileOnboarded, false);

  const settings = {
    ...DEFAULT_SETTINGS,
    profileOnboarded: true,
    useCustomProfile: true,
    customProfile: {
      ...DEFAULT_SETTINGS.customProfile,
      firstName: 'Abebe',
      middleName: 'Kebede',
      lastName: 'Tadesse',
      email: 'abebe@example.et',
      phone: '0911223344',
      birthDate: '1995-05-15',
      country: 'Ethiopia',
      region: 'Addis Ababa',
      city: 'Addis Ababa',
      streetAddress: 'Bole Medhanialem',
      zipCode: '1000',
      username: 'abebe_k',
      url: 'https://abebe.example.et',
      nationalId: 'FAN-998877'
    }
  };

  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'fullName' }, 'en', settings, DEFAULT_RULES, {}),
    'Abebe Kebede Tadesse'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'email' }, 'en', settings, DEFAULT_RULES, {}),
    'abebe@example.et'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'confirmEmail' }, 'en', settings, DEFAULT_RULES, {}),
    'abebe@example.et'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'url', name: 'website' }, 'en', settings, DEFAULT_RULES, {}),
    'https://abebe.example.et'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'date', name: 'dob', label: 'Birth Date' }, 'en', settings, DEFAULT_RULES, {}),
    '1995-05-15'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'nationalId' }, 'en', settings, DEFAULT_RULES, {}),
    'FAN-998877'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'address' }, 'en', settings, DEFAULT_RULES, {}),
    'Bole Medhanialem, Addis Ababa, Ethiopia'
  );

  // Simulate editing the profile anytime
  const edited = {
    ...settings,
    customProfile: {
      ...settings.customProfile,
      firstName: 'Hanna',
      middleName: '',
      lastName: 'Bekele',
      city: 'Hawassa'
    }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'fullName' }, 'en', edited, DEFAULT_RULES, {}),
    'Hanna Bekele'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'city' }, 'en', edited, DEFAULT_RULES, {}),
    'Hawassa'
  );
});

test('localML detects English, Ethiopic Amharic, and Romanized Amharic offline', () => {
  const enRes = localML.classify('First Name and Email Address');
  assert.equal(enRes.lang, 'en');
  assert.ok(enRes.confidence > 0.7);

  const amRes = localML.classify('የመጀመሪያ ስም እና ክፍለ ከተማ');
  assert.equal(amRes.lang, 'am');
  assert.ok(amRes.confidence > 0.8);

  const romAmRes = localML.classify('Ye mejemeria sim ena kifle ketema');
  assert.equal(romAmRes.lang, 'am');
  assert.ok(romAmRes.confidence > 0.75);

  const detRom = detector.detectLanguageWithConfidence(
    { label: 'Kifle Ketema / Wereda', placeholder: 'Yeabat sim' },
    {},
    'auto'
  );
  assert.equal(detRom.lang, 'am');

  const sparse = detector.detectLanguageWithConfidence({ label: 'X1', name: 'q1' }, {}, 'auto');
  assert.equal(sparse.needsAI, true);
});

test('privacy gate blocks Cloud AI on banks, gov, password, and card fields, and aiHint fills unknown fields', () => {
  assert.equal(
    matcher.isSensitiveContext('portal.cbe.com.et', [{ type: 'text', name: 'user' }], DEFAULT_SETTINGS).isSensitive,
    true
  );
  assert.equal(
    matcher.isSensitiveContext('my.bank.com', [{ type: 'text', name: 'user' }], DEFAULT_SETTINGS).isSensitive,
    true
  );
  assert.equal(
    matcher.isSensitiveContext('example.com', [{ type: 'password', name: 'pwd' }], DEFAULT_SETTINGS).isSensitive,
    true
  );
  assert.equal(
    matcher.isSensitiveContext('example.com', [{ type: 'text', name: 'cvv', label: 'CVV' }], DEFAULT_SETTINGS).isSensitive,
    true
  );
  assert.equal(
    matcher.isSensitiveContext('forms.example.com', [{ type: 'text', name: 'q1', label: 'Favorite hobby?' }], DEFAULT_SETTINGS).isSensitive,
    false
  );

  // AI inferred fieldType uses customProfile when available
  const profSettings = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    customProfile: { ...DEFAULT_SETTINGS.customProfile, city: 'Addis Ababa' }
  };
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', name: 'weird_q_1', label: 'Where do you currently reside?' },
      'en',
      profSettings,
      DEFAULT_RULES,
      {},
      { lang: 'en', fieldType: 'city', suggestedAnswer: '' }
    ),
    'Addis Ababa'
  );

  // AI suggestedAnswer handles weird/open-ended questions
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'textarea', type: 'textarea', name: 'weird_q_2', label: 'If you were a tree, what tree?' },
      'en',
      DEFAULT_SETTINGS,
      DEFAULT_RULES,
      {},
      { lang: 'en', fieldType: 'unknown', suggestedAnswer: 'An oak tree for its resilience.' }
    ),
    'An oak tree for its resilience.'
  );
});

test('extractQuickChoices and savedAnswers handle unknown questions and remember answers', () => {
  assert.deepEqual(matcher.extractQuickChoices('Are you a student or employed?', 'en'), ['Student', 'Employed']);
  assert.deepEqual(matcher.extractQuickChoices('Are you available for full-time work?', 'en'), ['Yes', 'No']);
  assert.deepEqual(matcher.extractQuickChoices('ተማሪ ነዎት ወይስ ሠራተኛ?', 'am'), ['ተማሪ ነዎት', 'ሠራተኛ']);

  const qKey = matcher.getQuestionKey({ label: 'Are you a student or employed?' });
  const settingsWithSaved = {
    ...DEFAULT_SETTINGS,
    savedAnswers: {
      [qKey]: 'Student'
    }
  };
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', label: 'Are you a student or employed?' },
      'en',
      settingsWithSaved,
      DEFAULT_RULES,
      {}
    ),
    'Student'
  );
});

test('bidirectional English <-> Amharic conversion and noGuessUnknown work accurately', () => {
  assert.equal(transliterate.toAmharic('Addis Ababa'), 'አዲስ አበባ');
  assert.equal(transliterate.toAmharic('Ethiopia'), 'ኢትዮጵያ');
  assert.equal(transliterate.toAmharic('Abebe'), 'አበበ');
  assert.equal(transliterate.toEnglish('ኢትዮጵያ'), 'Ethiopia');
  assert.equal(transliterate.toEnglish('አበበ'), 'Abebe');

  // English profile auto-converts to Amharic on Amharic fields
  const enProfSettings = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    customProfile: {
      ...DEFAULT_SETTINGS.customProfile,
      firstName: 'Abebe',
      city: 'Addis Ababa',
      email: 'abebe@example.et'
    }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'የመጀመሪያ ስም' }, 'am', enProfSettings, DEFAULT_RULES, {}),
    'አበበ'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'ከተማ' }, 'am', enProfSettings, DEFAULT_RULES, {}),
    'አዲስ አበባ'
  );
  // Email stays Latin even on Amharic form
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'email', label: 'ኢሜይል' }, 'am', enProfSettings, DEFAULT_RULES, {}),
    'abebe@example.et'
  );

  // Amharic profile auto-converts to English on English fields
  const amProfSettings = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    customProfile: {
      ...DEFAULT_SETTINGS.customProfile,
      firstName: 'አበበ',
      city: 'አዲስ አበባ'
    }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'firstName' }, 'en', amProfSettings, DEFAULT_RULES, {}),
    'Abebe'
  );
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'city' }, 'en', amProfSettings, DEFAULT_RULES, {}),
    'Addis Ababa'
  );

  // Unknown field with noGuessUnknown returns null instead of guessing
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', name: 'mystery_q', label: 'What is your favorite color?' },
      'en',
      { ...DEFAULT_SETTINGS, noGuessUnknown: true },
      DEFAULT_RULES,
      {}
    ),
    null
  );

  // Missing age / education / company in personal profile mode returns null (prompts user) instead of guessing 40 or "graduated"
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'number', name: 'age', label: 'Age' },
      'en',
      { ...enProfSettings, noGuessUnknown: true },
      DEFAULT_RULES,
      {}
    ),
    null
  );
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'textarea', type: 'textarea', name: 'education', label: 'Education / University' },
      'en',
      { ...enProfSettings, noGuessUnknown: true },
      DEFAULT_RULES,
      {}
    ),
    null
  );

  // Once saved in savedAnswers, age & education return the exact saved answer even though rule-age/rule-education match
  const savedEduAgeSettings = {
    ...enProfSettings,
    noGuessUnknown: true,
    savedAnswers: {
      [matcher.getQuestionKey({ label: 'Age' })]: '21',
      [matcher.getQuestionKey({ label: 'Education / University' })]: 'Currently a Computer Science student'
    }
  };
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'number', name: 'age', label: 'Age' },
      'en',
      savedEduAgeSettings,
      DEFAULT_RULES,
      {}
    ),
    '21'
  );
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'textarea', type: 'textarea', name: 'education', label: 'Education / University' },
      'en',
      savedEduAgeSettings,
      DEFAULT_RULES,
      {}
    ),
    'Currently a Computer Science student'
  );
});

test('multi-profile defaults and storage switching sync customProfile seamlessly', async () => {
  assert.ok(Array.isArray(DEFAULT_SETTINGS.profiles));
  assert.equal(DEFAULT_SETTINGS.profiles.length, 2);
  assert.equal(DEFAULT_SETTINGS.activeProfileId, 'personal');

  // Mock chrome.storage in globalThis to test migration and profile switching
  const store = { local: {}, sync: {} };
  const makeArea = (bucket) => ({
    get: (keys, cb) => {
      const out = {};
      for (const k of Array.isArray(keys) ? keys : [keys]) {
        if (bucket[k] !== undefined) out[k] = bucket[k];
      }
      cb(out);
    },
    set: (obj, cb) => {
      Object.assign(bucket, obj);
      cb();
    }
  });
  globalThis.chrome = { storage: { local: makeArea(store.local), sync: makeArea(store.sync) } };

  try {
    // Seed legacy single customProfile without profiles array
    store.sync[storage.STORAGE_KEYS.SETTINGS] = {
      useCustomProfile: true,
      customProfile: { firstName: 'Nardos', email: 'nardos@personal.et' }
    };
    const loaded = await storage.loadConfig();
    assert.equal(loaded.settings.profiles.length, 2);
    assert.equal(loaded.settings.customProfile.firstName, 'Nardos');

    // Add a Work email and switch to Work profile
    const updatedProfiles = loaded.settings.profiles.map((p) =>
      p.id === 'work' ? { ...p, data: { ...p.data, firstName: 'Nardos', email: 'nardos@company.et' } } : p
    );
    const afterSwitch = await storage.saveSettings({
      profiles: updatedProfiles,
      activeProfileId: 'work',
      useCustomProfile: true
    });
    assert.equal(afterSwitch.activeProfileId, 'work');
    assert.equal(afterSwitch.customProfile.email, 'nardos@company.et');
  } finally {
    delete globalThis.chrome;
  }
});

test('semantic question matching reuses saved answers across different phrasings and languages', () => {
  const qKeyEdu = matcher.getQuestionKey({ label: 'What is your current education level?' });
  const qKeyWork = matcher.getQuestionKey({ label: 'Are you a student or employed?' });
  const settings = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    noGuessUnknown: true,
    savedAnswers: {
      [qKeyEdu]: 'BSc Computer Science Student',
      [qKeyWork]: 'Student'
    },
    savedQuestionMeta: {
      [qKeyEdu]: 'What is your current education level?',
      [qKeyWork]: 'Are you a student or employed?'
    }
  };

  // Rephrased English education question
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', label: 'Highest level of education?' },
      'en',
      settings,
      DEFAULT_RULES,
      {}
    ),
    'BSc Computer Science Student'
  );

  // Cross-language Amharic phrasing for student/employed status auto-converts answer to Amharic
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', label: 'ተማሪ ነዎት ወይስ ሠራተኛ?' },
      'am',
      settings,
      DEFAULT_RULES,
      {}
    ),
    'ተማሪ'
  );

  // Unrelated question still returns null (prompts user instead of false-positive match)
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'input', type: 'text', label: 'What is your favorite Ethiopian dish?' },
      'en',
      settings,
      DEFAULT_RULES,
      {}
    ),
    null
  );

  // Different-intent question ("Why do you want to join our university?") must NOT collide with education level
  assert.equal(
    matcher.generateValueForField(
      { tagName: 'textarea', type: 'textarea', label: 'Why do you want to join our university?' },
      'en',
      settings,
      DEFAULT_RULES,
      {}
    ),
    null
  );

  // "Company Name" / "የድርጅት ስም" must match rule-company, NOT rule-generic-name (fullName)
  assert.equal(
    matcher.matchRule({ name: 'company_name', label: 'Company Name' }, DEFAULT_RULES).type,
    'company'
  );
  assert.equal(
    matcher.matchRule({ name: 'org', label: 'የድርጅት ስም' }, DEFAULT_RULES).type,
    'company'
  );

  // Short matchers like "age" or "city" must NOT false-match inside "Preferred Language", "Message", or "Ethnicity"
  assert.equal(
    matcher.matchRule({ name: 'preferred_language', label: 'Preferred Language' }, DEFAULT_RULES),
    null
  );
  assert.equal(
    matcher.matchRule({ name: 'ethnicity', label: 'Ethnicity' }, DEFAULT_RULES),
    null
  );
  // While whole-word "Your Age" or "age" still matches rule-age
  assert.equal(
    matcher.matchRule({ name: 'user_age', label: 'Your Age' }, DEFAULT_RULES).type,
    'age'
  );
});

test('smart radio, checkbox, and custom dropdown option matching supports EN/AM and multi-select', () => {
  const options = [
    { label: 'Ethiopia', value: 'ET' },
    { label: 'Kenya', value: 'KE' },
    { label: 'United States', value: 'US' }
  ];
  assert.equal(matcher.matchOption(options, (o) => o.label, ['Ethiopia']).value, 'ET');
  assert.equal(matcher.matchOption(options, (o) => o.label, ['ኢትዮጵያ']).value, 'ET');
  assert.equal(matcher.matchOption(options, (o) => o.label, ['US']).value, 'US');

  const langCheckboxes = [
    { label: 'English', value: 'en' },
    { label: 'Amharic', value: 'am' },
    { label: 'Afan Oromo', value: 'om' }
  ];
  const multi = matcher.matchMultipleOptions(langCheckboxes, (c) => c.label, 'English, Amharic');
  assert.deepEqual(multi.map((c) => c.value), ['en', 'am']);

  assert.equal(matcher.isConsentCheckboxText('I agree to the Terms and Conditions'), true);
  assert.equal(matcher.isConsentCheckboxText('በውሎች እና ሁኔታዎች እስማማለሁ'), true);
  assert.equal(matcher.isConsentCheckboxText('Subscribe to weekly marketing emails'), false);

  // Country ISO aliases
  const isoCountries = [
    { label: 'ET', value: 'ET' },
    { label: 'US', value: 'US' }
  ];
  assert.equal(matcher.matchOption(isoCountries, (o) => o.label, ['Ethiopia']).value, 'ET');
});

test('textarea guard, phone/date/number normalization prevent subtle field corruption', () => {
  // Multi-line textarea asking "Please state your reason for applying" must NOT match rule-region ("state")
  assert.equal(
    matcher.matchRule(
      { tagName: 'textarea', type: 'textarea', label: 'Please state your reason for applying' },
      DEFAULT_RULES
    ).type,
    'motivation'
  );

  // Phone normalization respects maxLength=10 and +251 placeholder
  const intlProf = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    customProfile: { ...DEFAULT_SETTINGS.customProfile, phone: '+251911223344', birthDate: '15/05/1998' }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'tel', name: 'phone', maxLength: 10 }, 'en', intlProf, DEFAULT_RULES, {}),
    '0911223344'
  );
  // Date normalization converts DD/MM/YYYY -> YYYY-MM-DD for <input type="date">
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'date', name: 'birthDate' }, 'en', intlProf, DEFAULT_RULES, {}),
    '1998-05-15'
  );

  // Number field extracts numeric value from savedAnswer like "21 years"
  const numSaved = {
    ...DEFAULT_SETTINGS,
    useCustomProfile: true,
    noGuessUnknown: true,
    savedAnswers: { [matcher.getQuestionKey({ label: 'Age' })]: '21 years' }
  };
  assert.equal(
    matcher.generateValueForField({ tagName: 'input', type: 'number', label: 'Age' }, 'en', numSaved, DEFAULT_RULES, {}),
    '21'
  );

  // Missing email/tel/url in personal mode with noGuessUnknown returns null instead of fake data
  const partialProf = { ...DEFAULT_SETTINGS, useCustomProfile: true, noGuessUnknown: true };
  assert.equal(matcher.generateValueForField({ tagName: 'input', type: 'email', name: 'email' }, 'en', partialProf, DEFAULT_RULES, {}), null);
  assert.equal(matcher.generateValueForField({ tagName: 'input', type: 'tel', name: 'phone' }, 'en', partialProf, DEFAULT_RULES, {}), null);
  assert.equal(matcher.generateValueForField({ tagName: 'input', type: 'url', name: 'website' }, 'en', partialProf, DEFAULT_RULES, {}), null);

  // Sub-field placeholder ("First Name", "Last Name") overrides container label ("Full Name")
  assert.equal(
    matcher.matchRule({ tagName: 'input', type: 'text', label: 'Full Name', placeholder: 'First Name' }, DEFAULT_RULES).type,
    'firstName'
  );
  assert.equal(
    matcher.matchRule({ tagName: 'input', type: 'text', label: 'Full Name', placeholder: 'Last Name' }, DEFAULT_RULES).type,
    'lastName'
  );
});

test('Ethiopian TIN, bank, university, zone, and license plate generators work in EN and AM', () => {
  const amTin = matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'የግብር ከፋይ መለያ (TIN)' }, 'am', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.match(amTin, /^\d{10}$/);

  const amPlate = matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'የሰሌዳ ቁጥር' }, 'am', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.ok(detector.hasEthiopic(amPlate));

  const amBank = matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'የባንክ ስም' }, 'am', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.ok(detector.hasEthiopic(amBank));

  const amUni = matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'ዩኒቨርሲቲ' }, 'am', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.ok(detector.hasEthiopic(amUni));

  const enBank = matcher.generateValueForField({ tagName: 'input', type: 'text', label: 'Bank Name' }, 'en', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.ok(enBank.length > 3 && !detector.hasEthiopic(enBank));
});

test('QA test credit card is Luhn-valid and CVV/expiry match expected formats', () => {
  const card = matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'cardNumber' }, 'en', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.match(card, /^4111\d{12}$/);
  let sum = 0;
  for (let i = 0; i < card.length; i++) {
    let d = Number(card[card.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  assert.equal(sum % 10, 0);

  const cvv = matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'cvv' }, 'en', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.match(cvv, /^\d{3}$/);

  const exp = matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'cardExpiry' }, 'en', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.match(exp, /^(0[1-9]|1[0-2])\/\d{2}$/);
});

test('detector strips Amharic/English boilerplate and identifies Amharic interrogatives', () => {
  const cleaned = detector.stripBoilerplate('ስም * Required (ምረጥ)');
  assert.equal(cleaned.includes('Required'), false);
  assert.equal(cleaned.includes('ምረጥ'), false);
  assert.equal(detector.hasAmharicQuestion('ክህሎትዎ ምን ይመስላል?'), true);
  assert.equal(detector.hasAmharicQuestion('First Name'), false);
});

test('transliteration dictionary maps expanded Ethiopian cities, roles, and social handles', () => {
  const transliterate = require('../src/shared/transliterate');
  assert.equal(transliterate.toAmharic('Arba Minch'), 'አርባ ምንጭ');
  assert.equal(transliterate.toAmharic('Engineer'), 'መሐንዲስ');
  assert.equal(transliterate.toEnglish('አሶሳ'), 'Asosa');

  const tg = matcher.generateValueForField({ tagName: 'input', type: 'text', name: 'telegram' }, 'am', DEFAULT_SETTINGS, DEFAULT_RULES, {});
  assert.match(tg, /^@[a-z0-9_]+$/i);
});
