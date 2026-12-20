import * as FileSystem from 'expo-file-system/legacy';
import { LrcLine } from '@/types/media';
import { generateAudioJsonWithGemini, verifyGeminiConnection } from './aiClient';
import { formatMsToLrcTimestamp, parseLrcString, parseLrcTimestampToMs } from './lrcParser';

export interface GeminiLyricsResult {
  detectedLanguage: string;
  lyrics: LrcLine[];
  rawLrc: string;
  usedModel: string;
}

// Gemini erlaubt ca. 20 MB pro Anfrage; Base64 vergroessert um ca. 33 %.
export const MAX_INLINE_AUDIO_BYTES = 14 * 1024 * 1024;

/** Wird geworfen, wenn die (komprimierte) Datei das Limit ueberschreitet. Die Oberflaeche zeigt den uebersetzten Text. */
export class AudioTooLargeError extends Error {
  sizeMb: number;
  limitMb: number;
  constructor(sizeBytes: number) {
    super('AUDIO_TOO_LARGE');
    Object.setPrototypeOf(this, AudioTooLargeError.prototype);
    this.sizeMb = Number((sizeBytes / (1024 * 1024)).toFixed(1));
    this.limitMb = MAX_INLINE_AUDIO_BYTES / (1024 * 1024);
  }
}

/** Mindestabstand zwischen zwei Zeilenstarts; kürzere Abstände gelten als unbrauchbar. */
const MIN_LINE_GAP_MS = 300;
/** Toleranz über die Songlänge hinaus, bevor eine Zeit als unplausibel gilt. */
const DURATION_TOLERANCE_MS = 1000;

/** Songlänge als mm:ss für den Prompt (leer, wenn unbekannt). */
const formatDurationForPrompt = (durationMs?: number): string => {
  if (!durationMs || durationMs <= 0) return '';
  const totalSeconds = Math.round(durationMs / 1000);
  const mm = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const ss = String(totalSeconds % 60).padStart(2, '0');
  return `${mm}:${ss}`;
};

/**
 * Prüft die Zeiten der KI auf Plausibilität. Unbrauchbare Werte werden zu null und
 * anschließend wie fehlende Zeiten geschätzt. Unbrauchbar sind Zeiten, die hinter der
 * Songlänge liegen, vor einer bereits akzeptierten Zeit liegen oder weniger als
 * MIN_LINE_GAP_MS nach der letzten akzeptierten Zeit folgen.
 */
export const sanitizeTimes = (
  times: Array<number | null>,
  durationMs?: number
): Array<number | null> => {
  let lastAccepted = -Infinity;
  return times.map((value) => {
    if (value === null) return null;
    if (durationMs && durationMs > 0 && value > durationMs + DURATION_TOLERANCE_MS) return null;
    if (lastAccepted !== -Infinity && value < lastAccepted + MIN_LINE_GAP_MS) return null;
    lastAccepted = value;
    return value;
  });
};

const LYRICS_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    language: { type: 'STRING' },
    lrc: { type: 'STRING' },
  },
  required: ['language', 'lrc'],
};

const getAudioMimeType = (uri: string): string => {
  const ext = uri.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'wav':
      return 'audio/wav';
    case 'aac':
      return 'audio/aac';
    case 'm4a':
      return 'audio/mp4';
    case 'ogg':
      return 'audio/ogg';
    case 'mp4':
    case 'mov':
      return 'video/mp4';
    default:
      return 'audio/mp3';
  }
};

export const testGeminiApiKey = async (apiKey: string): Promise<boolean> => {
  return verifyGeminiConnection(apiKey);
};

export const generateSyncedLyricsWithGemini = async (
  compressedAudioUri: string,
  apiKey: string,
  durationMs?: number
): Promise<GeminiLyricsResult> => {
  const info = await FileSystem.getInfoAsync(compressedAudioUri);
  const sizeBytes = info.exists && 'size' in info ? Number(info.size) : 0;
  if (sizeBytes > MAX_INLINE_AUDIO_BYTES) {
    throw new AudioTooLargeError(sizeBytes);
  }

  const base64Audio = await FileSystem.readAsStringAsync(compressedAudioUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const durationText = formatDurationForPrompt(durationMs);

  const system =
    'You are a precision karaoke lyric transcription and synchronization engineer. ' +
    'Listen carefully to the attached audio track, detect the primary language of the vocals, ' +
    'transcribe every sung line accurately in its original language, and assign the exact start ' +
    'time of each line in the format [mm:ss.xx] (minutes, seconds, hundredths of a second). ' +
    'The start time of a line is the moment its first sung syllable becomes audible. ' +
    'Instrumental intros, instrumental breaks and non-vocal sounds are not part of any line. ' +
    'Answer only with valid JSON matching the schema.';

  const userPrompt =
    '1. Detect the primary language of the vocals (return ISO 639-1 code like \"de\", \"en\", \"es\", \"fr\").\n' +
    '2. Transcribe every sung line accurately in its original language. Do not merge lines and do not skip repeated lines such as a chorus: every repetition gets its own line.\n' +
    '3. Assign the start time of each line in the format [mm:ss.xx] with two digits for the hundredths. Do not round to whole seconds.\n' +
    '4. The start times must rise from line to line. Never go back in time.\n' +
    (durationText
      ? `5. The track is ${durationText} long. No start time may be later than that.\n`
      : '') +
    'Put each lyric line on its own line inside the lrc string, separated by a single newline escape. Never output the two characters backslash and n as visible text.\n' +
    'Example lrc value: \"[00:12.40] First line of the song\\n[00:16.80] Second line\"';

  const { text: rawText, model: usedModel } = await generateAudioJsonWithGemini({
    apiKey,
    system,
    userPrompt,
    audioBase64: base64Audio,
    mimeType: getAudioMimeType(compressedAudioUri),
    responseSchema: LYRICS_RESPONSE_SCHEMA,
    temperature: 0.1,
  });

  const cleanedJson = rawText.replace(/```json|```/g, '').trim();
  const parsedPayload = JSON.parse(cleanedJson) as {
    language?: string;
    lrc?: string;
  };

  const detectedLanguage = (parsedPayload.language || 'en').toLowerCase().slice(0, 5);
  const rawLrc = parsedPayload.lrc || '';
  const maxStartMs = durationMs && durationMs > 0 ? durationMs : Infinity;
  const lyrics = parseLrcString(rawLrc).map((line) =>
    line.startTimeMs > maxStartMs ? { ...line, startTimeMs: maxStartMs } : line
  );

  return {
    detectedLanguage,
    lyrics,
    rawLrc,
    usedModel,
  };
};

export interface GeminiSyncResult {
  /** Fertiger LRC-Text; der Wortlaut jeder Zeile stammt unverändert aus der Vorlage. */
  lrc: string;
  /** Anzahl Zeilen, für die die KI keine brauchbare Zeit geliefert hat (Zeit wurde geschätzt). */
  estimatedCount: number;
  usedModel: string;
}

/** Abschnittsüberschriften wie "[Chorus]" oder "[Strophe 1]" sind keine gesungenen Zeilen. */
const SECTION_HEADER_REGEX = /^\[[^\]]*\]$/;

/**
 * Liefert die Textzeilen, die mit Zeitstempeln versehen werden sollen.
 * Enthält der Text bereits LRC-Zeitstempel, werden diese entfernt und nur der Text verwendet.
 */
export const extractTemplateLines = (rawLyrics: string): string[] => {
  const trimmed = rawLyrics.trim();
  if (trimmed.length === 0) return [];

  const synced = parseLrcString(trimmed);
  if (synced.length > 0) {
    return synced.map((line) => line.text);
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !SECTION_HEADER_REGEX.test(line));
};

const SYNC_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    lines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          index: { type: 'INTEGER' },
          time: { type: 'STRING' },
        },
        required: ['index', 'time'],
      },
    },
  },
  required: ['lines'],
};

/**
 * Füllt fehlende Zeiten (null) durch Schätzung auf und erzwingt eine nicht fallende Reihenfolge.
 * Rückgabe: Zeiten in Millisekunden und die Anzahl geschätzter Einträge.
 */
export const fillMissingTimes = (
  times: Array<number | null>
): { times: number[]; estimatedCount: number } => {
  const result: number[] = new Array(times.length).fill(0);
  const estimated = new Array<boolean>(times.length).fill(false);
  const validIdx = times
    .map((value, idx) => (value === null ? -1 : idx))
    .filter((idx) => idx >= 0);

  if (validIdx.length === 0) {
    // Gar keine Zeit erkannt: Zeilen im festen Abstand verteilen
    times.forEach((_, idx) => {
      result[idx] = idx * 4000;
      estimated[idx] = true;
    });
    return { times: result, estimatedCount: times.length };
  }

  for (let i = 0; i < times.length; i++) {
    const value = times[i];
    if (value !== null) {
      result[i] = value;
      continue;
    }
    estimated[i] = true;
    const prev = [...validIdx].reverse().find((idx) => idx < i);
    const next = validIdx.find((idx) => idx > i);
    if (prev !== undefined && next !== undefined) {
      const span = (times[next] as number) - (times[prev] as number);
      result[i] = (times[prev] as number) + (span * (i - prev)) / (next - prev);
    } else if (prev !== undefined) {
      result[i] = (times[prev] as number) + (i - prev) * 3000;
    } else if (next !== undefined) {
      result[i] = Math.max(0, (times[next] as number) - (next - i) * 3000);
    }
  }

  for (let i = 1; i < result.length; i++) {
    if (result[i] < result[i - 1]) {
      result[i] = result[i - 1];
    }
  }

  return {
    times: result,
    estimatedCount: estimated.filter(Boolean).length,
  };
};

/**
 * Ergänzt Zeitstempel zu vorhandenem Text. Die KI liefert nur Zeilennummer und Zeit,
 * den LRC-Text baut die App aus der Vorlage zusammen. Der Wortlaut bleibt dadurch unverändert.
 */
export const syncLyricsTimestampsWithGemini = async (
  compressedAudioUri: string,
  templateLines: string[],
  apiKey: string,
  durationMs?: number
): Promise<GeminiSyncResult> => {
  if (templateLines.length === 0) {
    throw new Error('NO_TEMPLATE_LINES');
  }

  const info = await FileSystem.getInfoAsync(compressedAudioUri);
  const sizeBytes = info.exists && 'size' in info ? Number(info.size) : 0;
  if (sizeBytes > MAX_INLINE_AUDIO_BYTES) {
    throw new AudioTooLargeError(sizeBytes);
  }

  const base64Audio = await FileSystem.readAsStringAsync(compressedAudioUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const durationText = formatDurationForPrompt(durationMs);

  const system =
    'You are a precision lyric synchronization engineer. ' +
    'You receive an audio track and the numbered lyric lines of that track. ' +
    'For every numbered line, find the moment in the audio where the first sung syllable of that line ' +
    'becomes audible and answer with that time in the format mm:ss.xx (minutes, seconds, hundredths of a second). ' +
    'Instrumental intros, instrumental breaks and non-vocal sounds are not part of any line. ' +
    'Never change, translate, add or remove lyric lines. Answer only with valid JSON matching the schema.';

  const numbered = templateLines.map((line, idx) => `${idx + 1}: ${line}`).join('\n');

  const userPrompt =
    'Below are the lyric lines of the attached audio track, numbered from 1.\n' +
    'Return a JSON object with a \"lines\" array. Each entry has \"index\" (the line number) and ' +
    '\"time\" (start time in mm:ss.xx with two digits for the hundredths, for example \"01:23.40\"). ' +
    'Do not round to whole seconds.\n' +
    'Rules:\n' +
    '- Include every line exactly once and keep the order.\n' +
    '- The times must rise from line to line. Never go back in time.\n' +
    '- Some lines occur several times, for example a chorus. Assign the occurrences in the order of the list: ' +
    'each later occurrence gets a later time than the one before.\n' +
    (durationText ? `- The track is ${durationText} long. No time may be later than that.\n` : '') +
    '- If a line is not sung in the audio, use an empty string as time for that line.\n\n' +
    numbered;

  const { text: rawText, model: usedModel } = await generateAudioJsonWithGemini({
    apiKey,
    system,
    userPrompt,
    audioBase64: base64Audio,
    mimeType: getAudioMimeType(compressedAudioUri),
    responseSchema: SYNC_RESPONSE_SCHEMA,
    temperature: 0.1,
  });

  const cleanedJson = rawText.replace(/```json|```/g, '').trim();
  const payload = JSON.parse(cleanedJson) as {
    lines?: Array<{ index?: number; time?: string }>;
  };

  const rawTimes: Array<number | null> = new Array(templateLines.length).fill(null);
  (payload.lines ?? []).forEach((entry) => {
    const idx = Number(entry.index) - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx >= templateLines.length) return;
    if (rawTimes[idx] !== null) return;
    const parsed = parseLrcTimestampToMs(String(entry.time ?? ''));
    rawTimes[idx] = parsed;
  });

  const { times, estimatedCount } = fillMissingTimes(sanitizeTimes(rawTimes, durationMs));

  const lrc = templateLines
    .map((line, idx) => `${formatMsToLrcTimestamp(times[idx])} ${line}`)
    .join('\n');

  return { lrc, estimatedCount, usedModel };
};
