(function (root) {
  'use strict';

  const ns = (root.FFEngine = root.FFEngine || {});

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports && (!ns.dataEn || !ns.dataAm || !ns.DEFAULT_RULES || !ns.transliterate)) {
      return {
        defaults: require('./defaults'),
        dataEn: require('./data-en'),
        dataAm: require('./data-am'),
        transliterate: require('./transliterate')
      };
    }
    return {
      defaults: { DEFAULT_SETTINGS: ns.DEFAULT_SETTINGS, DEFAULT_RULES: ns.DEFAULT_RULES },
      dataEn: ns.dataEn,
      dataAm: ns.dataAm,
      transliterate: ns.transliterate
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

  /**
   * Splits identifiers (camelCase, snake_case, kebab-case, spaces) into lowercase words
   * so short tokens like "age" or "city" match whole words ("your age", "city_name")
   * without false-matching inside "language", "message", or "ethnicity".
   */
  function tokenizeWords(str) {
    if (!str || typeof str !== 'string') return [];
    return str
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  const SINGLE_LINE_ONLY_TYPES = new Set([
    'firstName', 'middleName', 'lastName', 'fullName', 'email', 'confirmEmail',
    'phone', 'username', 'password', 'confirmPassword', 'url', 'city', 'subcity',
    'woreda', 'kebele', 'region', 'country', 'zipCode', 'nationalId', 'birthDate',
    'ethiopianDate', 'age'
  ]);

  function matchRule(fieldMeta, rules) {
    const autocomplete = (fieldMeta.autocomplete || '').trim().toLowerCase();
    if (autocomplete && AUTOCOMPLETE_MAP[autocomplete]) {
      return { type: AUTOCOMPLETE_MAP[autocomplete], language: 'auto', source: 'autocomplete' };
    }

    const isMultiLine = fieldMeta.tagName === 'textarea' || fieldMeta.isContentEditable;
    const directFieldRaw = [
      fieldMeta.placeholder,
      fieldMeta.ariaLabel,
      fieldMeta.name,
      fieldMeta.id,
      fieldMeta.title
    ].filter(Boolean);
    const primaryRaw = [
      fieldMeta.label,
      ...directFieldRaw
    ].filter(Boolean);

    const nearbyRaw = [fieldMeta.nearbyText].filter(Boolean);
    const secondaryRaw = [fieldMeta.className].filter(Boolean);

    function findMatchingRule(rawList, allowedTypes = null) {
      if (!rawList.length) return null;
      const normalizedCandidates = rawList.map(normalizeToken).filter(Boolean);
      const wordLists = rawList.map(tokenizeWords);

      for (const rule of rules || []) {
        if (!rule || rule.enabled === false) continue;
        if (isMultiLine && SINGLE_LINE_ONLY_TYPES.has(rule.type)) continue;
        if (allowedTypes && !allowedTypes.has(rule.type)) continue;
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
              if (rawList.some((c) => re.test(c))) {
                return rule;
              }
            } catch (_) {
              // Skip invalid regex
            }
            continue;
          }

          const normMatcher = normalizeToken(m);
          if (!normMatcher) continue;

          // 1. Exact full-token match (e.g. "age" === "age", "q" === "q")
          if (normalizedCandidates.some((c) => c === normMatcher)) {
            return rule;
          }

          // 2. Whole-word match inside split words (only for >= 2 char matchers so "q" doesn't match "weird_q_1")
          if (normMatcher.length >= 2 && wordLists.some((words) => words.includes(normMatcher))) {
            return rule;
          }

          // 3. Substring match only for longer compound tokens (>= 6 chars) or Ethiopic script
          if (normMatcher.length >= 6 || /[\u1200-\u137F]/.test(normMatcher)) {
            if (normalizedCandidates.some((c) => c.includes(normMatcher))) {
              return rule;
            }
          }
        }
      }
      return null;
    }

    const SUB_FIELD_TYPES = new Set(['firstName', 'middleName', 'lastName', 'streetAddress', 'city', 'subcity', 'woreda', 'kebele', 'region', 'country', 'zipCode']);
    const primaryMatch = findMatchingRule(primaryRaw);
    if (primaryMatch && (primaryMatch.type === 'fullName' || primaryMatch.type === 'address')) {
      const directSubMatch = findMatchingRule(directFieldRaw, SUB_FIELD_TYPES);
      if (directSubMatch) return directSubMatch;
    }

    return primaryMatch || findMatchingRule(nearbyRaw) || findMatchingRule(secondaryRaw);
  }

  function generateLuhnTestCard(prefix = '4111') {
    let digits = prefix.split('').map(Number);
    while (digits.length < 15) {
      digits.push(Math.floor(Math.random() * 10));
    }
    let sum = 0;
    for (let i = 0; i < 15; i++) {
      let d = digits[14 - i];
      if (i % 2 === 0) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
    }
    const check = (10 - (sum % 10)) % 10;
    digits.push(check);
    return digits.join('');
  }

  function generateCardExpiry() {
    const mm = String(Math.floor(Math.random() * 12) + 1).padStart(2, '0');
    const yy = String((new Date().getFullYear() + 3) % 100).padStart(2, '0');
    return `${mm}/${yy}`;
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

  function matchesDomainPattern(hostname, pattern) {
    if (!hostname || !pattern) return false;
    const host = hostname.toLowerCase().trim();
    const entry = String(pattern || '').toLowerCase().trim();
    if (!entry) return false;
    if (entry.startsWith('*.') && !entry.slice(2).includes('*')) {
      const suffix = entry.slice(2);
      return host === suffix || host.endsWith('.' + suffix);
    }
    if (entry.includes('*')) {
      const regexStr = '^' + entry.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
      try {
        return new RegExp(regexStr, 'i').test(host);
      } catch (_) {
        return false;
      }
    }
    return host === entry || host.endsWith('.' + entry);
  }

  function isDomainIgnored(hostname, ignoredDomains) {
    if (!hostname || !Array.isArray(ignoredDomains) || ignoredDomains.length === 0) return false;
    return ignoredDomains.some((raw) => matchesDomainPattern(hostname, raw));
  }

  const SENSITIVE_FIELD_RE = /(card.?num|credit.?card|debit.?card|cvv|cvc|security.?code|pin.?code|routing|iban|swift|bank.?account|ssn|social.?security|passport|secret|token|otp|verification.?code)/i;

  function isSensitiveContext(hostname, fieldsMeta = [], settings = {}) {
    const localDomains = Array.isArray(settings.localOnlyDomains) ? settings.localOnlyDomains : [];
    if (hostname && localDomains.some((pat) => matchesDomainPattern(hostname, pat))) {
      return { isSensitive: true, reason: 'local-only-domain' };
    }
    for (const f of fieldsMeta) {
      if (!f) continue;
      if ((f.type || '').toLowerCase() === 'password') {
        return { isSensitive: true, reason: 'password-field' };
      }
      const combined = `${f.name || ''} ${f.id || ''} ${f.label || ''} ${f.placeholder || ''} ${f.autocomplete || ''}`;
      if (SENSITIVE_FIELD_RE.test(combined)) {
        return { isSensitive: true, reason: 'sensitive-field' };
      }
    }
    return { isSensitive: false, reason: 'ok' };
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

  const NON_TRANSLITERATED_TYPES = new Set([
    'email', 'confirmEmail', 'url', 'phone', 'username', 'password',
    'confirmPassword', 'birthDate', 'ethiopianDate', 'zipCode', 'nationalId', 'age'
  ]);

  function adaptProfileValue(val, type, targetLang) {
    if (!val || NON_TRANSLITERATED_TYPES.has(type)) return val;
    const { transliterate } = getDeps();
    if (!transliterate?.adaptToLanguage || (targetLang !== 'am' && targetLang !== 'en')) return val;
    return transliterate.adaptToLanguage(val, targetLang);
  }

  function getCustomProfileValue(type, settings, targetLang = null) {
    if (!settings?.useCustomProfile || !settings?.customProfile) return null;
    const prof = settings.customProfile;
    let raw = null;
    if (type === 'fullName') {
      const joined = [prof.firstName, prof.middleName, prof.lastName].filter(Boolean).join(' ').trim();
      raw = joined || null;
    } else if (type === 'confirmEmail' && prof.email) {
      raw = prof.email.trim();
    } else if (type === 'paragraph' && prof.bio) {
      raw = prof.bio.trim();
    } else if (type === 'address') {
      if (typeof prof.address === 'string' && prof.address.trim()) {
        raw = prof.address.trim();
      } else {
        const parts = [prof.streetAddress, prof.city, prof.region, prof.country]
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean);
        const uniqueParts = [...new Set(parts)];
        raw = uniqueParts.length ? uniqueParts.join(', ') : null;
      }
    } else if (type === 'age') {
      if (typeof prof.age === 'string' && prof.age.trim()) raw = prof.age.trim();
      else raw = computeAgeFromBirthDate(prof.birthDate);
    } else if (type === 'username') {
      if (typeof prof.username === 'string' && prof.username.trim()) raw = prof.username.trim();
      else if (typeof prof.email === 'string' && prof.email.includes('@')) {
        raw = prof.email.split('@')[0].trim();
      } else {
        const nameSlug = [prof.firstName, prof.lastName]
          .filter(Boolean)
          .join('.')
          .toLowerCase()
          .replace(/[^a-z0-9._]/g, '');
        raw = nameSlug || null;
      }
    } else {
      const val = prof[type];
      raw = typeof val === 'string' && val.trim() ? val.trim() : null;
    }
    return raw ? adaptProfileValue(raw, type, targetLang) : null;
  }

  function getQuestionKey(fieldMeta) {
    const raw = fieldMeta?.label || fieldMeta?.nearbyText || fieldMeta?.placeholder || fieldMeta?.ariaLabel || fieldMeta?.name || fieldMeta?.id || '';
    return normalizeToken(raw);
  }

  const QUESTION_STOPWORDS = new Set([
    'what', 'is', 'are', 'your', 'you', 'the', 'a', 'an', 'of', 'in', 'on', 'for', 'to', 'do',
    'does', 'did', 'have', 'has', 'can', 'will', 'would', 'or', 'and', 'please', 'enter', 'select', 'choose',
    'tell', 'us', 'about', 'current', 'highest', 'level', 'type', 'write', 'here', 'required',
    'optional', 'ምንድን', 'ነው', 'ናት', 'ነዎት', 'ወይስ', 'ና', 'የእርስዎ', 'እርስዎ', 'እባክዎ', 'ያስገቡ', 'ይምረጡ'
  ]);

  const CONCEPT_MAP = {
    education: 'c_edu', educational: 'c_edu', degree: 'c_edu', school: 'c_edu',
    university: 'c_edu', college: 'c_edu', academic: 'c_edu', qualification: 'c_edu',
    study: 'c_edu', major: 'c_edu', ትምህርት: 'c_edu', ዲግሪ: 'c_edu', ዩኒቨርሲቲ: 'c_edu',
    student: 'c_workstatus', employed: 'c_workstatus', occupation: 'c_workstatus',
    status: 'c_workstatus', employment: 'c_workstatus', ተማሪ: 'c_workstatus', ሠራተኛ: 'c_workstatus',
    experience: 'c_exp', years: 'c_exp', background: 'c_exp', ልምድ: 'c_exp',
    skill: 'c_skill', skills: 'c_skill', technologies: 'c_skill', expertise: 'c_skill', ክህሎት: 'c_skill', ችሎታ: 'c_skill',
    available: 'c_avail', availability: 'c_avail', start: 'c_avail', ዝግጁ: 'c_avail',
    salary: 'c_salary', compensation: 'c_salary', pay: 'c_salary', expected: 'c_salary', ደመወዝ: 'c_salary',
    gender: 'c_gender', sex: 'c_gender', ጾታ: 'c_gender',
    marital: 'c_marital', married: 'c_marital', single: 'c_marital', ጋብቻ: 'c_marital',
    motivation: 'c_why', why: 'c_why', reason: 'c_why', join: 'c_why', purpose: 'c_why', ለምን: 'c_why', ምክንያት: 'c_why',
    hear: 'c_referral', referral: 'c_referral', source: 'c_referral', found: 'c_referral', እንዴት: 'c_referral'
  };

  function extractConceptTokens(text) {
    const cleaned = String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return new Set();
    const tokens = new Set();
    for (const raw of cleaned.split(' ')) {
      if (!raw || QUESTION_STOPWORDS.has(raw)) continue;
      tokens.add(CONCEPT_MAP[raw] || raw);
    }
    return tokens;
  }

  function charTrigrams(str) {
    const norm = normalizeToken(str);
    if (norm.length < 3) return new Set(norm ? [norm] : []);
    const grams = new Set();
    for (let i = 0; i <= norm.length - 3; i++) {
      grams.add(norm.slice(i, i + 3));
    }
    return grams;
  }

  function jaccardSet(a, b) {
    if (!a.size || !b.size) return 0;
    let inter = 0;
    for (const x of a) {
      if (b.has(x)) inter++;
    }
    if (inter === 0) return 0;
    return inter / (a.size + b.size - inter);
  }

  function computeQuestionSimilarity(q1, q2) {
    const t1 = extractConceptTokens(q1);
    const t2 = extractConceptTokens(q2);
    if (!t1.size || !t2.size) return 0;

    // Prevent different-intent questions (e.g. "Why join university?" vs "Education level?") from colliding
    if (t1.has('c_why') !== t2.has('c_why')) return 0;

    const tokenSim = jaccardSet(t1, t2);
    let overlap = 0;
    for (const x of t1) {
      if (t2.has(x)) overlap++;
    }
    const minLen = Math.min(t1.size, t2.size);
    const containSim = minLen > 0 ? overlap / minLen : 0;
    const conceptScore = tokenSim * 0.65 + containSim * 0.35;
    const ethRe = /[\u1200-\u137F]/;
    if (ethRe.test(q1) !== ethRe.test(q2)) {
      return conceptScore;
    }
    const triSim = jaccardSet(charTrigrams(q1), charTrigrams(q2));
    return conceptScore * 0.75 + triSim * 0.25;
  }

  function getSavedAnswer(fieldMeta, settings, targetLang = null) {
    const saved = settings?.savedAnswers;
    if (!saved || typeof saved !== 'object') return null;
    const metaMap = settings?.savedQuestionMeta || {};
    const candidates = [
      fieldMeta?.label,
      fieldMeta?.nearbyText,
      fieldMeta?.placeholder,
      fieldMeta?.ariaLabel,
      fieldMeta?.name,
      fieldMeta?.id
    ].filter(Boolean);

    // 1. Exact normalized key match
    for (const c of candidates) {
      const key = normalizeToken(c);
      if (key && typeof saved[key] === 'string' && saved[key].trim()) {
        return adaptProfileValue(saved[key].trim(), 'savedAnswer', targetLang);
      }
    }

    // 2. Semantic / fuzzy match across saved questions
    const queryText = [fieldMeta?.label, fieldMeta?.nearbyText, fieldMeta?.placeholder, fieldMeta?.ariaLabel]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!queryText) return null;

    let bestScore = 0;
    let bestAnswer = null;
    for (const [key, ans] of Object.entries(saved)) {
      if (typeof ans !== 'string' || !ans.trim()) continue;
      const savedQuestion = metaMap[key] || key;
      const score = computeQuestionSimilarity(queryText, savedQuestion);
      if (score > bestScore) {
        bestScore = score;
        bestAnswer = ans.trim();
      }
    }

    if (bestScore >= 0.55 && bestAnswer) {
      return adaptProfileValue(bestAnswer, 'savedAnswer', targetLang);
    }
    return null;
  }

  function extractQuickChoices(questionText, lang = 'en') {
    const text = String(questionText || '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return [];

    // Pattern 1: "... A or B?" / "... A / B?" / "... A ወይስ B?"
    const orMatch = text.match(/(?:are you(?: a| an)?|do you prefer|choose|select|between)?\s*([^?.,:;]+?)\s+(?:or|ወይስ)\s+([^?.,:;]+)\??$/i);
    if (orMatch) {
      const a = orMatch[1].replace(/^(are you|is it|choose|select|a|an)\s+/i, '').trim();
      const b = orMatch[2].replace(/^(a|an)\s+/i, '').trim();
      if (a && b && a.length <= 40 && b.length <= 40 && a.toLowerCase() !== b.toLowerCase()) {
        const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
        return [cap(a), cap(b)];
      }
    }

    // Pattern 2: Yes / No questions
    if (/^(are you|do you|have you|can you|will you|did you|would you|is there|is this|is it)\b/i.test(text)) {
      return lang === 'am' ? ['አዎ', 'አይ'] : ['Yes', 'No'];
    }
    if (/(ነዎት|አለዎት|ይችላሉ|ትፈልጋለህ|ትፈልጊያለሽ)\??$/.test(text)) {
      return ['አዎ', 'አይ'];
    }

    return [];
  }

  function normalizePhoneForField(phone, fieldMeta) {
    const raw = String(phone || '').trim();
    if (!raw) return raw;
    const digits = raw.replace(/[\s\-()]/g, '');
    const hint = `${fieldMeta?.placeholder || ''} ${fieldMeta?.label || ''}`;
    const maxLen = Number(fieldMeta?.maxLength);

    if (/^\+251([79]\d{8})$/.test(digits)) {
      const local = '0' + digits.slice(4);
      if ((Number.isFinite(maxLen) && maxLen > 0 && maxLen <= 10) || /\b09\d*/.test(hint)) {
        return local;
      }
    } else if (/^0([79]\d{8})$/.test(digits)) {
      if (/\+251/.test(hint)) {
        return '+251' + digits.slice(1);
      }
    }
    return raw;
  }

  function normalizeDateForInput(dateStr) {
    const s = String(dateStr || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
      return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    const ymdSlash = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (ymdSlash) {
      return `${ymdSlash[1]}-${ymdSlash[2].padStart(2, '0')}-${ymdSlash[3].padStart(2, '0')}`;
    }
    return s;
  }

  function generateValueForField(fieldMeta, detectedLang, settings = {}, rules = [], contextState = {}, aiHint = null) {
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
        const savedEmail = getSavedAnswer(fieldMeta, settings, detectedLang);
        const email = profileEmail || savedEmail || (settings.useCustomProfile && settings.noGuessUnknown ? null : (detectedLang === 'am' ? dataAm : dataEn).generate('email', settings, persona));
        if (email) contextState.lastEmail = email;
        return email;
      }
      case 'url': {
        const profUrl = getCustomProfileValue('url', settings);
        const savedUrl = getSavedAnswer(fieldMeta, settings, detectedLang);
        return profUrl || savedUrl || (settings.useCustomProfile && settings.noGuessUnknown ? null : (detectedLang === 'am' ? dataAm : dataEn).generate('url', settings, persona));
      }
      case 'tel': {
        const profPhone = getCustomProfileValue('phone', settings);
        const savedPhone = getSavedAnswer(fieldMeta, settings, detectedLang);
        const rawPhone = profPhone || savedPhone || (settings.useCustomProfile && settings.noGuessUnknown ? null : (detectedLang === 'am' ? dataAm : dataEn).generate('phone', settings, persona));
        return rawPhone ? normalizePhoneForField(rawPhone, fieldMeta) : null;
      }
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
      case 'range': {
        const matched = matchRule(fieldMeta, activeRules);
        if (matched?.type) {
          const profVal = getCustomProfileValue(matched.type, settings, detectedLang);
          if (profVal) {
            const numMatch = String(profVal).match(/-?\d+(?:\.\d+)?/);
            if (numMatch) return numMatch[0];
          }
          const savedVal = getSavedAnswer(fieldMeta, settings, detectedLang);
          if (savedVal) {
            const numMatch = String(savedVal).match(/-?\d+(?:\.\d+)?/);
            if (numMatch) return numMatch[0];
          }
        }
        if (settings.useCustomProfile && settings.noGuessUnknown) {
          return null;
        }
        return generateNumberInRange(fieldMeta.min, fieldMeta.max, fieldMeta.step);
      }
      case 'date': {
        const matched = matchRule(fieldMeta, activeRules);
        if (matched?.type === 'birthDate') {
          const profileBirthDate = getCustomProfileValue('birthDate', settings);
          if (profileBirthDate) return normalizeDateForInput(profileBirthDate);
          const savedBirth = getSavedAnswer(fieldMeta, settings, detectedLang);
          if (savedBirth) return normalizeDateForInput(savedBirth);
          if (settings.useCustomProfile && settings.noGuessUnknown) return null;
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
    const matchedRule = matchRule(fieldMeta, activeRules);
    const rule = matchedRule || (aiHint?.fieldType && aiHint.fieldType !== 'unknown'
      ? { id: 'ai-inferred', type: aiHint.fieldType, language: 'auto', matchers: [] }
      : null);
    const effectiveLang = rule?.language && rule.language !== 'auto' ? rule.language : detectedLang;
    const provider = effectiveLang === 'am' ? dataAm : dataEn;
    const activePersona = contextState?.personas?.[effectiveLang] || persona;

    let value = '';
    const savedAns = getSavedAnswer(fieldMeta, settings, effectiveLang);
    if (rule) {
      if (rule.type === 'customText') {
        value = rule.customValue || (settings.noGuessUnknown ? null : provider.generate('sentence', settings, activePersona));
      } else if (rule.type === 'regex') {
        value = generateFromSimpleRegex(rule.regexPattern);
      } else if (rule.type === 'confirmEmail') {
        value = contextState.lastEmail || getCustomProfileValue('confirmEmail', settings) || savedAns || (settings.useCustomProfile && settings.noGuessUnknown ? null : provider.generate('email', settings, activePersona));
      } else if (rule.type === 'email') {
        value = getCustomProfileValue('email', settings) || savedAns || (settings.useCustomProfile && settings.noGuessUnknown ? null : provider.generate('email', settings, activePersona));
        if (value) contextState.lastEmail = value;
      } else if (rule.type === 'confirmPassword') {
        value = contextState.lastPassword || settings.defaultPassword || generatePassword(settings.passwordLength);
      } else if (rule.type === 'password') {
        value = settings.defaultPassword || generatePassword(settings.passwordLength);
        contextState.lastPassword = value;
      } else if (rule.type === 'birthDate' || rule.type === 'date') {
        const profDate = rule.type === 'birthDate' ? getCustomProfileValue('birthDate', settings) : null;
        value = profDate || savedAns || (settings.useCustomProfile && settings.noGuessUnknown ? null : generateDateInRange(fieldMeta.min, fieldMeta.max, rule.type === 'birthDate'));
      } else if (rule.type === 'ethiopianDate') {
        value = savedAns || (settings.useCustomProfile && settings.noGuessUnknown ? null : dataAm.generate('ethiopianDate', settings, activePersona));
      } else if (rule.type === 'cardNumber') {
        value = generateLuhnTestCard('4111');
      } else if (rule.type === 'cardCvv') {
        value = String(Math.floor(Math.random() * 900) + 100);
      } else if (rule.type === 'cardExpiry') {
        value = generateCardExpiry();
      } else {
        const profVal = getCustomProfileValue(rule.type, settings, effectiveLang);
        if (profVal) {
          value = rule.type === 'phone' ? normalizePhoneForField(profVal, fieldMeta) : profVal;
        } else if (savedAns) {
          value = savedAns;
        } else if (settings.useCustomProfile && settings.noGuessUnknown) {
          return null;
        } else {
          value = provider.generate(rule.type, settings, activePersona);
        }
      }
      if (value === null) return null;
    } else {
      if (savedAns) {
        value = savedAns;
      } else if (settings.noGuessUnknown) {
        return null;
      } else if (aiHint?.suggestedAnswer) {
        value = adaptProfileValue(aiHint.suggestedAnswer, 'savedAnswer', effectiveLang);
      } else if (fieldMeta.pattern) {
        value = generateFromSimpleRegex(fieldMeta.pattern);
      } else if (tagName === 'textarea' || fieldMeta.isContentEditable) {
        value = provider.generate('paragraph', settings, activePersona);
      } else {
        value = provider.generate('sentence', settings, activePersona);
      }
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

  function isConsentCheckboxText(text) {
    return /(agree|terms|privacy|consent|policy|accept|confirm|i understand|እስማማለሁ|ውሎች|ደንብ)/i.test(String(text || ''));
  }

  const OPTION_ALIASES = {
    'ethiopia': ['et', 'eth', '251', '+251'],
    'united states': ['us', 'usa'],
    'united kingdom': ['uk', 'gb', 'gbr'],
    'male': ['m'],
    'female': ['f']
  };

  function matchOption(items, getLabel, desiredValues) {
    if (!Array.isArray(items) || !Array.isArray(desiredValues) || desiredValues.length === 0) return null;
    const { transliterate } = getDeps();
    for (const raw of desiredValues) {
      if (!raw || typeof raw !== 'string' || !raw.trim()) continue;
      const candidates = [raw.trim()];
      if (transliterate) {
        candidates.push(transliterate.toAmharic(raw.trim()));
        candidates.push(transliterate.toEnglish(raw.trim()));
      }
      const aliasList = OPTION_ALIASES[raw.trim().toLowerCase()];
      if (aliasList) candidates.push(...aliasList);

      for (const cand of candidates) {
        const needle = cand.toLowerCase();
        if (!needle) continue;
        const exact = items.find((o) => {
          const txt = String(getLabel(o) || '').trim().toLowerCase();
          const val = String(o?.value || '').trim().toLowerCase();
          return txt === needle || (val && val === needle);
        });
        if (exact) return exact;
        if (needle.length >= 3) {
          const partial = items.find((o) => String(getLabel(o) || '').trim().toLowerCase().includes(needle));
          if (partial) return partial;
        }
      }
    }
    return null;
  }

  function matchMultipleOptions(items, getLabel, desiredStr) {
    if (!Array.isArray(items) || typeof desiredStr !== 'string' || !desiredStr.trim()) return [];
    const parts = desiredStr.split(/[,;|]+/).map((s) => s.trim()).filter(Boolean);
    const matched = [];
    const seen = new Set();
    for (const part of parts) {
      const hit = matchOption(items, getLabel, [part]);
      if (hit && !seen.has(hit)) {
        seen.add(hit);
        matched.push(hit);
      }
    }
    return matched;
  }

  ns.matcher = {
    normalizeToken,
    getQuestionKey,
    getSavedAnswer,
    computeQuestionSimilarity,
    extractQuickChoices,
    isConsentCheckboxText,
    matchOption,
    matchMultipleOptions,
    isIgnoredField,
    matchesDomainPattern,
    isDomainIgnored,
    isSensitiveContext,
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
