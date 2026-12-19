import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { testGeminiApiKey } from '@/services/ai/geminiLyrics';
import {
  deleteGeminiApiKey,
  getGeminiApiKey,
  saveGeminiApiKey,
} from '@/storage/secureKeys';

const GEMINI_KEY_URL = ['https://', 'aistudio.google.com', '/apikey'].join('');

export const AiKeySettings: React.FC = () => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();

  const [keyInput, setKeyInput] = useState('');
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [testing, setTesting] = useState(false);

  const loadKey = useCallback(async () => {
    try {
      const stored = await getGeminiApiKey();
      setSavedKey(stored);
      setKeyInput(stored ?? '');
    } catch {
      setSavedKey(null);
    }
  }, []);

  useEffect(() => {
    loadKey();
  }, [loadKey]);

  const handleSave = async () => {
    try {
      await saveGeminiApiKey(keyInput);
      const trimmed = keyInput.trim();
      setSavedKey(trimmed ? trimmed : null);
      setKeyInput(trimmed);
      Alert.alert(
        t('settings.sections.ai'),
        trimmed ? t('settings.ai.saved') : t('settings.ai.deleted')
      );
    } catch {
      Alert.alert(t('common.error'), t('settings.ai.saveError'));
    }
  };

  const handleTest = async () => {
    if (!keyInput.trim()) {
      Alert.alert(t('common.error'), t('settings.ai.testEmpty'));
      return;
    }
    setTesting(true);
    try {
      const ok = await testGeminiApiKey(keyInput);
      if (ok) {
        Alert.alert(t('common.success'), t('settings.ai.testOk'));
      } else {
        Alert.alert(t('common.error'), t('settings.ai.testFail'));
      }
    } catch {
      Alert.alert(t('common.error'), t('settings.ai.testFail'));
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteGeminiApiKey();
      setSavedKey(null);
      setKeyInput('');
      Alert.alert(t('settings.sections.ai'), t('settings.ai.deleted'));
    } catch {
      Alert.alert(t('common.error'), t('settings.ai.saveError'));
    }
  };

  const openKeyPage = async () => {
    try {
      const supported = await Linking.canOpenURL(GEMINI_KEY_URL);
      if (supported) {
        await Linking.openURL(GEMINI_KEY_URL);
      }
    } catch {
      // Ungültige oder nicht öffenbare URL ignorieren
    }
  };

  const btnRadius = Math.max(8, theme.borderRadius - 2);
  const configured = !!savedKey;

  return (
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
      <View style={styles.statusRow}>
        <Ionicons
          name={configured ? 'checkmark-circle' : 'key-outline'}
          size={22}
          color={configured ? theme.colors.success : theme.colors.textMuted}
        />
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(15),
              fontWeight: '700',
            }}
          >
            {t('settings.ai.keyLabel')}
          </Text>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
            }}
          >
            {configured ? t('settings.ai.statusSet') : t('settings.ai.statusNotSet')}
          </Text>
        </View>
      </View>

      <View style={styles.inputRow}>
        <TextInput
          value={keyInput}
          onChangeText={setKeyInput}
          placeholder={t('settings.ai.keyPlaceholder')}
          placeholderTextColor={theme.colors.textMuted}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          style={[
            styles.input,
            {
              backgroundColor: theme.colors.background,
              borderColor: theme.colors.border,
              borderRadius: btnRadius,
              color: theme.colors.text,
              fontSize: scaledFont(14),
            },
          ]}
        />
        <TouchableOpacity
          onPress={() => setVisible((v) => !v)}
          accessibilityLabel={visible ? t('settings.ai.hideKey') : t('settings.ai.showKey')}
          style={styles.eyeBtn}
        >
          <Ionicons
            name={visible ? 'eye-off-outline' : 'eye-outline'}
            size={22}
            color={theme.colors.textMuted}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.btnRow}>
        <TouchableOpacity
          onPress={handleSave}
          style={[
            styles.primaryBtn,
            { backgroundColor: theme.colors.primary, borderRadius: btnRadius },
          ]}
        >
          <Text
            style={{
              color: theme.colors.primaryContrast,
              fontSize: scaledFont(13),
              fontWeight: '700',
            }}
          >
            {t('common.save')}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={testing}
          onPress={handleTest}
          style={[
            styles.secondaryBtn,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: btnRadius,
            },
          ]}
        >
          {testing ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <Text
              numberOfLines={2}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(13),
                fontWeight: '600',
                textAlign: 'center',
              }}
            >
              {t('settings.ai.testButton')}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          disabled={!configured && !keyInput}
          onPress={handleDelete}
          style={[
            styles.secondaryBtn,
            {
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.border,
              borderRadius: btnRadius,
              opacity: !configured && !keyInput ? 0.5 : 1,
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
            {t('common.delete')}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={openKeyPage} style={styles.linkRow}>
        <Ionicons name="open-outline" size={18} color={theme.colors.accent} />
        <Text
          style={{
            color: theme.colors.accent,
            fontSize: scaledFont(13),
            fontWeight: '600',
            flex: 1,
          }}
        >
          {t('settings.ai.getKey')}
        </Text>
      </TouchableOpacity>

      <Text
        style={{
          color: theme.colors.textMuted,
          fontSize: scaledFont(11),
          marginTop: 10,
        }}
      >
        {t('settings.ai.keyHint')}
      </Text>
      <Text
        style={{
          color: theme.colors.textMuted,
          fontSize: scaledFont(11),
          marginTop: 6,
        }}
      >
        {t('settings.ai.privacyNote')}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 14,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  eyeBtn: {
    padding: 6,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  primaryBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 8,
  },
  secondaryBtn: {
    flex: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 8,
  },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
});
