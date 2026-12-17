import { I18nManager } from 'react-native';
import i18n, { Resource } from 'i18next';
import { initReactI18next } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import {
  getLanguageMeta,
  isSupportedLanguageCode,
  SUPPORTED_LANGUAGES,
  SupportedLanguageCode,
} from './languages';
import de from './locales/de.json';
import en from './locales/en.json';

export const LANGUAGE_STORAGE_KEY = '@linguaflow_media_studio/language_v1';
export type LanguagePreference = 'system' | SupportedLanguageCode;

const LEGACY_CODE_ALIASES: Record<string, SupportedLanguageCode> = {
  no: 'nb',
  iw: 'he',
  in: 'id',
  tl: 'fil',
};

function buildResources(): Resource {
  const res: Resource = {
    en: { translation: en },
    de: { translation: de },
  };

  for (const lang of SUPPORTED_LANGUAGES) {
    if (!res[lang.code]) {
      res[lang.code] = { translation: en };
    }
  }

  return res;
}

export function normalizeLocaleTag(tag?: string | null): SupportedLanguageCode {
  if (!tag) return 'en';
  const lower = tag.trim().toLowerCase();

  if (
    lower.startsWith('zh-hant') ||
    lower === 'zh-tw' ||
    lower === 'zh-hk' ||
    lower === 'zh-mo'
  ) {
    return 'zh-Hant';
  }
  if (lower.startsWith('zh')) {
    return 'zh';
  }

  const base = lower.split(/[-_]/)[0];
  if (base in LEGACY_CODE_ALIASES) {
    return LEGACY_CODE_ALIASES[base];
  }
  if (isSupportedLanguageCode(base)) {
    return base;
  }

  return 'en';
}

export function resolveSystemLanguage(): SupportedLanguageCode {
  const locales = Localization.getLocales();
  const first = locales[0];
  if (!first) return 'en';

  if (first.languageCode?.toLowerCase() === 'zh' && first.languageScriptCode === 'Hant') {
    return 'zh-Hant';
  }

  return normalizeLocaleTag(first.languageTag || first.languageCode);
}

function applyRtlDirection(code: SupportedLanguageCode): void {
  const meta = getLanguageMeta(code);
  const shouldBeRtl = Boolean(meta?.rtl);
  if (I18nManager.isRTL !== shouldBeRtl) {
    I18nManager.allowRTL(shouldBeRtl);
    I18nManager.forceRTL(shouldBeRtl);
  }
}

if (!i18n.isInitialized) {
  const initialLang = resolveSystemLanguage();
  applyRtlDirection(initialLang);

  i18n.use(initReactI18next).init({
    resources: buildResources(),
    lng: initialLang,
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGES.map((l) => l.code),
    compatibilityJSON: 'v4',
    interpolation: {
      escapeValue: false,
    },
  });
}

export async function loadSavedLanguagePreference(): Promise<LanguagePreference> {
  try {
    const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'system') {
      const sysLang = resolveSystemLanguage();
      applyRtlDirection(sysLang);
      if (i18n.language !== sysLang) {
        await i18n.changeLanguage(sysLang);
      }
      return 'system';
    }
    if (saved && isSupportedLanguageCode(saved)) {
      applyRtlDirection(saved);
      if (i18n.language !== saved) {
        await i18n.changeLanguage(saved);
      }
      return saved;
    }
  } catch {
    // Keep resolved system language
  }
  return 'system';
}

export async function setLanguagePreference(pref: LanguagePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, pref);
  } catch {
    // Non-critical persistence error
  }
  const target: SupportedLanguageCode =
    pref === 'system' ? resolveSystemLanguage() : pref;
  applyRtlDirection(target);
  await i18n.changeLanguage(target);
}

export function registerLocaleBundle(
  code: SupportedLanguageCode,
  translations: Record<string, unknown>
): void {
  i18n.addResourceBundle(code, 'translation', translations, true, true);
}

export default i18n;
