import React, { useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { enterPictureInPicture } from 'native-media-engine';
import { PLAYBACK_SPEEDS, usePlayer } from '@/context/PlayerContext';
import { useTheme } from '@/context/ThemeContext';
import { formatDuration } from '@/utils/formatters';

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
    closePlayerModal,
    togglePlayPause,
    requestSeek,
    playNext,
    playPrevious,
    cycleRepeatMode,
    toggleShuffle,
    setPlaybackSpeed,
    playItem,
    removeFromQueue,
    clearQueue,
    openInEditor,
    openInMetadataEditor,
  } = usePlayer();

  const [showQueue, setShowQueue] = useState(false);

  if (!currentItem) {
    return null;
  }

  const totalMs = durationMs > 0 ? durationMs : currentItem.durationMs || 1;
  const clampedPosition = Math.min(positionMs, totalMs);

  const cycleSpeed = () => {
    const idx = PLAYBACK_SPEEDS.findIndex((s) => s === playbackSpeed);
    const next = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    setPlaybackSpeed(next);
  };

  const handleEnterPip = async () => {
    if (Platform.OS === 'android') {
      await enterPictureInPicture();
    }
  };

  const handleOpenEditor = () => {
    openInEditor(currentItem);
    onNavigateToEditor();
  };

  const handleOpenMetadata = () => {
    closePlayerModal();
    openInMetadataEditor(currentItem);
    onNavigateToMetadata();
  };

  const repeatIconName =
    repeatMode === 'one' ? 'repeat' : repeatMode === 'all' ? 'repeat' : 'repeat-outline';

  return (
    <Modal
      visible={isPlayerModalVisible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={closePlayerModal}
    >
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: theme.colors.background }]}
      >
        <View style={styles.topBar}>
          <TouchableOpacity onPress={closePlayerModal} style={styles.headerIconBtn}>
            <Ionicons name="chevron-down" size={26} color={theme.colors.text} />
          </TouchableOpacity>

          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(13),
              fontWeight: '600',
              textTransform: 'uppercase',
              letterSpacing: 0.8,
            }}
          >
            {t('player.nowPlaying')}
          </Text>

          <TouchableOpacity
            onPress={() => setShowQueue((prev) => !prev)}
            style={styles.headerIconBtn}
          >
            <Ionicons
              name={showQueue ? 'disc' : 'list'}
              size={22}
              color={showQueue ? theme.colors.primary : theme.colors.text}
            />
          </TouchableOpacity>
        </View>

        {showQueue ? (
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
                <Text
                  style={{
                    color: theme.colors.danger,
                    fontSize: scaledFont(13),
                    fontWeight: '600',
                  }}
                >
                  {t('player.clearQueue')}
                </Text>
              </TouchableOpacity>
            </View>

            <FlatList
              data={queue}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => {
                const isActive = item.id === currentItem.id;
                return (
                  <View
                    style={[
                      styles.queueRow,
                      {
                        backgroundColor: isActive
                          ? theme.colors.surfaceElevated
                          : theme.colors.surface,
                        borderRadius: theme.borderRadius,
                        borderColor: isActive
                          ? theme.colors.primary
                          : theme.colors.border,
                      },
                    ]}
                  >
                    <TouchableOpacity
                      style={styles.queueItemTouch}
                      onPress={() => playItem(item, queue)}
                    >
                      <Ionicons
                        name={isActive ? 'volume-high' : 'musical-note'}
                        size={18}
                        color={isActive ? theme.colors.primary : theme.colors.textMuted}
                      />
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.text,
                            fontSize: scaledFont(14),
                            fontWeight: isActive ? '700' : '500',
                          }}
                        >
                          {item.tags.title || item.fileName}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            color: theme.colors.textMuted,
                            fontSize: scaledFont(12),
                          }}
                        >
                          {item.tags.artist || t('common.unknown')} ·{' '}
                          {formatDuration(item.durationMs)}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => removeFromQueue(item.id)}
                      style={{ padding: 6 }}
                    >
                      <Ionicons
                        name="close-circle-outline"
                        size={20}
                        color={theme.colors.textMuted}
                      />
                    </TouchableOpacity>
                  </View>
                );
              }}
            />
          </View>
        ) : (
          <View style={styles.playerBody}>
            <View
              style={[
                styles.stageBox,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.borderRadius + 6,
                },
              ]}
            >
              {currentItem.coverUri ? (
                <Image
                  source={{ uri: currentItem.coverUri }}
                  style={styles.coverFull}
                  resizeMode="cover"
                />
              ) : (
                <View style={styles.placeholderStage}>
                  <Ionicons
                    name={
                      currentItem.kind === 'video' ? 'film-outline' : 'musical-notes'
                    }
                    size={76}
                    color={theme.colors.primary}
                  />
                  <Text
                    style={{
                      color: theme.colors.textMuted,
                      fontSize: scaledFont(12),
                      marginTop: 10,
                    }}
                  >
                    {currentItem.mimeType}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.titleBlock}>
              <Text
                numberOfLines={2}
                style={{
                  color: theme.colors.text,
                  fontSize: scaledFont(20),
                  fontWeight: '700',
                  textAlign: 'center',
                }}
              >
                {currentItem.tags.title || currentItem.fileName}
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  color: theme.colors.textMuted,
                  fontSize: scaledFont(14),
                  marginTop: 4,
                  textAlign: 'center',
                }}
              >
                {[currentItem.tags.artist, currentItem.tags.album]
                  .filter(Boolean)
                  .join(' · ') || currentItem.fileName}
              </Text>
            </View>

            <View style={styles.sliderSection}>
              <Slider
                style={{ width: '100%', height: 36 }}
                minimumValue={0}
                maximumValue={totalMs}
                value={clampedPosition}
                minimumTrackTintColor={theme.colors.primary}
                maximumTrackTintColor={theme.colors.border}
                thumbTintColor={theme.colors.primary}
                onSlidingComplete={(val) => requestSeek(val)}
              />
              <View style={styles.timeRow}>
                <Text
                  style={{
                    color: theme.colors.textMuted,
                    fontSize: scaledFont(12),
                  }}
                >
                  {formatDuration(clampedPosition)}
                </Text>
                <Text
                  style={{
                    color: theme.colors.textMuted,
                    fontSize: scaledFont(12),
                  }}
                >
                  {formatDuration(totalMs)}
                </Text>
              </View>
            </View>

            <View style={styles.transportRow}>
              <TouchableOpacity onPress={toggleShuffle} style={styles.secondaryBtn}>
                <Ionicons
                  name="shuffle"
                  size={22}
                  color={
                    shuffleEnabled ? theme.colors.primary : theme.colors.textMuted
                  }
                />
              </TouchableOpacity>

              <TouchableOpacity onPress={playPrevious} style={styles.secondaryBtn}>
                <Ionicons
                  name="play-skip-back"
                  size={28}
                  color={theme.colors.text}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={togglePlayPause}
                style={[
                  styles.playPauseCircle,
                  { backgroundColor: theme.colors.primary },
                ]}
              >
                <Ionicons
                  name={isPlaying ? 'pause' : 'play'}
                  size={34}
                  color={theme.colors.primaryContrast}
                />
              </TouchableOpacity>

              <TouchableOpacity onPress={playNext} style={styles.secondaryBtn}>
                <Ionicons
                  name="play-skip-forward"
                  size={28}
                  color={theme.colors.text}
                />
              </TouchableOpacity>

              <TouchableOpacity onPress={cycleRepeatMode} style={styles.secondaryBtn}>
                <Ionicons
                  name={repeatIconName}
                  size={22}
                  color={
                    repeatMode !== 'off'
                      ? theme.colors.primary
                      : theme.colors.textMuted
                  }
                />
                {repeatMode === 'one' && (
                  <Text
                    style={{
                      color: theme.colors.primary,
                      fontSize: 9,
                      fontWeight: '800',
                      position: 'absolute',
                      bottom: 4,
                    }}
                  >
                    1
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.quickChipsRow}>
              <TouchableOpacity
                onPress={cycleSpeed}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons name="speedometer-outline" size={16} color={theme.colors.primary} />
                <Text style={{ color: theme.colors.text, fontSize: scaledFont(12), fontWeight: '600' }}>
                  {playbackSpeed.toFixed(2).replace(/\.00$/, '.0')}×
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleOpenEditor}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons name="cut-outline" size={16} color={theme.colors.primary} />
                <Text style={{ color: theme.colors.text, fontSize: scaledFont(12), fontWeight: '600' }}>
                  {t('tabs.editor')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleOpenMetadata}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.borderRadius,
                  },
                ]}
              >
                <Ionicons name="pricetag-outline" size={16} color={theme.colors.primary} />
                <Text style={{ color: theme.colors.text, fontSize: scaledFont(12), fontWeight: '600' }}>
                  Tags
                </Text>
              </TouchableOpacity>

              {currentItem.kind === 'video' && Platform.OS === 'android' && (
                <TouchableOpacity
                  onPress={handleEnterPip}
                  style={[
                    styles.chipBtn,
                    {
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.border,
                      borderRadius: theme.borderRadius,
                    },
                  ]}
                >
                  <Ionicons name="browsers-outline" size={16} color={theme.colors.primary} />
                  <Text style={{ color: theme.colors.text, fontSize: scaledFont(12), fontWeight: '600' }}>
                    PiP
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerBody: {
    flex: 1,
    paddingHorizontal: 22,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  stageBox: {
    width: '100%',
    aspectRatio: 1,
    maxHeight: 320,
    alignSelf: 'center',
    borderWidth: 1,
    overflow: 'hidden',
  },
  coverFull: {
    width: '100%',
    height: '100%',
  },
  placeholderStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    marginTop: 12,
  },
  sliderSection: {
    width: '100%',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  secondaryBtn: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playPauseCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  chipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  queueContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  queueHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 10,
    marginBottom: 8,
  },
  queueItemTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});
