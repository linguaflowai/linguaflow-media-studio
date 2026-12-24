import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AiKeySettings } from '@/components/settings/AiKeySettings';
import { LicensesModal } from '@/components/settings/LicensesModal';
import { ThemeEditorModal } from '@/components/settings/ThemeEditorModal';
import { GENERATED_LICENSES } from '@/constants/licensesData';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from '@/i18n/languages';
import { getLanguageFlag } from '@/i18n/flags';
import {
  loadSavedLanguagePreference,
  setLanguagePreference,
} from '@/i18n';

// Rückfall, falls die Adressen nicht aus app.config.ts kommen.
const LEGAL_BASE = 'https://linguaflowai.github.io/linguaflow-recht/Media-Studio/';

export const SettingsScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const {
    status,
    purchaseEvent,
    clearPurchaseEvent,
    hasFullAccess,
    productPriceLabel,
    isBusy,
    purchasePro,
    restorePurchases,
    toggleDeveloperBypass,
  } = usePurchase();

  // Reiner Entwickler-Modus: Vollzugriff ohne echten Kauf.
  const isDevModeOnly = status.devBypassActive && !status.isProUnlocked;

  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [licensesModalVisible, setLicensesModalVisible] = useState(false);
  const devTapCountRef = useRef(0);
  const devTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appVersion = Constants.expoConfig?.version || '1.0.0';
  const isGerman = i18n.language.startsWith('de');

  const privacyUrl = isGerman
    ? (Constants.expoConfig?.extra?.privacyUrlDe as string | undefined) ||
      `${LEGAL_BASE}datenschutz`
    : (Constants.expoConfig?.extra?.privacyUrlEn as string | undefined) ||
      `${LEGAL_BASE}privacy`;

  const imprintUrl = isGerman
    ? (Constants.expoConfig?.extra?.imprintUrlDe as string | undefined) ||
      `${LEGAL_BASE}impressum`
    : (Constants.expoConfig?.extra?.imprintUrlEn as string | undefined) ||
      `${LEGAL_BASE}imprint`;

  const currentLangMeta = getLanguageMeta(i18n.language);

  // Gespeicherte Wahl: 'system' oder ein Sprachcode
  const [langPref, setLangPref] = useState<string>('system');

  useEffect(() => {
    loadSavedLanguagePreference()
      .then(setLangPref)
      .catch(() => {});
  }, []);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter((lang) => {
      return (
        lang.native.toLowerCase().includes(q) ||
        lang.name.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
      );
    });
  }, [langSearch]);

  const handleSelectLanguage = async (
    pref: Parameters<typeof setLanguagePreference>[0]
  ) => {
    setLangPref(pref);
    await setLanguagePreference(pref);
    setLangModalVisible(false);
  };

  // Rückmeldungen zum Kauf (Erfolg, Abbruch, Produkt nicht geladen, Fehler)
  useEffect(() => {
    if (!purchaseEvent) return;
    const isStale = Date.now() - purchaseEvent.timestampMs > 30000;
    clearPurchaseEvent();
    if (isStale) return;

    switch (purchaseEvent.type) {
      case 'success':
        Alert.alert(t('common.success'), t('settings.pro.purchaseSuccess'));
        break;
      case 'cancelled':
        Alert.alert(t('settings.title'), t('settings.pro.purchaseCancelled'));
        break;
      case 'productUnavailable':
        Alert.alert(t('common.error'), t('settings.pro.productUnavailable'));
        break;
      case 'pending':
        Alert.alert(t('settings.pro.pendingTitle'), t('settings.pro.pendingText'));
        break;
      default:
        // Technische Rohmeldung nur ins Log, dem Nutzer eine verständliche zeigen.
        if (purchaseEvent.message) {
          console.warn('[Billing]', purchaseEvent.message);
        }
        Alert.alert(t('common.error'), t('settings.pro.billingError'));
        break;
    }
  }, [purchaseEvent, clearPurchaseEvent, t]);

  const handlePurchase = async () => {
    await purchasePro();
  };

  const handleRestore = async () => {
    const res = await restorePurchases();
    if (!res.ok) {
      console.warn('[Billing]', res.error);
      Alert.alert(t('common.error'), t('settings.pro.billingError'));
      return;
    }
    if (res.restored) {
      Alert.alert(t('common.success'), t('settings.pro.unlockedTitle'));
    } else if (res.pending) {
      Alert.alert(t('settings.pro.pendingTitle'), t('settings.pro.pendingText'));
    } else {
      Alert.alert(
        t('settings.pro.restoreNoneTitle'),
        t('settings.pro.restoreNoneText')
      );
    }
  };

  useEffect(() => {
    return () => {
      if (devTapTimerRef.current) {
        clearTimeout(devTapTimerRef.current);
      }
    };
  }, []);

  // 7x Tippen auf die Überschrift schaltet den Entwickler-Modus um.
  // Der Zähler wird zurückgesetzt, wenn ca. 2 Sekunden lang nicht getippt wird.
  const handleTitleTap = useCallback(async () => {
    if (!status.devUnlockAllowed) return;

    if (devTapTimerRef.current) {
      clearTimeout(devTapTimerRef.current);
      devTapTimerRef.current = null;
    }
    devTapCountRef.current += 1;

    if (devTapCountRef.current >= 7) {
      devTapCountRef.current = 0;
      const active = await toggleDeveloperBypass();
      Alert.alert(
        t('settings.title'),
        active
          ? t('settings.pro.devBypassEnabled')
          : t('settings.pro.devBypassDisabled')
      );
      return;
    }

    devTapTimerRef.current = setTimeout(() => {
      devTapCountRef.current = 0;
      devTapTimerRef.current = null;
    }, 2000);
  }, [t, toggleDeveloperBypass, status.devUnlockAllowed]);

  const openExternalUrl = async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      }
    } catch {
      // Ignore invalid external URL
    }
  };
  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleTitleTap}
          accessibilityRole="header"
          style={styles.headerTapArea}
        >
          <Text
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(22),
              fontWeight: '800',
            }}
          >
            {t('settings.title')}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text
          style={[
            styles.sectionHeader,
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
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <View style={styles.rowBetween}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(16),
                  fontWeight: '800',
                }}
              >
                {isDevModeOnly
                  ? t('settings.pro.devModeTitle')
                  : status.isProUnlocked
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
                {isDevModeOnly
                  ? t('settings.pro.devModeSubtitle')
                  : status.isProUnlocked
                  ? t('settings.pro.unlockedSubtitle')
                  : `${t('settings.pro.trialDaysLeft', {
                      count: status.daysRemaining,
                    })} · ${t('settings.pro.trialQuota', {
                      editsUsed: status.editsUsed,
                      editsLimit: status.editsLimit,
                      exportsUsed: status.exportsUsed,
                      exportsLimit: status.exportsLimit,
                    })}`}
              </Text>
            </View>
            <Ionicons
              name={hasFullAccess ? 'shield-checkmark' : 'lock-closed'}
              size={28}
              color={hasFullAccess ? theme.colors.success : theme.colors.warning}
            />
          </View>

          {!status.isProUnlocked && (
            <View style={styles.proBtnRow}>
              <TouchableOpacity
                disabled={isBusy}
                onPress={handlePurchase}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor: theme.colors.primary,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                  },
                ]}
              >
                <Text
                  numberOfLines={2}
                  style={{
                    color: theme.colors.primaryContrast,
                    fontSize: scaledFont(13),
                    fontWeight: '700',
                    textAlign: 'center',
                  }}
                >
                  {productPriceLabel
                    ? `${t('settings.pro.unlockButton')} (${productPriceLabel})`
                    : t('settings.pro.unlockButton')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={isBusy}
                onPress={handleRestore}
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
                  numberOfLines={2}
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(13),
                    fontWeight: '600',
                    textAlign: 'center',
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
            styles.sectionHeader,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.appearance')}
        </Text>
        <TouchableOpacity
          onPress={() => setThemeModalVisible(true)}
          style={[
            styles.card,
            styles.rowBetween,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <View style={styles.rowLeft}>
            <Ionicons
              name="color-palette-outline"
              size={22}
              color={theme.colors.primary}
            />
            <View>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(15),
                  fontWeight: '700',
                }}
              >
                {t('settings.theme.openEditor')}
              </Text>
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(12),
                }}
              >
                {theme.name} · {theme.borderRadius}px ·{' '}
                {Math.round(theme.fontScale * 100)}%
              </Text>
            </View>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.colors.textMuted}
          />
        </TouchableOpacity>

        <Text
          style={[
            styles.sectionHeader,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.language')}
        </Text>
        <TouchableOpacity
          onPress={() => setLangModalVisible(true)}
          style={[
            styles.card,
            styles.rowBetween,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <View style={styles.rowLeft}>
            <Ionicons
              name="language-outline"
              size={22}
              color={theme.colors.accent}
            />
            <View>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(15),
                  fontWeight: '700',
                }}
              >
                {currentLangMeta
                  ? `${getLanguageFlag(currentLangMeta.code)}  ${currentLangMeta.native}`
                  : i18n.language}
              </Text>
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(12),
                }}
              >
                {SUPPORTED_LANGUAGES.length}
              </Text>
            </View>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.colors.textMuted}
          />
        </TouchableOpacity>
        <Text
          style={[
            styles.sectionHeader,
            { color: theme.colors.textMuted, fontSize: scaledFont(12) },
          ]}
        >
          {t('settings.sections.ai')}
        </Text>
        <AiKeySettings />

        <Text
          style={[
            styles.sectionHeader,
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
            },
          ]}
        >
          <TouchableOpacity
            onPress={() => openExternalUrl(privacyUrl)}
            style={styles.legalRow}
          >
            <Ionicons
              name="shield-outline"
              size={20}
              color={theme.colors.primary}
            />
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(14),
                fontWeight: '600',
                flex: 1,
              }}
            >
              {t('settings.legal.privacyPolicy')}
            </Text>
            <Ionicons
              name="open-outline"
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>

          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          <TouchableOpacity
            onPress={() => openExternalUrl(imprintUrl)}
            style={styles.legalRow}
          >
            <Ionicons
              name="document-text-outline"
              size={20}
              color={theme.colors.primary}
            />
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(14),
                fontWeight: '600',
                flex: 1,
              }}
            >
              {t('settings.legal.imprint')}
            </Text>
            <Ionicons
              name="open-outline"
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>

          <View
            style={[styles.divider, { backgroundColor: theme.colors.border }]}
          />

          <TouchableOpacity
            onPress={() => setLicensesModalVisible(true)}
            style={styles.legalRow}
          >
            <Ionicons
              name="code-slash-outline"
              size={20}
              color={theme.colors.accent}
            />
            <View style={{ flex: 1 }}>
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(14),
                  fontWeight: '600',
                }}
              >
                {t('settings.legal.openSourceLicenses')}
              </Text>
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(11),
                }}
              >
                {t('settings.legal.licensesSubtitle')} ({GENERATED_LICENSES.length})
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>

          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(11),
              marginTop: 10,
            }}
          >
            {t('settings.legal.localOnlyNote')}
          </Text>
        </View>

        <View style={styles.versionFooter}>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
            }}
          >
            {t('app.name')} · {t('settings.versionLabel', { version: appVersion })}
          </Text>
        </View>
      </ScrollView>

      <ThemeEditorModal
        visible={themeModalVisible}
        onClose={() => setThemeModalVisible(false)}
      />

      <LicensesModal
        visible={licensesModalVisible}
        onClose={() => setLicensesModalVisible(false)}
      />

      <Modal
        visible={langModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLangModalVisible(false)}
      >
        <SafeAreaProvider>
          <SafeAreaView
            edges={['top', 'bottom']}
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
                  fontSize: scaledFont(16),
                  fontWeight: '700',
                }}
              >
                {t('settings.sections.language')}
              </Text>
              <TouchableOpacity onPress={() => setLangModalVisible(false)}>
                <Ionicons name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <TextInput
              value={langSearch}
              onChangeText={setLangSearch}
              placeholder={t('common.search')}
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.langSearchInput,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius,
                  color: theme.colors.text,
                  fontSize: scaledFont(14),
                },
              ]}
            />

            <FlatList
              data={filteredLanguages}
              keyExtractor={(item) => item.code}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 24 }}
              extraData={langPref}
              ListHeaderComponent={
                langSearch.trim() ? null : (
                  <TouchableOpacity
                    onPress={() => handleSelectLanguage('system')}
                    style={[
                      styles.langRow,
                      {
                        backgroundColor:
                          langPref === 'system'
                            ? theme.colors.surfaceElevated
                            : theme.colors.surface,
                        borderColor:
                          langPref === 'system'
                            ? theme.colors.primary
                            : theme.colors.border,
                        borderRadius: Math.max(8, theme.borderRadius - 2),
                      },
                    ]}
                  >
                    <Ionicons
                      name="phone-portrait-outline"
                      size={20}
                      color={theme.colors.text}
                      style={{ marginRight: 12 }}
                    />
                    <Text
                      style={{
                        flex: 1,
                        color: theme.colors.text,
                        fontSize: scaledFont(15),
                        fontWeight: '700',
                      }}
                    >
                      {t('settings.language.system')}
                    </Text>
                    {langPref === 'system' && (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={theme.colors.primary}
                      />
                    )}
                  </TouchableOpacity>
                )
              }
              renderItem={({ item }) => {
                const selected = langPref === item.code;
                return (
                  <TouchableOpacity
                    onPress={() =>
                      handleSelectLanguage(
                        item.code as Parameters<typeof setLanguagePreference>[0]
                      )
                    }
                    style={[
                      styles.langRow,
                      {
                        backgroundColor: selected
                          ? theme.colors.surfaceElevated
                          : theme.colors.surface,
                        borderColor: selected
                          ? theme.colors.primary
                          : theme.colors.border,
                        borderRadius: Math.max(8, theme.borderRadius - 2),
                      },
                    ]}
                  >
                    <Text
                      style={{ fontSize: scaledFont(20), marginRight: 12 }}
                    >
                      {getLanguageFlag(item.code)}
                    </Text>
                    <Text
                      style={{
                        flex: 1,
                        color: theme.colors.text,
                        fontSize: scaledFont(15),
                        fontWeight: '700',
                      }}
                    >
                      {item.native}
                    </Text>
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
        </SafeAreaProvider>
      </Modal>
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
  headerTapArea: {
    alignSelf: 'flex-start',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 90,
  },
  sectionHeader: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginTop: 14,
    marginBottom: 8,
  },
  card: {
    borderWidth: 1,
    padding: 14,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  proBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  primaryBtn: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  secondaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 4,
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
  langSearchInput: {
    margin: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
});
