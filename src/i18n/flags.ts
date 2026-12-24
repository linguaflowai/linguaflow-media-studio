// Ländercode je Sprache für die Flagge in der Sprachauswahl.
const LANGUAGE_COUNTRY: Record<string, string> = {
  en: 'GB', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', pt: 'PT', nl: 'NL', sv: 'SE',
  da: 'DK', nb: 'NO', fi: 'FI', pl: 'PL', cs: 'CZ', sk: 'SK', hu: 'HU', ro: 'RO',
  bg: 'BG', el: 'GR', tr: 'TR', ru: 'RU', uk: 'UA', sr: 'RS', hr: 'HR', sl: 'SI',
  lt: 'LT', lv: 'LV', et: 'EE', is: 'IS', ca: 'ES', eu: 'ES', gl: 'ES', sq: 'AL',
  mk: 'MK', bs: 'BA', ar: 'SA', he: 'IL', fa: 'IR', ur: 'PK', hi: 'IN', bn: 'BD',
  ta: 'IN', te: 'IN', mr: 'IN', gu: 'IN', kn: 'IN', ml: 'IN', pa: 'IN', ne: 'NP',
  si: 'LK', th: 'TH', vi: 'VN', id: 'ID', ms: 'MY', fil: 'PH', zh: 'CN',
  'zh-Hant': 'TW', ja: 'JP', ko: 'KR', km: 'KH', my: 'MM', ka: 'GE', hy: 'AM',
  az: 'AZ', kk: 'KZ', sw: 'TZ', af: 'ZA', am: 'ET', uz: 'UZ',
};

// Flaggen bestehen aus zwei "Regional Indicator"-Zeichen (A = U+1F1E6).
export function getLanguageFlag(code: string): string {
  const country = LANGUAGE_COUNTRY[code] ?? 'UN';
  return String.fromCodePoint(
    ...[...country].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)
  );
}
