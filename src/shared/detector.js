(function (root) {
  'use strict';

  // Ethiopic Unicode blocks: Main (1200-137F), Supplement (1380-139F), Extended (2D80-2DDF)
  const ETHIOPIC_CHAR_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/;
  const ETHIOPIC_GLOBAL_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/g;
  const LATIN_GLOBAL_RE = /[A-Za-z]/g;

  // Common UI chrome/boilerplate that appears on forms regardless of question language
  const BOILERPLATE_RE = /\b(required|optional|your answer|choose|select|enter|type here|clear selection|submit|next|back)\b|\*/gi;

  function hasEthiopic(text) {
    if (!text || typeof text !== 'string') return false;
    return ETHIOPIC_CHAR_RE.test(text);
  }

  function stripBoilerplate(text) {
    if (!text || typeof text !== 'string') return '';
    return text.replace(BOILERPLATE_RE, ' ').replace(/\s+/g, ' ').trim();
  }

  function countEthiopicStats(text) {
    const cleaned = stripBoilerplate(text);
    if (!cleaned) {
      return { ethiopic: 0, latin: 0, ratio: 0 };
    }
    const ethMatches = cleaned.match(ETHIOPIC_GLOBAL_RE);
    const latMatches = cleaned.match(LATIN_GLOBAL_RE);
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
   * Weighted multi-signal language classifier ('am' | 'en').
   * Prevents <html lang="en"> or earlier English questions in a mixed form
   * from overriding an Amharic question (and vice versa).
   */
  function detectLanguage(fieldMeta, scopeContext = {}, mode = 'auto') {
    if (mode === 'am' || mode === 'en') {
      return mode;
    }

    let amScore = 0;
    let enScore = 0;

    // Tier 1 (Weight 10): Field's own visible text (label, placeholder, ariaLabel, title)
    const tier1Text = stripBoilerplate(
      [fieldMeta?.label, fieldMeta?.placeholder, fieldMeta?.ariaLabel, fieldMeta?.title]
        .filter(Boolean)
        .join(' ')
    );
    const t1 = countEthiopicStats(tier1Text);
    if (t1.ethiopic > 0) {
      amScore += 10;
    } else if (t1.latin >= 2) {
      enScore += 10;
    }

    // Tier 2 (Weight 6): Nearest question container / heading text
    const tier2Text = stripBoilerplate(fieldMeta?.nearbyText || '');
    const t2 = countEthiopicStats(tier2Text);
    if (t2.ethiopic > 0) {
      amScore += 6;
    } else if (t2.latin >= 3) {
      enScore += 6;
    }

    // Tier 3 (Weight 2): Form-level context (only matters when Tier 1 & 2 are empty, e.g. name="city" with no label)
    if (isAmharicLangTag(fieldMeta?.lang) || isAmharicLangTag(scopeContext.formLang)) {
      amScore += 3;
    } else if (isEnglishLangTag(fieldMeta?.lang) || isEnglishLangTag(scopeContext.formLang)) {
      enScore += 2;
    }

    if (scopeContext.formText) {
      const formStats = countEthiopicStats(scopeContext.formText);
      if (formStats.ethiopic >= 3 && formStats.ratio >= 0.15) {
        amScore += 3;
      } else if (formStats.latin >= 10 && formStats.ethiopic === 0) {
        enScore += 2;
      }
    }

    // Tier 4 (Weight 1): Page-level fallback
    if (isAmharicLangTag(scopeContext.pageLang)) {
      amScore += 1;
    } else if (scopeContext.pageText) {
      const pageStats = countEthiopicStats(scopeContext.pageText);
      if (pageStats.ethiopic >= 8 && pageStats.ratio >= 0.18) {
        amScore += 1;
      }
    }

    return amScore > enScore ? 'am' : 'en';
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.detector = {
    hasEthiopic,
    stripBoilerplate,
    countEthiopicStats,
    isAmharicLangTag,
    detectLanguage
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.detector;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
