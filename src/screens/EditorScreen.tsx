import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { probeMedia, trimAndExportMedia } from 'native-media-engine';
import { WaveformTrimmer } from '@/components/editor/WaveformTrimmer';
import { usePlayer } from '@/context/PlayerContext';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import { queryMediaItems, upsertMediaItem } from '@/database/mediaRepository';
import { AudioTrackMode, MediaItem } from '@/types/media';
import {
  formatDuration,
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
  const {
    editorTargetItem,
    openInEditor,
    playItem,
    requestSeek,
    currentItem,
    isPlaying,
    togglePlayPause,
  } = usePlayer();
  const { hasFullAccess, consumeActionQuota } = usePurchase();

  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(
    editorTargetItem
  );
  const [startMs, setStartMs] = useState(0);
  const [endMs, setEndMs] = useState(0);
  const [audioTrackMode, setAudioTrackMode] = useState<AudioTrackMode>('keep');
  const [replacementAudioUri, setReplacementAudioUri] = useState<string | null>(
    null
  );
  const [replacementAudioName, setReplacementAudioName] = useState<string>('');
  const [extractAudioOnly, setExtractAudioOnly] = useState(false);
  const [outputFileName, setOutputFileName] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const [pickerVisible, setPickerVisible] = useState(false);
  const [libraryChoices, setLibraryChoices] = useState<MediaItem[]>([]);

  const applyTargetMedia = (item: MediaItem) => {
    setSelectedMedia(item);
    setStartMs(0);
    setEndMs(Math.max(1000, item.durationMs));
    setAudioTrackMode('keep');
    setReplacementAudioUri(null);
    setReplacementAudioName('');
    setExtractAudioOnly(false);
    setOutputFileName(`${stripExtension(item.fileName)}_edit`);
  };

  useEffect(() => {
    if (editorTargetItem) {
      applyTargetMedia(editorTargetItem);
    }
  }, [editorTargetItem]);

  const openLibraryPicker = async () => {
    const items = await queryMediaItems({ filterKind: 'all' });
    setLibraryChoices(items);
    setPickerVisible(true);
  };

  const pickReplacementAudio = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
    });
    if (!res.canceled && res.assets[0]) {
      setReplacementAudioUri(res.assets[0].uri);
      setReplacementAudioName(res.assets[0].name);
      setAudioTrackMode('replace');
      setExtractAudioOnly(false);
    }
  };

  const totalDuration = useMemo(
    () => (selectedMedia ? Math.max(1000, selectedMedia.durationMs) : 1000),
    [selectedMedia]
  );

  const handlePreviewSelection = () => {
    if (!selectedMedia) return;
    if (currentItem?.id !== selectedMedia.id) {
      playItem(selectedMedia, [selectedMedia]);
    }
    requestSeek(startMs);
    if (!isPlaying) {
      togglePlayPause();
    }
  };

  const handleExport = async (shareAfter: boolean) => {
    if (!selectedMedia) return;

    if (!hasFullAccess) {
      onRequestPaywall?.();
      return;
    }

    if (endMs <= startMs + 200) {
      Alert.alert(t('common.error'), t('editor.trimRange'));
      return;
    }

    if (audioTrackMode === 'replace' && !replacementAudioUri) {
      Alert.alert(t('common.error'), t('editor.audioTrack.pickReplacement'));
      return;
    }

    setIsExporting(true);
    try {
      const allowed = await consumeActionQuota('export');
      if (!allowed) {
        setIsExporting(false);
        onRequestPaywall?.();
        return;
      }

      const cleanBase = sanitizeFileName(outputFileName || 'export');
      const result = await trimAndExportMedia({
        sourceUri: selectedMedia.uri,
        kind: selectedMedia.kind,
        startMs: Math.round(startMs),
        endMs: Math.round(endMs),
        outputFileName: cleanBase,
        outputFormat: extractAudioOnly ? 'm4a' : 'auto',
        audioTrackMode,
        replacementAudioUri:
          audioTrackMode === 'replace' ? replacementAudioUri ?? undefined : undefined,
        extractAudioOnly,
      });

      const probed = await probeMedia(result.outputUri);
      await upsertMediaItem({
        uri: result.outputUri,
        fileName: result.fileName,
        mimeType: result.mimeType,
        kind: result.kind,
        durationMs: probed.durationMs || result.durationMs,
        sizeBytes: probed.sizeBytes || result.sizeBytes,
        width: probed.width,
        height: probed.height,
        bitrate: probed.bitrate,
        sampleRate: probed.sampleRate,
        coverUri: probed.coverUri,
        tags: probed.tags,
      });
      onLibraryChanged?.();

      if (shareAfter && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(result.outputUri, {
          mimeType: result.mimeType,
        });
      } else {
        Alert.alert(t('common.success'), t('editor.output.exportSuccess'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('common.error');
      Alert.alert(t('common.error'), msg);
    } finally {
      setIsExporting(false);
    }
  };
  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.headerBlock}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          style={{
            color: theme.colors.text,
            fontSize: scaledFont(22),
            fontWeight: '800',
          }}
        >
          {t('editor.title')}
        </Text>

        <TouchableOpacity
          onPress={openLibraryPicker}
          style={[
            styles.selectBtnFullRow,
            {
              backgroundColor: theme.colors.primary,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          <Ionicons
            name="folder-open-outline"
            size={18}
            color={theme.colors.primaryContrast}
          />
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.primaryContrast,
              fontSize: scaledFont(14),
              fontWeight: '700',
            }}
          >
            {t('editor.selectMedia')}
          </Text>
        </TouchableOpacity>
      </View>

      {!selectedMedia ? (
        <View style={styles.emptyBox}>
          <Ionicons
            name="cut-outline"
            size={56}
            color={theme.colors.textMuted}
          />
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(14),
              textAlign: 'center',
              marginTop: 12,
              paddingHorizontal: 28,
            }}
          >
            {t('editor.noMediaHint')}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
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
            <View style={styles.mediaSummaryRow}>
              <Ionicons
                name={selectedMedia.kind === 'video' ? 'videocam' : 'musical-note'}
                size={22}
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
                  {selectedMedia.tags.title?.trim() ||
                    stripExtension(selectedMedia.fileName)}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textMuted,
                    fontSize: scaledFont(12),
                  }}
                >
                  {formatDuration(totalDuration)} · {selectedMedia.fileName}
                </Text>
              </View>
            </View>
          </View>

          <WaveformTrimmer
            durationMs={totalDuration}
            startMs={startMs}
            endMs={endMs}
            onChangeRange={(nextStart, nextEnd) => {
              setStartMs(nextStart);
              setEndMs(nextEnd);
            }}
            onPreviewSelection={handlePreviewSelection}
          />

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
                fontSize: scaledFont(15),
                fontWeight: '700',
                marginBottom: 10,
              }}
            >
              {t('editor.audioTrack.title')}
            </Text>

            {(
              [
                { mode: 'keep', label: t('editor.audioTrack.keep'), icon: 'volume-high-outline' },
                { mode: 'mute', label: t('editor.audioTrack.mute'), icon: 'volume-mute-outline' },
                { mode: 'replace', label: t('editor.audioTrack.replace'), icon: 'swap-horizontal-outline' },
              ] as const
            ).map((opt) => {
              if (selectedMedia.kind === 'audio' && opt.mode === 'mute') {
                return null;
              }
              const active = !extractAudioOnly && audioTrackMode === opt.mode;
              return (
                <TouchableOpacity
                  key={opt.mode}
                  onPress={() => {
                    setExtractAudioOnly(false);
                    setAudioTrackMode(opt.mode);
                  }}
                  style={[
                    styles.radioRow,
                    {
                      backgroundColor: active
                        ? theme.colors.surfaceElevated
                        : 'transparent',
                      borderColor: active
                        ? theme.colors.primary
                        : theme.colors.border,
                      borderRadius: Math.max(8, theme.borderRadius - 2),
                    },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={19}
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

            {audioTrackMode === 'replace' && !extractAudioOnly && (
              <TouchableOpacity
                onPress={pickReplacementAudio}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.primary,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                    marginTop: 6,
                  },
                ]}
              >
                <Ionicons name="musical-notes-outline" size={18} color={theme.colors.primary} />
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

            {selectedMedia.kind === 'video' && (
              <TouchableOpacity
                onPress={() => {
                  setExtractAudioOnly((prev) => !prev);
                  setAudioTrackMode('keep');
                }}
                style={[
                  styles.radioRow,
                  {
                    backgroundColor: extractAudioOnly
                      ? theme.colors.surfaceElevated
                      : 'transparent',
                    borderColor: extractAudioOnly
                      ? theme.colors.accent
                      : theme.colors.border,
                    borderRadius: Math.max(8, theme.borderRadius - 2),
                    marginTop: 6,
                  },
                ]}
              >
                <Ionicons
                  name="download-outline"
                  size={19}
                  color={extractAudioOnly ? theme.colors.accent : theme.colors.textMuted}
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
            )}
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
                styles.input,
                {
                  backgroundColor: theme.colors.background,
                  borderColor: theme.colors.border,
                  borderRadius: Math.max(8, theme.borderRadius - 2),
                  color: theme.colors.text,
                  fontSize: scaledFont(14),
                },
              ]}
            />

            {isExporting ? (
              <View style={styles.exportingBox}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={{ color: theme.colors.text, fontSize: scaledFont(13) }}>
                  {t('editor.output.processing')}
                </Text>
              </View>
            ) : (
              <View style={styles.exportBtnCol}>
                <TouchableOpacity
                  onPress={() => handleExport(false)}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: theme.colors.primary,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <Ionicons name="save-outline" size={18} color={theme.colors.primaryContrast} />
                  <Text
                    style={{
                      color: theme.colors.primaryContrast,
                      fontSize: scaledFont(14),
                      fontWeight: '700',
                    }}
                  >
                    {t('editor.output.saveToLibrary')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => handleExport(true)}
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <Ionicons name="share-social-outline" size={18} color={theme.colors.primary} />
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
            )}
          </View>
        </ScrollView>
      )}
      <Modal
        visible={pickerVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerVisible(false)}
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
                {t('editor.selectMedia')}
              </Text>
              <TouchableOpacity onPress={() => setPickerVisible(false)}>
                <Ionicons name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={libraryChoices}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 14 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  onPress={() => {
                    openInEditor(item);
                    applyTargetMedia(item);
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
                    name={item.kind === 'video' ? 'videocam' : 'musical-note'}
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
                      {item.tags.title?.trim() || stripExtension(item.fileName)}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: theme.colors.textMuted,
                        fontSize: scaledFont(12),
                      }}
                    >
                      {formatDuration(item.durationMs)} · {item.fileName}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  selectBtnFullRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    width: '100%',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  mediaSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  exportingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  exportBtnCol: {
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
  },
});
