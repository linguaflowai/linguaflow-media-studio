import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  Image,
  Linking,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEventListener } from 'expo';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useVideoPlayer, VideoView } from 'expo-video';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AppSlider } from '@/components/common/AppSlider';
import { KaraokeLyrics } from '@/components/player/KaraokeLyrics';
import { LyricsOffsetControl } from '@/components/player/LyricsOffsetControl';
import { parseLrcString } from '@/services/ai/lrcParser';
import { PLAYBACK_SPEEDS, usePlayer } from '@/context/PlayerContext';
import { useTheme } from '@/context/ThemeContext';
import { formatDuration, stripExtension } from '@/utils/formatters';

const SHOW_LYRICS_STORAGE_KEY = 'media-studio.player.showLyrics';
const LYRICS_OFFSET_STORAGE_PREFIX = 'media-studio.player.lyricsOffset.';

interface FullPlayerModalProps {
  onNavigateToEditor: () => void;
  onNavigateToMetadata: () => void;
}

export const FullPlayerModal: React.FC<FullPlayerModalProps> = ({
  onNavigateToEditor,
  onNavigateToMetadata,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const {
    currentItem,
    queue,
    isPlaying,
    positionMs,
    durationMs,
    playbackSpeed,
    repeatMode,
    shuffleEnabled,
    isPlayerModalVisible,
    seekRequestMs,
    clearSeekRequest,
    setPlaybackProgress,
    handleTrackEnded,
    closePlayerModal,
    togglePlayPause,
    requestSeek,
    playNext,
    playPrevious,
    setPlaybackSpeed,
    cycleRepeatMode,
    toggleShuffle,
    playItem,
    removeFromQueue,
    clearQueue,
    openInEditor,
    openInMetadataEditor,
  } = usePlayer();

  const [isSeeking, setIsSeeking] = useState(false);
  const [scrubPositionMs, setScrubPositionMs] = useState(0);
  const [showQueueDrawer, setShowQueueDrawer] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [isPipActive, setIsPipActive] = useState(false);
  const [showLyrics, setShowLyrics] = useState(true);

  // Die Wahl "Lyrics anzeigen" bleibt auch nach einem App-Neustart erhalten.
  useEffect(() => {
    AsyncStorage.getItem(SHOW_LYRICS_STORAGE_KEY)
      .then((value) => {
        if (value === 'off') setShowLyrics(false);
      })
      .catch(() => {});
  }, []);

  const toggleLyrics = () => {
    setShowLyrics((prev) => {
      const next = !prev;
      AsyncStorage.setItem(SHOW_LYRICS_STORAGE_KEY, next ? 'on' : 'off').catch(() => {});
      return next;
    });
  };

  // Lyrics-Verschiebung gilt pro Song und bleibt nach App-Neustart erhalten.
  const [lyricsOffsetMs, setLyricsOffsetMs] = useState(0);
  const lyricsItemId = currentItem?.id;
  useEffect(() => {
    setLyricsOffsetMs(0);
    if (lyricsItemId === undefined || lyricsItemId === null) return;
    let cancelled = false;
    AsyncStorage.getItem(`${LYRICS_OFFSET_STORAGE_PREFIX}${lyricsItemId}`)
      .then((value) => {
        if (cancelled || value === null) return;
        const parsed = Number(value);
        if (Number.isFinite(parsed)) setLyricsOffsetMs(parsed);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [lyricsItemId]);

  const lyricsRaw = currentItem?.tags.lyrics ?? '';
  const hasSyncedLyrics = useMemo(
    () => lyricsRaw.trim().length > 0 && parseLrcString(lyricsRaw.trim()).length > 0,
    [lyricsRaw]
  );

  const changeLyricsOffset = (nextMs: number) => {
    setLyricsOffsetMs(nextMs);
    if (lyricsItemId === undefined || lyricsItemId === null) return;
    const key = `${LYRICS_OFFSET_STORAGE_PREFIX}${lyricsItemId}`;
    if (nextMs === 0) {
      AsyncStorage.removeItem(key).catch(() => {});
    } else {
      AsyncStorage.setItem(key, String(nextMs)).catch(() => {});
    }
  };
  const videoViewRef = useRef<VideoView | null>(null);

  const isVideoTrack = currentItem?.kind === 'video';
  const videoSource =
    isVideoTrack && isPlayerModalVisible && currentItem?.uri
      ? currentItem.uri
      : null;

  const videoPlayer = useVideoPlayer(videoSource, (player) => {
    player.timeUpdateEventInterval = 0.25;
    player.staysActiveInBackground = true;
    player.showNowPlayingNotification = true;
    if (isPlaying) {
      player.play();
    }
  });

  useEventListener(videoPlayer, 'timeUpdate', (payload) => {
    if (!isVideoTrack || !videoSource) return;
    const currentMs = Math.round((payload.currentTime || 0) * 1000);
    const totalMs =
      videoPlayer.duration && videoPlayer.duration > 0
        ? Math.round(videoPlayer.duration * 1000)
        : currentItem?.durationMs || 0;
    setPlaybackProgress(currentMs, totalMs);
  });

  useEventListener(videoPlayer, 'playToEnd', () => {
    if (!isVideoTrack || !videoSource) return;
    handleTrackEnded();
  });

  useEffect(() => {
    if (!isVideoTrack || !videoSource) return;
    try {
      videoPlayer.playbackRate = playbackSpeed;
    } catch {
      // Ignore before video is ready
    }
  }, [isVideoTrack, videoSource, playbackSpeed, videoPlayer]);

  useEffect(() => {
    if (!isVideoTrack || !videoSource) return;
    try {
      if (isPlaying) {
        videoPlayer.play();
      } else {
        videoPlayer.pause();
      }
    } catch {
      // Ignore before video is ready
    }
  }, [isVideoTrack, videoSource, isPlaying, videoPlayer]);

  useEffect(() => {
    if (seekRequestMs === null) return;
    if (isVideoTrack && videoSource) {
      try {
        videoPlayer.currentTime = seekRequestMs / 1000;
      } catch {
        // Ignore seek error
      }
      setPlaybackProgress(seekRequestMs);
      clearSeekRequest();
    }
  }, [
    seekRequestMs,
    isVideoTrack,
    videoSource,
    videoPlayer,
    setPlaybackProgress,
    clearSeekRequest,
  ]);

  useEffect(() => {
    if (!isLandscape) return;
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsLandscape(false);
      return true;
    });
    return () => {
      sub.remove();
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, [isLandscape]);

  useEffect(() => {
    if (!isPlayerModalVisible || isLandscape) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setIsPipActive(false);
      if (isVideoTrack) {
        try {
          videoPlayer.pause();
        } catch {
          // Ignore
        }
        clearQueue();
      } else {
        closePlayerModal();
      }
      return true;
    });
    return () => sub.remove();
  }, [
    isPlayerModalVisible,
    isLandscape,
    isVideoTrack,
    videoPlayer,
    clearQueue,
    closePlayerModal,
  ]);

  if (!currentItem || !isPlayerModalVisible) {
    return null;
  }

  const effectiveDuration = durationMs > 0 ? durationMs : currentItem.durationMs || 1;
  const activePosition = isSeeking ? scrubPositionMs : positionMs;
  const displayTitle =
    currentItem.tags.title?.trim() || stripExtension(currentItem.fileName);

  const cycleSpeed = () => {
    const idx = PLAYBACK_SPEEDS.findIndex((s) => Math.abs(s - playbackSpeed) < 0.05);
    const next = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    setPlaybackSpeed(next);
  };

  const handleCloseTopLeft = () => {
    setIsLandscape(false);
    setIsPipActive(false);
    if (isVideoTrack) {
      try {
        videoPlayer.pause();
      } catch {
        // Ignore
      }
      clearQueue();
    } else {
      closePlayerModal();
    }
  };

  const handleEnterPip = async () => {
    try {
      if (videoViewRef.current?.startPictureInPicture) {
        await videoViewRef.current.startPictureInPicture();
        return;
      }
      Alert.alert(
        t('player.pipMode'),
        'Bild-in-Bild wird auf diesem Gerät nicht unterstützt.'
      );
    } catch {
      Alert.alert(
        t('player.pipMode'),
        'Bitte aktiviere „Bild-in-Bild“ in den Android-App-Einstellungen.',
        [
          { text: t('common.cancel'), style: 'cancel' },
          {
            text: t('tabs.settings'),
            onPress: () => Linking.openSettings().catch(() => {}),
          },
        ]
      );
    }
  };

  const repeatIconName =
    repeatMode === 'one' ? 'repeat' : repeatMode === 'all' ? 'repeat' : 'repeat-outline';

  const isImmersive = isLandscape || isPipActive;
  // Audio: kleineres Cover und kleinere Steuerung, damit unten Platz für die Lyrics bleibt
  const isCompactAudio = !isVideoTrack;
  const lyricsVisible = isCompactAudio && showLyrics;

  return (
    <View style={styles.overlay}>
        <SafeAreaView
          edges={isImmersive ? [] : ['top', 'bottom']}
          style={[
            styles.safeArea,
            { backgroundColor: isImmersive ? '#000000' : theme.colors.background },
          ]}
        >
          {isLandscape ? <StatusBar hidden /> : null}

          {!isImmersive && (
            <View style={styles.topHeader}>
              <TouchableOpacity onPress={handleCloseTopLeft} style={styles.headerBtn}>
                <Ionicons
                  name={isVideoTrack ? 'close' : 'chevron-down'}
                  size={26}
                  color={theme.colors.text}
                />
              </TouchableOpacity>

              <Text
                numberOfLines={1}
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textMuted, fontSize: scaledFont(13) },
                ]}
              >
                {t('player.nowPlaying')}
              </Text>

              <TouchableOpacity
                onPress={() => setShowQueueDrawer((prev) => !prev)}
                style={styles.headerBtn}
              >
                <Ionicons
                  name="list"
                  size={24}
                  color={showQueueDrawer ? theme.colors.primary : theme.colors.text}
                />
              </TouchableOpacity>
            </View>
          )}

          {showQueueDrawer && !isImmersive ? (
            <View style={styles.queueContainer}>
              <View style={styles.queueHeader}>
                <Text
                  style={{
                    color: theme.colors.text,
                    fontSize: scaledFont(17),
                    fontWeight: '700',
                  }}
                >
                  {t('player.queue')} ({queue.length})
                </Text>
                <TouchableOpacity onPress={clearQueue}>
                  <Text style={{ color: theme.colors.danger, fontSize: scaledFont(13) }}>
                    {t('player.clearQueue')}
                  </Text>
                </TouchableOpacity>
              </View>

              <FlatList
                data={queue}
                keyExtractor={(item, idx) => `${item.id}_${idx}`}
                renderItem={({ item }) => {
                  const active = item.id === currentItem.id;
                  const rowTitle =
                    item.tags.title?.trim() || stripExtension(item.fileName);
                  return (
                    <TouchableOpacity
                      onPress={() => playItem(item)}
                      style={[
                        styles.queueRow,
                        {
                          backgroundColor: active
                            ? theme.colors.surfaceElevated
                            : theme.colors.surface,
                          borderColor: theme.colors.border,
                          borderRadius: theme.borderRadius,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: active ? theme.colors.primary : theme.colors.text,
                            fontSize: scaledFont(14),
                            fontWeight: active ? '700' : '500',
                          }}
                        >
                          {rowTitle}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.textMuted,
                            fontSize: scaledFont(12),
                          }}
                        >
                          {item.tags.artist || t('common.unknown')}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => removeFromQueue(item.id)}
                        hitSlop={10}
                      >
                        <Ionicons
                          name="close-circle-outline"
                          size={20}
                          color={theme.colors.textMuted}
                        />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                }}
              />
            </View>
          ) : (
            <View
              style={
                isImmersive ? styles.pipFullContainer : styles.stageContainer
              }
            >
              <View
                style={
                  isImmersive
                    ? styles.pipMediaStage
                    : [
                        styles.mediaStage,
                        isCompactAudio && (lyricsVisible ? styles.mediaStageWithLyrics : styles.mediaStageLarge),
                        {
                          backgroundColor: isVideoTrack ? '#000000' : theme.colors.surface,
                          borderColor: theme.colors.border,
                          borderRadius: theme.borderRadius,
                        },
                      ]
                }
              >
                {currentItem.kind === 'video' ? (
                  <VideoView
                    ref={videoViewRef}
                    player={videoPlayer}
                    style={styles.videoSurface}
                    contentFit="contain"
                    nativeControls={isLandscape}
                    allowsPictureInPicture
                    onPictureInPictureStart={() => setIsPipActive(true)}
                    onPictureInPictureStop={() => setIsPipActive(false)}
                  />
                ) : currentItem.coverUri ? (
                  <Image
                    source={{ uri: currentItem.coverUri }}
                    style={styles.coverImage}
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons
                    name="musical-notes"
                    size={isCompactAudio ? (lyricsVisible ? 56 : 84) : 84}
                    color={theme.colors.primary}
                  />
                )}

                {isLandscape && !isPipActive ? (
                  <>
                    <TouchableOpacity
                      onPress={() => setIsLandscape(false)}
                      style={styles.exitLandscapeBtn}
                      hitSlop={8}
                    >
                      <Text style={styles.exitLandscapeText}>×</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleEnterPip}
                      style={styles.pipLandscapeBtn}
                      hitSlop={8}
                    >
                      <Ionicons name="albums-outline" size={20} color="#FFFFFF" />
                    </TouchableOpacity>
                  </>
                ) : null}
              </View>
              {!isImmersive && (
                <>
                  <View style={styles.metaBlock}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.mainTitle,
                        isCompactAudio && styles.centerText,
                        { color: theme.colors.text, fontSize: scaledFont(20) },
                      ]}
                    >
                      {displayTitle}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.subArtist,
                        isCompactAudio && styles.centerText,
                        { color: theme.colors.textMuted, fontSize: scaledFont(14) },
                      ]}
                    >
                      {[currentItem.tags.artist, currentItem.tags.album]
                        .filter(Boolean)
                        .join(' · ') || t('common.unknown')}
                    </Text>
                  </View>

                  {lyricsVisible ? (
                    <View style={styles.lyricsArea}>
                      <KaraokeLyrics
                        lyrics={currentItem.tags.lyrics ?? ''}
                        positionMs={activePosition}
                        onSeek={requestSeek}
                        offsetMs={lyricsOffsetMs}
                        onRequestAddLyrics={() => {
                          openInMetadataEditor(currentItem);
                          onNavigateToMetadata();
                        }}
                      />
                    </View>
                  ) : null}

                  <View style={styles.sliderSection}>
                    <AppSlider
                      style={styles.slider}
                      minimumValue={0}
                      maximumValue={effectiveDuration}
                      value={Math.min(activePosition, effectiveDuration)}
                      minimumTrackTintColor={theme.colors.primary}
                      maximumTrackTintColor={theme.colors.border}
                      thumbTintColor={theme.colors.primary}
                      onSlidingStart={(val) => {
                        setIsSeeking(true);
                        setScrubPositionMs(val);
                      }}
                      onValueChange={(val) => setScrubPositionMs(val)}
                      onSlidingComplete={(val) => {
                        requestSeek(val);
                        setIsSeeking(false);
                      }}
                    />
                    <View style={styles.timeRow}>
                      <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
                        {formatDuration(activePosition)}
                      </Text>
                      <Text style={{ color: theme.colors.textMuted, fontSize: scaledFont(12) }}>
                        {formatDuration(effectiveDuration)}
                      </Text>
                    </View>
                  </View>

                  <View style={[styles.transportRow, isCompactAudio && styles.transportRowCompact]}>
                    <TouchableOpacity onPress={toggleShuffle} style={styles.smallTransportBtn}>
                      <Ionicons
                        name="shuffle"
                        size={isCompactAudio ? 20 : 22}
                        color={shuffleEnabled ? theme.colors.primary : theme.colors.textMuted}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity onPress={playPrevious} style={styles.mediumTransportBtn}>
                      <Ionicons
                        name="play-skip-back"
                        size={isCompactAudio ? 24 : 30}
                        color={theme.colors.text}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={togglePlayPause}
                      style={[
                        styles.playCircleBtn,
                        isCompactAudio && styles.playCircleBtnCompact,
                        { backgroundColor: theme.colors.primary },
                      ]}
                    >
                      <Ionicons
                        name={isPlaying ? 'pause' : 'play'}
                        size={isCompactAudio ? 26 : 34}
                        color={theme.colors.primaryContrast}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity onPress={playNext} style={styles.mediumTransportBtn}>
                      <Ionicons
                        name="play-skip-forward"
                        size={isCompactAudio ? 24 : 30}
                        color={theme.colors.text}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity onPress={cycleRepeatMode} style={styles.smallTransportBtn}>
                      <View>
                        <Ionicons
                          name={repeatIconName}
                          size={isCompactAudio ? 20 : 22}
                          color={
                            repeatMode !== 'off'
                              ? theme.colors.primary
                              : theme.colors.textMuted
                          }
                        />
                        {repeatMode === 'one' && (
                          <Text
                            style={{
                              position: 'absolute',
                              right: -4,
                              top: -4,
                              fontSize: 9,
                              fontWeight: '800',
                              color: theme.colors.primary,
                            }}
                          >
                            1
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  </View>
                  <View style={styles.quickActionBar}>
                    <TouchableOpacity
                      onPress={cycleSpeed}
                      style={[
                        styles.actionChip,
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
                          fontSize: scaledFont(12),
                          fontWeight: '700',
                        }}
                      >
                        {playbackSpeed.toFixed(2).replace(/\.00$/, '.0')}x
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        openInMetadataEditor(currentItem);
                        onNavigateToMetadata();
                      }}
                      style={[
                        styles.actionChip,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                          borderRadius: theme.borderRadius,
                        },
                      ]}
                    >
                      <Ionicons
                        name="pricetag-outline"
                        size={16}
                        color={theme.colors.accent}
                      />
                      <Text
                        style={{
                          color: theme.colors.text,
                          fontSize: scaledFont(12),
                          fontWeight: '600',
                        }}
                      >
                        Tags
                      </Text>
                    </TouchableOpacity>

                    {currentItem.kind === 'video' && (
                      <TouchableOpacity
                        onPress={() => setIsLandscape(true)}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                            borderRadius: theme.borderRadius,
                          },
                        ]}
                      >
                        <Ionicons
                          name="expand-outline"
                          size={16}
                          color={theme.colors.primary}
                        />
                        <Text
                          style={{
                            color: theme.colors.text,
                            fontSize: scaledFont(12),
                            fontWeight: '600',
                          }}
                        >
                          Vollbild
                        </Text>
                      </TouchableOpacity>
                    )}

                    {currentItem.kind === 'video' && (
                      <TouchableOpacity
                        onPress={handleEnterPip}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.border,
                            borderRadius: theme.borderRadius,
                          },
                        ]}
                      >
                        <Ionicons
                          name="albums-outline"
                          size={16}
                          color={theme.colors.primary}
                        />
                        <Text
                          style={{
                            color: theme.colors.text,
                            fontSize: scaledFont(12),
                            fontWeight: '600',
                          }}
                        >
                          {t('player.pipMode')}
                        </Text>
                      </TouchableOpacity>
                    )}

                    <TouchableOpacity
                      onPress={() => {
                        openInEditor(currentItem);
                        onNavigateToEditor();
                      }}
                      style={[
                        styles.actionChip,
                        {
                          backgroundColor: theme.colors.surface,
                          borderColor: theme.colors.border,
                          borderRadius: theme.borderRadius,
                        },
                      ]}
                    >
                      <Ionicons name="cut-outline" size={16} color={theme.colors.primary} />
                      <Text
                        style={{
                          color: theme.colors.text,
                          fontSize: scaledFont(12),
                          fontWeight: '600',
                        }}
                      >
                        {t('tabs.editor')}
                      </Text>
                    </TouchableOpacity>

                    {isCompactAudio && (
                      <TouchableOpacity
                        onPress={toggleLyrics}
                        accessibilityRole="button"
                        accessibilityState={{ selected: showLyrics }}
                        style={[
                          styles.actionChip,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: showLyrics ? theme.colors.primary : theme.colors.border,
                            borderRadius: theme.borderRadius,
                          },
                        ]}
                      >
                        <Ionicons
                          name={showLyrics ? 'text' : 'text-outline'}
                          size={16}
                          color={showLyrics ? theme.colors.primary : theme.colors.textMuted}
                        />
                        <Text
                          style={{
                            color: showLyrics ? theme.colors.primary : theme.colors.text,
                            fontSize: scaledFont(12),
                            fontWeight: '700',
                          }}
                        >
                          {t('player.lyricsToggle')}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {isCompactAudio && showLyrics && hasSyncedLyrics && (
                      <LyricsOffsetControl
                        offsetMs={lyricsOffsetMs}
                        onOffsetChange={changeLyricsOffset}
                      />
                    )}
                  </View>
                </>
              )}
            </View>
          )}
        </SafeAreaView>
    </View>
  );
};
const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 100,
  },
  safeArea: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerBtn: {
    padding: 6,
  },
  headerTitle: {
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  stageContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  pipFullContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  pipMediaStage: {
    flex: 1,
    backgroundColor: '#000000',
  },
  mediaStage: {
    width: '100%',
    aspectRatio: 1.15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mediaStageWithLyrics: {
    width: '48%',
    aspectRatio: 1,
    alignSelf: 'center',
  },
  mediaStageLarge: {
    width: '74%',
    aspectRatio: 1,
    alignSelf: 'center',
  },
  videoSurface: {
    width: '100%',
    height: '100%',
  },
  exitLandscapeBtn: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pipLandscapeBtn: {
    position: 'absolute',
    top: 12,
    left: 60,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  exitLandscapeText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 24,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  metaBlock: {
    marginTop: 12,
  },
  centerText: {
    textAlign: 'center',
  },
  lyricsArea: {
    flex: 1,
    marginVertical: 8,
  },
  mainTitle: {
    fontWeight: '800',
  },
  subArtist: {
    marginTop: 4,
  },
  sliderSection: {
    marginTop: 10,
  },
  slider: {
    width: '100%',
    height: 36,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginVertical: 10,
  },
  transportRowCompact: {
    marginVertical: 4,
  },
  playCircleBtnCompact: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  smallTransportBtn: {
    padding: 10,
  },
  mediumTransportBtn: {
    padding: 10,
  },
  playCircleBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  queueContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  queueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
});
