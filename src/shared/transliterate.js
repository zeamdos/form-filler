(function (root) {
  'use strict';

  const ETHIOPIC_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/;

  // Common bilingual dictionary for places, countries, and quick answers
  const EN_TO_AM_DICT = {
    'ethiopia': 'ኢትዮጵያ',
    'addis ababa': 'አዲስ አበባ',
    'addis': 'አዲስ አበባ',
    'bole': 'ቦሌ',
    'yeka': 'የካ',
    'kirkos': 'ቂርቆስ',
    'arada': 'አራዳ',
    'gullele': 'ጉለሌ',
    'lideta': 'ልደታ',
    'kolfe': 'ኮልፌ',
    'kolfe keranio': 'ኮልፌ ቀራኒዮ',
    'nifas silk': 'ንፋስ ስልክ',
    'akaki': 'አቃቂ',
    'akaki kality': 'አቃቂ ቃሊቲ',
    'lemi kura': 'ለሚ ኩራ',
    'hawassa': 'ሀዋሳ',
    'adama': 'አዳማ',
    'bahir dar': 'ባህር ዳር',
    'mekelle': 'መቀሌ',
    'gondar': 'ጎንደር',
    'dire dawa': 'ድሬዳዋ',
    'jimma': 'ጅማ',
    'dessie': 'ደሴ',
    'arba minch': 'አርባ ምንጭ',
    'bishoftu': 'ቢሾፍቱ',
    'shashemene': 'ሻሸመኔ',
    'harar': 'ሐረር',
    'jijiga': 'ጅግጅጋ',
    'semera': 'ሰመራ',
    'asosa': 'አሶሳ',
    'oromia': 'ኦሮሚያ',
    'amhara': 'አማራ',
    'tigray': 'ትግራይ',
    'sidama': 'ሲዳማ',
    'yes': 'አዎ',
    'no': 'አይ',
    'student': 'ተማሪ',
    'employed': 'ሠራተኛ',
    'male': 'ወንድ',
    'female': 'ሴት',
    'software engineer': 'የሶፍትዌር መሐንዲስ',
    'developer': 'ገንቢ',
    'manager': 'ሥራ አስኪያጅ',
    'teacher': 'መምህር',
    'doctor': 'ሐኪም',
    'accountant': 'የሂሳብ ባለሙያ',
    'engineer': 'መሐንዲስ',
    'nurse': 'ነርስ',
    'addis ababa university': 'አዲስ አበባ ዩኒቨርሲቲ'
  };

  const AM_TO_EN_DICT = {};
  for (const [en, am] of Object.entries(EN_TO_AM_DICT)) {
    if (!AM_TO_EN_DICT[am]) {
      AM_TO_EN_DICT[am] = en.replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }

  // Ethiopic Fidel base codepoints (order 0..6 => ä, u, i, a, e, (sads), o)
  const LATIN_CONSONANT_TO_BASE = [
    ['ch', 0x1278], // ቸ
    ['sh', 0x1238], // ሸ
    ['zh', 0x12e0], // ዠ
    ['gn', 0x1298], // ኘ
    ['ny', 0x1298], // ኘ
    ['ts', 0x1338], // ጸ
    ['ph', 0x1350], // ፐ
    ['h', 0x1200],  // ሀ
    ['l', 0x1208],  // ለ
    ['m', 0x1218],  // መ
    ['r', 0x1228],  // ረ
    ['s', 0x1230],  // ሰ
    ['q', 0x1240],  // ቀ
    ['k', 0x12a8],  // ከ
    ['b', 0x1260],  // በ
    ['v', 0x1268],  // ቨ
    ['t', 0x1270],  // ተ
    ['n', 0x1290],  // ነ
    ['w', 0x12c8],  // ወ
    ['z', 0x12d8],  // ዘ
    ['y', 0x12e8],  // የ
    ['d', 0x12f0],  // ደ
    ['j', 0x1300],  // ጀ
    ['g', 0x1308],  // ገ
    ['f', 0x1348],  // ፈ
    ['p', 0x1350],  // ፐ
    ['c', 0x12a8]   // ከ
  ];

  // Reverse map for Ethiopic -> Latin
  const BASE_TO_LATIN_CONSONANT = {
    0x1200: 'h', 0x1210: 'h', 0x1280: 'h', // ሀ, ሐ, ኀ
    0x1208: 'l',
    0x1218: 'm',
    0x1220: 's', 0x1230: 's', // ሠ, ሰ
    0x1228: 'r',
    0x1238: 'sh',
    0x1240: 'q', 0x1250: 'q',
    0x1260: 'b',
    0x1268: 'v',
    0x1270: 't', 0x1320: 't',
    0x1278: 'ch', 0x1328: 'ch',
    0x1290: 'n',
    0x1298: 'gn',
    0x12a0: '', 0x12d0: '', // አ, ዐ
    0x12a8: 'k', 0x12b8: 'k',
    0x12c8: 'w',
    0x12d8: 'z',
    0x12e0: 'zh',
    0x12e8: 'y',
    0x12f0: 'd',
    0x1300: 'j',
    0x1308: 'g',
    0x1330: 'ts', 0x1338: 'ts',
    0x1340: 'ts',
    0x1348: 'f',
    0x1350: 'p'
  };

  const ORDER_TO_VOWEL = ['e', 'u', 'i', 'a', 'e', '', 'o'];
  const VOWEL_TO_ORDER = { e: 0, u: 1, i: 2, a: 3, o: 6 };
  const A_BASE = 0x12a0; // አ series for standalone vowels

  function latinWordToEthiopic(word) {
    if (!word) return '';
    if (/^\d+$/.test(word)) return word;

    const lower = word.toLowerCase();
    let out = '';
    let i = 0;

    while (i < lower.length) {
      const ch = lower[i];
      if (!/[a-z]/.test(ch)) {
        out += word[i];
        i++;
        continue;
      }

      // Check standalone vowel
      if ('aeiou'.includes(ch)) {
        const order = ch === 'a' ? 0 : VOWEL_TO_ORDER[ch] ?? 0; // 'a' -> አ (order 0)
        out += String.fromCharCode(A_BASE + order);
        i++;
        continue;
      }

      // Match consonant (digraphs first)
      let matched = null;
      for (const [pat, base] of LATIN_CONSONANT_TO_BASE) {
        if (lower.startsWith(pat, i)) {
          matched = { pat, base };
          break;
        }
      }

      if (!matched) {
        out += word[i];
        i++;
        continue;
      }

      i += matched.pat.length;
      // Handle doubled consonant (gemination, e.g. Regassa -> ረጋሳ, Addis -> አዲስ)
      if (matched.pat.length === 1 && lower[i] === matched.pat) {
        i++;
      }

      const next = lower[i];
      if (next && 'aeiou'.includes(next)) {
        let order = VOWEL_TO_ORDER[next];
        if (next === 'e' && lower[i + 1] === 'e') {
          order = 2; // ee -> i
          i += 2;
        } else {
          i += 1;
        }
        out += String.fromCharCode(matched.base + order);
      } else {
        // 6th order (sads)
        out += String.fromCharCode(matched.base + 5);
      }
    }

    return out;
  }

  function ethiopicWordToLatin(word) {
    if (!word) return '';
    let out = '';
    for (const ch of word) {
      const code = ch.charCodeAt(0);
      if (code >= 0x1200 && code <= 0x1357) {
        const offset = code % 8;
        const base = code - offset;
        const cons = BASE_TO_LATIN_CONSONANT[base];
        if (cons !== undefined) {
          if (base === 0x12a0 || base === 0x12d0) {
            const vowel = offset === 0 ? 'a' : ORDER_TO_VOWEL[offset] || 'a';
            out += vowel;
          } else {
            out += cons + (ORDER_TO_VOWEL[offset] ?? '');
          }
          continue;
        }
      }
      out += ch;
    }
    return out ? out.charAt(0).toUpperCase() + out.slice(1) : '';
  }

  function toAmharic(text) {
    const str = String(text || '').trim();
    if (!str) return '';
    if (ETHIOPIC_RE.test(str)) return str;

    const lower = str.toLowerCase();
    if (EN_TO_AM_DICT[lower]) return EN_TO_AM_DICT[lower];

    // Translate phrase parts or transliterate word by word
    return str
      .split(/(\s+|,\s*)/)
      .map((part) => {
        if (!part || /^(\s+|,\s*)$/.test(part)) return part;
        const dictHit = EN_TO_AM_DICT[part.toLowerCase()];
        if (dictHit) return dictHit;
        return latinWordToEthiopic(part);
      })
      .join('');
  }

  function toEnglish(text) {
    const str = String(text || '').trim();
    if (!str) return '';
    if (!ETHIOPIC_RE.test(str)) return str;

    if (AM_TO_EN_DICT[str]) return AM_TO_EN_DICT[str];

    return str
      .split(/(\s+|,\s*)/)
      .map((part) => {
        if (!part || /^(\s+|,\s*)$/.test(part)) return part;
        if (AM_TO_EN_DICT[part]) return AM_TO_EN_DICT[part];
        return ethiopicWordToLatin(part);
      })
      .join('');
  }

  function adaptToLanguage(text, targetLang) {
    if (!text || typeof text !== 'string') return text;
    if (targetLang === 'am') return toAmharic(text);
    if (targetLang === 'en') return toEnglish(text);
    return text;
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.transliterate = {
    toAmharic,
    toEnglish,
    adaptToLanguage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.transliterate;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
