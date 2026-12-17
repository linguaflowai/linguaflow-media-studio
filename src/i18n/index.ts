import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Localization from 'expo-localization';
import de from './locales/de.json';
import en from './locales/en.json';

export const LANGUAGE_STORAGE_KEY = '@linguaflow_media_studio/language_v1';
export type SupportedLanguage = 'de' | 'en';
export type LanguagePreference = 'system' | SupportedLanguage;

export const resources = {
  de: { translation: de },
  en: { translation: en },
} as const;

export function resolveSystemLanguage(): SupportedLanguage {
  const locales = Localization.getLocales();
  const primary = locales[0]?.languageCode?.toLowerCase() ?? 'de';
  return primary === 'en' ? 'en' : 'de';
}

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: resolveSystemLanguage(),
    fallbackLng: 'en',
    compatibilityJSON: 'v4',
    interpolation: {
      escapeValue: false,
    },
  });
}

export async function loadSavedLanguagePreference(): Promise<LanguagePreference> {
  try {
    const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'de' || saved === 'en' || saved === 'system') {
      const target = saved === 'system' ? resolveSystemLanguage() : saved;
      if (i18n.language !== target) {
        await i18n.changeLanguage(target);
      }
      return saved;
    }
  } catch {
    // Ignore storage read errors and keep system default
  }
  return 'system';
}

export async function setLanguagePreference(pref: LanguagePreference): Promise<void> {
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, pref);
  } catch {
    // Ignore storage write errors
  }
  const target = pref === 'system' ? resolveSystemLanguage() : pref;
  await i18n.changeLanguage(target);
}

export default i18n;
