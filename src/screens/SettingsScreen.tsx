import React, { useMemo, useState } from 'react';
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
import { SafeAreaView } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ThemeEditorModal } from '@/components/settings/ThemeEditorModal';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import { getLanguageMeta, SUPPORTED_LANGUAGES } from '@/i18n/languages';
import { LicenseEntry } from '@/types/media';

import generatedLicenses from '../../assets/licenses.json';

export const SettingsScreen: React.FC = () => {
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

  const [themeModalVisible, setThemeModalVisible] = useState(false);
  const [langModalVisible, setLangModalVisible] = useState(false);
  const [langSearch, setLangSearch] = useState('');
  const [licensesModalVisible, setLicensesModalVisible] = useState(false);
  const [devTapCount, setDevTapCount] = useState(0);

  const appVersion = Constants.expoConfig?.version || '1.0.0';
  const isGerman = i18n.language.startsWith('de');

  const privacyUrl = isGerman
    ? (Constants.expoConfig?.extra?.privacyUrlDe as string | undefined) ||
      ['https://', 'linguaflow.app', '/datenschutz'].join('')
    : (Constants.expoConfig?.extra?.privacyUrlEn as string | undefined) ||
      ['https://', 'linguaflow.app', '/privacy'].join('');

  const imprintUrl = isGerman
    ? (Constants.expoConfig?.extra?.imprintUrlDe as string | undefined) ||
      ['https://', 'linguaflow.app', '/impressum'].join('')
    : (Constants.expoConfig?.extra?.imprintUrlEn as string | undefined) ||
      ['https://', 'linguaflow.app', '/imprint'].join('');

  const currentLangMeta = getLanguageMeta(i18n.language);

  const filteredLanguages = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return SUPPORTED_LANGUAGES;
    return SUPPORTED_LANGUAGES.filter(
      (lang) =>
        lang.nativeName.toLowerCase().includes(q) ||
        lang.englishName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const licensesList = useMemo(
    () => (Array.isArray(generatedLicenses) ? (generatedLicenses as LicenseEntry[]) : []),
    []
  );

  const handleSelectLanguage = async (code: string) => {
    await i18n.changeLanguage(code);
    setLangModalVisible(false);
  };

  const handlePurchase = async () => {
    const res = await purchasePro();
    if (!res.ok && res.error) {
      Alert.alert(t('common.error'), res.error);
    }
  };

  const handleRestore = async () => {
    const res = await restorePurchases();
    if (!res.ok) {
      Alert.alert(t('common.error'), res.error || t('common.error'));
      return;
    }
    if (res.restored) {
      Alert.alert(t('common.success'), t('settings.pro.unlockedTitle'));
    } else {
      Alert.alert(t('common.ok'), t('settings.pro.trialTitle'));
    }
  };

  const handleVersionTap = async () => {
    const next = devTapCount + 1;
    if (next >= 7) {
      setDevTapCount(0);
      const active = await toggleDeveloperBypass();
      Alert.alert(
        t('settings.sections.about'),
        active
          ? t('settings.pro.devBypassEnabled')
          : t('settings.pro.devBypassDisabled')
      );
    } else {
      setDevTapCount(next);
    }
  };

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
                  ? `${currentLangMeta.nativeName} (${currentLangMeta.englishName})`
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
                {t('settings.legal.licensesSubtitle')} ({licensesList.length})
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

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={handleVersionTap}
          style={styles.versionFooter}
        >
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
            }}
          >
            {t('app.name')} · {t('settings.versionLabel', { version: appVersion })}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <ThemeEditorModal
        visible={themeModalVisible}
        onClose={() => setThemeModalVisible(false)}
      />

      <Modal
        visible={langModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLangModalVisible(false)}
      >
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
            renderItem={({ item }) => {
              const selected = i18n.language === item.code;
              return (
                <TouchableOpacity
                  onPress={() => handleSelectLanguage(item.code)}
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
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        color: theme.colors.text,
                        fontSize: scaledFont(14),
                        fontWeight: '700',
                      }}
                    >
                      {item.nativeName}
                    </Text>
                    <Text
                      style={{
                        color: theme.colors.textMuted,
                        fontSize: scaledFont(12),
                      }}
                    >
                      {item.englishName} ({item.code})
                    </Text>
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

      <Modal
        visible={licensesModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setLicensesModalVisible(false)}
      >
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
              {t('settings.legal.openSourceLicenses')}
            </Text>
            <TouchableOpacity onPress={() => setLicensesModalVisible(false)}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <FlatList
            data={licensesList}
            keyExtractor={(item, idx) => `${item.name}_${item.version}_${idx}`}
            contentContainerStyle={{ padding: 14, paddingBottom: 30 }}
            renderItem={({ item }) => (
              <View
                style={[
                  styles.licenseRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(13),
                    fontWeight: '700',
                  }}
                >
                  {item.name} ({item.version})
                </Text>
                <Text
                  style={{
                    color: theme.colors.primary,
                    fontSize: scaledFont(12),
                    marginTop: 2,
                  }}
                >
                  {item.license} · {item.source.toUpperCase()}
                </Text>
              </View>
            )}
          />
        </SafeAreaView>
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
  licenseRow: {
    borderWidth: 1,
    padding: 11,
    marginBottom: 8,
  },
});
