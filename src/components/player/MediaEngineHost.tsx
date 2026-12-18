import React, { useEffect, useRef } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useEventListener } from 'expo';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { usePlayer } from '@/context/PlayerContext';
import { useTheme } from '@/context/ThemeContext';
import { formatDuration } from '@/utils/formatters';

export const MediaEngineHost: React.FC = () => {
  const {
    currentItem,
    isPlaying,
    positionMs,
    durationMs,
    playbackSpeed,
    isPlayerModalVisible,
    seekRequestMs,
    clearSeekRequest,
    setPlaybackProgress,
    togglePlayPause,
    playNext,
    clearQueue,
    handleTrackEnded,
    openPlayerModal,
  } = usePlayer();

  const { theme, scaledFont } = useTheme();
  const isAudioTrack = currentItem?.kind === 'audio';
  const isBackgroundVideo =
    currentItem?.kind === 'video' && !isPlayerModalVisible;

  const audioSource = isAudioTrack && currentItem?.uri ? currentItem.uri : null;
  const bgVideoSource =
    isBackgroundVideo && currentItem?.uri ? currentItem.uri : null;

  const audioPlayer = useAudioPlayer(audioSource, { updateInterval: 200 });
  const audioStatus = useAudioPlayerStatus(audioPlayer);
  const endedTriggeredRef = useRef(false);

  const bgVideoPlayer = useVideoPlayer(bgVideoSource, (player) => {
    player.timeUpdateEventInterval = 0.25;
    player.staysActiveInBackground = true;
    if (positionMs > 0) {
      player.currentTime = positionMs / 1000;
    }
    if (isPlaying) {
      player.play();
    }
  });

  useEventListener(bgVideoPlayer, 'timeUpdate', (payload) => {
    if (!isBackgroundVideo || !bgVideoSource) return;
    const currentMs = Math.round((payload.currentTime || 0) * 1000);
    const totalMs =
      bgVideoPlayer.duration && bgVideoPlayer.duration > 0
        ? Math.round(bgVideoPlayer.duration * 1000)
        : currentItem?.durationMs || 0;
    setPlaybackProgress(currentMs, totalMs);
  });

  useEventListener(bgVideoPlayer, 'playToEnd', () => {
    if (!isBackgroundVideo || !bgVideoSource) return;
    handleTrackEnded();
  });

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
    }).catch(() => {});
  }, []);

  useEffect(() => {
    endedTriggeredRef.current = false;
  }, [currentItem?.id]);

  useEffect(() => {
    if (!isAudioTrack || !audioSource) return;
    try {
      audioPlayer.setPlaybackRate(playbackSpeed);
    } catch {
      // Ignore rate change before source is ready
    }
  }, [isAudioTrack, audioSource, playbackSpeed, audioPlayer]);

  useEffect(() => {
    if (!isAudioTrack || !audioSource) return;
    try {
      if (isPlaying) {
        audioPlayer.play();
      } else {
        audioPlayer.pause();
      }
    } catch {
      // Ignore playback state toggle before source is ready
    }
  }, [isAudioTrack, audioSource, isPlaying, audioPlayer]);

  useEffect(() => {
    if (!isBackgroundVideo || !bgVideoSource) return;
    try {
      bgVideoPlayer.playbackRate = playbackSpeed;
      if (isPlaying) {
        bgVideoPlayer.play();
      } else {
        bgVideoPlayer.pause();
      }
    } catch {
      // Ignore before ready
    }
  }, [isBackgroundVideo, bgVideoSource, playbackSpeed, isPlaying, bgVideoPlayer]);

  useEffect(() => {
    if (seekRequestMs === null) return;
    if (isAudioTrack && audioSource) {
      audioPlayer.seekTo(seekRequestMs / 1000).catch(() => {});
      setPlaybackProgress(seekRequestMs);
      clearSeekRequest();
    } else if (isBackgroundVideo && bgVideoSource) {
      try {
        bgVideoPlayer.currentTime = seekRequestMs / 1000;
      } catch {
        // Ignore
      }
      setPlaybackProgress(seekRequestMs);
      clearSeekRequest();
    }
  }, [
    seekRequestMs,
    isAudioTrack,
    audioSource,
    audioPlayer,
    isBackgroundVideo,
    bgVideoSource,
    bgVideoPlayer,
    setPlaybackProgress,
    clearSeekRequest,
  ]);

  useEffect(() => {
    if (!isAudioTrack || !audioSource) return;

    const currentMs = Math.round((audioStatus.currentTime || 0) * 1000);
    const totalMs =
      audioStatus.duration && audioStatus.duration > 0
        ? Math.round(audioStatus.duration * 1000)
        : currentItem?.durationMs || 0;

    setPlaybackProgress(currentMs, totalMs);

    if (audioStatus.didJustFinish && !endedTriggeredRef.current) {
      endedTriggeredRef.current = true;
      handleTrackEnded();
    } else if (!audioStatus.didJustFinish) {
      endedTriggeredRef.current = false;
    }
  }, [
    isAudioTrack,
    audioSource,
    audioStatus.currentTime,
    audioStatus.duration,
    audioStatus.didJustFinish,
    currentItem?.durationMs,
    setPlaybackProgress,
    handleTrackEnded,
  ]);
  const handleClosePlayer = () => {
    try {
      audioPlayer.pause();
    } catch {
      // Ignore
    }
    try {
      bgVideoPlayer.pause();
    } catch {
      // Ignore
    }
    clearQueue();
  };

  if (!currentItem) {
    return null;
  }

  const total = durationMs > 0 ? durationMs : currentItem.durationMs || 0;
  const progressRatio = total > 0 ? Math.min(1, Math.max(0, positionMs / total)) : 0;

  if (isBackgroundVideo) {
    return (
      <View
        style={[
          styles.pipHostCard,
          {
            backgroundColor: '#000000',
            borderColor: theme.colors.border,
            borderRadius: theme.borderRadius,
          },
        ]}
      >
        <VideoView
          player={bgVideoPlayer}
          style={styles.pipVideoView}
          contentFit="contain"
          nativeControls={false}
          allowsPictureInPicture
        />

        <View style={styles.pipOverlayBar}>
          <TouchableOpacity
            onPress={openPlayerModal}
            style={[
              styles.pipOverlayBtn,
              { backgroundColor: 'rgba(5, 9, 20, 0.78)' },
            ]}
          >
            <Ionicons name="expand-outline" size={16} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleClosePlayer}
            style={[
              styles.pipOverlayBtn,
              { backgroundColor: 'rgba(5, 9, 20, 0.78)' },
            ]}
          >
            <Ionicons name="close" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderTopColor: theme.colors.border,
          borderRadius: theme.borderRadius,
        },
      ]}
    >
      <View
        style={[
          styles.progressTrack,
          { backgroundColor: theme.colors.border },
        ]}
      >
        <View
          style={[
            styles.progressFill,
            {
              backgroundColor: theme.colors.primary,
              width: `${Math.round(progressRatio * 100)}%`,
            },
          ]}
        />
      </View>

      <TouchableOpacity
        style={styles.contentRow}
        activeOpacity={0.85}
        onPress={openPlayerModal}
      >
        {currentItem.coverUri ? (
          <Image
            source={{ uri: currentItem.coverUri }}
            style={[
              styles.artwork,
              { borderRadius: Math.max(6, theme.borderRadius - 4) },
            ]}
          />
        ) : (
          <View
            style={[
              styles.artworkPlaceholder,
              {
                backgroundColor: theme.colors.surface,
                borderRadius: Math.max(6, theme.borderRadius - 4),
              },
            ]}
          >
            <Ionicons
              name={currentItem.kind === 'video' ? 'videocam' : 'musical-notes'}
              size={20}
              color={theme.colors.primary}
            />
          </View>
        )}

        <View style={styles.metaColumn}>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(14),
              fontWeight: '600',
            }}
          >
            {currentItem.tags.title || currentItem.fileName}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
              marginTop: 2,
            }}
          >
            {(currentItem.tags.artist || currentItem.kind.toUpperCase()) +
              ` · ${formatDuration(positionMs)} / ${formatDuration(total)}`}
          </Text>
        </View>

        <View style={styles.controlsRow}>
          <TouchableOpacity
            onPress={togglePlayPause}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.colors.primary },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={18}
              color={theme.colors.primaryContrast}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={playNext}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.colors.surface },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="play-skip-forward"
              size={18}
              color={theme.colors.text}
            />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleClosePlayer}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.colors.surface },
            ]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name="close"
              size={18}
              color={theme.colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 10,
    marginBottom: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  pipHostCard: {
    marginHorizontal: 10,
    marginBottom: 6,
    height: 150,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pipVideoView: {
    width: '100%',
    height: '100%',
  },
  pipOverlayBar: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    gap: 6,
  },
  pipOverlayBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3,
    width: '100%',
  },
  progressFill: {
    height: '100%',
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
  },
  artwork: {
    width: 42,
    height: 42,
  },
  artworkPlaceholder: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaColumn: {
    flex: 1,
    justifyContent: 'center',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
