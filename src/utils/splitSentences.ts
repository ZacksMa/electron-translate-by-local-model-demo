/**
 * Split text into sentences for per-sentence translation.
 * Uses Intl.Segmenter for robust multilingual sentence boundary detection
 * (handles abbreviations, version numbers, decimals automatically).
 * Falls back to simple regex splitting if Intl.Segmenter is not available.
 */
export function splitSentences(text: string, locale = 'en'): string[] {
  if (!text || !text.trim()) return [];

  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
      const sentences = Array.from(segmenter.segment(text))
        .map(s => s.segment.trim())
        .filter(s => s.length > 0);

      if (sentences.length > 0) {
        return sentences;
      }
    }
  } catch (e) {
    console.warn('Intl.Segmenter not available, falling back to regex splitting:', e);
  }

  // Fallback: simple regex-based sentence splitting
  const sentences = text
    .split(/(?<=[。！？.!?])\s*/g)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  return sentences.length > 0 ? sentences : [text.trim()];
}

/**
 * Split text into paragraphs while preserving empty lines and formatting.
 * This maintains the original text structure for translation.
 */
export function splitParagraphs(text: string): Array<{ type: 'text' | 'empty'; content: string }> {
  if (!text) return [];

  const lines = text.split('\n');
  const paragraphs: Array<{ type: 'text' | 'empty'; content: string }> = [];
  let currentParagraph = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmedLine = line.trim();

    if (trimmedLine === '') {
      // Empty line - save current paragraph if exists, then add empty line
      if (currentParagraph.trim()) {
        paragraphs.push({ type: 'text', content: currentParagraph.trim() });
        currentParagraph = '';
      }
      paragraphs.push({ type: 'empty', content: '' });
    } else {
      // Non-empty line - add to current paragraph
      if (currentParagraph) {
        currentParagraph += ' ' + line;
      } else {
        currentParagraph = line;
      }
    }
  }

  // Don't forget the last paragraph
  if (currentParagraph.trim()) {
    paragraphs.push({ type: 'text', content: currentParagraph.trim() });
  }

  return paragraphs;
}

/**
 * Reconstruct text from translated paragraphs while preserving original formatting.
 */
export function reconstructText(
  originalParagraphs: Array<{ type: 'text' | 'empty'; content: string }>,
  translatedParagraphs: string[]
): string {
  let result = '';
  let translationIndex = 0;

  for (const para of originalParagraphs) {
    if (para.type === 'empty') {
      result += '\n';
    } else if (para.type === 'text' && translationIndex < translatedParagraphs.length) {
      result += translatedParagraphs[translationIndex] + '\n';
      translationIndex++;
    }
  }

  return result.trimEnd();
}

export function detectLocale(lang: string): string {
  const localeMap: Record<string, string> = {
    'zh': 'zh',
    'ja': 'ja',
    'ko': 'ko',
    'en': 'en',
    'fr': 'fr',
    'de': 'de',
    'es': 'es',
    'ru': 'ru',
    'pt': 'pt',
    'it': 'it',
    'nl': 'nl',
    'pl': 'pl',
    'ar': 'ar',
    'th': 'th',
    'vi': 'vi',
    'id': 'id',
    'tr': 'tr',
    'hi': 'hi',
    'sv': 'sv',
    'da': 'da',
    'fi': 'fi',
    'hu': 'hu',
    'ro': 'ro',
    'no': 'no',
    'uk': 'uk',
    'cs': 'cs',
    'et': 'et',
  };

  return localeMap[lang] || 'en';
}
