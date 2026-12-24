export type MediaKind = 'audio' | 'video';

export type RepeatMode = 'off' | 'all' | 'one';

export type LibraryFilterKind = 'all' | 'audio' | 'video' | 'favorites' | 'playlists';
export type MediaFilterKind = LibraryFilterKind;

/** list = Liste, tiles = Kacheln (2 Spalten), grid = Raster (3 Spalten, nur Cover und Titel) */
export type LibraryViewMode = 'list' | 'tiles' | 'grid';

export type AudioTrackMode = 'keep' | 'mute' | 'replace';

export type ThemePresetId = 'dark' | 'light' | 'amoled' | 'custom';

export interface MediaTags {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  year: string;
  trackNumber: string;
  genre: string;
  comment: string;
  /** Liedtext, optional im LRC-Format mit Zeitstempeln. Fehlt das Feld, bleibt der vorhandene Text unverändert. */
  lyrics?: string;
}

export interface MediaItem {
  id: string;
  uri: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  durationMs: number;
  sizeBytes: number;
  width?: number;
  height?: number;
  bitrate?: number;
  sampleRate?: number;
  coverUri?: string | null;
  /** content://-URI der Originaldatei, falls über den Dokument-Picker hinzugefügt. */
  sourceUri?: string | null;
  /** Dateiname der Originaldatei beim Import (zur Kontrolle beim Zurückschreiben). */
  sourceName?: string | null;
  /** Größe der Originaldatei in Bytes (zur Kontrolle beim Zurückschreiben). */
  sourceSize?: number | null;
  tags: MediaTags;
  isFavorite: boolean;
  playCount?: number;
  lastPlayedAt?: number | null;
  createdAt?: number;
  addedAt?: number;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  itemIds: string[];
}

export interface CoverArtPayload {
  base64OrUri: string;
  mimeType: string;
  removeExisting?: boolean;
}

export interface WriteMetadataRequest {
  uri: string;
  newFileName?: string;
  tags: MediaTags;
  cover?: CoverArtPayload;
}
export type MetadataWriteRequest = WriteMetadataRequest;

export interface WriteMetadataResult {
  uri: string;
  fileName: string;
  tags: MediaTags;
  coverUri?: string | null;
}

export interface TrimExportRequest {
  sourceUri: string;
  kind: MediaKind;
  startMs: number;
  endMs: number;
  outputFileName: string;
  outputFormat?: 'auto' | 'm4a' | 'mp4';
  audioTrackMode: AudioTrackMode;
  replacementAudioUri?: string;
  extractAudioOnly?: boolean;
}

export interface TrimExportResult {
  outputUri: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  durationMs: number;
  sizeBytes: number;
}
export type ExportResult = TrimExportResult;

export interface NativeProbeResult {
  uri: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  durationMs: number;
  sizeBytes: number;
  width?: number;
  height?: number;
  bitrate?: number;
  sampleRate?: number;
  coverUri?: string | null;
  tags: MediaTags;
}

export interface AppThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryContrast: string;
  accent: string;
  border: string;
  danger: string;
  success: string;
  warning: string;
}

export interface AppTheme {
  id: ThemePresetId;
  name: string;
  isDark: boolean;
  borderRadius: number;
  fontScale: number;
  colors: AppThemeColors;
}

export interface TrialAndPurchaseStatus {
  installTimestampMs?: number;
  trialStartedAtMs?: number;
  trialExpiresAtMs?: number;
  daysElapsed?: number;
  daysRemaining: number;
  editsUsed: number;
  editsLimit: number;
  editsRemaining?: number;
  exportsUsed: number;
  exportsLimit: number;
  exportsRemaining?: number;
  isTrialExpired: boolean;
  isProUnlocked: boolean;
  devBypassActive: boolean;
  devUnlockAllowed?: boolean;
  isDebugBuild?: boolean;
  hasFullAccess?: boolean;
  keystoreAnchored?: boolean;
  [key: string]: unknown;
}
export type TrialStatus = TrialAndPurchaseStatus;

export interface LicenseEntry {
  name: string;
  version: string;
  license: string;
  repository?: string;
  publisher?: string;
  source: 'js' | 'android';
}

/** Eine Zeile eines zeitsynchronisierten Liedtexts (LRC). */
export interface LrcLine {
  id: string;
  /** Startzeit in Millisekunden */
  startTimeMs: number;
  /** Optionale Endzeit in Millisekunden */
  endTimeMs?: number;
  /** Liedtext dieser Zeile */
  text: string;
}
