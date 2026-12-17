import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  extractWaveformPeaks,
  probeMedia,
  trimAndExportMedia,
} from 'native-media-engine';
import { WaveformTrimmer } from '@/components/editor/WaveformTrimmer';
import { usePlayer } from '@/context/PlayerContext';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import {
  queryMediaItems,
  upsertMediaItem,
} from '@/database/mediaRepository';
import { AudioTrackMode, MediaItem } from '@/types/media';
import {
  formatDuration,
  formatFileSize,
  sanitizeFileName,
  stripExtension,
} from '@/utils/formatters';

interface EditorScreenProps {
  onLibraryChanged?: () => void;
  onRequestPaywall?: () => void;
}

export const EditorScreen: React.FC<EditorScreenProps> = ({
  onLibraryChanged,
  onRequestPaywall,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const { editorTargetItem, openInEditor, playItem } = usePlayer();
  const { hasFullAccess, consumeActionQuota } = usePurchase();

  const [selectedItem, setSelectedItem] = useState<MediaItem | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [loadingPeaks, setLoadingPeaks] = useState(false);
  const [startMs, setStartMs] = useState(0);
  const [endMs, setEndMs] = useState(0);
  const [audioTrackMode, setAudioTrackMode] = useState<AudioTrackMode>('keep');
  const [replacementAudioUri, setReplacementAudioUri] = useState<string | null>(null);
  const [replacementAudioName, setReplacementAudioName] = useState<string>('');
  const [extractAudioOnly, setExtractAudioOnly] = useState(false);
  const [outputFileName, setOutputFileName] = useState('');
  const [exporting, setExporting] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [libraryItems, setLibraryItems] = useState<MediaItem[]>([]);

  useEffect(() => {
    if (editorTargetItem) {
      setSelectedItem(editorTargetItem);
    }
  }, [editorTargetItem]);

  useEffect(() => {
    if (!selectedItem) return;
    let active = true;

    const total = Math.max(selectedItem.durationMs || 1000, 500);
    setStartMs(0);
    setEndMs(total);
    setAudioTrackMode('keep');
    setReplacementAudioUri(null);
    setReplacementAudioName('');
    setExtractAudioOnly(false);
    setOutputFileName(`${stripExtension(selectedItem.fileName)}_cut`);

    setLoadingPeaks(true);
    extractWaveformPeaks(selectedItem.uri, 72)
      .then((result) => {
        if (active) setPeaks(result);
      })
      .catch(() => {
        if (active) setPeaks(Array.from({ length: 72 }, () => 0.35));
      })
      .finally(() => {
        if (active) setLoadingPeaks(false);
      });

    return () => {
      active = false;
    };
  }, [selectedItem]);

  const openLibraryPicker = async () => {
    const items = await queryMediaItems();
    setLibraryItems(items);
    setPickerVisible(true);
  };

  const handlePickReplacementAudio = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['audio/*'],
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets[0]) {
      setReplacementAudioUri(res.assets[0].uri);
      setReplacementAudioName(res.assets[0].name);
      setAudioTrackMode('replace');
      setExtractAudioOnly(false);
    }
  };

  const runExport = async (shareAfterExport: boolean) => {
    if (!selectedItem) return;
    if (!hasFullAccess) {
      onRequestPaywall?.();
      return;
    }

    setExporting(true);
    try {
      const allowed = await consumeActionQuota('export');
      if (!allowed) {
        setExporting(false);
        onRequestPaywall?.();
        return;
      }

      const exported = await trimAndExportMedia({
        sourceUri: selectedItem.uri,
        kind: selectedItem.kind,
        startMs,
        endMs,
        outputFileName: sanitizeFileName(outputFileName),
        outputFormat: extractAudioOnly ? 'm4a' : 'auto',
        audioTrackMode: selectedItem.kind === 'video' ? audioTrackMode : 'keep',
        replacementAudioUri:
          selectedItem.kind === 'video' && audioTrackMode === 'replace'
            ? replacementAudioUri ?? undefined
            : undefined,
        extractAudioOnly: selectedItem.kind === 'video' ? extractAudioOnly : false,
      });

      const probed = await probeMedia(exported.outputUri);
      await upsertMediaItem({
        uri: probed.uri,
        fileName: probed.fileName,
        mimeType: probed.mimeType,
        kind: probed.kind,
        durationMs: probed.durationMs || exported.durationMs,
        sizeBytes: probed.sizeBytes || exported.sizeBytes,
        width: probed.width,
        height: probed.height,
        bitrate: probed.bitrate,
        sampleRate: probed.sampleRate,
        coverUri: probed.coverUri,
        tags: probed.tags,
      });

      onLibraryChanged?.();

      if (shareAfterExport && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(exported.outputUri, {
          mimeType: exported.mimeType,
        });
      } else {
        Alert.alert(t('common.success'), t('editor.output.exportSuccess'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error');
      Alert.alert(t('common.error'), msg);
    } finally {
      setExporting(false);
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
          {t('editor.title')}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <TouchableOpacity
          onPress={openLibraryPicker}
          style={[
            styles.selectCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <Ionicons
            name={
              selectedItem
                ? selectedItem.kind === 'video'
                  ? 'videocam'
                  : 'musical-notes'
                : 'folder-open-outline'
            }
            size={24}
            color={theme.colors.primary}
          />
          <View style={{ flex: 1 }}>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(15),
                fontWeight: '700',
              }}
            >
              {selectedItem
                ? selectedItem.tags.title || selectedItem.fileName
                : t('editor.selectMedia')}
            </Text>
            <Text
              numberOfLines={2}
              style={{
                color: theme.colors.textMuted,
                fontSize: scaledFont(12),
                marginTop: 2,
              }}
            >
              {selectedItem
                ? `${selectedItem.fileName} · ${formatDuration(selectedItem.durationMs)} · ${formatFileSize(selectedItem.sizeBytes)}`
                : t('editor.noMediaHint')}
            </Text>
          </View>
          <Ionicons
            name="chevron-forward"
            size={20}
            color={theme.colors.textMuted}
          />
        </TouchableOpacity>

        {selectedItem && (
          <>
            {loadingPeaks ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator color={theme.colors.primary} />
              </View>
            ) : (
              <WaveformTrimmer
                peaks={peaks}
                durationMs={Math.max(selectedItem.durationMs || 1000, 500)}
                startMs={startMs}
                endMs={endMs}
                onChangeRange={(nextStart, nextEnd) => {
                  setStartMs(nextStart);
                  setEndMs(nextEnd);
                }}
              />
            )}

            <TouchableOpacity
              onPress={() => playItem(selectedItem)}
              style={[
                styles.previewBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius,
                },
              ]}
            >
              <Ionicons
                name="play-circle-outline"
                size={20}
                color={theme.colors.primary}
              />
              <Text
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(14),
                  fontWeight: '600',
                }}
              >
                {t('editor.previewSelection')}
              </Text>
            </TouchableOpacity>

            {selectedItem.kind === 'video' && (
              <View
                style={[
                  styles.sectionCard,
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
                    fontSize: scaledFont(15),
                    fontWeight: '700',
                    marginBottom: 10,
                  }}
                >
                  {t('editor.audioTrack.title')}
                </Text>

                {(
                  [
                    { id: 'keep', label: t('editor.audioTrack.keep'), icon: 'volume-high-outline' },
                    { id: 'mute', label: t('editor.audioTrack.mute'), icon: 'volume-mute-outline' },
                    { id: 'replace', label: t('editor.audioTrack.replace'), icon: 'swap-horizontal-outline' },
                  ] as const
                ).map((opt) => {
                  const active = !extractAudioOnly && audioTrackMode === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => {
                        setExtractAudioOnly(false);
                        setAudioTrackMode(opt.id);
                      }}
                      style={[
                        styles.radioRow,
                        {
                          borderColor: active
                            ? theme.colors.primary
                            : theme.colors.border,
                          backgroundColor: active
                            ? theme.colors.surfaceElevated
                            : 'transparent',
                          borderRadius: Math.max(8, theme.borderRadius - 4),
                        },
                      ]}
                    >
                      <Ionicons
                        name={opt.icon}
                        size={18}
                        color={active ? theme.colors.primary : theme.colors.textMuted}
                      />
                      <Text
                        style={{
                          color: theme.colors.text,
                          fontSize: scaledFont(13),
                          fontWeight: active ? '700' : '500',
                          flex: 1,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                {!extractAudioOnly && audioTrackMode === 'replace' && (
                  <TouchableOpacity
                    onPress={handlePickReplacementAudio}
                    style={[
                      styles.pickAudioBtn,
                      {
                        borderColor: theme.colors.primary,
                        borderRadius: Math.max(8, theme.borderRadius - 4),
                      },
                    ]}
                  >
                    <Ionicons
                      name="musical-note"
                      size={16}
                      color={theme.colors.primary}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        color: theme.colors.primary,
                        fontSize: scaledFont(13),
                        fontWeight: '600',
                        flex: 1,
                      }}
                    >
                      {replacementAudioName || t('editor.audioTrack.pickReplacement')}
                    </Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={() => setExtractAudioOnly((prev) => !prev)}
                  style={[
                    styles.radioRow,
                    {
                      marginTop: 6,
                      borderColor: extractAudioOnly
                        ? theme.colors.accent
                        : theme.colors.border,
                      backgroundColor: extractAudioOnly
                        ? theme.colors.surfaceElevated
                        : 'transparent',
                      borderRadius: Math.max(8, theme.borderRadius - 4),
                    },
                  ]}
                >
                  <Ionicons
                    name="download-outline"
                    size={18}
                    color={
                      extractAudioOnly
                        ? theme.colors.accent
                        : theme.colors.textMuted
                    }
                  />
                  <Text
                    style={{
                      color: theme.colors.text,
                      fontSize: scaledFont(13),
                      fontWeight: extractAudioOnly ? '700' : '500',
                      flex: 1,
                    }}
                  >
                    {t('editor.audioTrack.extractOnly')}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <View
              style={[
                styles.sectionCard,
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
                  fontSize: scaledFont(15),
                  fontWeight: '700',
                  marginBottom: 8,
                }}
              >
                {t('editor.output.title')}
              </Text>

              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(12),
                  marginBottom: 4,
                }}
              >
                {t('editor.output.fileName')}
              </Text>
              <TextInput
                value={outputFileName}
                onChangeText={setOutputFileName}
                placeholderTextColor={theme.colors.textMuted}
                style={[
                  styles.nameInput,
                  {
                    backgroundColor: theme.colors.background,
                    borderColor: theme.colors.border,
                    borderRadius: Math.max(8, theme.borderRadius - 4),
                    color: theme.colors.text,
                    fontSize: scaledFont(14),
                  },
                ]}
              />

              <TouchableOpacity
                onPress={() => runExport(false)}
                disabled={exporting}
                style={[
                  styles.primaryActionBtn,
                  {
                    backgroundColor: theme.colors.primary,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                {exporting ? (
                  <ActivityIndicator color={theme.colors.primaryContrast} />
                ) : (
                  <>
                    <Ionicons
                      name="save-outline"
                      size={18}
                      color={theme.colors.primaryContrast}
                    />
                    <Text
                      style={{
                        color: theme.colors.primaryContrast,
                        fontSize: scaledFont(14),
                        fontWeight: '700',
                      }}
                    >
                      {t('editor.output.saveToLibrary')}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => runExport(true)}
                disabled={exporting}
                style={[
                  styles.secondaryActionBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons
                  name="share-social-outline"
                  size={18}
                  color={theme.colors.text}
                />
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(14),
                    fontWeight: '600',
                  }}
                >
                  {t('editor.output.exportAndShare')}
                </Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={pickerVisible}
        animationType="slide"
        onRequestClose={() => setPickerVisible(false)}
      >
        <SafeAreaView
          style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
        >
          <View style={styles.modalHeader}>
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(17),
                fontWeight: '700',
              }}
            >
              {t('editor.selectMedia')}
            </Text>
            <TouchableOpacity onPress={() => setPickerVisible(false)}>
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16 }}>
            {libraryItems.map((item) => (
              <TouchableOpacity
                key={item.id}
                onPress={() => {
                  openInEditor(item);
                  setSelectedItem(item);
                  setPickerVisible(false);
                }}
                style={[
                  styles.pickerRow,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons
                  name={item.kind === 'video' ? 'videocam' : 'musical-notes'}
                  size={20}
                  color={theme.colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      color: theme.colors.text,
                      fontSize: scaledFont(14),
                      fontWeight: '600',
                    }}
                  >
                    {item.tags.title || item.fileName}
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.textMuted,
                      fontSize: scaledFont(12),
                    }}
                  >
                    {formatDuration(item.durationMs)} · {formatFileSize(item.sizeBytes)}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  selectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  loaderBox: {
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 11,
    marginBottom: 14,
  },
  sectionCard: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  pickAudioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  nameInput: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    marginBottom: 10,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
});
