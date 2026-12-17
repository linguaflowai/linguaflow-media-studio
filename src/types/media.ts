export type MediaKind = 'audio' | 'video';

export type RepeatMode = 'off' | 'one' | 'all';

export type LibraryViewMode = 'list' | 'grid';

export type MediaFilterKind = 'all' | 'audio' | 'video' | 'favorites';

export interface MediaTags {
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  year: string;
  trackNumber: string;
  genre: string;
  comment: string;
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
  tags: MediaTags;
  isFavorite: boolean;
  playCount: number;
  lastPlayedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type AudioTrackMode = 'keep' | 'mute' | 'replace';

export type ExportOutputFormat = 'auto' | 'm4a' | 'mp3' | 'mp4';

export interface TrimExportRequest {
  sourceUri: string;
  kind: MediaKind;
  startMs: number;
  endMs: number;
  outputFileName: string;
  outputFormat: ExportOutputFormat;
  audioTrackMode: AudioTrackMode;
  replacementAudioUri?: string;
  extractAudioOnly?: boolean;
}

export interface ExportResult {
  outputUri: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  durationMs: number;
  sizeBytes: number;
}

export interface CoverArtPayload {
  base64OrUri: string;
  mimeType: 'image/jpeg' | 'image/png';
  removeExisting?: boolean;
}

export interface MetadataWriteRequest {
  uri: string;
  newFileName?: string;
  tags: MediaTags;
  cover?: CoverArtPayload;
}

export type ThemePresetId = 'dark' | 'light' | 'amoled' | 'custom';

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
  success: string;
  warning: string;
  danger: string;
}

export interface AppTheme {
  id: ThemePresetId;
  name: string;
  isDark: boolean;
  borderRadius: number;
  fontScale: number;
  colors: AppThemeColors;
}

export interface TrialStatus {
  isProUnlocked: boolean;
  isDebugBuild: boolean;
  devBypassActive: boolean;
  trialStartedAtMs: number | null;
  trialExpiresAtMs: number | null;
  daysRemaining: number;
  isTrialExpired: boolean;
  editsUsed: number;
  editsLimit: number;
  exportsUsed: number;
  exportsLimit: number;
  keystoreAnchored: boolean;
}

export interface LicenseEntry {
  name: string;
  version: string;
  license: string;
  repository?: string;
  publisher?: string;
  source: 'js' | 'android';
}
