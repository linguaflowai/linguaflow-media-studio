export type MediaKind = 'audio' | 'video';

export type RepeatMode = 'off' | 'all' | 'one';

export type LibraryFilterKind = 'all' | 'audio' | 'video' | 'favorites';

export type LibraryViewMode = 'list' | 'grid';

export type AudioTrackMode = 'keep' | 'mute' | 'replace';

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
  addedAt: number;
  updatedAt: number;
}

export interface Playlist {
  id: string;
  name: string;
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
  id: 'dark' | 'light' | 'amoled' | 'custom';
  name: string;
  isDark: boolean;
  borderRadius: number;
  fontScale: number;
  colors: AppThemeColors;
}

export interface TrialAndPurchaseStatus {
  installTimestampMs: number;
  daysElapsed: number;
  daysRemaining: number;
  editsUsed: number;
  editsLimit: number;
  exportsUsed: number;
  exportsLimit: number;
  isTrialExpired: boolean;
  isProUnlocked: boolean;
  devBypassActive: boolean;
}

export interface LicenseEntry {
  name: string;
  version: string;
  license: string;
  repository?: string;
  publisher?: string;
  source: 'js' | 'android';
}
