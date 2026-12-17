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

import af from './locales/af.json';
import am from './locales/am.json';
import ar from './locales/ar.json';
import az from './locales/az.json';
import bg from './locales/bg.json';
import bn from './locales/bn.json';
import bs from './locales/bs.json';
import ca from './locales/ca.json';
import cs from './locales/cs.json';
import da from './locales/da.json';
import de from './locales/de.json';
import el from './locales/el.json';
import en from './locales/en.json';
import es from './locales/es.json';
import et from './locales/et.json';
import eu from './locales/eu.json';
import fa from './locales/fa.json';
import fi from './locales/fi.json';
import fil from './locales/fil.json';
import fr from './locales/fr.json';
import gl from './locales/gl.json';
import gu from './locales/gu.json';
import he from './locales/he.json';
import hi from './locales/hi.json';
import hr from './locales/hr.json';
import hu from './locales/hu.json';
import hy from './locales/hy.json';
import id from './locales/id.json';
import is from './locales/is.json';
import it from './locales/it.json';
import ja from './locales/ja.json';
import ka from './locales/ka.json';
import kk from './locales/kk.json';
import km from './locales/km.json';
import kn from './locales/kn.json';
import ko from './locales/ko.json';
import lt from './locales/lt.json';
import lv from './locales/lv.json';
import mk from './locales/mk.json';
import ml from './locales/ml.json';
import mr from './locales/mr.json';
import ms from './locales/ms.json';
import my from './locales/my.json';
import nb from './locales/nb.json';
import ne from './locales/ne.json';
import nl from './locales/nl.json';
import pa from './locales/pa.json';
import pl from './locales/pl.json';
import pt from './locales/pt.json';
import ro from './locales/ro.json';
import ru from './locales/ru.json';
import si from './locales/si.json';
import sk from './locales/sk.json';
import sl from './locales/sl.json';
import sq from './locales/sq.json';
import sr from './locales/sr.json';
import sv from './locales/sv.json';
import sw from './locales/sw.json';
import ta from './locales/ta.json';
import te from './locales/te.json';
import th from './locales/th.json';
import tr from './locales/tr.json';
import uk from './locales/uk.json';
import ur from './locales/ur.json';
import uz from './locales/uz.json';
import vi from './locales/vi.json';
import zh from './locales/zh.json';
import zhHant from './locales/zh-Hant.json';

const ALL_TRANSLATIONS: Record<SupportedLanguageCode, Record<string, unknown>> = {
  af, am, ar, az, bg, bn, bs, ca, cs, da, de, el, en, es, et, eu, fa, fi, fil, fr,
  gl, gu, he, hi, hr, hu, hy, id, is, it, ja, ka, kk, km, kn, ko, lt, lv, mk, ml,
  mr, ms, my, nb, ne, nl, pa, pl, pt, ro, ru, si, sk, sl, sq, sr, sv, sw, ta, te,
  th, tr, uk, ur, uz, vi, zh, 'zh-Hant': zhHant,
};

export const LANGUAGE_STORAGE_KEY = '@linguaflow_media_studio/language_v1';
export type LanguagePreference = 'system' | SupportedLanguageCode;

const LEGACY_CODE_ALIASES: Record<string, SupportedLanguageCode> = {
  no: 'nb',
  iw: 'he',
  in: 'id',
  tl: 'fil',
};
function buildResources(): Resource {
  const res: Resource = {};
  for (const lang of SUPPORTED_LANGUAGES) {
    res[lang.code] = {
      translation: ALL_TRANSLATIONS[lang.code] ?? en,
    };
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
