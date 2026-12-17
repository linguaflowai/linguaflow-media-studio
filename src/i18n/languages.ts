export interface AppLanguageMeta {
  code: string;
  name: string;
  native: string;
  rtl: boolean;
}

export const SUPPORTED_LANGUAGES: readonly AppLanguageMeta[] = [
  { code: 'en', name: 'English', native: 'English', rtl: false },
  { code: 'de', name: 'German', native: 'Deutsch', rtl: false },
  { code: 'fr', name: 'French', native: 'Français', rtl: false },
  { code: 'es', name: 'Spanish', native: 'Español', rtl: false },
  { code: 'it', name: 'Italian', native: 'Italiano', rtl: false },
  { code: 'pt', name: 'Portuguese', native: 'Português', rtl: false },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', rtl: false },
  { code: 'sv', name: 'Swedish', native: 'Svenska', rtl: false },
  { code: 'da', name: 'Danish', native: 'Dansk', rtl: false },
  { code: 'nb', name: 'Norwegian Bokmål', native: 'Norsk bokmål', rtl: false },
  { code: 'fi', name: 'Finnish', native: 'Suomi', rtl: false },
  { code: 'pl', name: 'Polish', native: 'Polski', rtl: false },
  { code: 'cs', name: 'Czech', native: 'Čeština', rtl: false },
  { code: 'sk', name: 'Slovak', native: 'Slovenčina', rtl: false },
  { code: 'hu', name: 'Hungarian', native: 'Magyar', rtl: false },
  { code: 'ro', name: 'Romanian', native: 'Română', rtl: false },
  { code: 'bg', name: 'Bulgarian', native: 'Български', rtl: false },
  { code: 'el', name: 'Greek', native: 'Ελληνικά', rtl: false },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', rtl: false },
  { code: 'ru', name: 'Russian', native: 'Русский', rtl: false },
  { code: 'uk', name: 'Ukrainian', native: 'Українська', rtl: false },
  { code: 'sr', name: 'Serbian (Cyrillic)', native: 'Српски', rtl: false },
  { code: 'hr', name: 'Croatian', native: 'Hrvatski', rtl: false },
  { code: 'sl', name: 'Slovenian', native: 'Slovenščina', rtl: false },
  { code: 'lt', name: 'Lithuanian', native: 'Lietuvių', rtl: false },
  { code: 'lv', name: 'Latvian', native: 'Latviešu', rtl: false },
  { code: 'et', name: 'Estonian', native: 'Eesti', rtl: false },
  { code: 'is', name: 'Icelandic', native: 'Íslenska', rtl: false },
  { code: 'ca', name: 'Catalan', native: 'Català', rtl: false },
  { code: 'eu', name: 'Basque', native: 'Euskara', rtl: false },
  { code: 'gl', name: 'Galician', native: 'Galego', rtl: false },
  { code: 'sq', name: 'Albanian', native: 'Shqip', rtl: false },
  { code: 'mk', name: 'Macedonian', native: 'Македонски', rtl: false },
  { code: 'bs', name: 'Bosnian', native: 'Bosanski', rtl: false },
  { code: 'ar', name: 'Arabic', native: 'العربية', rtl: true },
  { code: 'he', name: 'Hebrew', native: 'עברית', rtl: true },
  { code: 'fa', name: 'Persian', native: 'فارسی', rtl: true },
  { code: 'ur', name: 'Urdu', native: 'اردو', rtl: true },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', rtl: false },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', rtl: false },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', rtl: false },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', rtl: false },
  { code: 'mr', name: 'Marathi', native: 'मराठी', rtl: false },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', rtl: false },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', rtl: false },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', rtl: false },
  { code: 'pa', name: 'Punjabi (Gurmukhi)', native: 'ਪੰਜਾਬੀ', rtl: false },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', rtl: false },
  { code: 'si', name: 'Sinhala', native: 'සිංහල', rtl: false },
  { code: 'th', name: 'Thai', native: 'ไทย', rtl: false },
  { code: 'vi', name: 'Vietnamese', native: 'Tiếng Việt', rtl: false },
  { code: 'id', name: 'Indonesian', native: 'Bahasa Indonesia', rtl: false },
  { code: 'ms', name: 'Malay', native: 'Bahasa Melayu', rtl: false },
  { code: 'fil', name: 'Filipino', native: 'Filipino', rtl: false },
  { code: 'zh', name: 'Chinese (Simplified)', native: '简体中文', rtl: false },
  { code: 'zh-Hant', name: 'Chinese (Traditional)', native: '繁體中文', rtl: false },
  { code: 'ja', name: 'Japanese', native: '日本語', rtl: false },
  { code: 'ko', name: 'Korean', native: '한국어', rtl: false },
  { code: 'km', name: 'Khmer', native: 'ភាសាខ្មែរ', rtl: false },
  { code: 'my', name: 'Burmese', native: 'မြန်မာ', rtl: false },
  { code: 'ka', name: 'Georgian', native: 'ქართული', rtl: false },
  { code: 'hy', name: 'Armenian', native: 'Հայերեն', rtl: false },
  { code: 'az', name: 'Azerbaijani', native: 'Azərbaycanca', rtl: false },
  { code: 'kk', name: 'Kazakh', native: 'Қазақша', rtl: false },
  { code: 'sw', name: 'Swahili', native: 'Kiswahili', rtl: false },
  { code: 'af', name: 'Afrikaans', native: 'Afrikaans', rtl: false },
  { code: 'am', name: 'Amharic', native: 'አማርኛ', rtl: false },
  { code: 'uz', name: 'Uzbek', native: 'Oʻzbekcha', rtl: false },
] as const;

export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGES)[number]['code'];

const LANGUAGE_MAP = new Map<string, AppLanguageMeta>(
  SUPPORTED_LANGUAGES.map((lang) => [lang.code.toLowerCase(), lang])
);

export function getLanguageMeta(code: string): AppLanguageMeta | undefined {
  return LANGUAGE_MAP.get(code.toLowerCase());
}

export function isSupportedLanguageCode(code: string): code is SupportedLanguageCode {
  return LANGUAGE_MAP.has(code.toLowerCase());
}
