import React, { useEffect, useRef } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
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
    seekRequestMs,
    clearSeekRequest,
    setPlaybackProgress,
    togglePlayPause,
    playNext,
    handleTrackEnded,
    openPlayerModal,
  } = usePlayer();

  const { theme, scaledFont } = useTheme();
  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    if (seekRequestMs !== null) {
      setPlaybackProgress(seekRequestMs);
      lastTickRef.current = Date.now();
      clearSeekRequest();
    }
  }, [seekRequestMs, clearSeekRequest, setPlaybackProgress]);

  useEffect(() => {
    if (!currentItem || !isPlaying) {
      return;
    }

    lastTickRef.current = Date.now();
    const effectiveDuration =
      durationMs > 0 ? durationMs : currentItem.durationMs || 0;

    const timer = setInterval(() => {
      const now = Date.now();
      const delta = (now - lastTickRef.current) * playbackSpeed;
      lastTickRef.current = now;

      const nextPos = positionMs + delta;
      if (effectiveDuration > 0 && nextPos >= effectiveDuration) {
        setPlaybackProgress(effectiveDuration, effectiveDuration);
        handleTrackEnded();
      } else {
        setPlaybackProgress(nextPos, effectiveDuration);
      }
    }, 200);

    return () => clearInterval(timer);
  }, [
    currentItem,
    isPlaying,
    positionMs,
    durationMs,
    playbackSpeed,
    setPlaybackProgress,
    handleTrackEnded,
  ]);

  if (!currentItem) {
    return null;
  }

  const total = durationMs > 0 ? durationMs : currentItem.durationMs || 0;
  const progressRatio = total > 0 ? Math.min(1, Math.max(0, positionMs / total)) : 0;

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
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
