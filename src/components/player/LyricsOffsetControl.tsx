import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';

export const LYRICS_OFFSET_STEP_MS = 250;
export const LYRICS_OFFSET_MAX_MS = 10_000;

interface LyricsOffsetControlProps {
  /** Verschiebung in Millisekunden (positiv = Lyrics erscheinen früher). */
  offsetMs: number;
  /** Wird mit dem neuen absoluten Verschiebungswert aufgerufen. */
  onOffsetChange: (offsetMs: number) => void;
}

/**
 * Feld mit "-", Wert und "+" in 0,25-s-Schritten.
 * "+" = Lyrics früher (schneller), "-" = Lyrics später (langsamer).
 * Ein Tipp auf den Wert setzt die Verschiebung zurück.
 */
export const LyricsOffsetControl: React.FC<LyricsOffsetControlProps> = ({
  offsetMs,
  onOffsetChange,
}) => {
  const { theme, scaledFont } = useTheme();

  const change = (deltaMs: number) => {
    const next = Math.max(
      -LYRICS_OFFSET_MAX_MS,
      Math.min(LYRICS_OFFSET_MAX_MS, offsetMs + deltaMs)
    );
    onOffsetChange(next);
  };

  const seconds = offsetMs / 1000;
  const label =
    seconds === 0 ? '0.00 s' : `${seconds > 0 ? '+' : '-'}${Math.abs(seconds).toFixed(2)} s`;

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.border,
          borderRadius: theme.borderRadius,
        },
      ]}
    >
      <TouchableOpacity
        onPress={() => change(-LYRICS_OFFSET_STEP_MS)}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={styles.button}
      >
        <Ionicons name="remove" size={18} color={theme.colors.text} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => onOffsetChange(0)}
        disabled={offsetMs === 0}
        style={styles.value}
      >
        <Text
          style={{
            color: offsetMs === 0 ? theme.colors.textMuted : theme.colors.primary,
            fontSize: scaledFont(12),
            fontWeight: '700',
          }}
        >
          {label}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => change(LYRICS_OFFSET_STEP_MS)}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
        style={styles.button}
      >
        <Ionicons name="add" size={18} color={theme.colors.text} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 2,
  },
  button: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  value: {
    minWidth: 64,
    alignItems: 'center',
    paddingVertical: 8,
  },
});
