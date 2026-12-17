import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Linking,
  Modal,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import generatedLicenses from '@/constants/generatedLicenses.json';
import { useTheme } from '@/context/ThemeContext';
import { LicenseEntry } from '@/types/media';

interface LicensesModalProps {
  visible: boolean;
  onClose: () => void;
}

export const LicensesModal: React.FC<LicensesModalProps> = ({
  visible,
  onClose,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const [query, setQuery] = useState('');

  const entries = generatedLicenses as LicenseEntry[];

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.license.toLowerCase().includes(q) ||
        (item.publisher ?? '').toLowerCase().includes(q)
    );
  }, [entries, query]);

  const openRepo = (url?: string) => {
    if (!url) return;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      Linking.openURL(url).catch(() => {});
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
      >
        <View
          style={[styles.header, { borderBottomColor: theme.colors.border }]}
        >
          <Text
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(17),
              fontWeight: '700',
            }}
          >
            {t('settings.legal.openSourceLicenses')} ({filteredEntries.length})
          </Text>
          <TouchableOpacity onPress={onClose}>
            <Ionicons name="close" size={24} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <Ionicons name="search" size={17} color={theme.colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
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
          data={filteredEntries}
          keyExtractor={(item, idx) => `${item.source}_${item.name}_${idx}`}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              disabled={!item.repository}
              onPress={() => openRepo(item.repository)}
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius,
                },
              ]}
            >
              <View style={styles.topRow}>
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(14),
                    fontWeight: '700',
                    flex: 1,
                  }}
                >
                  {item.name}
                </Text>
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor:
                        item.source === 'android'
                          ? theme.colors.accent
                          : theme.colors.primary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        item.source === 'android'
                          ? '#0B0F17'
                          : theme.colors.primaryContrast,
                      fontSize: 10,
                      fontWeight: '800',
                    }}
                  >
                    {item.source.toUpperCase()}
                  </Text>
                </View>
              </View>

              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(12),
                  marginTop: 4,
                }}
              >
                v{item.version} · {item.license}
              </Text>
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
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
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingBottom: 32,
  },
  card: {
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
});
