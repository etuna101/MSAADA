/**
 * Risk & self-harm keyword detection (R9).
 * Covers English, Kiswahili, and common Kenyan Sheng phrases.
 * Editable by admins via `app_config.risk_keywords` and merged with defaults.
 */

export const DEFAULT_RISK_KEYWORDS: readonly string[] = [
  // English
  'suicide',
  'kill myself',
  'end my life',
  'want to die',
  'wanna die',
  'better off dead',
  'take my life',
  'harm myself',
  'hurt myself',
  'self harm',
  'self-harm',
  'cut myself',
  'overdose',
  'hang myself',
  'no reason to live',
  'not worth living',
  'end it all',
  'goodbye forever',
  // Kiswahili
  'kujiua',
  'nitajiua',
  'nataka kufa',
  'kujidhuru',
  'nijidhuru',
  'maisha hayana maana',
  'heri nife',
  'afadhali nife',
  'kujinyonga',
  'nitajinyonga',
  // Sheng / informal Kenyan
  'nataka kuenda',
  'nimechoka na life',
  'kujimaliza',
  'najimaliza',
  'nitajimaliza',
  'siwezi endelea',
  'nataka kudie',
  'kudie',
];

export interface RiskDetectionResult {
  isRisk: boolean;
  matchedKeywords: string[];
}

function normalizeForMatching(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectRiskKeywords(
  text: string,
  extraKeywords: readonly string[] = [],
): RiskDetectionResult {
  const normalized = normalizeForMatching(text);
  if (!normalized) {
    return { isRisk: false, matchedKeywords: [] };
  }

  const allKeywords = new Set<string>();
  for (const kw of DEFAULT_RISK_KEYWORDS) {
    allKeywords.add(normalizeForMatching(kw));
  }
  for (const kw of extraKeywords) {
    const norm = normalizeForMatching(kw);
    if (norm.length >= 3) {
      allKeywords.add(norm);
    }
  }

  const matched: string[] = [];
  for (const kw of allKeywords) {
    if (!kw) continue;
    // Word-boundary match to avoid partial false positives
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i');
    if (regex.test(normalized)) {
      matched.push(kw);
    }
  }

  return {
    isRisk: matched.length > 0,
    matchedKeywords: matched,
  };
}
