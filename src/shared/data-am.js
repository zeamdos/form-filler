(function (root) {
  'use strict';

  // Paired Amharic & romanized names so emails/usernames on Amharic forms stay authentic!
  const FIRST_NAMES = [
    { am: 'አበበ', rom: 'abebe' },
    { am: 'ዳዊት', rom: 'dawit' },
    { am: 'ዮሐንስ', rom: 'yohannes' },
    { am: 'ሳሙኤል', rom: 'samuel' },
    { am: 'ብሩክ', rom: 'bruk' },
    { am: 'ኤልያስ', rom: 'elias' },
    { am: 'ቴዎድሮስ', rom: 'tewodros' },
    { am: 'ሚካኤል', rom: 'michael' },
    { am: 'ሙሉጌታ', rom: 'mulugeta' },
    { am: 'ታደሰ', rom: 'tadesse' },
    { am: 'ትግስት', rom: 'tigist' },
    { am: 'ሰላም', rom: 'selam' },
    { am: 'መቅደስ', rom: 'mekdes' },
    { am: 'ሄለን', rom: 'helen' },
    { am: 'ራሔል', rom: 'rahel' },
    { am: 'ሳራ', rom: 'sara' },
    { am: 'ሕይወት', rom: 'hiwot' },
    { am: 'ፍቅርተ', rom: 'fikirte' },
    { am: 'ብርቱካን', rom: 'birtukan' },
    { am: 'ማርታ', rom: 'marta' },
    { am: 'ናርዶስ', rom: 'nardos' },
    { am: 'ቤተልሔም', rom: 'bethlehem' }
  ];

  const LAST_NAMES = [
    { am: 'በቀለ', rom: 'bekele' },
    { am: 'ታደሰ', rom: 'tadesse' },
    { am: 'ተስፋዬ', rom: 'tesfaye' },
    { am: 'ገብሬ', rom: 'gebre' },
    { am: 'አለሙ', rom: 'alemu' },
    { am: 'ደስታ', rom: 'desta' },
    { am: 'መኮንን', rom: 'mekonnen' },
    { am: 'ኃይሌ', rom: 'haile' },
    { am: 'ካሳ', rom: 'kassa' },
    { am: 'ዘለቀ', rom: 'zeleke' },
    { am: 'ግርማ', rom: 'girma' },
    { am: 'አሰፋ', rom: 'assefa' },
    { am: 'ብርሃኑ', rom: 'birhanu' },
    { am: 'ነጋሽ', rom: 'negash' },
    { am: 'ረጋሳ', rom: 'regassa' },
    { am: 'ወልዴ', rom: 'wolde' }
  ];

  const CITIES = [
    'አዲስ አበባ', 'ባህር ዳር', 'ሀዋሳ', 'መቀሌ', 'አዳማ',
    'ጎንደር', 'ጅማ', 'ድሬዳዋ', 'ደሴ', 'አርባ ምንጭ', 'ቢሾፍቱ', 'ሻሸመኔ'
  ];

  const SUBCITIES = [
    'ቦሌ', 'የካ', 'ቂርቆስ', 'አራዳ', 'ልደታ', 'ጉለሌ',
    'አዲስ ከተማ', 'ንፋስ ስልክ ላፍቶ', 'ኮልፌ ቀራኒዮ', 'ለሚ ኩራ', 'አቃቂ ቃሊቲ'
  ];

  const REGIONS = [
    'አዲስ አበባ', 'ኦሮሚያ', 'አማራ', 'ሲዳማ', 'ትግራይ',
    'ደቡብ ኢትዮጵያ', 'ማዕከለኛ ኢትዮጵያ', 'ሶማሌ', 'አፋር', 'ድሬዳዋ',
    'ቤኒሻንጉል ጉሙዝ', 'ጋምቤላ', 'ሐረሪ', 'ደቡብ ምዕራብ ኢትዮጵያ'
  ];

  const ZONES = [
    'ምስራቅ ሸዋ', 'ምዕራብ ጎጃም', 'ደቡብ ወሎ', 'ሰሜን ሸዋ',
    'ጅማ ዞን', 'ምዕራብ አርሲ', 'ሰሜን ጎንደር', 'ጌዴኦ ዞን', 'ሀዲያ ዞን'
  ];

  const STREETS = [
    'ቦሌ መድኃኔዓለም አካባቢ', 'ፒያሳ አራዳ መንገድ', 'መገናኛ ዋና መንገድ',
    'ካዛንቺስ አካባቢ', 'ሳር ቤት መንገድ', 'ገርጂ አካባቢ', '22 ማዞሪያ አካባቢ', 'ሲኤምሲ መንገድ'
  ];

  const COMPANIES = [
    'ኢትዮ ቴሌኮም', 'የኢትዮጵያ ንግድ ባንክ', 'አቢሲኒያ ባንክ', 'ዳሽን ባንክ',
    'የኢትዮጵያ አየር መንገድ', 'አዋሽ ባንክ', 'ብርታት ቴክኖሎጂ', 'አዲስ ዲጂታል ሶሉሽንስ',
    'ሳፋሪኮም ኢትዮጵያ', 'ንብ ኢንተርናሽናል ባንክ', 'ዘመን ባንክ', 'ኅብረት ባንክ'
  ];

  const BANKS = [
    'የኢትዮጵያ ንግድ ባንክ (CBE)', 'አዋሽ ባንክ', 'ዳሽን ባንክ', 'አቢሲኒያ ባንክ',
    'ዘመን ባንክ', 'ኅብረት ባንክ', 'ንብ ባንክ', 'ኦሮሚያ ባንክ', 'ብርሃን ባንክ'
  ];

  const UNIVERSITIES = [
    'አዲስ አበባ ዩኒቨርሲቲ', 'ባህር ዳር ዩኒቨርሲቲ', 'ጅማ ዩኒቨርሲቲ', 'ሀዋሳ ዩኒቨርሲቲ',
    'መቀሌ ዩኒቨርሲቲ', 'ጎንደር ዩኒቨርሲቲ', 'አዳማ ሳይንስና ቴክኖሎጂ ዩኒቨርሲቲ',
    'አዲስ አበባ ሳይንስና ቴክኖሎጂ ዩኒቨርሲቲ', 'አርባ ምንጭ ዩኒቨርሲቲ', 'ሐረማያ ዩኒቨርሲቲ'
  ];

  const JOB_TITLES = [
    'ሶፍትዌር መሐንዲስ', 'የፕሮጀክት ሥራ አስኪያጅ', 'የሂሳብ ባለሙያ',
    'የውሂብ ተንታኝ', 'የጥራት ቁጥጥር ባለሙያ', 'መምህር', 'የሽያጭ ባለሙያ', 'የኔትወርክ አስተዳዳሪ'
  ];

  const SUBJECTS = [
    'የመለያ ማረጋገጫ ጥያቄ',
    'ስለ አዲሱ አገልግሎት አስተያየት',
    'የቴክኒክ ድጋፍ ጥያቄ',
    'የምዝገባ መረጃ ማስተካከያ',
    'የአጋርነት እና የሥራ ጥያቄ'
  ];

  const EDUCATIONS = [
    'በኮምፒውተር ሳይንስ የመጀመሪያ ዲግሪ — አዲስ አበባ ዩኒቨርሲቲ',
    'በሶፍትዌር ምህንድስና የመጀመሪያ ዲግሪ',
    'በቢዝነስ አስተዳደር የመጀመሪያ ዲግሪ',
    'በኢንፎርሜሽን ሲስተምስ ሁለተኛ ዲግሪ'
  ];

  const SKILLS = [
    'የድረ-ገጽ ልማት፣ ጃቫስክሪፕት፣ ፓይዘን እና የውሂብ ጎታ አስተዳደር',
    'የፕሮጀክት አስተዳደር፣ የጥራት ቁጥጥር እና የቡድን ሥራ',
    'የሶፍትዌር ሙከራ፣ API ልማት እና የደንበኛ አገልግሎት'
  ];

  const EXPERIENCES = [
    'በሶፍትዌር ልማት እና ሙከራ ላይ የ3 ዓመት የሥራ ልምድ አለኝ።',
    'በቴክኖሎጂ እና በፕሮጀክት አስተዳደር ዘርፍ የ4 ዓመት ልምድ አለኝ።',
    'በውሂብ ትንተና እና በሲስተም ድጋፍ ላይ የ2 ዓመት ልምድ አለኝ።'
  ];

  const MOTIVATIONS = [
    'ያለኝን ሙያዊ እውቀትና ክህሎት በመጠቀም ለድርጅቱ ስኬት አስተዋጽኦ ለማድረግ እና አዳዲስ ልምዶችን ለመቅሰም እፈልጋለሁ።',
    'ይህ ዕድል ከትምህርቴና ከሙያዊ ዓላማዬ ጋር በቀጥታ ስለሚገናኝ በከፍተኛ ፍላጎት አመልክቻለሁ።'
  ];

  const REFERRALS = [
    'ከቴሌግራም ቻናል',
    'ከጓደኛ ወይም ከሥራ ባልደረባ',
    'ከሊንክድኢን (LinkedIn)',
    'ከጉግል ፍለጋ'
  ];

  const SENTENCES = [
    'ይህ መረጃ የቅጽ መሙያ ሙከራን ለማረጋገጥ የተዘጋጀ ነው።',
    'እባክዎ የተላከውን መረጃ ይመልከቱ እና ተጨማሪ ነገር ካለ ያሳውቁን።',
    'ሁሉም የግዴታ ሳጥኖች በትክክል መሞላታቸውን አረጋግጫለሁ።',
    'ፈጣን ምላሽዎን እና ድጋፍዎን በትህትና እንጠብቃለን።',
    'የአገልግሎቱ አጠቃቀም ቀላል እና ግልጽ ሆኖ አግኝቸዋለሁ።'
  ];

  const PARAGRAPHS = [
    'ይህ ጽሑፍ የድረ-ገጽ ቅጾችን በአማርኛ ቋንቋ በፍጥነት እና በትክክል ለመሙላት የተዘጋጀ የሙከራ መረጃ ነው። ተጨማሪ ማብራሪያ ወይም ሰነድ የሚያስፈልግ ከሆነ እባክዎ ያሳውቁን።',
    'የተጠቃሚዎችን የምዝገባ ሂደት ለማቀላጠፍ እና የቅጽ ማረጋገጫዎችን በሚገባ ለመፈተሽ ይህንን መረጃ አቅርበናል። አገልግሎቱ በሁሉም መሣሪያዎች ላይ በጥሩ ሁኔታ ይሰራል።',
    'ስለሰጡን ፈጣን አገልግሎት እናመሰግናለን። የተጠየቁትን መረጃዎች በሙሉ በትክክል አስገብተናል፤ ለሚኖር ማንኛውም ጥያቄ በስልክ ወይም በኢሜይል ሊያገኙን ይችላሉ።'
  ];

  const WORDS = ['ሰላም', 'ኢትዮጵያ', 'አዲስ', 'መረጃ', 'ቅጽ', 'ተስፋ', 'ብርሃን', 'ትምህርት'];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function generatePhone(format = 'local') {
    const prefixes = ['91', '92', '93', '94', '96', '97', '98', '70', '71'];
    const p = pick(prefixes);
    const rest = String(randInt(1000000, 9999999));
    return format === 'intl' ? `+251${p}${rest}` : `0${p}${rest}`;
  }

  function generateEthiopianDate() {
    const day = String(randInt(1, 30)).padStart(2, '0');
    const month = String(randInt(1, 12)).padStart(2, '0');
    const year = randInt(1985, 2017);
    return `${day}/${month}/${year}`;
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
      fullName: `${first.am} ${last.am}`,
      username: `${first.rom}_${last.rom}${suffix}`,
      email: `${first.rom}.${last.rom}${suffix}@${domain}`
    };
  }

  function generate(type, options = {}, persona = null) {
    const p = persona || createPersona(options);

    switch (type) {
      case 'firstName':
        return p.first.am;
      case 'middleName':
        return p.middle.am;
      case 'lastName':
        return p.last.am;
      case 'fullName':
        return p.fullName;
      case 'username':
        return p.username;
      case 'email':
        return p.email;
      case 'phone':
        return generatePhone(options.ethiopianPhoneFormat || 'local');
      case 'url':
        return `https://www.${p.last.rom}.example.et`;
      case 'ethiopianDate':
        return generateEthiopianDate();
      case 'city':
        return pick(CITIES);
      case 'subcity':
        return pick(SUBCITIES);
      case 'woreda':
        return `ወረዳ ${String(randInt(1, 15)).padStart(2, '0')}`;
      case 'kebele':
        return `ቀበሌ ${String(randInt(1, 22)).padStart(2, '0')}`;
      case 'region':
        return pick(REGIONS);
      case 'zone':
        return pick(ZONES);
      case 'country':
        return 'ኢትዮጵያ';
      case 'zipCode':
        return String(randInt(1000, 9999));
      case 'streetAddress':
        return pick(STREETS);
      case 'address':
        return `${pick(SUBCITIES)} ክ/ከተማ፣ ወረዳ ${randInt(1, 14)}፣ ${pick(CITIES)}`;
      case 'company':
        return pick(COMPANIES);
      case 'bank':
        return pick(BANKS);
      case 'university':
        return pick(UNIVERSITIES);
      case 'jobTitle':
        return pick(JOB_TITLES);
      case 'nationalId':
        return `FAN-${randInt(1000000000, 9999999999)}`;
      case 'tin':
        return String(randInt(1000000000, 9999999999));
      case 'licensePlate': {
        const codes = ['አአ', 'ኦሮ', 'አማ', 'ደቡ', 'ኢት'];
        const letters = ['A', 'B', 'C'];
        return `${pick(codes)}-${randInt(1, 3)}-${pick(letters)}${randInt(10000, 99999)}`;
      }
      case 'age':
        return String(randInt(20, 58));
      case 'salary':
      case 'amount':
        return String(randInt(8, 85) * 1000);
      case 'telegram':
        return `@${p.username}`;
      case 'linkedin':
        return `https://www.linkedin.com/in/${p.first.rom}-${p.last.rom}`;
      case 'github':
        return `https://github.com/${p.first.rom}-${p.last.rom}`;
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
        return pick(WORDS);
      default:
        return pick(SENTENCES);
    }
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.dataAm = {
    FIRST_NAMES,
    LAST_NAMES,
    CITIES,
    SUBCITIES,
    REGIONS,
    ZONES,
    STREETS,
    COMPANIES,
    BANKS,
    UNIVERSITIES,
    JOB_TITLES,
    SUBJECTS,
    SENTENCES,
    PARAGRAPHS,
    generatePhone,
    generateEthiopianDate,
    createPersona,
    generate
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.dataAm;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
