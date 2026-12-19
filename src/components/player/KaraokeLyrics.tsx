import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/context/ThemeContext';
import { parseLrcString } from '@/services/ai/lrcParser';
import { LrcLine } from '@/types/media';
import { formatDuration } from '@/utils/formatters';

interface KaraokeLyricsProps {
  /** Lyrics-Text aus dem Tag-Feld "lyrics" (LRC mit Zeitstempeln oder reiner Text). */
  lyrics: string;
  /** Aktuelle Wiedergabeposition in Millisekunden (beim Scrubben die Scrub-Position). */
  positionMs: number;
  /** Springt zur angegebenen Position (wird beim Antippen der vorherigen/nächsten Zeile genutzt). */
  onSeek: (ms: number) => void;
  /** Wird aufgerufen, wenn keine Lyrics vorhanden sind und der Nutzer den Hinweis antippt. */
  onRequestAddLyrics: () => void;
}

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

export const KaraokeLyrics: React.FC<KaraokeLyricsProps> = ({
  lyrics,
  positionMs,
  onSeek,
  onRequestAddLyrics,
}) => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();

  const trimmedLyrics = lyrics.trim();
  const lines = useMemo(
    () => (trimmedLyrics.length > 0 ? parseLrcString(trimmedLyrics) : []),
    [trimmedLyrics]
  );
  const isSynced = lines.length > 0;
  const activeIndex = isSynced ? findActiveLineIndex(lines, positionMs) : -1;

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

  // Fall 3: Synchronisierte Lyrics -> vorherige, aktuelle, nächste Zeile
  const previousLine = activeIndex > 0 ? lines[activeIndex - 1] : null;
  const currentLine = activeIndex >= 0 ? lines[activeIndex] : null;
  const nextLine = activeIndex + 1 < lines.length ? lines[activeIndex + 1] : null;

  return (
    <View style={styles.container}>
      <View style={styles.lineBlock}>
        {previousLine ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onSeek(previousLine.startTimeMs)}
            style={styles.lineSlot}
          >
            <Text
              style={[
                styles.timestamp,
                { color: theme.colors.textMuted, fontSize: scaledFont(11) },
              ]}
            >
              {formatDuration(previousLine.startTimeMs)}
            </Text>
            <Text
              numberOfLines={2}
              style={[
                styles.sideLine,
                { color: theme.colors.textMuted, fontSize: scaledFont(15) },
              ]}
            >
              {previousLine.text}
            </Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.lineSlot} />
        )}

        <Animated.View style={[styles.lineSlotCurrent, { opacity: fade }]}>
          {currentLine ? (
            <>
              <Text
                style={[
                  styles.timestamp,
                  { color: theme.colors.primary, fontSize: scaledFont(12) },
                ]}
              >
                {formatDuration(currentLine.startTimeMs)}
              </Text>
              <Text
                numberOfLines={3}
                style={[
                  styles.currentLine,
                  { color: theme.colors.primary, fontSize: scaledFont(22) },
                ]}
              >
                {currentLine.text}
              </Text>
            </>
          ) : null}
        </Animated.View>

        {nextLine ? (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => onSeek(nextLine.startTimeMs)}
            style={styles.lineSlot}
          >
            <Text
              style={[
                styles.timestamp,
                { color: theme.colors.textMuted, fontSize: scaledFont(11) },
              ]}
            >
              {formatDuration(nextLine.startTimeMs)}
            </Text>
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
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 120,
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
    justifyContent: 'space-evenly',
    paddingHorizontal: 8,
  },
  lineSlot: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.65,
  },
  lineSlotCurrent: {
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timestamp: {
    fontVariant: ['tabular-nums'],
    marginBottom: 2,
  },
  sideLine: {
    textAlign: 'center',
  },
  currentLine: {
    textAlign: 'center',
    fontWeight: '800',
  },
});
