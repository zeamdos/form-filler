(function (root) {
  'use strict';

  // Ethiopic Unicode blocks: Main (1200-137F), Supplement (1380-139F), Extended (2D80-2DDF)
  const ETHIOPIC_CHAR_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/;
  const ETHIOPIC_GLOBAL_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/g;
  const LATIN_GLOBAL_RE = /[A-Za-z]/g;

  function hasEthiopic(text) {
    if (!text || typeof text !== 'string') return false;
    return ETHIOPIC_CHAR_RE.test(text);
  }

  function countEthiopicStats(text) {
    if (!text || typeof text !== 'string') {
      return { ethiopic: 0, latin: 0, ratio: 0 };
    }
    const ethMatches = text.match(ETHIOPIC_GLOBAL_RE);
    const latMatches = text.match(LATIN_GLOBAL_RE);
    const ethiopic = ethMatches ? ethMatches.length : 0;
    const latin = latMatches ? latMatches.length : 0;
    const total = ethiopic + latin;
    return {
      ethiopic,
      latin,
      ratio: total > 0 ? ethiopic / total : 0
    };
  }

  function isAmharicLangTag(lang) {
    if (!lang || typeof lang !== 'string') return false;
    const norm = lang.trim().toLowerCase();
    return norm === 'am' || norm.startsWith('am-') || norm === 'ti' || norm.startsWith('ti-');
  }

  function isEnglishLangTag(lang) {
    if (!lang || typeof lang !== 'string') return false;
    const norm = lang.trim().toLowerCase();
    return norm === 'en' || norm.startsWith('en-');
  }

  /**
   * Detects whether a field should be filled in 'am' (Amharic) or 'en' (English).
   * @param {Object} fieldMeta - Extracted field metadata
   * @param {Object} scopeContext - { formText, formLang, pageText, pageLang }
   * @param {string} mode - 'auto' | 'am' | 'en'
   * @returns {'am' | 'en'}
   */
  function detectLanguage(fieldMeta, scopeContext = {}, mode = 'auto') {
    if (mode === 'am' || mode === 'en') {
      return mode;
    }

    // 1. Field-level Ethiopic text ALWAYS wins (label, placeholder, aria-label, title, nearby text)
    //    even if <html lang="en"> is set on the page.
    const fieldSignals = [
      fieldMeta?.label,
      fieldMeta?.placeholder,
      fieldMeta?.ariaLabel,
      fieldMeta?.title,
      fieldMeta?.nearbyText,
      fieldMeta?.name,
      fieldMeta?.id
    ]
      .filter(Boolean)
      .join(' ');

    if (hasEthiopic(fieldSignals)) {
      return 'am';
    }

    // 2. Explicit lang attribute on the element itself or its form
    if (isAmharicLangTag(fieldMeta?.lang) || isAmharicLangTag(scopeContext.formLang)) return 'am';

    // 3. Form-level context (e.g., Amharic labels around a Latin-named input like name="firstName")
    if (scopeContext.formText) {
      const formStats = countEthiopicStats(scopeContext.formText);
      if (formStats.ethiopic >= 3 && formStats.ratio >= 0.15) {
        return 'am';
      }
      if (formStats.latin >= 10 && formStats.ethiopic === 0) {
        return 'en';
      }
    }

    // 4. Explicit English lang on element or form (only after ruling out Ethiopic script)
    if (isEnglishLangTag(fieldMeta?.lang) || isEnglishLangTag(scopeContext.formLang)) return 'en';

    // 5. Page-level context
    if (isAmharicLangTag(scopeContext.pageLang)) return 'am';
    if (scopeContext.pageText) {
      const pageStats = countEthiopicStats(scopeContext.pageText);
      if (pageStats.ethiopic >= 8 && pageStats.ratio >= 0.18) {
        return 'am';
      }
    }

    return 'en';
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.detector = {
    hasEthiopic,
    countEthiopicStats,
    isAmharicLangTag,
    detectLanguage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.detector;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
