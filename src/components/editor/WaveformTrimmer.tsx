import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { AppSlider } from '@/components/common/AppSlider';
import { useTheme } from '@/context/ThemeContext';
import { formatDuration } from '@/utils/formatters';

interface WaveformTrimmerProps {
  durationMs: number;
  startMs: number;
  endMs: number;
  onChangeRange: (nextStartMs: number, nextEndMs: number) => void;
  onPreviewSelection: () => void;
}

const BAR_COUNT = 44;

export const WaveformTrimmer: React.FC<WaveformTrimmerProps> = ({
  durationMs,
  startMs,
  endMs,
  onChangeRange,
  onPreviewSelection,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();

  const safeDuration = Math.max(1000, durationMs);
  const minGapMs = Math.min(500, Math.floor(safeDuration * 0.05));

  const bars = useMemo(() => {
    return Array.from({ length: BAR_COUNT }, (_, idx) => {
      const wave =
        0.28 +
        0.52 * Math.abs(Math.sin(idx * 0.43 + 0.7)) +
        0.2 * Math.abs(Math.cos(idx * 1.15));
      return Math.min(1, Math.max(0.18, wave));
    });
  }, []);

  const startRatio = startMs / safeDuration;
  const endRatio = endMs / safeDuration;
  const selectionDuration = Math.max(0, endMs - startMs);

  const nudgeStart = (deltaMs: number) => {
    const nextStart = Math.max(0, Math.min(endMs - minGapMs, startMs + deltaMs));
    onChangeRange(nextStart, endMs);
  };

  const nudgeEnd = (deltaMs: number) => {
    const nextEnd = Math.min(
      safeDuration,
      Math.max(startMs + minGapMs, endMs + deltaMs)
    );
    onChangeRange(startMs, nextEnd);
  };

  return (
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
      <View style={styles.headerRow}>
        <Text
          style={{
            color: theme.colors.text,
            fontSize: scaledFont(15),
            fontWeight: '700',
          }}
        >
          {t('editor.trimRange')}
        </Text>
        <Text
          style={{
            color: theme.colors.primary,
            fontSize: scaledFont(13),
            fontWeight: '700',
          }}
        >
          {t('editor.selectionDuration')}: {formatDuration(selectionDuration)}
        </Text>
      </View>

      <View
        style={[
          styles.waveformBox,
          {
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.border,
            borderRadius: Math.max(8, theme.borderRadius - 4),
          },
        ]}
      >
        {bars.map((heightRatio, index) => {
          const barPos = (index + 0.5) / BAR_COUNT;
          const insideRange = barPos >= startRatio && barPos <= endRatio;
          return (
            <View
              key={index}
              style={[
                styles.waveBar,
                {
                  height: `${Math.round(heightRatio * 84)}%`,
                  backgroundColor: insideRange
                    ? theme.colors.primary
                    : theme.colors.border,
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.sliderBlock}>
        <View style={styles.sliderLabelRow}>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
              fontWeight: '600',
            }}
          >
            {t('editor.startPoint')}: {formatDuration(startMs)}
          </Text>
          <View style={styles.nudgeRow}>
            <TouchableOpacity
              onPress={() => nudgeStart(-1000)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={{ color: theme.colors.text, fontSize: 11, fontWeight: '700' }}>
                -1s
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => nudgeStart(1000)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={{ color: theme.colors.text, fontSize: 11, fontWeight: '700' }}>
                +1s
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <AppSlider
          style={{ width: '100%', height: 34 }}
          minimumValue={0}
          maximumValue={safeDuration}
          value={startMs}
          minimumTrackTintColor={theme.colors.primary}
          maximumTrackTintColor={theme.colors.border}
          thumbTintColor={theme.colors.primary}
          onValueChange={(val: number) => {
            const clamped = Math.min(val, Math.max(0, endMs - minGapMs));
            onChangeRange(Math.round(clamped), endMs);
          }}
        />
      </View>

      <View style={styles.sliderBlock}>
        <View style={styles.sliderLabelRow}>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
              fontWeight: '600',
            }}
          >
            {t('editor.endPoint')}: {formatDuration(endMs)}
          </Text>
          <View style={styles.nudgeRow}>
            <TouchableOpacity
              onPress={() => nudgeEnd(-1000)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={{ color: theme.colors.text, fontSize: 11, fontWeight: '700' }}>
                -1s
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => nudgeEnd(1000)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Text style={{ color: theme.colors.text, fontSize: 11, fontWeight: '700' }}>
                +1s
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        <AppSlider
          style={{ width: '100%', height: 34 }}
          minimumValue={0}
          maximumValue={safeDuration}
          value={endMs}
          minimumTrackTintColor={theme.colors.accent}
          maximumTrackTintColor={theme.colors.border}
          thumbTintColor={theme.colors.accent}
          onValueChange={(val: number) => {
            const clamped = Math.max(val, Math.min(safeDuration, startMs + minGapMs));
            onChangeRange(startMs, Math.round(clamped));
          }}
        />
      </View>

      <TouchableOpacity
        onPress={onPreviewSelection}
        style={[
          styles.previewBtn,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.border,
            borderRadius: Math.max(8, theme.borderRadius - 2),
          },
        ]}
      >
        <Ionicons name="play-outline" size={18} color={theme.colors.primary} />
        <Text
          style={{
            color: theme.colors.text,
            fontSize: scaledFont(13),
            fontWeight: '600',
          }}
        >
          {t('editor.previewSelection')}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  waveformBox: {
    height: 68,
    borderWidth: 1,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 2,
    marginBottom: 10,
  },
  waveBar: {
    flex: 1,
    borderRadius: 2,
  },
  sliderBlock: {
    marginTop: 4,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  nudgeRow: {
    flexDirection: 'row',
    gap: 6,
  },
  nudgeBtn: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  previewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    paddingVertical: 11,
    marginTop: 6,
  },
});
