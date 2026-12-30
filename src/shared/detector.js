(function (root) {
  'use strict';

  // Ethiopic Unicode blocks: Main (1200-137F), Supplement (1380-139F), Extended (2D80-2DDF)
  const ETHIOPIC_CHAR_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/;
  const ETHIOPIC_GLOBAL_RE = /[\u1200-\u137F\u1380-\u139F\u2D80-\u2DDF]/g;
  const LATIN_GLOBAL_RE = /[A-Za-z]/g;

  // Common UI chrome/boilerplate that appears on forms regardless of question language
  const BOILERPLATE_RE = /\b(required|optional|your answer|choose|select|enter|type here|clear selection|submit|next|back)\b|\*|ምረጥ|ይምረጡ|አስገባ|ግዴታ/gi;
  const AM_INTERROGATIVE_RE = /(?:^|\s)(ምን|እንዴት|የት|መቼ|ስንት|ማን|ለምን|የትኛው)(?=\s|$|[?؟])/u;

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

  function getLocalML() {
    if (root.FFEngine?.localML) return root.FFEngine.localML;
    if (typeof require === 'function') {
      try {
        return require('./local-ml');
      } catch (_) {}
    }
    return null;
  }

  /**
   * Weighted multi-signal + local ML language classifier.
   * Returns { lang: 'am' | 'en', confidence: number, needsAI: boolean, source: string }.
   */
  function detectLanguageWithConfidence(fieldMeta, scopeContext = {}, mode = 'auto') {
    if (mode === 'am' || mode === 'en') {
      return { lang: mode, confidence: 1, needsAI: false, source: 'manual' };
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
      return { lang: 'am', confidence: 0.99, needsAI: false, source: 'ethiopic-field' };
    } else if (t1.latin >= 2) {
      enScore += 10;
    }

    // Tier 2 (Weight 6): Nearest question container / heading text
    const tier2Text = stripBoilerplate(fieldMeta?.nearbyText || '');
    const t2 = countEthiopicStats(tier2Text);
    if (t2.ethiopic > 0) {
      return { lang: 'am', confidence: 0.98, needsAI: false, source: 'ethiopic-nearby' };
    } else if (t2.latin >= 3) {
      enScore += 6;
    }

    // Local ML check on Latin text (catches Romanized Amharic like "Kifle Ketema", "Yeabat Sim")
    const localML = getLocalML();
    const combinedVisible = [tier1Text, tier2Text].filter(Boolean).join(' ').trim();
    let mlResult = null;
    if (localML && combinedVisible) {
      mlResult = localML.classify(combinedVisible);
      if (mlResult.lang === 'am' && mlResult.confidence >= 0.78) {
        amScore += 18; // Overrides Latin-script bias when Romanized Amharic is strongly detected
      }
    }

    // Tier 3 (Weight 2-5): Form-level context (only matters when Tier 1 & 2 are empty, e.g. name="city" with no label)
    if (isAmharicLangTag(fieldMeta?.lang) || isAmharicLangTag(scopeContext.formLang)) {
      amScore += 5;
    } else if (isEnglishLangTag(fieldMeta?.lang) || isEnglishLangTag(scopeContext.formLang)) {
      enScore += 2;
    }

    if (scopeContext.formText) {
      const formStats = countEthiopicStats(scopeContext.formText);
      if (formStats.ethiopic >= 2 && formStats.ratio >= 0.1) {
        amScore += 5;
      } else if (formStats.latin >= 10 && formStats.ethiopic === 0) {
        enScore += 2;
      }
    }

    // Tier 4 (Weight 1-3): Page-level fallback
    if (isAmharicLangTag(scopeContext.pageLang)) {
      amScore += 3;
    } else if (scopeContext.pageText) {
      const pageStats = countEthiopicStats(scopeContext.pageText);
      if (pageStats.ethiopic >= 6 && pageStats.ratio >= 0.1) {
        amScore += 3;
      }
    }

    const lang = amScore > enScore ? 'am' : 'en';
    const totalScore = amScore + enScore;
    let confidence = 0.5;
    if (t1.ethiopic > 0 || t2.ethiopic > 0) {
      confidence = 0.98;
    } else if (mlResult && mlResult.lang === lang) {
      confidence = mlResult.confidence;
    } else if (totalScore > 0) {
      confidence = Math.min(0.95, Math.abs(amScore - enScore) / totalScore);
    }

    // Needs AI escalation if no Ethiopic script and confidence is low or text is very sparse
    const needsAI = t1.ethiopic === 0 && t2.ethiopic === 0 && (confidence < 0.75 || combinedVisible.length < 3);

    return {
      lang,
      confidence: Number(confidence.toFixed(3)),
      needsAI,
      source: mlResult ? 'local-ml' : 'heuristic'
    };
  }

  function detectLanguage(fieldMeta, scopeContext = {}, mode = 'auto') {
    return detectLanguageWithConfidence(fieldMeta, scopeContext, mode).lang;
  }

  function hasAmharicQuestion(text) {
    if (!text || typeof text !== 'string') return false;
    return AM_INTERROGATIVE_RE.test(text);
  }

  const ns = (root.FFEngine = root.FFEngine || {});
  ns.detector = {
    hasEthiopic,
    hasAmharicQuestion,
    stripBoilerplate,
    countEthiopicStats,
    isAmharicLangTag,
    detectLanguage,
    detectLanguageWithConfidence
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = ns.detector;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
