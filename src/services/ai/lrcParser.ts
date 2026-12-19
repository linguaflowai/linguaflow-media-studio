import { LrcLine } from '@/types/media';

const LRC_LINE_REGEX = /^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$/;

export const formatMsToLrcTimestamp = (ms: number): string => {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const hundredths = Math.floor((safeMs % 1000) / 10);

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const xx = String(hundredths).padStart(2, '0');
  return `[${mm}:${ss}.${xx}]`;
};

export const parseLrcTimestampToMs = (timestampTag: string): number | null => {
  const match = timestampTag.trim().match(/^\[?(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]?$/);
  if (!match) return null;
  const minutes = parseInt(match[1], 10);
  const seconds = parseInt(match[2], 10);
  const fracRaw = match[3] ?? '0';
  const milliseconds =
    fracRaw.length === 3
      ? parseInt(fracRaw, 10)
      : fracRaw.length === 2
        ? parseInt(fracRaw, 10) * 10
        : parseInt(fracRaw, 10) * 100;

  return minutes * 60_000 + seconds * 1000 + milliseconds;
};

/**
 * Macht LRC-Text robust: wandelt woertlich ausgegebene "\\n" in echte Zeilenumbrueche
 * um und trennt mehrere Zeitstempel, die in einer Zeile gelandet sind.
 */
export const normalizeRawLrc = (rawLrc: string): string =>
  rawLrc
    .replace(/\\r\\n|\\n|\\r/g, '\n')
    .replace(/\s*(\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])/g, '\n$1');

/** Repariert bereits gespeicherte Zeilen, falls mehrere Zeitstempel in einem Text stecken. */
export const repairLrcLines = (lines: LrcLine[]): LrcLine[] => {
  const needsRepair = lines.some(
    (l) => /\\n/.test(l.text) || /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(l.text)
  );
  if (!needsRepair) return lines;
  const raw = lines
    .map((l) => `${formatMsToLrcTimestamp(l.startTimeMs)} ${l.text}`)
    .join('\n');
  return parseLrcString(raw);
};

export const parseLrcString = (rawLrc: string): LrcLine[] => {
  const lines = normalizeRawLrc(rawLrc).split(/\r?\n/);
  const parsed: LrcLine[] = [];

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    const match = trimmed.match(LRC_LINE_REGEX);
    if (!match) return;

    const minutes = parseInt(match[1], 10);
    const seconds = parseInt(match[2], 10);
    const fracRaw = match[3] ?? '0';
    const msPart =
      fracRaw.length === 3
        ? parseInt(fracRaw, 10)
        : fracRaw.length === 2
          ? parseInt(fracRaw, 10) * 10
          : parseInt(fracRaw, 10) * 100;

    const startTimeMs = minutes * 60_000 + seconds * 1000 + msPart;
    const text = match[4].trim();

    if (text.length > 0) {
      parsed.push({
        id: `lrc_${idx}_${startTimeMs}`,
        startTimeMs,
        text,
      });
    }
  });

  parsed.sort((a, b) => a.startTimeMs - b.startTimeMs);

  for (let i = 0; i < parsed.length; i++) {
    parsed[i].endTimeMs =
      i < parsed.length - 1 ? parsed[i + 1].startTimeMs : parsed[i].startTimeMs + 5000;
  }

  return parsed;
};

export const serializeToLrc = (lines: LrcLine[]): string => {
  const sorted = [...lines].sort((a, b) => a.startTimeMs - b.startTimeMs);
  return sorted
    .map((line) => `${formatMsToLrcTimestamp(line.startTimeMs)} ${line.text}`)
    .join('\n');
};

const formatMsToSrtTime = (ms: number): string => {
  const safeMs = Math.max(0, Math.floor(ms));
  const hours = Math.floor(safeMs / 3_600_000);
  const minutes = Math.floor((safeMs % 3_600_000) / 60_000);
  const seconds = Math.floor((safeMs % 60_000) / 1000);
  const millis = safeMs % 1000;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
};

export const serializeToSrt = (lines: LrcLine[], totalDurationMs: number): string => {
  const sorted = [...lines].sort((a, b) => a.startTimeMs - b.startTimeMs);
  return sorted
    .map((line, index) => {
      const nextStart =
        index < sorted.length - 1
          ? sorted[index + 1].startTimeMs
          : Math.min(totalDurationMs, line.startTimeMs + 5000);
      const endMs = Math.max(line.startTimeMs + 500, nextStart);
      return `${index + 1}\n${formatMsToSrtTime(line.startTimeMs)} --> ${formatMsToSrtTime(endMs)}\n${line.text}\n`;
    })
    .join('\n');
};
