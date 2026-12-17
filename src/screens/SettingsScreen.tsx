import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { LicensesModal } from '@/components/settings/LicensesModal';
import { ThemeEditorModal } from '@/components/settings/ThemeEditorModal';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import {
  LanguagePreference,
  loadSavedLanguagePreference,
  setLanguagePreference,
} from '@/i18n';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from '@/i18n/languages';

interface SettingsScreenProps {
  paywallTriggerSignal?: number;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = () => {
  const { t, i18n } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const {
    status,
    hasFullAccess,
    productPriceLabel,
    isBusy,
    purchasePro,
    restorePurchases,
    toggleDeveloperBypass,
  } = usePurchase();

  const [themeEditorVisible, setThemeEditorVisible] = useState(false);
  const [licensesVisible, setLicensesVisible] = useState(false);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [languagePref, setLanguagePref] = useState<LanguagePreference>('system');
  const [langSearch, setLangSearch] = useState('');

  const versionTapCountRef = useRef(0);
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    loadSavedLanguagePreference().then(setLanguagePref);
  }, []);

  const appVersion = Constants.expoConfig?.version || '1.0.0';

  const currentLanguageLabel = useMemo(() => {
    if (languagePref === 'system') {
      const activeMeta = getLanguageMeta(i18n.language);
      return `${t('settings.language.system')} (${activeMeta?.native ?? i18n.language})`;
    }
    const meta = getLanguageMeta(languagePref);
    return meta ? `${meta.native} (${meta.name})` : languagePref;
  }, [languagePref, i18n.language, t]);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (item) =>
        item.native.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const handleSelectLanguage = async (pref: LanguagePreference) => {
    setLanguagePref(pref);
    await setLanguagePreference(pref);
    setLanguageModalVisible(false);
  };

  const openLegalUrl = (type: 'privacy' | 'imprint') => {
    const isGerman = i18n.language.toLowerCase().startsWith('de');
    const extra = Constants.expoConfig?.extra ?? {};
    const url =
      type === 'privacy'
        ? isGerman
          ? (extra.privacyUrlDe as string)
          : (extra.privacyUrlEn as string)
        : isGerman
          ? (extra.imprintUrlDe as string)
          : (extra.imprintUrlEn as string);

    if (url) {
      Linking.openURL(url).catch(() => {});
    }
  };

  const handleVersionTap = async () => {
    versionTapCountRef.current += 1;
    if (versionTapTimerRef.current) {
      clearTimeout(versionTapTimerRef.current);
    }
    versionTapTimerRef.current = setTimeout(() => {
      versionTapCountRef.current = 0;
    }, 2500);

    if (versionTapCountRef.current >= 7) {
      versionTapCountRef.current = 0;
      const nextState = await toggleDeveloperBypass();
      Alert.alert(
        t('app.name'),
        nextState
          ? t('settings.pro.devBypassEnabled')
          : t('settings.pro.devBypassDisabled')
      );
    }
  };

  const handlePurchase = async () => {
    const res = await purchasePro();
    if (!res.ok && res.error) {
      Alert.alert(t('common.error'), res.error);
    }
  };

  const handleRestore = async () => {
    const res = await restorePurchases();
    if (!res.ok && res.error) {
      Alert.alert(t('common.error'), res.error);
    } else if (res.restored) {
      Alert.alert(t('common.success'), t('settings.pro.unlockedTitle'));
    }
  };
  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.header}>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: scaledFont(22),
            fontWeight: '800',
          }}
        >
          {t('settings.title')}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text
          style={[
            styles.groupTitle,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.proVersion')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: hasFullAccess ? theme.colors.border : theme.colors.warning,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(16),
                  fontWeight: '700',
                }}
              >
                {status.isProUnlocked || status.devBypassActive
                  ? t('settings.pro.unlockedTitle')
                  : status.isTrialExpired
                    ? t('settings.pro.trialExpired')
                    : t('settings.pro.trialTitle')}
              </Text>
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(12),
                  marginTop: 4,
                }}
              >
                {status.isProUnlocked || status.devBypassActive
                  ? t('settings.pro.unlockedSubtitle')
                  : `${t('settings.pro.trialDaysLeft', { count: status.daysRemaining })} · ${t(
                      'settings.pro.trialQuota',
                      {
                        editsUsed: status.editsUsed,
                        editsLimit: status.editsLimit,
                        exportsUsed: status.exportsUsed,
                        exportsLimit: status.exportsLimit,
                      }
                    )}`}
              </Text>
            </View>
            <Ionicons
              name={hasFullAccess ? 'shield-checkmark' : 'lock-closed'}
              size={26}
              color={hasFullAccess ? theme.colors.success : theme.colors.warning}
            />
          </View>

          {!status.isProUnlocked && (
            <View style={styles.proActionsRow}>
              <TouchableOpacity
                onPress={handlePurchase}
                disabled={isBusy}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: theme.colors.primary,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.primaryContrast,
                    fontSize: scaledFont(13),
                    fontWeight: '700',
                  }}
                >
                  {productPriceLabel
                    ? `${t('settings.pro.unlockButton')} (${productPriceLabel})`
                    : t('settings.pro.unlockButton')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleRestore}
                disabled={isBusy}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(13),
                    fontWeight: '600',
                  }}
                >
                  {t('settings.pro.restoreButton')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <Text
          style={[
            styles.groupTitle,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.appearance')}
        </Text>
        <TouchableOpacity
          onPress={() => setThemeEditorVisible(true)}
          style={[
            styles.navCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <Ionicons name="color-palette-outline" size={22} color={theme.colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.text, fontSize: scaledFont(15), fontWeight: '600' }}>
              {t('settings.theme.openEditor')}
            </Text>
            <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
              {theme.name} · {theme.borderRadius}px · {Math.round(theme.fontScale * 100)}%
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.colors.textMuted} />
        </TouchableOpacity>

        <Text
          style={[
            styles.groupTitle,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.language')}
        </Text>
        <TouchableOpacity
          onPress={() => setLanguageModalVisible(true)}
          style={[
            styles.navCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <Ionicons name="language-outline" size={22} color={theme.colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.colors.text, fontSize: scaledFont(15), fontWeight: '600' }}>
              {currentLanguageLabel}
            </Text>
            <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
              {SUPPORTED_LANGUAGES.length} Sprachen verfügbar
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.colors.textMuted} />
        </TouchableOpacity>

        <Text
          style={[
            styles.groupTitle,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.legal')}
        </Text>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
              paddingVertical: 4,
            },
          ]}
        >
          <TouchableOpacity onPress={() => openLegalUrl('privacy')} style={styles.legalRow}>
            <Ionicons name="shield-outline" size={20} color={theme.colors.primary} />
            <Text style={{ color: theme.colors.text, fontSize: scaledFont(14), flex: 1 }}>
              {t('settings.legal.privacyPolicy')}
            </Text>
            <Ionicons name="open-outline" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity onPress={() => openLegalUrl('imprint')} style={styles.legalRow}>
            <Ionicons name="document-text-outline" size={20} color={theme.colors.primary} />
            <Text style={{ color: theme.colors.text, fontSize: scaledFont(14), flex: 1 }}>
              {t('settings.legal.imprint')}
            </Text>
            <Ionicons name="open-outline" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setLicensesVisible(true)} style={styles.legalRow}>
            <Ionicons name="code-slash-outline" size={20} color={theme.colors.primary} />
            <Text style={{ color: theme.colors.text, fontSize: scaledFont(14), flex: 1 }}>
              {t('settings.legal.openSourceLicenses')}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>
        </View>

        <Text
          style={{
            color: theme.colors.textMuted,
            fontSize: scaledFont(12),
            textAlign: 'center',
            marginTop: 8,
            paddingHorizontal: 12,
          }}
        >
          {t('settings.legal.localOnlyNote')}
        </Text>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleVersionTap}
          style={styles.versionFooter}
        >
          <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
            {t('app.name')} · {t('settings.versionLabel', { version: appVersion })}
          </Text>
        </TouchableOpacity>
      </ScrollView>
      <Modal
        visible={languageModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLanguageModalVisible(false)}
      >
        <SafeAreaView
          style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
        >
          <View
            style={[
              styles.modalHeader,
              { borderBottomColor: theme.colors.border },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(17),
                fontWeight: '700',
              }}
            >
              {t('settings.sections.language')}
            </Text>
            <TouchableOpacity onPress={() => setLanguageModalVisible(false)}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.langSearchBox,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.borderRadius,
              },
            ]}
          >
            <Ionicons name="search" size={17} color={theme.colors.textMuted} />
            <TextInput
              value={langSearch}
              onChangeText={setLangSearch}
              placeholder={t('common.search')}
              placeholderTextColor={theme.colors.textMuted}
              style={{
                flex: 1,
                color: theme.colors.text,
                fontSize: scaledFont(14),
                paddingVertical: 7,
              }}
            />
          </View>

          <FlatList
            data={[{ code: 'system', name: 'System', native: t('settings.language.system'), rtl: false }, ...filteredLanguages]}
            keyExtractor={(item) => item.code}
            contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 32 }}
            renderItem={({ item }) => {
              const selected = languagePref === item.code;
              return (
                <TouchableOpacity
                  onPress={() => handleSelectLanguage(item.code as LanguagePreference)}
                  style={[
                    styles.langRow,
                    {
                      backgroundColor: selected
                        ? theme.colors.surfaceElevated
                        : theme.colors.surface,
                      borderColor: selected
                        ? theme.colors.primary
                        : theme.colors.border,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: theme.colors.text,
                        fontSize: scaledFont(14),
                        fontWeight: selected ? '700' : '600',
                      }}
                    >
                      {item.native}
                    </Text>
                    {item.code !== 'system' && (
                      <Text
                        style={{
                          color: theme.colors.textMuted,
                          fontSize: scaledFont(12),
                        }}
                      >
                        {item.name} ({item.code})
                      </Text>
                    )}
                  </View>
                  {selected && (
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={theme.colors.primary}
                    />
                  )}
                </TouchableOpacity>
              );
            }}
          />
        </SafeAreaView>
      </Modal>

      <ThemeEditorModal
        visible={themeEditorVisible}
        onClose={() => setThemeEditorVisible(false)}
      />

      <LicensesModal
        visible={licensesVisible}
        onClose={() => setLicensesVisible(false)}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  groupTitle: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 6,
    marginTop: 10,
  },
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  proActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  primaryBtn: {
    flex: 2,
    paddingVertical: 11,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 8,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  versionFooter: {
    alignItems: 'center',
    paddingVertical: 22,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  langSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
});
