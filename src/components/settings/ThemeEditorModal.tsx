import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AppSlider } from '@/components/common/AppSlider';
import { THEME_LIMITS, THEME_PRESET_LIST } from '@/constants/themes';
import { useTheme } from '@/context/ThemeContext';
import { AppThemeColors } from '@/types/media';
import { hexToHsl, hslToHex, isValidHex } from '@/utils/colorUtils';

interface ThemeEditorModalProps {
  visible: boolean;
  onClose: () => void;
}

const EDITABLE_TOKENS: Array<keyof AppThemeColors> = [
  'primary',
  'accent',
  'background',
  'surface',
  'surfaceElevated',
  'text',
  'textMuted',
  'border',
];

export const ThemeEditorModal: React.FC<ThemeEditorModalProps> = ({
  visible,
  onClose,
}) => {
  const { t } = useTranslation();
  const {
    theme,
    selectPreset,
    updateColor,
    updateBorderRadius,
    updateFontScale,
    resetTheme,
    exportThemeJson,
    importThemeJson,
    scaledFont,
  } = useTheme();

  const [selectedToken, setSelectedToken] = useState<keyof AppThemeColors>('primary');
  const [hexInput, setHexInput] = useState(theme.colors.primary);
  const [hsl, setHsl] = useState(() => hexToHsl(theme.colors.primary));
  const [jsonBuffer, setJsonBuffer] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);

  useEffect(() => {
    const currentHex = theme.colors[selectedToken];
    setHexInput(currentHex);
    setHsl(hexToHsl(currentHex));
  }, [selectedToken, theme.colors]);

  const handleHexChange = (raw: string) => {
    setHexInput(raw);
    if (isValidHex(raw)) {
      updateColor(selectedToken, raw);
    }
  };

  const handleHslSlide = (channel: 'h' | 's' | 'l', val: number) => {
    const nextHsl = { ...hsl, [channel]: Math.round(val) };
    setHsl(nextHsl);
    const nextHex = hslToHex(nextHsl);
    setHexInput(nextHex);
    updateColor(selectedToken, nextHex);
  };

  const handleExportJson = async () => {
    const json = exportThemeJson();
    setJsonBuffer(json);
    try {
      await Share.share({ message: json });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleImportJson = () => {
    const res = importThemeJson(jsonBuffer);
    if (res.ok) {
      setShowImportBox(false);
      Alert.alert(t('common.success'), t('settings.theme.importSuccess'));
    } else {
      Alert.alert(t('common.error'), t('settings.theme.importError'));
    }
  };

  const presetLabel = (id: string) => {
    if (id === 'dark') return t('settings.theme.presetDark');
    if (id === 'light') return t('settings.theme.presetLight');
    if (id === 'amoled') return t('settings.theme.presetAmoled');
    return t('settings.theme.presetCustom');
  };
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
        >
          <View
            style={[styles.header, { borderBottomColor: theme.colors.border }]}
          >
            <TouchableOpacity onPress={resetTheme} style={styles.headerSideBtn}>
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.danger, fontSize: scaledFont(13) }}
              >
                {t('common.reset')}
              </Text>
            </TouchableOpacity>

            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(15),
                fontWeight: '700',
                flex: 1,
                marginHorizontal: 6,
                textAlign: 'center',
              }}
            >
              {t('settings.theme.openEditor')}
            </Text>

            <TouchableOpacity onPress={onClose} style={styles.headerSideBtn}>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.primary,
                  fontSize: scaledFont(14),
                  fontWeight: '700',
                }}
              >
                {t('common.close')}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <Text
              style={[
                styles.sectionLabel,
                { color: theme.colors.text, fontSize: scaledFont(15) },
              ]}
            >
              {t('settings.theme.presets')}
            </Text>

            <View style={styles.presetRow}>
              {THEME_PRESET_LIST.map((preset) => {
                const active = theme.id === preset.id;
                return (
                  <TouchableOpacity
                    key={preset.id}
                    onPress={() => selectPreset(preset.id as 'dark' | 'light' | 'amoled')}
                    style={[
                      styles.presetBtn,
                      {
                        backgroundColor: active
                          ? theme.colors.primary
                          : theme.colors.surface,
                        borderColor: active
                          ? theme.colors.primary
                          : theme.colors.border,
                        borderRadius: theme.borderRadius,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active
                          ? theme.colors.primaryContrast
                          : theme.colors.text,
                        fontSize: scaledFont(13),
                        fontWeight: '700',
                      }}
                    >
                      {presetLabel(preset.id)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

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
              <Text
                style={[
                  styles.sectionLabel,
                  { color: theme.colors.text, fontSize: scaledFont(15) },
                ]}
              >
                {t('settings.theme.colors')}
              </Text>

              <View style={styles.tokenGrid}>
                {EDITABLE_TOKENS.map((token) => {
                  const active = selectedToken === token;
                  return (
                    <TouchableOpacity
                      key={token}
                      onPress={() => setSelectedToken(token)}
                      style={[
                        styles.tokenChip,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderColor: active
                            ? theme.colors.primary
                            : theme.colors.border,
                          borderRadius: Math.max(8, theme.borderRadius - 4),
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.colorDot,
                          {
                            backgroundColor: theme.colors[token],
                            borderColor: theme.colors.border,
                          },
                        ]}
                      />
                      <Text
                        numberOfLines={1}
                        style={{
                          color: theme.colors.text,
                          fontSize: scaledFont(12),
                          fontWeight: active ? '700' : '500',
                        }}
                      >
                        {t(`settings.theme.tokens.${token}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.hexRow}>
                <View
                  style={[
                    styles.hexPreview,
                    {
                      backgroundColor: theme.colors[selectedToken],
                      borderColor: theme.colors.border,
                    },
                  ]}
                />
                <TextInput
                  value={hexInput}
                  onChangeText={handleHexChange}
                  autoCapitalize="characters"
                  maxLength={7}
                  style={[
                    styles.hexInput,
                    {
                      backgroundColor: theme.colors.background,
                      borderColor: theme.colors.border,
                      borderRadius: Math.max(8, theme.borderRadius - 4),
                      color: theme.colors.text,
                      fontSize: scaledFont(14),
                    },
                  ]}
                />
              </View>

              {(
                [
                  { key: 'h', label: t('settings.theme.hue'), max: 360, val: hsl.h },
                  { key: 's', label: t('settings.theme.saturation'), max: 100, val: hsl.s },
                  { key: 'l', label: t('settings.theme.lightness'), max: 100, val: hsl.l },
                ] as const
              ).map((ch) => (
                <View key={ch.key} style={{ marginTop: 8 }}>
                  <Text
                    style={{
                      color: theme.colors.textMuted,
                      fontSize: scaledFont(12),
                    }}
                  >
                    {ch.label}: {ch.val}
                  </Text>
                  <AppSlider
                    style={{ width: '100%', height: 32 }}
                    minimumValue={0}
                    maximumValue={ch.max}
                    value={ch.val}
                    minimumTrackTintColor={theme.colors.primary}
                    maximumTrackTintColor={theme.colors.border}
                    thumbTintColor={theme.colors.primary}
                    onValueChange={(v) => handleHslSlide(ch.key, v)}
                  />
                </View>
              ))}
            </View>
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
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(13),
                  fontWeight: '600',
                }}
              >
                {t('settings.theme.borderRadius')}: {theme.borderRadius} px
              </Text>
              <AppSlider
                style={{ width: '100%', height: 34 }}
                minimumValue={THEME_LIMITS.borderRadius.min}
                maximumValue={THEME_LIMITS.borderRadius.max}
                step={THEME_LIMITS.borderRadius.step}
                value={theme.borderRadius}
                minimumTrackTintColor={theme.colors.primary}
                maximumTrackTintColor={theme.colors.border}
                thumbTintColor={theme.colors.primary}
                onValueChange={updateBorderRadius}
              />

              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(13),
                  fontWeight: '600',
                  marginTop: 8,
                }}
              >
                {t('settings.theme.fontScale')}: {Math.round(theme.fontScale * 100)}%
              </Text>
              <AppSlider
                style={{ width: '100%', height: 34 }}
                minimumValue={THEME_LIMITS.fontScale.min}
                maximumValue={THEME_LIMITS.fontScale.max}
                step={THEME_LIMITS.fontScale.step}
                value={theme.fontScale}
                minimumTrackTintColor={theme.colors.primary}
                maximumTrackTintColor={theme.colors.border}
                thumbTintColor={theme.colors.primary}
                onValueChange={updateFontScale}
              />
            </View>

            <View style={styles.jsonBtnRow}>
              <TouchableOpacity
                onPress={handleExportJson}
                style={[
                  styles.jsonBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons name="share-outline" size={17} color={theme.colors.primary} />
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(13),
                    fontWeight: '600',
                  }}
                >
                  {t('settings.theme.exportJson')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowImportBox((prev) => !prev)}
                style={[
                  styles.jsonBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons name="code-download-outline" size={17} color={theme.colors.accent} />
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(13),
                    fontWeight: '600',
                  }}
                >
                  {t('settings.theme.importJson')}
                </Text>
              </TouchableOpacity>
            </View>

            {showImportBox && (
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
                <TextInput
                  value={jsonBuffer}
                  onChangeText={setJsonBuffer}
                  multiline
                  placeholder={t('settings.theme.importPlaceholder')}
                  placeholderTextColor={theme.colors.textMuted}
                  style={[
                    styles.jsonTextArea,
                    {
                      backgroundColor: theme.colors.background,
                      borderColor: theme.colors.border,
                      color: theme.colors.text,
                      fontSize: scaledFont(12),
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleImportJson}
                  style={[
                    styles.applyJsonBtn,
                    {
                      backgroundColor: theme.colors.primary,
                      borderRadius: Math.max(8, theme.borderRadius - 4),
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
                    {t('common.apply')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSideBtn: {
    flexShrink: 0,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  sectionLabel: {
    fontWeight: '700',
    marginBottom: 10,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  tokenGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  tokenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  colorDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1,
  },
  hexRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 6,
  },
  hexPreview: {
    width: 38,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
  },
  hexInput: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontWeight: '600',
  },
  jsonBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  jsonBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 10,
  },
  jsonTextArea: {
    borderWidth: 1,
    borderRadius: 8,
    minHeight: 110,
    padding: 10,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  applyJsonBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
});

