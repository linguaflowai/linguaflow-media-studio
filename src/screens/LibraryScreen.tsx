import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as VideoThumbnails from 'expo-video-thumbnails';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  consumePendingSharedFiles,
  pickDocuments,
  probeMedia,
} from 'native-media-engine';
import { usePlayer } from '@/context/PlayerContext';
import { useTheme } from '@/context/ThemeContext';
import {
  addMediaToPlaylist,
  createPlaylist,
  deleteMediaItem,
  deletePlaylist,
  findMediaBySourceUri,
  getAllPlaylists,
  removeMediaFromPlaylist,
  queryMediaItems,
  toggleMediaFavorite,
  upsertMediaItem,
} from '@/database/mediaRepository';
import {
  LibraryViewMode,
  MediaFilterKind,
  MediaItem,
  Playlist,
} from '@/types/media';
import { formatDuration, formatFileSize, stripExtension } from '@/utils/formatters';

interface LibraryScreenProps {
  refreshSignal: number;
  onNavigateToEditor: () => void;
}

type ActiveTabFilter = MediaFilterKind | 'playlists';

async function generateVideoPreviewUri(uri: string): Promise<string | null> {
  try {
    const thumb = await VideoThumbnails.getThumbnailAsync(uri, {
      time: 1000,
      quality: 0.75,
    });
    return thumb.uri || null;
  } catch {
    try {
      const fallback = await VideoThumbnails.getThumbnailAsync(uri, {
        time: 0,
        quality: 0.75,
      });
      return fallback.uri || null;
    } catch {
      return null;
    }
  }
}

type AudioGroupMode = 'title' | 'artist' | 'album' | 'genre';

interface LibraryGroup {
  name: string;
  count: number;
  coverUri: string | null;
}

const VIEW_MODE_STORAGE_KEY = 'media-studio.library.viewMode';
const VIEW_MODES: LibraryViewMode[] = ['list', 'tiles', 'grid'];

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  refreshSignal,
  onNavigateToEditor,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const insets = useSafeAreaInsets();
  const {
    playItem,
    enqueueItem,
    openInEditor,
    openInMetadataEditor,
  } = usePlayer();

  const [items, setItems] = useState<MediaItem[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<ActiveTabFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<LibraryViewMode>('list');
  const [audioGroup, setAudioGroup] = useState<AudioGroupMode>('title');
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [actionItem, setActionItem] = useState<MediaItem | null>(null);
  const [playlistPickerItem, setPlaylistPickerItem] = useState<MediaItem | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [playlistCreateVisible, setPlaylistCreateVisible] = useState(false);
  const backfilledIdsRef = useRef<Set<string>>(new Set());

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [fetchedItems, fetchedPlaylists] = await Promise.all([
        queryMediaItems({
          filterKind: activeFilter === 'playlists' ? 'all' : activeFilter,
          searchQuery,
        }),
        getAllPlaylists(),
      ]);
      setItems(fetchedItems);
      setPlaylists(fetchedPlaylists);

      const videosMissingCover = fetchedItems.filter(
        (m) =>
          m.kind === 'video' &&
          !m.coverUri &&
          !backfilledIdsRef.current.has(m.id)
      );

      if (videosMissingCover.length > 0) {
        for (const vid of videosMissingCover) {
          backfilledIdsRef.current.add(vid.id);
          const generatedCover = await generateVideoPreviewUri(vid.uri);
          if (generatedCover) {
            await upsertMediaItem({
              id: vid.id,
              uri: vid.uri,
              fileName: vid.fileName,
              mimeType: vid.mimeType,
              kind: vid.kind,
              durationMs: vid.durationMs,
              sizeBytes: vid.sizeBytes,
              width: vid.width,
              height: vid.height,
              bitrate: vid.bitrate,
              sampleRate: vid.sampleRate,
              coverUri: generatedCover,
              tags: vid.tags,
            });
          }
        }
        const refreshed = await queryMediaItems({
          filterKind: activeFilter === 'playlists' ? 'all' : activeFilter,
          searchQuery,
        });
        setItems(refreshed);
      }
    } finally {
      setLoading(false);
    }
  }, [activeFilter, searchQuery]);
  const ingestEntries = useCallback(
    async (
      entries: Array<{
        uri: string;
        name?: string;
        sourceUri?: string;
        sourceName?: string;
        sourceSize?: number;
      }>,
      showSharedBanner = false
    ) => {
      if (entries.length === 0) return;
      setImporting(true);
      try {
        let importedCount = 0;
        for (const entry of entries) {
          try {
            if (entry.sourceUri && (await findMediaBySourceUri(entry.sourceUri))) {
              // Diese Originaldatei ist bereits in der Mediathek.
              continue;
            }
            const probed = await probeMedia(entry.uri);
            const cleanName = entry.name?.trim() || probed.fileName;
            const resolvedCover =
              probed.coverUri ||
              (probed.kind === 'video'
                ? await generateVideoPreviewUri(probed.uri)
                : null);

            await upsertMediaItem({
              uri: probed.uri,
              fileName: cleanName,
              mimeType: probed.mimeType,
              kind: probed.kind,
              durationMs: probed.durationMs,
              sizeBytes: probed.sizeBytes,
              width: probed.width,
              height: probed.height,
              bitrate: probed.bitrate,
              sampleRate: probed.sampleRate,
              coverUri: resolvedCover,
              sourceUri: entry.sourceUri,
              sourceName: entry.sourceName,
              sourceSize: entry.sourceSize,
              tags: {
                ...probed.tags,
                title:
                  probed.tags.title &&
                  probed.tags.title !== stripExtension(probed.fileName)
                    ? probed.tags.title
                    : stripExtension(cleanName),
              },
            });
            importedCount += 1;
          } catch {
            // Skip unreadable entry
          }
        }
        await loadLibrary();
        if (importedCount > 0) {
          if (showSharedBanner) {
            Alert.alert(t('common.success'), t('library.sharedReceived'));
          } else {
            Alert.alert(
              t('common.success'),
              t('library.importSuccess', { count: importedCount })
            );
          }
        }
      } finally {
        setImporting(false);
      }
    },
    [loadLibrary, t]
  );

  const checkIncomingSharedFiles = useCallback(async () => {
    try {
      const shared = await consumePendingSharedFiles();
      if (shared.length > 0) {
        await ingestEntries(
          shared.map((s) => ({ uri: s.uri, name: s.fileName })),
          true
        );
      }
    } catch {
      // Ignore intent polling failure
    }
  }, [ingestEntries]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary, refreshSignal]);

  useEffect(() => {
    checkIncomingSharedFiles();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkIncomingSharedFiles();
      }
    });
    return () => sub.remove();
  }, [checkIncomingSharedFiles]);

  const handleImportFiles = async () => {
    const picked = await pickDocuments(true);
    if (picked.length > 0) {
      await ingestEntries(
        picked.map((doc) => ({
          uri: doc.uri,
          name: doc.fileName,
          sourceUri: doc.uri,
          sourceName: doc.fileName,
          sourceSize: doc.sizeBytes,
        })),
        false
      );
    }
  };

  const handleToggleFavorite = async (item: MediaItem) => {
    await toggleMediaFavorite(item.id);
    setActionItem(null);
    await loadLibrary();
  };

  const handleRemoveFromLibrary = async (item: MediaItem) => {
    await deleteMediaItem(item.id);
    setActionItem(null);
    await loadLibrary();
  };

  const handleCreatePlaylist = async () => {
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    const created = await createPlaylist(trimmed);
    setNewPlaylistName('');
    if (playlistPickerItem) {
      await addMediaToPlaylist(created.id, playlistPickerItem.id);
      setPlaylistPickerItem(null);
    }
    if (playlistCreateVisible) {
      setPlaylistCreateVisible(false);
      setSelectedPlaylistId(created.id);
    }
    await loadLibrary();
  };

  const closePlaylistModal = () => {
    setPlaylistPickerItem(null);
    setPlaylistCreateVisible(false);
    setNewPlaylistName('');
  };

  const handleAssignToPlaylist = async (playlistId: string) => {
    if (!playlistPickerItem) return;
    await addMediaToPlaylist(playlistId, playlistPickerItem.id);
    setPlaylistPickerItem(null);
    await loadLibrary();
  };

  const handleDeletePlaylist = async (playlistId: string) => {
    await deletePlaylist(playlistId);
    if (selectedPlaylistId === playlistId) {
      setSelectedPlaylistId(null);
    }
    await loadLibrary();
  };

  // Gewählte Ansicht (Liste, Kacheln, Raster) bleibt nach einem Neustart erhalten.
  useEffect(() => {
    AsyncStorage.getItem(VIEW_MODE_STORAGE_KEY)
      .then((value) => {
        if (value && (VIEW_MODES as string[]).includes(value)) {
          setViewMode(value as LibraryViewMode);
        }
      })
      .catch(() => {});
  }, []);

  const changeViewMode = (mode: LibraryViewMode) => {
    setViewMode(mode);
    AsyncStorage.setItem(VIEW_MODE_STORAGE_KEY, mode).catch(() => {});
  };

  const displayedItems = React.useMemo(() => {
    if (activeFilter !== 'playlists') {
      return items;
    }
    // Im Reiter "Playlists" ohne Auswahl keine Titel zeigen (sonst wäre er wie "Alle").
    if (!selectedPlaylistId) {
      return [];
    }
    const targetPl = playlists.find((p) => p.id === selectedPlaylistId);
    if (!targetPl) return [];
    const byId = new Map(items.map((m) => [m.id, m]));
    return targetPl.itemIds
      .map((id) => byId.get(id))
      .filter((m): m is MediaItem => Boolean(m));
  }, [activeFilter, selectedPlaylistId, playlists, items]);

  // In einer gewählten Playlist läuft die ganze Playlist in die Warteschlange,
  // in "Alle", "Audio" und "Video" wird nur der angetippte Titel abgespielt.
  const playFromLibrary = (item: MediaItem) => {
    if (activeFilter === 'playlists' && selectedPlaylistId) {
      playItem(item, displayedItems);
    } else {
      playItem(item);
    }
  };

  // Audio-Filter wie in der Karaoke-App: Titel, Künstler, Album, Genre
  const unknownLabel = t('common.unknown');
  const isAudioView = activeFilter === 'audio';
  const isGrouping = isAudioView && audioGroup !== 'title';

  const groupValueOf = (item: MediaItem, mode: AudioGroupMode): string => {
    if (mode === 'title') return '';
    return (item.tags[mode] ?? '').trim() || unknownLabel;
  };

  const sortByTitle = (list: MediaItem[]) =>
    [...list].sort((a, b) =>
      (a.tags.title || a.fileName).localeCompare(b.tags.title || b.fileName, undefined, {
        sensitivity: 'base',
      })
    );

  const groups: LibraryGroup[] = React.useMemo(() => {
    if (!isGrouping) return [];
    const map = new Map<string, MediaItem[]>();
    for (const entry of displayedItems) {
      const key = groupValueOf(entry, audioGroup);
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        map.set(key, [entry]);
      }
    }
    return [...map.entries()]
      .map(([name, bucket]) => ({
        name,
        count: bucket.length,
        coverUri: bucket.find((m) => m.coverUri)?.coverUri ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedItems, isGrouping, audioGroup, unknownLabel]);

  const showGroupList = isGrouping && selectedGroup === null;

  const listItems: MediaItem[] = React.useMemo(() => {
    if (!isAudioView) return displayedItems;
    if (isGrouping) {
      if (selectedGroup === null) return [];
      return sortByTitle(displayedItems.filter((m) => groupValueOf(m, audioGroup) === selectedGroup));
    }
    return sortByTitle(displayedItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedItems, isAudioView, isGrouping, audioGroup, selectedGroup, unknownLabel]);

  // Liste und Kacheln: eine Spalte, Raster: drei Spalten
  const columns = viewMode === 'grid' ? 3 : 1;
  const coverRadius = Math.max(6, theme.borderRadius - 4);

  const renderGroupCard = ({ item: group }: { item: LibraryGroup }) => {
    const fallbackIcon =
      audioGroup === 'artist' ? 'person' : audioGroup === 'album' ? 'albums' : 'pricetag';
    const countLabel = t('library.playlists.itemsCount', { count: group.count });
    const open = () => setSelectedGroup(group.name);

    if (viewMode === 'grid') {
      return (
        <View style={styles.cellThird}>
          <TouchableOpacity activeOpacity={0.85} onPress={open}>
            <View
              style={[
                styles.rasterTile,
                {
                  borderRadius: coverRadius,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceElevated,
                },
              ]}
            >
              {group.coverUri ? (
                <Image source={{ uri: group.coverUri }} style={styles.rasterFill} resizeMode="cover" />
              ) : (
                <View style={[styles.rasterFill, styles.coverFallback]}>
                  <Ionicons name={fallbackIcon} size={30} color={theme.colors.primary} />
                </View>
              )}
            </View>
            <Text
              numberOfLines={1}
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(11),
                fontWeight: '600',
                marginTop: 4,
              }}
            >
              {group.name}
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (viewMode === 'tiles') {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={open}
          style={[
            styles.bigCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          {group.coverUri ? (
            <Image source={{ uri: group.coverUri }} style={styles.bigCover} resizeMode="cover" />
          ) : (
            <View
              style={[
                styles.bigCover,
                styles.coverFallback,
                { backgroundColor: theme.colors.surfaceElevated },
              ]}
            >
              <Ionicons name={fallbackIcon} size={48} color={theme.colors.primary} />
            </View>
          )}
          <View style={styles.bigMeta}>
            <Text
              numberOfLines={1}
              style={{ color: theme.colors.text, fontSize: scaledFont(16), fontWeight: '700' }}
            >
              {group.name}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: theme.colors.textMuted, fontSize: scaledFont(12), marginTop: 2 }}
            >
              {countLabel}
            </Text>
          </View>
        </TouchableOpacity>
      );
    }

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={open}
        style={[
          styles.listCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.borderRadius,
          },
        ]}
      >
        {group.coverUri ? (
          <Image
            source={{ uri: group.coverUri }}
            style={[styles.listCover, { borderRadius: coverRadius }]}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              styles.listCover,
              styles.coverFallback,
              { backgroundColor: theme.colors.surfaceElevated, borderRadius: coverRadius },
            ]}
          >
            <Ionicons name={fallbackIcon} size={22} color={theme.colors.primary} />
          </View>
        )}
        <View style={styles.listMeta}>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.text, fontSize: scaledFont(14), fontWeight: '700' }}
          >
            {group.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.textMuted, fontSize: scaledFont(12), marginTop: 2 }}
          >
            {countLabel}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderMediaCard = ({ item }: { item: MediaItem }) => {
    const title = item.tags.title || item.fileName;
    const kindIcon = item.kind === 'video' ? 'videocam' : 'musical-notes';

    // Raster: drei Spalten, nur Cover (wie in LuminaLab)
    if (viewMode === 'grid') {
      return (
        <View style={styles.cellThird}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => playFromLibrary(item)}
            onLongPress={() => setActionItem(item)}
            style={[
              styles.rasterTile,
              {
                  borderRadius: coverRadius,
                  borderWidth: 1,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surfaceElevated,
                },
            ]}
          >
            {item.coverUri ? (
              <Image source={{ uri: item.coverUri }} style={styles.rasterFill} resizeMode="cover" />
            ) : (
              <View style={[styles.rasterFill, styles.coverFallback, { padding: 6 }]}>
                <Ionicons name={kindIcon} size={24} color={theme.colors.primary} />
                <Text
                  numberOfLines={2}
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(10),
                    textAlign: 'center',
                    marginTop: 4,
                  }}
                >
                  {title}
                </Text>
              </View>
            )}
            {item.isFavorite && (
              <View style={[styles.rasterBadge, { left: 6, bottom: 6 }]}>
                <Ionicons name="heart" size={12} color={theme.colors.danger} />
              </View>
            )}
            {item.kind === 'video' && (
              <View style={[styles.rasterBadge, { right: 6, top: 6 }]}>
                <Ionicons name="play" size={14} color="#FFFFFF" />
              </View>
            )}
          </TouchableOpacity>
        </View>
      );
    }

    // Kacheln: große Karte mit Cover oben (wie in LuminaLab)
    if (viewMode === 'tiles') {
      return (
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => playFromLibrary(item)}
          onLongPress={() => setActionItem(item)}
          style={[
            styles.bigCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.borderRadius,
            },
          ]}
        >
          {item.coverUri ? (
            <Image source={{ uri: item.coverUri }} style={styles.bigCover} resizeMode="cover" />
          ) : (
            <View
              style={[
                styles.bigCover,
                styles.coverFallback,
                { backgroundColor: theme.colors.surfaceElevated },
              ]}
            >
              <Ionicons name={kindIcon} size={48} color={theme.colors.primary} />
            </View>
          )}
          <View style={styles.bigMeta}>
            <View style={styles.bigRow}>
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  color: theme.colors.text,
                  fontSize: scaledFont(16),
                  fontWeight: '700',
                }}
              >
                {title}
              </Text>
              <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
                {formatDuration(item.durationMs)}
              </Text>
            </View>
            <View style={[styles.bigRow, { marginTop: 4 }]}>
              <Text
                numberOfLines={1}
                style={{ flex: 1, color: theme.colors.textMuted, fontSize: scaledFont(12) }}
              >
                {[item.tags.artist, item.tags.album].filter(Boolean).join(' · ') ||
                  `${item.kind.toUpperCase()} · ${formatFileSize(item.sizeBytes)}`}
              </Text>
              {item.isFavorite && (
                <Ionicons
                  name="heart"
                  size={16}
                  color={theme.colors.danger}
                  style={{ marginRight: 8 }}
                />
              )}
              <TouchableOpacity
                onPress={() => setActionItem(item)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      );
    }

    // Liste: kompakte Zeilen
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => playFromLibrary(item)}
        onLongPress={() => setActionItem(item)}
        style={[
          styles.listCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.border,
            borderRadius: theme.borderRadius,
          },
        ]}
      >
        {item.coverUri ? (
          <Image
            source={{ uri: item.coverUri }}
            style={[styles.listCover, { borderRadius: coverRadius }]}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              styles.listCover,
              styles.coverFallback,
              { backgroundColor: theme.colors.surfaceElevated, borderRadius: coverRadius },
            ]}
          >
            <Ionicons name={kindIcon} size={22} color={theme.colors.primary} />
          </View>
        )}

        <View style={styles.listMeta}>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.text, fontSize: scaledFont(14), fontWeight: '700' }}
          >
            {title}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.textMuted, fontSize: scaledFont(12), marginTop: 2 }}
          >
            {[item.tags.artist, formatDuration(item.durationMs)].filter(Boolean).join(' · ')}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.textMuted, fontSize: scaledFont(11), marginTop: 2 }}
          >
            {item.kind.toUpperCase()} · {formatFileSize(item.sizeBytes)}
          </Text>
        </View>

        <View style={styles.cardButtons}>
          {item.isFavorite && (
            <Ionicons
              name="heart"
              size={16}
              color={theme.colors.danger}
              style={{ marginRight: 4 }}
            />
          )}
          <TouchableOpacity
            onPress={() => setActionItem(item)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="ellipsis-vertical" size={18} color={theme.colors.textMuted} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };
  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
    >
      <View style={styles.header}>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          style={{
            color: theme.colors.text,
            fontSize: scaledFont(21),
            fontWeight: '800',
            flex: 1,
            marginRight: 8,
          }}
        >
          {t('library.title')}
        </Text>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => {
              // Reihenfolge wie in LuminaLab: Kacheln, Raster, Liste, dann wieder Kacheln
              const next: LibraryViewMode =
                viewMode === 'tiles' ? 'grid' : viewMode === 'grid' ? 'list' : 'tiles';
              changeViewMode(next);
            }}
            style={[
              styles.iconHeaderBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.borderRadius,
              },
            ]}
          >
            <Ionicons
              name={
                viewMode === 'tiles'
                  ? 'grid-outline'
                  : viewMode === 'grid'
                    ? 'list-outline'
                    : 'albums-outline'
              }
              size={20}
              color={theme.colors.text}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleImportFiles}
            disabled={importing}
            style={[
              styles.importBtn,
              {
                backgroundColor: theme.colors.primary,
                borderRadius: theme.borderRadius,
              },
            ]}
          >
            {importing ? (
              <ActivityIndicator size="small" color={theme.colors.primaryContrast} />
            ) : (
              <>
                <Ionicons
                  name="add"
                  size={18}
                  color={theme.colors.primaryContrast}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    color: theme.colors.primaryContrast,
                    fontSize: scaledFont(13),
                    fontWeight: '700',
                  }}
                >
                  {t('library.importFiles')}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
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
        <Ionicons name="search" size={18} color={theme.colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          numberOfLines={1}
          multiline={false}
          placeholder={t('library.searchPlaceholder')}
          placeholderTextColor={theme.colors.textMuted}
          style={{
            flex: 1,
            color: theme.colors.text,
            fontSize: scaledFont(14),
            paddingVertical: 10,
          }}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons
              name="close-circle"
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.filterStripWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {(
            [
              { id: 'all', label: t('library.filters.all') },
              { id: 'audio', label: t('library.filters.audio') },
              { id: 'video', label: t('library.filters.video') },
              { id: 'favorites', label: t('library.filters.favorites') },
              { id: 'playlists', label: t('library.filters.playlists') },
            ] as const
          ).map((chip) => {
            const active = activeFilter === chip.id;
            return (
              <TouchableOpacity
                key={chip.id}
                onPress={() => {
                  setActiveFilter(chip.id);
                  setSelectedGroup(null);
                  if (chip.id !== 'playlists') {
                    setSelectedPlaylistId(null);
                  }
                }}
                style={[
                  styles.filterChip,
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
                    fontWeight: active ? '700' : '500',
                  }}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {activeFilter === 'audio' && (
        <View style={styles.filterStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterStrip}
          >
            {(
              [
                { id: 'title', label: t('library.audioGroups.title') },
                { id: 'artist', label: t('library.audioGroups.artist') },
                { id: 'album', label: t('library.audioGroups.album') },
                { id: 'genre', label: t('library.audioGroups.genre') },
              ] as const
            ).map((chip) => {
              const active = audioGroup === chip.id;
              return (
                <TouchableOpacity
                  key={chip.id}
                  onPress={() => {
                    setAudioGroup(chip.id);
                    setSelectedGroup(null);
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? theme.colors.surfaceElevated : 'transparent',
                      borderColor: active ? theme.colors.primary : theme.colors.border,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? theme.colors.primary : theme.colors.textMuted,
                      fontSize: scaledFont(12),
                      fontWeight: active ? '700' : '500',
                    }}
                  >
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {activeFilter === 'playlists' && (
        <View style={styles.playlistStrip}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <TouchableOpacity
              onPress={() => setPlaylistCreateVisible(true)}
              style={[
                styles.playlistPill,
                {
                  backgroundColor: theme.colors.primary,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius,
                },
              ]}
            >
              <Ionicons name="add" size={16} color={theme.colors.primaryContrast} />
              <Text
                style={{
                  color: theme.colors.primaryContrast,
                  fontSize: scaledFont(12),
                  fontWeight: '700',
                }}
              >
                {t('library.playlists.create')}
              </Text>
            </TouchableOpacity>
            {playlists.map((pl) => {
              const selected = selectedPlaylistId === pl.id;
              return (
                <TouchableOpacity
                  key={pl.id}
                  onPress={() =>
                    setSelectedPlaylistId(selected ? null : pl.id)
                  }
                  onLongPress={() => handleDeletePlaylist(pl.id)}
                  style={[
                    styles.playlistPill,
                    {
                      backgroundColor: selected
                        ? theme.colors.accent
                        : theme.colors.surfaceElevated,
                      borderColor: theme.colors.border,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <Ionicons
                    name="albums-outline"
                    size={15}
                    color={selected ? '#0B0F17' : theme.colors.text}
                  />
                  <Text
                    style={{
                      color: selected ? '#0B0F17' : theme.colors.text,
                      fontSize: scaledFont(12),
                      fontWeight: '700',
                    }}
                  >
                    {pl.name} ({pl.itemIds.length})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {loading ? (
        <View style={styles.centeredBox}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (showGroupList ? groups.length === 0 : listItems.length === 0) ? (
        <View style={styles.centeredBox}>
          <Ionicons
            name="musical-notes-outline"
            size={54}
            color={theme.colors.textMuted}
          />
          <Text
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(17),
              fontWeight: '700',
              marginTop: 12,
              textAlign: 'center',
            }}
          >
            {activeFilter === 'playlists'
              ? selectedPlaylistId
                ? t('library.playlists.emptyPlaylist')
                : t('library.playlists.selectHint')
              : t('library.emptyTitle')}
          </Text>
          {activeFilter !== 'playlists' && (
            <Text
              style={{
                color: theme.colors.textMuted,
                fontSize: scaledFont(13),
                marginTop: 6,
                textAlign: 'center',
                paddingHorizontal: 28,
              }}
            >
              {t('library.emptySubtitle')}
            </Text>
          )}
        </View>
      ) : (
        <>
          {isGrouping && selectedGroup !== null && (
            <TouchableOpacity
              onPress={() => setSelectedGroup(null)}
              style={styles.groupBackRow}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(16),
                  fontWeight: '700',
                  flex: 1,
                }}
              >
                {selectedGroup}
              </Text>
            </TouchableOpacity>
          )}
          {showGroupList ? (
            <FlatList
              key={`g_${viewMode}`}
              data={groups}
              numColumns={columns}
              keyExtractor={(group) => group.name}
              renderItem={renderGroupCard}
              contentContainerStyle={styles.listContent}
            />
          ) : (
            <FlatList
              key={`i_${viewMode}`}
              data={listItems}
              numColumns={columns}
              keyExtractor={(entry) => entry.id}
              renderItem={renderMediaCard}
              contentContainerStyle={styles.listContent}
            />
          )}
        </>
      )}
      <Modal
        visible={Boolean(actionItem)}
        transparent
        animationType="fade"
        onRequestClose={() => setActionItem(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={() => setActionItem(null)}
          style={[
            styles.modalBackdrop,
            { paddingBottom: Math.max(20, insets.bottom + 14) },
          ]}
        >
          {actionItem && (
            <View
              style={[
                styles.sheetCard,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius + 4,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(16),
                  fontWeight: '700',
                  marginBottom: 12,
                }}
              >
                {actionItem.tags.title || actionItem.fileName}
              </Text>

              {(
                [
                  {
                    icon: 'play',
                    label: t('library.actions.playNow'),
                    onPress: () => {
                      const target = actionItem;
                      setActionItem(null);
                      playFromLibrary(target);
                    },
                  },
                  {
                    icon: 'list',
                    label: t('library.actions.addToQueue'),
                    onPress: () => {
                      enqueueItem(actionItem);
                      setActionItem(null);
                    },
                  },
                  {
                    icon: 'albums-outline',
                    label: t('library.actions.addToPlaylist'),
                    onPress: () => {
                      const target = actionItem;
                      setActionItem(null);
                      setPlaylistPickerItem(target);
                    },
                  },
                  ...(activeFilter === 'playlists' && selectedPlaylistId
                    ? [
                        {
                          icon: 'remove-circle-outline' as const,
                          label: t('library.actions.removeFromPlaylist'),
                          onPress: async () => {
                            const target = actionItem;
                            const playlistId = selectedPlaylistId;
                            setActionItem(null);
                            await removeMediaFromPlaylist(playlistId, target.id);
                            await loadLibrary();
                          },
                        },
                      ]
                    : []),
                  {
                    icon: 'pricetag-outline',
                    label: t('library.actions.editTags'),
                    onPress: () => {
                      const target = actionItem;
                      setActionItem(null);
                      openInMetadataEditor(target);
                    },
                  },
                  {
                    icon: 'cut-outline',
                    label: t('library.actions.openInEditor'),
                    onPress: () => {
                      const target = actionItem;
                      setActionItem(null);
                      openInEditor(target);
                      onNavigateToEditor();
                    },
                  },
                  {
                    icon: actionItem.isFavorite ? 'heart-dislike-outline' : 'heart-outline',
                    label: t('library.actions.toggleFavorite'),
                    onPress: () => handleToggleFavorite(actionItem),
                  },
                  {
                    icon: 'trash-outline',
                    label: t('library.actions.removeFromLibrary'),
                    danger: true,
                    onPress: () => handleRemoveFromLibrary(actionItem),
                  },
                ] as const
              ).map((entry, idx) => (
                <TouchableOpacity
                  key={`act_${idx}`}
                  onPress={entry.onPress}
                  style={styles.sheetRow}
                >
                  <Ionicons
                    name={entry.icon}
                    size={20}
                    color={'danger' in entry && entry.danger ? theme.colors.danger : theme.colors.text}
                  />
                  <Text
                    style={{
                      color:
                        'danger' in entry && entry.danger
                          ? theme.colors.danger
                          : theme.colors.text,
                      fontSize: scaledFont(14),
                      fontWeight: '600',
                    }}
                  >
                    {entry.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={Boolean(playlistPickerItem) || playlistCreateVisible}
        transparent
        animationType="fade"
        onRequestClose={closePlaylistModal}
      >
        <TouchableOpacity
          activeOpacity={1}
          onPress={closePlaylistModal}
          style={[
            styles.modalBackdrop,
            { paddingBottom: Math.max(20, insets.bottom + 14) },
          ]}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.border,
                borderRadius: theme.borderRadius + 4,
              },
            ]}
          >
            <Text
              style={{
                color: theme.colors.text,
                fontSize: scaledFont(16),
                fontWeight: '700',
                marginBottom: 10,
              }}
            >
              {playlistCreateVisible
                ? t('library.playlists.create')
                : t('library.playlists.title')}
            </Text>

            <View style={styles.newPlaylistRow}>
              <TextInput
                value={newPlaylistName}
                onChangeText={setNewPlaylistName}
                placeholder={t('library.playlists.namePlaceholder')}
                placeholderTextColor={theme.colors.textMuted}
                style={[
                  styles.playlistInput,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: Math.max(8, theme.borderRadius - 4),
                    color: theme.colors.text,
                    fontSize: scaledFont(14),
                  },
                ]}
              />
              <TouchableOpacity
                onPress={handleCreatePlaylist}
                style={[
                  styles.createPlBtn,
                  {
                    backgroundColor: theme.colors.primary,
                    borderRadius: Math.max(8, theme.borderRadius - 4),
                  },
                ]}
              >
                <Ionicons name="add" size={20} color={theme.colors.primaryContrast} />
              </TouchableOpacity>
            </View>

            {!playlistCreateVisible && playlists.map((pl) => (
              <TouchableOpacity
                key={pl.id}
                onPress={() => handleAssignToPlaylist(pl.id)}
                style={styles.sheetRow}
              >
                <Ionicons name="albums" size={19} color={theme.colors.primary} />
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(14),
                    fontWeight: '600',
                  }}
                >
                  {pl.name} ({pl.itemIds.length})
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconHeaderBtn: {
    width: 38,
    height: 38,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 38,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  filterStripWrap: { marginBottom: 8 },
  filterStrip: { paddingHorizontal: 16, gap: 8 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
  },
  playlistStrip: { paddingHorizontal: 16, marginBottom: 8 },
  playlistPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    marginRight: 8,
  },
  centeredBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 90,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    padding: 10,
    marginBottom: 10,
  },
  listCover: { width: 52, height: 52 },
  listMeta: { flex: 1 },
  cellThird: { width: '33.3333%', padding: 5 },
  rasterTile: {
    width: '100%',
    aspectRatio: 1,
    overflow: 'hidden',
  },
  rasterFill: {
    width: '100%',
    height: '100%',
  },
  rasterCover: {
    width: '100%',
    aspectRatio: 1,
    marginBottom: 4,
  },
  rasterBadge: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  bigCard: {
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
  },
  bigCover: {
    width: '100%',
    aspectRatio: 1.4,
  },
  bigMeta: { padding: 12 },
  bigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupBackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  gridCover: {
    width: '100%',
    aspectRatio: 1,
    marginBottom: 8,
  },
  gridMeta: { flex: 1 },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingTop: 14,
  },
  sheetCard: {
    borderWidth: 1,
    padding: 16,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  newPlaylistRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  playlistInput: {
    flex: 1,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  createPlBtn: {
    width: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
