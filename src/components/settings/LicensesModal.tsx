import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { LicenseEntry } from '@/types/media';

import generatedLicenses from '../../../assets/licenses.json';

interface ExtendedLicenseEntry extends LicenseEntry {
  copyright?: string;
  licenseText?: string;
}

export interface LicensesModalProps {
  visible: boolean;
  onClose: () => void;
}

export const LicensesModal: React.FC<LicensesModalProps> = ({
  visible,
  onClose,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const [search, setSearch] = useState('');
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  const allLicenses = useMemo(
    () =>
      Array.isArray(generatedLicenses)
        ? (generatedLicenses as ExtendedLicenseEntry[])
        : [],
    []
  );

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allLicenses;
    return allLicenses.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.license.toLowerCase().includes(q) ||
        (item.copyright && item.copyright.toLowerCase().includes(q))
    );
  }, [allLicenses, search]);

  const toggleExpand = (key: string) => {
    setExpandedMap((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SafeAreaView
          edges={['top', 'bottom']}
          style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
        >
          <View
            style={[
              styles.header,
              { borderBottomColor: theme.colors.border },
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(18),
                fontWeight: '800',
                flex: 1,
                marginRight: 12,
              }}
            >
              {t('settings.legal.openSourceLicenses')}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Text
                style={{
                  color: theme.colors.primary,
                  fontSize: scaledFont(15),
                  fontWeight: '700',
                }}
              >
                {t('common.close')}
              </Text>
            </TouchableOpacity>
          </View>

          <View
            style={[
              styles.searchBar,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.borderRadius,
              },
            ]}
          >
            <Ionicons name="search" size={17} color={theme.colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('common.search')}
              placeholderTextColor={theme.colors.textMuted}
              style={{
                flex: 1,
                color: theme.colors.text,
                fontSize: scaledFont(14),
                paddingVertical: 8,
              }}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons
                  name="close-circle"
                  size={17}
                  color={theme.colors.textMuted}
                />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={filteredLicenses}
            keyExtractor={(item, idx) => `${item.name}_${item.version}_${idx}`}
            contentContainerStyle={styles.listContent}
            renderItem={({ item, index }) => {
              const itemKey = `${item.name}_${index}`;
              const isExpanded = Boolean(expandedMap[itemKey] || index === 0);
              return (
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => toggleExpand(itemKey)}
                  style={[
                    styles.card,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.primary,
                      borderRadius: theme.borderRadius + 2,
                    },
                  ]}
                >
                  <View style={styles.cardTopRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text
                        style={{
                          color: theme.colors.text,
                          fontSize: scaledFont(16),
                          fontWeight: '800',
                        }}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={{
                          color: theme.colors.primary,
                          fontSize: scaledFont(13),
                          fontWeight: '700',
                          marginTop: 3,
                        }}
                      >
                        {item.license}
                      </Text>
                    </View>
                    <Ionicons
                      name={isExpanded ? 'chevron-up' : 'chevron-down'}
                      size={18}
                      color={theme.colors.primary}
                    />
                  </View>

                  {Boolean(item.copyright) && (
                    <Text
                      style={{
                        color: theme.colors.textMuted,
                        fontSize: scaledFont(12),
                        marginTop: 6,
                      }}
                    >
                      {item.copyright}
                    </Text>
                  )}

                  {isExpanded && Boolean(item.licenseText) && (
                    <View
                      style={[
                        styles.licenseBody,
                        { borderTopColor: theme.colors.border },
                      ]}
                    >
                      <Text
                        style={{
                          color: theme.colors.textMuted,
                          fontSize: scaledFont(12),
                          lineHeight: Math.round(scaledFont(12) * 1.45),
                        }}
                      >
                        {item.licenseText}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              );
            }}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

export const OpenSourceLicensesModal = LicensesModal;
export default LicensesModal;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 28,
  },
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  licenseBody: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
