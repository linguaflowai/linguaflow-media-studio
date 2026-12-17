import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { formatDuration } from '@/utils/formatters';

interface WaveformTrimmerProps {
  peaks: number[];
  durationMs: number;
  startMs: number;
  endMs: number;
  onChangeRange: (nextStartMs: number, nextEndMs: number) => void;
}

const MIN_SELECTION_MS = 250;

export const WaveformTrimmer: React.FC<WaveformTrimmerProps> = ({
  peaks,
  durationMs,
  startMs,
  endMs,
  onChangeRange,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();

  const safeDuration = Math.max(durationMs, MIN_SELECTION_MS);
  const clampedStart = Math.max(0, Math.min(startMs, safeDuration - MIN_SELECTION_MS));
  const clampedEnd = Math.max(clampedStart + MIN_SELECTION_MS, Math.min(endMs, safeDuration));

  const startRatio = clampedStart / safeDuration;
  const endRatio = clampedEnd / safeDuration;

  const nudgeStart = (deltaMs: number) => {
    const nextStart = Math.max(
      0,
      Math.min(clampedStart + deltaMs, clampedEnd - MIN_SELECTION_MS)
    );
    onChangeRange(nextStart, clampedEnd);
  };

  const nudgeEnd = (deltaMs: number) => {
    const nextEnd = Math.max(
      clampedStart + MIN_SELECTION_MS,
      Math.min(clampedEnd + deltaMs, safeDuration)
    );
    onChangeRange(clampedStart, nextEnd);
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
          {t('editor.selectionDuration')}: {formatDuration(clampedEnd - clampedStart, true)}
        </Text>
      </View>

      <View
        style={[
          styles.waveformBox,
          {
            backgroundColor: theme.colors.background,
            borderColor: theme.colors.border,
            borderRadius: Math.max(6, theme.borderRadius - 4),
          },
        ]}
      >
        <View style={styles.barsRow}>
          {peaks.map((peak, index) => {
            const barPos = peaks.length > 1 ? index / (peaks.length - 1) : 0;
            const inSelection = barPos >= startRatio && barPos <= endRatio;
            const barHeight = Math.max(8, Math.round(peak * 68));
            return (
              <View
                key={`bar_${index}`}
                style={[
                  styles.bar,
                  {
                    height: barHeight,
                    backgroundColor: inSelection
                      ? theme.colors.primary
                      : theme.colors.border,
                  },
                ]}
              />
            );
          })}
        </View>
      </View>

      <View style={styles.controlBlock}>
        <View style={styles.pointHeader}>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
              fontWeight: '600',
            }}
          >
            {t('editor.startPoint')}: {formatDuration(clampedStart, true)}
          </Text>
          <View style={styles.nudgeGroup}>
            <TouchableOpacity
              onPress={() => nudgeStart(-100)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Ionicons name="remove" size={14} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text, fontSize: 11 }}>100ms</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => nudgeStart(100)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Ionicons name="add" size={14} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text, fontSize: 11 }}>100ms</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Slider
          style={{ width: '100%', height: 34 }}
          minimumValue={0}
          maximumValue={safeDuration}
          value={clampedStart}
          minimumTrackTintColor={theme.colors.border}
          maximumTrackTintColor={theme.colors.primary}
          thumbTintColor={theme.colors.primary}
          onValueChange={(val) => {
            const next = Math.min(Math.round(val), clampedEnd - MIN_SELECTION_MS);
            onChangeRange(Math.max(0, next), clampedEnd);
          }}
        />
      </View>

      <View style={styles.controlBlock}>
        <View style={styles.pointHeader}>
          <Text
            style={{
              color: theme.colors.textMuted,
              fontSize: scaledFont(12),
              fontWeight: '600',
            }}
          >
            {t('editor.endPoint')}: {formatDuration(clampedEnd, true)}
          </Text>
          <View style={styles.nudgeGroup}>
            <TouchableOpacity
              onPress={() => nudgeEnd(-100)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Ionicons name="remove" size={14} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text, fontSize: 11 }}>100ms</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => nudgeEnd(100)}
              style={[
                styles.nudgeBtn,
                {
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.border,
                },
              ]}
            >
              <Ionicons name="add" size={14} color={theme.colors.text} />
              <Text style={{ color: theme.colors.text, fontSize: 11 }}>100ms</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Slider
          style={{ width: '100%', height: 34 }}
          minimumValue={0}
          maximumValue={safeDuration}
          value={clampedEnd}
          minimumTrackTintColor={theme.colors.primary}
          maximumTrackTintColor={theme.colors.border}
          thumbTintColor={theme.colors.accent}
          onValueChange={(val) => {
            const next = Math.max(Math.round(val), clampedStart + MIN_SELECTION_MS);
            onChangeRange(clampedStart, Math.min(safeDuration, next));
          }}
        />
      </View>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  waveformBox: {
    height: 88,
    borderWidth: 1,
    paddingHorizontal: 8,
    justifyContent: 'center',
    marginBottom: 14,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 72,
    gap: 2,
  },
  bar: {
    flex: 1,
    borderRadius: 2,
  },
  controlBlock: {
    marginTop: 6,
  },
  pointHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  nudgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nudgeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
});
