(function (root) {
  'use strict';

  const ns = (root.FFEngine = root.FFEngine || {});

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports && (!ns.dataEn || !ns.dataAm || !ns.DEFAULT_RULES)) {
      return {
        defaults: require('./defaults'),
        dataEn: require('./data-en'),
        dataAm: require('./data-am')
      };
    }
    return {
      defaults: { DEFAULT_SETTINGS: ns.DEFAULT_SETTINGS, DEFAULT_RULES: ns.DEFAULT_RULES },
      dataEn: ns.dataEn,
      dataAm: ns.dataAm
    };
  }

  /**
   * Normalizes attribute strings for Fake Filler-style partial matching:
   * lowercases and strips spaces, underscores, hyphens, brackets, dots, colons.
   */
  function normalizeToken(str) {
    if (!str || typeof str !== 'string') return '';
    return str
      .toLowerCase()
      .replace(/[\s_\-.\[\]()/:,;*?!'"`]+/g, '')
      .trim();
  }

  function isIgnoredField(fieldMeta, settings) {
    const type = (fieldMeta.type || 'text').toLowerCase();
    const skipTypes = new Set(['hidden', 'submit', 'reset', 'button', 'image', 'file']);
    if (skipTypes.has(type)) return true;
    if (fieldMeta.disabled || fieldMeta.readOnly) return true;

    const patternStr = settings?.ignoreFieldsRegex;
    if (patternStr) {
      try {
        const re = new RegExp(patternStr, 'i');
        const haystack = [
          fieldMeta.name,
          fieldMeta.id,
          fieldMeta.className,
          fieldMeta.placeholder,
          fieldMeta.ariaLabel,
          fieldMeta.label
        ]
          .filter(Boolean)
          .join(' ');
        if (re.test(haystack)) return true;
      } catch (_) {
        // Ignore malformed user regex
      }
    }
    return false;
  }

  const AUTOCOMPLETE_MAP = {
    'email': 'email',
    'username': 'username',
    'new-password': 'password',
    'current-password': 'password',
    'given-name': 'firstName',
    'additional-name': 'middleName',
    'family-name': 'lastName',
    'name': 'fullName',
    'tel': 'phone',
    'tel-national': 'phone',
    'street-address': 'streetAddress',
    'address-line1': 'streetAddress',
    'address-level2': 'city',
    'address-level1': 'region',
    'country-name': 'country',
    'postal-code': 'zipCode',
    'organization': 'company',
    'organization-title': 'jobTitle',
    'bday': 'birthDate',
    'url': 'url'
  };

  function matchRule(fieldMeta, rules) {
    const autocomplete = (fieldMeta.autocomplete || '').trim().toLowerCase();
    if (autocomplete && AUTOCOMPLETE_MAP[autocomplete]) {
      return { type: AUTOCOMPLETE_MAP[autocomplete], language: 'auto', source: 'autocomplete' };
    }

    const rawCandidates = [
      fieldMeta.label,
      fieldMeta.placeholder,
      fieldMeta.ariaLabel,
      fieldMeta.nearbyText,
      fieldMeta.name,
      fieldMeta.id,
      fieldMeta.title,
      fieldMeta.className
    ].filter(Boolean);

    const normalizedCandidates = rawCandidates.map(normalizeToken).filter(Boolean);

    for (const rule of rules || []) {
      if (!rule || rule.enabled === false) continue;
      const matchers = Array.isArray(rule.matchers) ? rule.matchers : [];

      for (const m of matchers) {
        if (!m) continue;
        // Regex matcher: /pattern/flags
        if (m.startsWith('/') && m.lastIndexOf('/') > 0) {
          const lastSlash = m.lastIndexOf('/');
          const body = m.slice(1, lastSlash);
          const flags = m.slice(lastSlash + 1) || 'i';
          try {
            const re = new RegExp(body, flags);
            if (rawCandidates.some((c) => re.test(c))) {
              return rule;
            }
          } catch (_) {
            // Skip invalid regex
          }
          continue;
        }

        const normMatcher = normalizeToken(m);
        if (!normMatcher) continue;

        // Avoid overly aggressive single-char match unless exact token match
        if (normMatcher.length <= 2) {
          if (normalizedCandidates.some((c) => c === normMatcher)) {
            return rule;
          }
        } else if (normalizedCandidates.some((c) => c.includes(normMatcher))) {
          return rule;
        }
      }
    }

    return null;
  }

  function generatePassword(length = 12) {
    const len = Math.max(8, Math.min(32, Number(length) || 12));
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const special = '!@#$%&*';
    const all = upper + lower + digits + special;

    const chars = [
      upper[Math.floor(Math.random() * upper.length)],
      lower[Math.floor(Math.random() * lower.length)],
      digits[Math.floor(Math.random() * digits.length)],
      special[Math.floor(Math.random() * special.length)]
    ];
    while (chars.length < len) {
      chars.push(all[Math.floor(Math.random() * all.length)]);
    }
    // Fisher-Yates shuffle
    for (let i = chars.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join('');
  }

  function generateDateInRange(minStr, maxStr, isBirthDate = false) {
    const defaultMin = isBirthDate ? new Date(1975, 0, 1).getTime() : new Date(2022, 0, 1).getTime();
    const defaultMax = isBirthDate ? new Date(2004, 11, 31).getTime() : new Date(2027, 11, 31).getTime();

    const minTs = minStr ? Date.parse(minStr) || defaultMin : defaultMin;
    const maxTs = maxStr ? Date.parse(maxStr) || defaultMax : defaultMax;
    const lo = Math.min(minTs, maxTs);
    const hi = Math.max(minTs, maxTs);
    const d = new Date(lo + Math.random() * (hi - lo));

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function generateNumberInRange(minVal, maxVal, stepVal) {
    const hasMin = minVal !== '' && minVal !== null && minVal !== undefined && !Number.isNaN(Number(minVal));
    const hasMax = maxVal !== '' && maxVal !== null && maxVal !== undefined && !Number.isNaN(Number(maxVal));
    const min = hasMin ? Number(minVal) : 1;
    const max = hasMax ? Number(maxVal) : Math.max(min + 99, 100);
    const step = stepVal && !Number.isNaN(Number(stepVal)) && Number(stepVal) > 0 ? Number(stepVal) : 1;

    const stepsCount = Math.max(1, Math.floor((max - min) / step));
    const chosenStep = Math.floor(Math.random() * (stepsCount + 1));
    const value = min + chosenStep * step;

    // Avoid floating point precision artifacts
    const decimals = (String(step).split('.')[1] || '').length;
    return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  }

  /**
   * Generates a simple string from common regex patterns (digits, letters, ranges).
   */
  function generateFromSimpleRegex(pattern) {
    if (!pattern) return 'TEST-1234';
    return pattern
      .replace(/^\^|\$$/g, '')
      .replace(/\\d\{(\d+)\}/g, (_, n) => Array.from({ length: Number(n) }, () => Math.floor(Math.random() * 10)).join(''))
      .replace(/\\d/g, () => String(Math.floor(Math.random() * 10)))
      .replace(/\[A-Z\]\{(\d+)\}/g, (_, n) => Array.from({ length: Number(n) }, () => String.fromCharCode(65 + Math.floor(Math.random() * 26))).join(''))
      .replace(/\[a-z\]\{(\d+)\}/g, (_, n) => Array.from({ length: Number(n) }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join(''))
      .replace(/\[0-9\]\{(\d+)\}/g, (_, n) => Array.from({ length: Number(n) }, () => Math.floor(Math.random() * 10)).join(''));
  }

  function applyLengthConstraints(val, fieldMeta) {
    if (typeof val !== 'string') return val;
    let out = val;
    const maxLen = Number(fieldMeta.maxLength);
    if (Number.isFinite(maxLen) && maxLen > 0 && out.length > maxLen) {
      out = out.slice(0, maxLen).trim();
    }
    const minLen = Number(fieldMeta.minLength);
    if (Number.isFinite(minLen) && minLen > 0 && out.length < minLen) {
      while (out.length < minLen) {
        out += ' ' + val;
      }
      if (Number.isFinite(maxLen) && maxLen > 0) {
        out = out.slice(0, maxLen);
      }
    }
    return out;
  }

  function isDomainIgnored(hostname, ignoredDomains) {
    if (!hostname || !Array.isArray(ignoredDomains) || ignoredDomains.length === 0) return false;
    const host = hostname.toLowerCase().trim();
    return ignoredDomains.some((raw) => {
      const entry = String(raw || '').toLowerCase().trim();
      if (!entry) return false;
      if (entry.startsWith('*.')) {
        const suffix = entry.slice(2);
        return host === suffix || host.endsWith('.' + suffix);
      }
      return host === entry;
    });
  }

  function createFillContext(settings = {}) {
    const { dataEn, dataAm } = getDeps();
    return {
      lastPassword: '',
      lastEmail: '',
      personas: {
        en: dataEn.createPersona(settings),
        am: dataAm.createPersona(settings)
      }
    };
  }

  function computeAgeFromBirthDate(birthDateStr) {
    const match = String(birthDateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const now = new Date();
    let age = now.getFullYear() - year;
    if (now.getMonth() < month || (now.getMonth() === month && now.getDate() < day)) {
      age -= 1;
    }
    return age > 0 && age < 130 ? String(age) : null;
  }

  function getCustomProfileValue(type, settings) {
    if (!settings?.useCustomProfile || !settings?.customProfile) return null;
    const prof = settings.customProfile;
    if (type === 'fullName') {
      const joined = [prof.firstName, prof.middleName, prof.lastName].filter(Boolean).join(' ').trim();
      return joined || null;
    }
    if (type === 'confirmEmail' && prof.email) return prof.email.trim();
    if (type === 'paragraph' && prof.bio) return prof.bio.trim();
    if (type === 'address') {
      if (typeof prof.address === 'string' && prof.address.trim()) return prof.address.trim();
      const parts = [prof.streetAddress, prof.city, prof.region, prof.country]
        .map((s) => (typeof s === 'string' ? s.trim() : ''))
        .filter(Boolean);
      const uniqueParts = [...new Set(parts)];
      return uniqueParts.length ? uniqueParts.join(', ') : null;
    }
    if (type === 'age') {
      if (typeof prof.age === 'string' && prof.age.trim()) return prof.age.trim();
      return computeAgeFromBirthDate(prof.birthDate);
    }
    const val = prof[type];
    return typeof val === 'string' && val.trim() ? val.trim() : null;
  }

  function generateValueForField(fieldMeta, detectedLang, settings = {}, rules = [], contextState = {}) {
    const { dataEn, dataAm, defaults } = getDeps();
    const activeRules = rules && rules.length ? rules : defaults.DEFAULT_RULES;
    const inputType = (fieldMeta.type || 'text').toLowerCase();
    const tagName = (fieldMeta.tagName || 'input').toLowerCase();
    const persona = contextState?.personas?.[detectedLang] || null;

    // 1. Native HTML5 non-text types take precedence (Fake Filler behavior)
    switch (inputType) {
      case 'email': {
        const matchedRule = matchRule(fieldMeta, activeRules);
        if (matchedRule?.type === 'confirmEmail' && contextState.lastEmail) {
          return contextState.lastEmail;
        }
        const profileEmail = getCustomProfileValue('email', settings);
        const email = profileEmail || (detectedLang === 'am' ? dataAm : dataEn).generate('email', settings, persona);
        contextState.lastEmail = email;
        return email;
      }
      case 'url':
        return getCustomProfileValue('url', settings) || (detectedLang === 'am' ? dataAm : dataEn).generate('url', settings, persona);
      case 'tel':
        return getCustomProfileValue('phone', settings) || (detectedLang === 'am' ? dataAm : dataEn).generate('phone', settings, persona);
      case 'password': {
        const matchedRule = matchRule(fieldMeta, activeRules);
        if (matchedRule?.type === 'confirmPassword' && contextState.lastPassword) {
          return contextState.lastPassword;
        }
        const pwd = settings.defaultPassword || generatePassword(settings.passwordLength);
        contextState.lastPassword = pwd;
        return pwd;
      }
      case 'number':
      case 'range':
        return generateNumberInRange(fieldMeta.min, fieldMeta.max, fieldMeta.step);
      case 'date': {
        const matched = matchRule(fieldMeta, activeRules);
        if (matched?.type === 'birthDate') {
          const profileBirthDate = getCustomProfileValue('birthDate', settings);
          if (profileBirthDate) return profileBirthDate;
        }
        return generateDateInRange(fieldMeta.min, fieldMeta.max, matched?.type === 'birthDate');
      }
      case 'datetime-local':
        return `${generateDateInRange(fieldMeta.min, fieldMeta.max)}T10:30`;
      case 'time':
        return `${String(Math.floor(Math.random() * 14) + 8).padStart(2, '0')}:${Math.random() > 0.5 ? '00' : '30'}`;
      case 'month':
        return `2025-${String(Math.floor(Math.random() * 12) + 1).padStart(2, '0')}`;
      case 'week':
        return `2025-W${String(Math.floor(Math.random() * 48) + 1).padStart(2, '0')}`;
      case 'color': {
        const palette = ['#2563EB', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#0EA5E9'];
        return palette[Math.floor(Math.random() * palette.length)];
      }
    }

    // 2. Match custom/default rules for text, search, textarea, contenteditable
    const rule = matchRule(fieldMeta, activeRules);
    const effectiveLang = rule?.language && rule.language !== 'auto' ? rule.language : detectedLang;
    const provider = effectiveLang === 'am' ? dataAm : dataEn;
    const activePersona = contextState?.personas?.[effectiveLang] || persona;

    let value = '';
    if (rule) {
      if (rule.type === 'customText') {
        value = rule.customValue || provider.generate('sentence', settings, activePersona);
      } else if (rule.type === 'regex') {
        value = generateFromSimpleRegex(rule.regexPattern);
      } else if (rule.type === 'confirmEmail') {
        value = contextState.lastEmail || getCustomProfileValue('confirmEmail', settings) || provider.generate('email', settings, activePersona);
      } else if (rule.type === 'email') {
        value = getCustomProfileValue('email', settings) || provider.generate('email', settings, activePersona);
        contextState.lastEmail = value;
      } else if (rule.type === 'confirmPassword') {
        value = contextState.lastPassword || settings.defaultPassword || generatePassword(settings.passwordLength);
      } else if (rule.type === 'password') {
        value = settings.defaultPassword || generatePassword(settings.passwordLength);
        contextState.lastPassword = value;
      } else if (rule.type === 'birthDate' || rule.type === 'date') {
        value = (rule.type === 'birthDate' && getCustomProfileValue('birthDate', settings)) || generateDateInRange(fieldMeta.min, fieldMeta.max, rule.type === 'birthDate');
      } else if (rule.type === 'ethiopianDate') {
        value = dataAm.generate('ethiopianDate', settings, activePersona);
      } else {
        value = getCustomProfileValue(rule.type, settings) || provider.generate(rule.type, settings, activePersona);
      }
    } else if (fieldMeta.pattern) {
      value = generateFromSimpleRegex(fieldMeta.pattern);
    } else if (tagName === 'textarea' || fieldMeta.isContentEditable) {
      value = provider.generate('paragraph', settings, activePersona);
    } else {
      value = provider.generate('sentence', settings, activePersona);
    }

    // 3. Respect HTML5 pattern attribute if value doesn't already match it
    if (fieldMeta.pattern && tagName === 'input') {
      try {
        const re = new RegExp(`^(?:${fieldMeta.pattern})$`);
        if (!re.test(value)) {
          const candidate = generateFromSimpleRegex(fieldMeta.pattern);
          if (re.test(candidate)) value = candidate;
        }
      } catch (_) {}
    }

    return applyLengthConstraints(value, fieldMeta);
  }

  ns.matcher = {
    normalizeToken,
    isIgnoredField,
    isDomainIgnored,
    createFillContext,
    matchRule,
    generatePassword,
    generateDateInRange,
    generateNumberInRange,
    generateValueForField
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.matcher;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
