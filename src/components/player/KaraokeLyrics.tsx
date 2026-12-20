import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { parseLrcString } from '@/services/ai/lrcParser';
import { LrcLine } from '@/types/media';

interface KaraokeLyricsProps {
  /** Lyrics-Text aus dem Tag-Feld "lyrics" (LRC mit Zeitstempeln oder reiner Text). */
  lyrics: string;
  /** Aktuelle Wiedergabeposition in Millisekunden (beim Scrubben die Scrub-Position). */
  positionMs: number;
  /** Springt zur angegebenen Position (wird beim Antippen der vorherigen/nächsten Zeile genutzt). */
  onSeek: (ms: number) => void;
  /** Wird aufgerufen, wenn keine Lyrics vorhanden sind und der Nutzer den Hinweis antippt. */
  onRequestAddLyrics: () => void;
  /** Zeitliche Verschiebung der Lyrics in Millisekunden (positiv = Zeilen erscheinen früher). */
  offsetMs: number;
  /** Wird mit dem neuen absoluten Verschiebungswert aufgerufen. */
  onOffsetChange: (offsetMs: number) => void;
}

export const LYRICS_OFFSET_STEP_MS = 250;
export const LYRICS_OFFSET_MAX_MS = 10_000;

/**
 * Liefert den Index der letzten Zeile, deren Startzeit kleiner oder gleich der Position ist.
 * -1, wenn die Position vor der ersten Zeile liegt. Binäre Suche, da die Zeilen sortiert sind.
 */
export const findActiveLineIndex = (lines: LrcLine[], positionMs: number): number => {
  let low = 0;
  let high = lines.length - 1;
  let result = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lines[mid].startTimeMs <= positionMs) {
      result = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return result;
};

/**
 * Schätzt, wie viele Wörter einer Zeile bereits gesungen sind. Die Lyrics enthalten nur
 * Zeitstempel pro Zeile, daher wird die Singzeit der Zeile nach Wortlänge auf die Wörter
 * verteilt. Das ist eine Näherung und trifft nicht jedes Wort exakt.
 * Texte ohne Leerzeichen (z. B. Chinesisch, Japanisch) werden zeichenweise behandelt.
 */
export const splitLineIntoTokens = (text: string): { tokens: string[]; separator: string } => {
  const words = text.split(/\s+/).filter((w) => w.length > 0);
  if (words.length > 1) return { tokens: words, separator: ' ' };
  return { tokens: Array.from(text.trim()), separator: '' };
};

export const countSungTokens = (line: LrcLine, tokens: string[], positionMs: number): number => {
  if (tokens.length === 0) return 0;
  const elapsed = positionMs - line.startTimeMs;
  if (elapsed < 0) return 0;

  const lineDurationMs = Math.max(1, (line.endTimeMs ?? line.startTimeMs + 5000) - line.startTimeMs);
  const weights = tokens.map((tok) => Array.from(tok).length + 1);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const totalChars = tokens.reduce((sum, tok) => sum + Array.from(tok).length, 0);
  const singingMs = Math.min(lineDurationMs * 0.9, Math.max(1000, totalChars * 110));
  const progress = Math.min(1, elapsed / singingMs) * totalWeight;

  let before = 0;
  let sung = 0;
  for (let i = 0; i < tokens.length; i++) {
    if (before <= progress) sung = i + 1;
    before += weights[i];
  }
  return sung;
};

export const KaraokeLyrics: React.FC<KaraokeLyricsProps> = ({
  lyrics,
  positionMs,
  onSeek,
  onRequestAddLyrics,
  offsetMs,
  onOffsetChange,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();

  const trimmedLyrics = lyrics.trim();
  const lines = useMemo(
    () => (trimmedLyrics.length > 0 ? parseLrcString(trimmedLyrics) : []),
    [trimmedLyrics]
  );
  const isSynced = lines.length > 0;
  const activeIndex = isSynced ? findActiveLineIndex(lines, positionMs + offsetMs) : -1;

  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!isSynced) return;
    fade.setValue(0.35);
    Animated.timing(fade, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [activeIndex, isSynced, fade]);

  // Fall 1: Keine Lyrics vorhanden
  if (trimmedLyrics.length === 0) {
    return (
      <View style={styles.container}>
        <TouchableOpacity onPress={onRequestAddLyrics} style={styles.centerBox}>
          <Text
            style={[
              styles.hintText,
              { color: theme.colors.textMuted, fontSize: scaledFont(14) },
            ]}
          >
            {t('player.lyricsNone')}
          </Text>
          <Text
            style={[
              styles.hintAction,
              { color: theme.colors.primary, fontSize: scaledFont(13) },
            ]}
          >
            {t('player.lyricsAdd')}
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Fall 2: Lyrics ohne Zeitstempel -> scrollbarer Volltext
  if (!isSynced) {
    return (
      <View style={styles.container}>
        <Text
          style={[
            styles.plainHint,
            { color: theme.colors.textMuted, fontSize: scaledFont(11) },
          ]}
        >
          {t('player.lyricsUnsyncedHint')}
        </Text>
        <ScrollView
          style={styles.plainScroll}
          contentContainerStyle={styles.plainContent}
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={{
              color: theme.colors.text,
              fontSize: scaledFont(16),
              lineHeight: scaledFont(26),
              textAlign: 'center',
            }}
          >
            {trimmedLyrics}
          </Text>
        </ScrollView>
      </View>
    );
  }

  // Fall 3: Synchronisierte Lyrics -> aktuelle und nächste Zeile
  const changeOffset = (deltaMs: number) => {
    const next = Math.max(
      -LYRICS_OFFSET_MAX_MS,
      Math.min(LYRICS_OFFSET_MAX_MS, offsetMs + deltaMs)
    );
    onOffsetChange(next);
  };
  // Anzeige wie in der Karaoke-App: "+" = Lyrics später, "-" = Lyrics früher.
  const shiftSeconds = -offsetMs / 1000;
  const shiftLabel =
    shiftSeconds === 0
      ? '0.00 s'
      : `${shiftSeconds > 0 ? '+' : '-'}${Math.abs(shiftSeconds).toFixed(2)} s`;

  const currentLine = activeIndex >= 0 ? lines[activeIndex] : null;
  const nextLine = activeIndex + 1 < lines.length ? lines[activeIndex + 1] : null;
  const { tokens: currentTokens, separator: tokenSeparator } = splitLineIntoTokens(
    currentLine?.text ?? ''
  );
  const sungCount = currentLine
    ? countSungTokens(currentLine, currentTokens, positionMs + offsetMs)
    : 0;

  return (
    <View style={styles.container}>
      <View style={styles.lineBlock}>
        <Animated.View style={[styles.lineSlotCurrent, { opacity: fade }]}>
          {currentLine ? (
            <Text
              numberOfLines={3}
              style={[styles.currentLine, { fontSize: scaledFont(22) }]}
            >
              {currentTokens.map((token, i) => (
                <Text
                  key={`${activeIndex}_${i}`}
                  style={{ color: i < sungCount ? theme.colors.primary : theme.colors.text }}
                >
                  {token}
                  {i < currentTokens.length - 1 ? tokenSeparator : ''}
                </Text>
              ))}
            </Text>
          ) : null}
        </Animated.View>

        {nextLine ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onSeek(Math.max(0, nextLine.startTimeMs - offsetMs))}
            style={styles.lineSlot}
          >
            <Text
              numberOfLines={2}
              style={[
                styles.sideLine,
                { color: theme.colors.textMuted, fontSize: scaledFont(15) },
              ]}
            >
              {nextLine.text}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.lineSlot} />
        )}
      </View>

      <View
        style={[
          styles.offsetPill,
          { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
        ]}
      >
        <TouchableOpacity
          onPress={() => changeOffset(LYRICS_OFFSET_STEP_MS)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.offsetPillButton}
        >
          <Ionicons name="remove" size={20} color={theme.colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onOffsetChange(0)}
          disabled={offsetMs === 0}
          style={styles.offsetPillValue}
        >
          <Text
            style={{
              color: offsetMs === 0 ? theme.colors.textMuted : theme.colors.primary,
              fontSize: scaledFont(13),
              fontWeight: '700',
            }}
          >
            {shiftLabel}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => changeOffset(-LYRICS_OFFSET_STEP_MS)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={styles.offsetPillButton}
        >
          <Ionicons name="add" size={20} color={theme.colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 140,
    justifyContent: 'center',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 6,
  },
  hintText: {
    textAlign: 'center',
  },
  hintAction: {
    fontWeight: '700',
    textAlign: 'center',
  },
  plainHint: {
    textAlign: 'center',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  plainScroll: {
    flex: 1,
  },
  plainContent: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  lineBlock: {
    flex: 1,
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 36,
  },
  lineSlot: {
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.65,
  },
  lineSlotCurrent: {
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideLine: {
    textAlign: 'center',
  },
  currentLine: {
    textAlign: 'center',
    fontWeight: '800',
  },
  offsetPill: {
    position: 'absolute',
    top: 0,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 4,
  },
  offsetPillButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  offsetPillValue: {
    minWidth: 68,
    alignItems: 'center',
    paddingVertical: 6,
  },
});
