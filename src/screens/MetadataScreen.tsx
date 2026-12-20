import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { hasOriginal, saveToOriginal } from '@/services/originalFile';
import * as FileSystem from 'expo-file-system/legacy';
import { compressAudioForAi, probeMedia, writeMediaMetadata } from 'native-media-engine';
import { CoverArtPicker } from '@/components/metadata/CoverArtPicker';
import { usePlayer } from '@/context/PlayerContext';
import { usePurchase } from '@/context/PurchaseContext';
import { useTheme } from '@/context/ThemeContext';
import { updateMediaMetadataInDb } from '@/database/mediaRepository';
import { AiError } from '@/services/ai/aiClient';
import {
  AudioTooLargeError,
  extractTemplateLines,
  generateSyncedLyricsWithGemini,
  syncLyricsTimestampsWithGemini,
} from '@/services/ai/geminiLyrics';
import { parseLrcString, serializeToLrc } from '@/services/ai/lrcParser';
import { searchLyricsOnLrclib } from '@/services/lrclibLyrics';
import { getGeminiApiKey } from '@/storage/secureKeys';
import {
  downloadCoverAsPayload,
  OnlineMetadataCandidate,
  searchOnlineMetadata,
} from '@/services/musicMetadataSearch';
import { CoverArtPayload, MediaTags } from '@/types/media';
import { sanitizeFileName, stripExtension } from '@/utils/formatters';

interface MetadataScreenProps {
  onLibraryChanged?: () => void;
  onRequestPaywall?: () => void;
}

export const MetadataScreen: React.FC<MetadataScreenProps> = ({
  onLibraryChanged,
  onRequestPaywall,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const {
    metadataTargetItem,
    openInMetadataEditor,
    syncUpdatedMediaItem,
  } = usePlayer();
  const { hasFullAccess, consumeActionQuota } = usePurchase();

  const [fileNameBase, setFileNameBase] = useState('');
  const [tags, setTags] = useState<MediaTags>({
    title: '',
    artist: '',
    album: '',
    albumArtist: '',
    year: '',
    trackNumber: '',
    genre: '',
    comment: '',
    lyrics: '',
  });
  const [lyricsSendable, setLyricsSendable] = useState(false);
  const [searchingLyrics, setSearchingLyrics] = useState(false);
  const [aiPhase, setAiPhase] = useState<'idle' | 'compressing' | 'generating'>('idle');
  const [aiMode, setAiMode] = useState<'create' | 'sync'>('create');
  const lyricsTouchedRef = useRef(false);
  const [coverPayload, setCoverPayload] = useState<CoverArtPayload | null>(null);
  const [previewCoverUri, setPreviewCoverUri] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [searchingOnline, setSearchingOnline] = useState(false);
  const [applyingCandidate, setApplyingCandidate] = useState(false);
  const [onlineResults, setOnlineResults] = useState<OnlineMetadataCandidate[]>([]);
  const [onlineModalVisible, setOnlineModalVisible] = useState(false);

  useEffect(() => {
    if (!metadataTargetItem) return;
    setFileNameBase(stripExtension(metadataTargetItem.fileName));
    setTags({ ...metadataTargetItem.tags });
    setCoverPayload(null);
    setPreviewCoverUri(metadataTargetItem.coverUri ?? null);
    setOnlineResults([]);
    setOnlineModalVisible(false);

    // Der Liedtext wird direkt aus der Datei gelesen, damit ein leerer Datenbankwert
    // einen vorhandenen Text in der Datei nicht überschreibt.
    lyricsTouchedRef.current = false;
    setLyricsSendable(false);
    let cancelled = false;
    probeMedia(metadataTargetItem.uri)
      .then((info) => {
        if (cancelled) return;
        if (!lyricsTouchedRef.current) {
          const fileLyrics = info.tags.lyrics ?? '';
          setTags((prev) => ({ ...prev, lyrics: fileLyrics }));
        }
        setLyricsSendable(true);
      })
      .catch(() => {
        // Ohne Dateizugriff bleibt der Datenbankwert sichtbar, gespeichert wird er nur nach einer Änderung.
      });
    return () => {
      cancelled = true;
    };
  }, [metadataTargetItem]);

  if (!metadataTargetItem) {
    return null;
  }

  const updateField = (key: keyof MediaTags, value: string) => {
    if (key === 'lyrics') {
      lyricsTouchedRef.current = true;
      setLyricsSendable(true);
    }
    setTags((prev) => ({ ...prev, [key]: value }));
  };

  const applyFoundLyrics = (text: string) => {
    lyricsTouchedRef.current = true;
    setLyricsSendable(true);
    setTags((prev) => ({ ...prev, lyrics: text }));
  };

  const handleLyricsSearch = async () => {
    const queryTitle = tags.title.trim() || fileNameBase.trim();
    if (!queryTitle || !tags.artist.trim()) {
      Alert.alert(t('common.error'), t('metadata.lyrics.missingQuery'));
      return;
    }

    setSearchingLyrics(true);
    try {
      const found = await searchLyricsOnLrclib({
        title: queryTitle,
        artist: tags.artist.trim(),
        album: tags.album.trim(),
        durationMs: metadataTargetItem.durationMs,
      });

      if (!found) {
        Alert.alert(t('metadata.lyrics.label'), t('metadata.lyrics.noResults'));
        return;
      }

      const message = found.synced
        ? t('metadata.lyrics.foundSynced')
        : t('metadata.lyrics.foundPlain');

      if ((tags.lyrics ?? '').trim().length > 0) {
        Alert.alert(t('metadata.lyrics.replaceTitle'), `${message}\n\n${t('metadata.lyrics.replaceMessage')}`, [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('metadata.lyrics.replace'), onPress: () => applyFoundLyrics(found.lyrics) },
        ]);
      } else {
        applyFoundLyrics(found.lyrics);
        Alert.alert(t('metadata.lyrics.label'), message);
      }
    } catch {
      Alert.alert(t('common.error'), t('metadata.lyrics.searchError'));
    } finally {
      setSearchingLyrics(false);
    }
  };

  const getAiErrorMessage = (error: unknown): string => {
    if (error instanceof AudioTooLargeError) {
      return t('metadata.lyrics.ai.tooLarge', {
        size: error.sizeMb,
        limit: error.limitMb,
      });
    }
    if (error instanceof AiError) {
      if (error.kind === 'key') return t('metadata.lyrics.ai.errorKey');
      if (error.kind === 'limit') return t('metadata.lyrics.ai.errorLimit');
      if (error.kind === 'network') return t('metadata.lyrics.ai.errorNetwork');
      if (error.kind === 'region') return t('metadata.lyrics.ai.errorRegion');
    }
    return t('metadata.lyrics.ai.errorGeneric');
  };

  const runAiLyrics = async (apiKey: string) => {
    let compressedUri: string | null = null;
    setAiMode('create');
    setAiPhase('compressing');
    try {
      const compressed = await compressAudioForAi(metadataTargetItem.uri);
      compressedUri = compressed.outputUri;

      setAiPhase('generating');
      const result = await generateSyncedLyricsWithGemini(
        compressed.outputUri,
        apiKey,
        metadataTargetItem.durationMs
      );

      if (result.lyrics.length === 0) {
        Alert.alert(t('metadata.lyrics.label'), t('metadata.lyrics.ai.empty'));
        return;
      }
      applyFoundLyrics(serializeToLrc(result.lyrics));
      Alert.alert(t('metadata.lyrics.label'), t('metadata.lyrics.ai.done'));
    } catch (error) {
      Alert.alert(t('common.error'), getAiErrorMessage(error));
    } finally {
      if (compressedUri) {
        FileSystem.deleteAsync(compressedUri, { idempotent: true }).catch(() => {});
      }
      setAiPhase('idle');
    }
  };

  const handleAiLyrics = async () => {
    let apiKey: string | null = null;
    try {
      apiKey = await getGeminiApiKey();
    } catch {
      apiKey = null;
    }

    if (!apiKey || !apiKey.trim()) {
      Alert.alert(t('metadata.lyrics.ai.noKeyTitle'), t('metadata.lyrics.ai.noKeyMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('metadata.lyrics.ai.openSettings'),
          onPress: () => {
            openInMetadataEditor(null);
            onRequestPaywall?.();
          },
        },
      ]);
      return;
    }

    const hasText = (tags.lyrics ?? '').trim().length > 0;
    const message = hasText
      ? `${t('metadata.lyrics.ai.confirmMessage')}\n\n${t('metadata.lyrics.replaceMessage')}`
      : t('metadata.lyrics.ai.confirmMessage');

    Alert.alert(t('metadata.lyrics.ai.confirmTitle'), message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('metadata.lyrics.ai.start'),
        onPress: () => {
          runAiLyrics(apiKey as string);
        },
      },
    ]);
  };

  const runAiSync = async (apiKey: string, templateLines: string[]) => {
    let compressedUri: string | null = null;
    setAiMode('sync');
    setAiPhase('compressing');
    try {
      const compressed = await compressAudioForAi(metadataTargetItem.uri);
      compressedUri = compressed.outputUri;

      setAiPhase('generating');
      const result = await syncLyricsTimestampsWithGemini(
        compressed.outputUri,
        templateLines,
        apiKey,
        metadataTargetItem.durationMs
      );

      applyFoundLyrics(result.lrc);
      const doneMessage =
        result.estimatedCount > 0
          ? `${t('metadata.lyrics.sync.done')}\n\n${t('metadata.lyrics.sync.partial', {
              count: result.estimatedCount,
            })}`
          : t('metadata.lyrics.sync.done');
      Alert.alert(t('metadata.lyrics.label'), doneMessage);
    } catch (error) {
      Alert.alert(t('common.error'), getAiErrorMessage(error));
    } finally {
      if (compressedUri) {
        FileSystem.deleteAsync(compressedUri, { idempotent: true }).catch(() => {});
      }
      setAiPhase('idle');
    }
  };

  const handleAiSync = async () => {
    const templateLines = extractTemplateLines(tags.lyrics ?? '');
    if (templateLines.length === 0) {
      Alert.alert(t('metadata.lyrics.label'), t('metadata.lyrics.sync.noText'));
      return;
    }

    let apiKey: string | null = null;
    try {
      apiKey = await getGeminiApiKey();
    } catch {
      apiKey = null;
    }

    if (!apiKey || !apiKey.trim()) {
      Alert.alert(t('metadata.lyrics.ai.noKeyTitle'), t('metadata.lyrics.ai.noKeyMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('metadata.lyrics.ai.openSettings'),
          onPress: () => {
            openInMetadataEditor(null);
            onRequestPaywall?.();
          },
        },
      ]);
      return;
    }

    const alreadySynced = parseLrcString(tags.lyrics ?? '').length > 0;
    const message = alreadySynced
      ? `${t('metadata.lyrics.sync.confirmMessage')}\n\n${t('metadata.lyrics.sync.alreadySynced')}`
      : t('metadata.lyrics.sync.confirmMessage');

    Alert.alert(t('metadata.lyrics.sync.confirmTitle'), message, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('metadata.lyrics.ai.start'),
        onPress: () => {
          runAiSync(apiKey as string, templateLines);
        },
      },
    ]);
  };

  const handleClose = () => {
    if (!saving) {
      openInMetadataEditor(null);
    }
  };

  const handleOnlineSearch = async () => {
    const queryTitle = tags.title.trim() || fileNameBase.trim();
    if (!queryTitle && !tags.artist.trim() && !tags.album.trim()) {
      Alert.alert(t('common.error'), t('metadata.onlineSearch.missingQuery'));
      return;
    }

    setSearchingOnline(true);
    try {
      const candidates = await searchOnlineMetadata({
        title: queryTitle,
        artist: tags.artist.trim(),
        album: tags.album.trim(),
      });
      if (candidates.length === 0) {
        Alert.alert(
          t('metadata.onlineSearch.title'),
          t('metadata.onlineSearch.noResults')
        );
      } else {
        setOnlineResults(candidates);
        setOnlineModalVisible(true);
      }
    } catch {
      Alert.alert(t('common.error'), t('metadata.onlineSearch.searchError'));
    } finally {
      setSearchingOnline(false);
    }
  };

  const handleApplyCandidate = async (candidate: OnlineMetadataCandidate) => {
    setApplyingCandidate(true);
    try {
      setTags((prev) => ({
        title: candidate.tags.title || prev.title,
        artist: candidate.tags.artist || prev.artist,
        album: candidate.tags.album || prev.album,
        albumArtist: candidate.tags.albumArtist || prev.albumArtist,
        year: candidate.tags.year || prev.year,
        trackNumber: candidate.tags.trackNumber || prev.trackNumber,
        genre: candidate.tags.genre || prev.genre,
        comment: prev.comment,
        lyrics: prev.lyrics,
      }));

      if (candidate.coverPreviewUrl && metadataTargetItem.kind === 'audio') {
        const downloaded = await downloadCoverAsPayload(candidate.coverPreviewUrl);
        if (downloaded) {
          setCoverPayload(downloaded.payload);
          setPreviewCoverUri(downloaded.localUri);
        }
      }

      setOnlineModalVisible(false);
    } finally {
      setApplyingCandidate(false);
    }
  };
  const handleSave = async () => {
    if (!hasFullAccess) {
      onRequestPaywall?.();
      return;
    }

    setSaving(true);
    try {
      const allowed = await consumeActionQuota('edit');
      if (!allowed) {
        setSaving(false);
        onRequestPaywall?.();
        return;
      }

      const cleanedBase = sanitizeFileName(fileNameBase);
      const result = await writeMediaMetadata({
        uri: metadataTargetItem.uri,
        newFileName: cleanedBase,
        tags: {
          title: tags.title.trim() || cleanedBase,
          artist: tags.artist.trim(),
          album: tags.album.trim(),
          albumArtist: tags.albumArtist.trim(),
          year: tags.year.trim(),
          trackNumber: tags.trackNumber.trim(),
          genre: tags.genre.trim(),
          comment: tags.comment.trim(),
          ...(lyricsSendable ? { lyrics: (tags.lyrics ?? '').trim() } : {}),
        },
        cover: coverPayload ?? undefined,
      });

      const updatedItem = await updateMediaMetadataInDb(metadataTargetItem.id, {
        uri: result.uri,
        fileName: result.fileName,
        tags: result.tags,
        coverUri: result.coverUri ?? null,
      });

      if (updatedItem) {
        syncUpdatedMediaItem(updatedItem);
      }

      // Originaldatei: nur bei Dateien aus dem Dokument-Picker, mit kurzem Erlauben per Systemdialog.
      onLibraryChanged?.();
      if (!hasOriginal(metadataTargetItem)) {
        Alert.alert(t('metadata.originalTitle'), t('metadata.originalLibraryOnly'));
      } else {
        const writeBack = await saveToOriginal(metadataTargetItem, result.uri);
        if (writeBack.ok) {
          Alert.alert(t('common.success'), t('metadata.writeSuccess'));
        } else {
          console.warn('[Original]', writeBack.errorCode);
          let messageKey = 'metadata.originalNotChanged';
          if (writeBack.restored === false) {
            messageKey = 'metadata.originalRestoreFailed';
          } else if (writeBack.errorCode === 'WRONG_FILE') {
            messageKey = 'metadata.originalWrongFile';
          }
          Alert.alert(t('metadata.originalTitle'), t(messageKey));
        }
      }
      openInMetadataEditor(null);
    } catch (err) {
      const detail = err instanceof Error ? err.message : t('metadata.writeError');
      Alert.alert(t('common.error'), detail);
    } finally {
      setSaving(false);
    }
  };

  const renderInput = (
    labelKey: string,
    value: string,
    onChangeText: (v: string) => void,
    options?: { multiline?: boolean; tall?: boolean; keyboardType?: 'default' | 'numeric' }
  ) => (
    <View style={styles.fieldGroup}>
      <Text
        style={{
          color: theme.colors.textMuted,
          fontSize: scaledFont(12),
          fontWeight: '600',
          marginBottom: 5,
        }}
      >
        {t(labelKey)}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        multiline={options?.multiline}
        keyboardType={options?.keyboardType ?? 'default'}
        placeholderTextColor={theme.colors.textMuted}
        style={[
          styles.input,
          options?.multiline && styles.multilineInput,
          options?.tall && styles.tallInput,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: Math.max(8, theme.borderRadius - 2),
            color: theme.colors.text,
            fontSize: scaledFont(14),
          },
        ]}
      />
    </View>
  );

  return (
    <Modal
      visible={Boolean(metadataTargetItem)}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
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
            <TouchableOpacity onPress={handleClose} disabled={saving}>
              <Text
                numberOfLines={1}
                style={{ color: theme.colors.textMuted, fontSize: scaledFont(14) }}
              >
                {t('common.cancel')}
              </Text>
            </TouchableOpacity>

            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(16),
                fontWeight: '700',
                flex: 1,
                marginHorizontal: 8,
                textAlign: 'center',
              }}
            >
              {t('metadata.title')}
            </Text>

            <TouchableOpacity
              onPress={handleSave}
              disabled={saving}
              style={[
                styles.savePill,
                {
                  backgroundColor: theme.colors.primary,
                  borderRadius: theme.borderRadius,
                },
              ]}
            >
              {saving ? (
                <ActivityIndicator size="small" color={theme.colors.primaryContrast} />
              ) : (
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.primaryContrast,
                    fontSize: scaledFont(13),
                    fontWeight: '700',
                  }}
                >
                  {t('common.save')}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView contentContainerStyle={styles.scrollContent}>
              <CoverArtPicker
                kind={metadataTargetItem.kind}
                currentCoverUri={previewCoverUri}
                onChangeCover={(payload, nextUri) => {
                  setCoverPayload(payload);
                  setPreviewCoverUri(nextUri);
                }}
              />

              {metadataTargetItem.kind === 'audio' && (
                <TouchableOpacity
                  onPress={handleOnlineSearch}
                  disabled={searchingOnline}
                  style={[
                    styles.onlineSearchBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.primary,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  {searchingOnline ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <Ionicons
                      name="cloud-download-outline"
                      size={19}
                      color={theme.colors.primary}
                    />
                  )}
                  <Text
                    style={{
                      color: theme.colors.primary,
                      fontSize: scaledFont(14),
                      fontWeight: '700',
                    }}
                  >
                    {searchingOnline
                      ? t('metadata.onlineSearch.searching')
                      : t('metadata.onlineSearch.button')}
                  </Text>
                </TouchableOpacity>
              )}

              {renderInput('metadata.fileName', fileNameBase, setFileNameBase)}
              {renderInput('metadata.mediaTitle', tags.title, (v) => updateField('title', v))}
              {renderInput('metadata.artist', tags.artist, (v) => updateField('artist', v))}
              {renderInput('metadata.album', tags.album, (v) => updateField('album', v))}
              {renderInput('metadata.albumArtist', tags.albumArtist, (v) =>
                updateField('albumArtist', v)
              )}

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  {renderInput('metadata.year', tags.year, (v) => updateField('year', v), {
                    keyboardType: 'numeric',
                  })}
                </View>
                <View style={{ flex: 1 }}>
                  {renderInput(
                    'metadata.trackNumber',
                    tags.trackNumber,
                    (v) => updateField('trackNumber', v),
                    { keyboardType: 'numeric' }
                  )}
                </View>
              </View>

              {renderInput('metadata.genre', tags.genre, (v) => updateField('genre', v))}
              {renderInput('metadata.comment', tags.comment, (v) => updateField('comment', v), {
                multiline: true,
              })}

              {renderInput(
                'metadata.lyrics.label',
                tags.lyrics ?? '',
                (v) => updateField('lyrics', v),
                { multiline: true, tall: true }
              )}
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(11),
                  marginBottom: 10,
                }}
              >
                {t('metadata.lyrics.hint')}
              </Text>

              {metadataTargetItem.kind === 'audio' && (
                <TouchableOpacity
                  onPress={handleLyricsSearch}
                  disabled={searchingLyrics || aiPhase !== 'idle'}
                  style={[
                    styles.onlineSearchBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.primary,
                      borderRadius: theme.borderRadius,
                      marginBottom: 6,
                    },
                  ]}
                >
                  {searchingLyrics ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : (
                    <Ionicons name="musical-notes-outline" size={19} color={theme.colors.primary} />
                  )}
                  <Text
                    style={{
                      color: theme.colors.primary,
                      fontSize: scaledFont(14),
                      fontWeight: '700',
                    }}
                  >
                    {searchingLyrics
                      ? t('metadata.lyrics.searching')
                      : t('metadata.lyrics.searchButton')}
                  </Text>
                </TouchableOpacity>
              )}
              {metadataTargetItem.kind === 'audio' && (
                <TouchableOpacity
                  onPress={handleAiLyrics}
                  disabled={aiPhase !== 'idle' || searchingLyrics}
                  style={[
                    styles.onlineSearchBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.accent,
                      borderRadius: theme.borderRadius,
                      marginBottom: 6,
                    },
                  ]}
                >
                  {aiPhase !== 'idle' && aiMode === 'create' ? (
                    <ActivityIndicator size="small" color={theme.colors.accent} />
                  ) : (
                    <Ionicons name="sparkles-outline" size={19} color={theme.colors.accent} />
                  )}
                  <Text
                    style={{
                      color: theme.colors.accent,
                      fontSize: scaledFont(14),
                      fontWeight: '700',
                    }}
                  >
                    {aiPhase !== 'idle' && aiMode === 'create'
                      ? aiPhase === 'compressing'
                        ? t('metadata.lyrics.ai.compressing')
                        : t('metadata.lyrics.ai.generating')
                      : t('metadata.lyrics.ai.button')}
                  </Text>
                </TouchableOpacity>
              )}
              {metadataTargetItem.kind === 'audio' && (
                <TouchableOpacity
                  onPress={handleAiSync}
                  disabled={aiPhase !== 'idle' || searchingLyrics}
                  style={[
                    styles.onlineSearchBtn,
                    {
                      backgroundColor: theme.colors.surfaceElevated,
                      borderColor: theme.colors.accent,
                      borderRadius: theme.borderRadius,
                      marginBottom: 6,
                    },
                  ]}
                >
                  {aiPhase !== 'idle' && aiMode === 'sync' ? (
                    <ActivityIndicator size="small" color={theme.colors.accent} />
                  ) : (
                    <Ionicons name="time-outline" size={19} color={theme.colors.accent} />
                  )}
                  <Text
                    style={{
                      color: theme.colors.accent,
                      fontSize: scaledFont(14),
                      fontWeight: '700',
                    }}
                  >
                    {aiPhase !== 'idle' && aiMode === 'sync'
                      ? aiPhase === 'compressing'
                        ? t('metadata.lyrics.ai.compressing')
                        : t('metadata.lyrics.sync.generating')
                      : t('metadata.lyrics.sync.button')}
                  </Text>
                </TouchableOpacity>
              )}
              <Text
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(11),
                  textAlign: 'center',
                }}
              >
                {t('metadata.lyrics.attribution')}
              </Text>
            </ScrollView>
          </KeyboardAvoidingView>
          <Modal
            visible={onlineModalVisible}
            animationType="slide"
            presentationStyle="pageSheet"
            onRequestClose={() => !applyingCandidate && setOnlineModalVisible(false)}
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
                    style={{
                      color: theme.colors.text,
                      fontSize: scaledFont(16),
                      fontWeight: '700',
                    }}
                  >
                    {t('metadata.onlineSearch.title')}
                  </Text>
                  <TouchableOpacity
                    disabled={applyingCandidate}
                    onPress={() => setOnlineModalVisible(false)}
                  >
                    <Ionicons name="close" size={24} color={theme.colors.text} />
                  </TouchableOpacity>
                </View>

                {applyingCandidate ? (
                  <View style={styles.centeredLoader}>
                    <ActivityIndicator size="large" color={theme.colors.primary} />
                    <Text
                      style={{
                        color: theme.colors.textMuted,
                        fontSize: scaledFont(13),
                        marginTop: 10,
                      }}
                    >
                      {t('metadata.onlineSearch.downloadingCover')}
                    </Text>
                  </View>
                ) : (
                  <ScrollView contentContainerStyle={styles.scrollContent}>
                    <Text
                      style={{
                        color: theme.colors.textMuted,
                        fontSize: scaledFont(12),
                        marginBottom: 12,
                      }}
                    >
                      {t('metadata.onlineSearch.attribution')}
                    </Text>

                    {onlineResults.map((cand) => (
                      <TouchableOpacity
                        key={cand.id}
                        onPress={() => handleApplyCandidate(cand)}
                        style={[
                          styles.candidateCard,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                            borderRadius: theme.borderRadius,
                          },
                        ]}
                      >
                        {cand.coverPreviewUrl ? (
                          <Image
                            source={{ uri: cand.coverPreviewUrl }}
                            style={styles.candidateCover}
                            resizeMode="cover"
                          />
                        ) : (
                          <View
                            style={[
                              styles.candidateCover,
                              styles.candidateFallback,
                              { backgroundColor: theme.colors.surfaceElevated },
                            ]}
                          >
                            <Ionicons
                              name="disc-outline"
                              size={26}
                              color={theme.colors.textMuted}
                            />
                          </View>
                        )}

                        <View style={{ flex: 1 }}>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.text,
                              fontSize: scaledFont(14),
                              fontWeight: '700',
                            }}
                          >
                            {cand.tags.title}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.textMuted,
                              fontSize: scaledFont(12),
                              marginTop: 2,
                            }}
                          >
                            {[cand.tags.artist, cand.tags.album]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              color: theme.colors.primary,
                              fontSize: scaledFont(11),
                              marginTop: 3,
                            }}
                          >
                            {[
                              cand.tags.year,
                              cand.tags.trackNumber ? `#${cand.tags.trackNumber}` : '',
                              cand.tags.genre,
                              cand.source === 'musicbrainz' ? 'MusicBrainz' : 'Cover Fallback',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>

                        <Ionicons
                          name="checkmark-circle-outline"
                          size={22}
                          color={theme.colors.primary}
                        />
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                )}
              </SafeAreaView>
            </SafeAreaProvider>
          </Modal>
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
  savePill: {
    flexShrink: 0,
    paddingHorizontal: 14,
    paddingVertical: 7,
    alignItems: 'center',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 36,
  },
  onlineSearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  multilineInput: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
  tallInput: {
    minHeight: 220,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },
  centeredLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  candidateCover: {
    width: 56,
    height: 56,
    borderRadius: 8,
  },
  candidateFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
