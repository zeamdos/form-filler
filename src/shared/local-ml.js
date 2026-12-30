(function (root) {
  'use strict';

  // Compact training corpus for English, Amharic (Ethiopic), and Romanized Amharic form labels/questions.
  // Built once at load time into a character + word n-gram Naive Bayes model (<1ms inference, 0 network).
  const TRAINING_SAMPLES = {
    en: [
      'first name last name full name middle name surname',
      'email address confirm email phone number mobile telephone',
      'street address city state zip code postal code country',
      'company organization job title position occupation role',
      'date of birth birth date age gender nationality',
      'username password confirm password login sign in',
      'website portfolio linkedin github url homepage',
      'why do you want to join tell us about yourself',
      'what are your skills experience education university college',
      'please enter your details submit application form',
      'emergency contact relationship home address',
      'describe your project or background in a few sentences'
    ],
    am: [
      'የመጀመሪያ ስም የአባት ስም የአያት ስም ሙሉ ስም',
      'የኢሜይል አድራሻ የስልክ ቁጥር ሞባይል መደበኛ ስልክ',
      'ክልል ከተማ ክፍለ ከተማ ወረዳ ቀበሌ የቤት ቁጥር አድራሻ',
      'የድርጅት ስም መስሪያ ቤት የሥራ መደብ ኃላፊነት ሙያ',
      'የትውልድ ቀን እድሜ ጾታ ዜግነት የመታወቂያ ቁጥር ፋይዳ',
      'የተጠቃሚ ስም የይለፍ ቃል የይለፍ ቃል አረጋግጥ',
      'ስለራስዎ አጭር መግለጫ ክህሎትዎ ምንድን ነው',
      'ለምን መቀላቀል ይፈልጋሉ የትምህርት ደረጃ',
      // Romanized Amharic form labels & questions
      'ye mejemeria sim ye abat sim ye ayat sim mulu sim',
      'mejemeria sim yeabat sim yeayat sim mulu sim',
      'selk qutr silk kutir mobile kutir ye silk qutr',
      'kifle ketema kifile ketema subcity woreda wereda qebele kebele',
      'ye bet qutr bet kutir meznagna adrashaw adrashaye',
      'ye dirijit sim mesria bet ye sira medeb muya halafinet',
      'ye tewelid qen lidet qen edme tsota zegnet',
      'ye metawokia qutr fayda yetetegami sim yilef qal',
      'sileraswo achir meglecha kihilote lemin mekelakel yifeligalu',
      'yetemhirt dereja yegil mereja memezgebia qits',
      'ye gibir kefay meleya tin targa ye bank sim university',
      'ye bank hisab qutr ye serategna meleya'
    ]
  };

  function tokenize(text) {
    const clean = String(text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return [];

    const tokens = [];
    const words = clean.split(' ');
    for (const w of words) {
      if (!w) continue;
      tokens.push(`w:${w}`);
      const padded = `_${w}_`;
      for (let i = 0; i <= padded.length - 3; i++) {
        tokens.push(`c3:${padded.slice(i, i + 3)}`);
      }
      if (w.length >= 2) {
        for (let i = 0; i <= w.length - 2; i++) {
          tokens.push(`c2:${w.slice(i, i + 2)}`);
        }
      }
    }
    return tokens;
  }

  function trainModel() {
    const classCounts = { en: 0, am: 0 };
    const tokenCounts = { en: new Map(), am: new Map() };
    const totalTokens = { en: 0, am: 0 };
    const vocab = new Set();

    for (const label of ['en', 'am']) {
      for (const sample of TRAINING_SAMPLES[label]) {
        classCounts[label]++;
        const toks = tokenize(sample);
        for (const t of toks) {
          vocab.add(t);
          tokenCounts[label].set(t, (tokenCounts[label].get(t) || 0) + 1);
          totalTokens[label]++;
        }
      }
    }

    return { classCounts, tokenCounts, totalTokens, vocabSize: vocab.size || 1 };
  }

  const MODEL = trainModel();

  function classify(text) {
    const tokens = tokenize(text);
    if (tokens.length === 0) {
      return { lang: 'en', confidence: 0.5, source: 'local-ml' };
    }

    const totalDocs = MODEL.classCounts.en + MODEL.classCounts.am;
    const scores = {};

    for (const label of ['en', 'am']) {
      let logProb = Math.log(MODEL.classCounts[label] / totalDocs);
      const denom = MODEL.totalTokens[label] + MODEL.vocabSize;
      const map = MODEL.tokenCounts[label];
      for (const t of tokens) {
        const count = map.get(t) || 0;
        logProb += Math.log((count + 1) / denom);
      }
      scores[label] = logProb;
    }

    // Softmax over log-probabilities
    const maxScore = Math.max(scores.en, scores.am);
    const expEn = Math.exp(scores.en - maxScore);
    const expAm = Math.exp(scores.am - maxScore);
    const sum = expEn + expAm;
    const probEn = expEn / sum;
    const probAm = expAm / sum;

    if (probAm > probEn) {
      return { lang: 'am', confidence: Number(probAm.toFixed(4)), source: 'local-ml' };
    }
    return { lang: 'en', confidence: Number(probEn.toFixed(4)), source: 'local-ml' };
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.localML = {
    classify,
    tokenize
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.localML;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
