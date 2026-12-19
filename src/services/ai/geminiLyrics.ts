import * as FileSystem from 'expo-file-system/legacy';
import { LrcLine } from '@/types/media';
import { generateAudioJsonWithGemini, verifyGeminiConnection } from './aiClient';
import { parseLrcString } from './lrcParser';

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
  apiKey: string
): Promise<GeminiLyricsResult> => {
  const info = await FileSystem.getInfoAsync(compressedAudioUri);
  const sizeBytes = info.exists && 'size' in info ? Number(info.size) : 0;
  if (sizeBytes > MAX_INLINE_AUDIO_BYTES) {
    throw new AudioTooLargeError(sizeBytes);
  }

  const base64Audio = await FileSystem.readAsStringAsync(compressedAudioUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const system =
    'You are a precision karaoke lyric transcription and synchronization engineer. ' +
    'Listen carefully to the attached audio track, detect the primary language of the vocals, ' +
    'transcribe every sung line accurately in its original language, and assign exact start ' +
    'timestamps in standard LRC format [mm:ss.xx]. Answer only with valid JSON matching the schema.';

  const userPrompt =
    '1. Detect the primary language of the vocals (return ISO 639-1 code like "de", "en", "es", "fr").\n' +
    '2. Transcribe every sung line accurately in its original language.\n' +
    '3. Assign exact start timestamps in standard LRC format [mm:ss.xx] where each line begins.\n' +
    'Put each lyric line on its own line inside the lrc string, separated by a single newline escape. Never output the two characters backslash and n as visible text.\n' +
    'Example lrc value: "[00:12.40] First line of the song\\n[00:16.80] Second line"';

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
  const lyrics = parseLrcString(rawLrc);

  return {
    detectedLanguage,
    lyrics,
    rawLrc,
    usedModel,
  };
};
