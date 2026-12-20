import React from 'react';
import { Platform, View, ViewProps } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import {
  ExportResult,
  MediaKind,
  MediaTags,
  MetadataWriteRequest,
  TrialStatus,
  TrimExportRequest,
} from '@/types/media';

export interface ProbedMediaInfo {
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

export interface SharedIntentFile {
  uri: string;
  fileName: string;
  mimeType: string;
}

export interface PickedDocument {
  /** content://-URI der gewählten Datei (ohne dauerhaftes Recht). */
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export type WriteBackErrorCode =
  | 'NOT_A_SOURCE'
  | 'WORKING_FILE_MISSING'
  | 'NO_WRITE_PERMISSION'
  | 'SOURCE_UNREADABLE'
  | 'WRITE_FAILED'
  | 'VERIFY_FAILED'
  | 'CANCELLED'
  | 'WRONG_FILE'
  | 'NATIVE_UNAVAILABLE';

export interface WriteBackResult {
  ok: boolean;
  bytesWritten?: number;
  errorCode?: WriteBackErrorCode;
  /** true, wenn das Original nach einem Fehler unverändert ist (oder nie angefasst wurde). */
  restored?: boolean;
  /** Pfad der Sicherung, nur gesetzt, wenn die Wiederherstellung fehlgeschlagen ist. */
  backupPath?: string | null;
}

export interface WriteAccessResult {
  /** granted = Nutzer hat erlaubt, denied = abgelehnt, unsupported = Dialog nicht möglich. */
  status: 'granted' | 'denied' | 'unsupported';
  /** Medien-URI, auf die sich die Erlaubnis bezieht (nur bei granted). */
  uri: string;
  /** Name der Datei laut System, leer wenn nicht lesbar (nur bei granted). */
  fileName: string;
  /** Größe in Bytes, -1 wenn nicht lesbar (nur bei granted). */
  sizeBytes: number;
}

export interface MetadataWriteResult {
  uri: string;
  fileName: string;
  coverUri?: string | null;
  tags: MediaTags;
}

export interface CompressedAudioResult {
  /** file://-URI der komprimierten Kopie (Mono, 16 kHz, AAC als ADTS-Datei). */
  outputUri: string;
  mimeType: string;
  sizeBytes: number;
  /** Dauer des Originals in Millisekunden. */
  durationMs: number;
}

interface NativeMediaEngineSpec {
  compressAudioForAi(uri: string): Promise<CompressedAudioResult>;
  probeMedia(uri: string): Promise<ProbedMediaInfo>;
  extractWaveformPeaks(uri: string, sampleCount: number): Promise<number[]>;
  trimAndExportMedia(request: TrimExportRequest): Promise<ExportResult>;
  writeMediaMetadata(request: MetadataWriteRequest): Promise<MetadataWriteResult>;
  consumePendingSharedFiles(): Promise<SharedIntentFile[]>;
  pickDocuments(multiple: boolean): Promise<PickedDocument[]>;
  requestWriteAccess(sourceUri: string): Promise<WriteAccessResult>;
  pickSourceForWrite(initialUri: string): Promise<PickedDocument[]>;
  writeBackToSource(sourceUri: string, workingUri: string): Promise<WriteBackResult>;
  getTrialSecurityStatus(): Promise<TrialStatus>;
  recordTrialUsage(kind: 'edit' | 'export'): Promise<TrialStatus>;
  setDeveloperBypass(enabled: boolean): Promise<TrialStatus>;
  notifyProUnlocked(unlocked: boolean): Promise<TrialStatus>;
  enterPictureInPicture(): Promise<boolean>;
}

const NativeModule =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<NativeMediaEngineSpec>('NativeMediaEngine')
    : null;

const FALLBACK_TRIAL_STATUS: TrialStatus = {
  isProUnlocked: false,
  isDebugBuild: __DEV__,
  devBypassActive: __DEV__,
  trialStartedAtMs: Date.now(),
  trialExpiresAtMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
  daysRemaining: 7,
  isTrialExpired: false,
  editsUsed: 0,
  editsLimit: 10,
  exportsUsed: 0,
  exportsLimit: 10,
  keystoreAnchored: false,
};

export function isNativeMediaEngineAvailable(): boolean {
  return NativeModule !== null;
}

export async function probeMedia(uri: string): Promise<ProbedMediaInfo> {
  if (!NativeModule) {
    const cleanName = decodeURIComponent(uri.split('/').pop() || 'media');
    const isVideo = /\.(mp4|mkv|webm|mov|avi|3gp)$/i.test(cleanName);
    return {
      uri,
      fileName: cleanName,
      mimeType: isVideo ? 'video/mp4' : 'audio/mpeg',
      kind: isVideo ? 'video' : 'audio',
      durationMs: 0,
      sizeBytes: 0,
      coverUri: null,
      tags: {
        title: cleanName.replace(/\.[^.]+$/, ''),
        artist: '',
        album: '',
        albumArtist: '',
        year: '',
        trackNumber: '',
        genre: '',
        comment: '',
        lyrics: '',
      },
    };
  }
  return NativeModule.probeMedia(uri);
}

export const probeMediaFile = probeMedia;
export async function extractWaveformPeaks(
  uri: string,
  sampleCount = 80
): Promise<number[]> {
  if (!NativeModule) {
    return Array.from({ length: sampleCount }, (_, i) =>
      Number((0.25 + 0.65 * Math.abs(Math.sin(i * 0.35))).toFixed(3))
    );
  }
  return NativeModule.extractWaveformPeaks(uri, sampleCount);
}

export async function trimAndExportMedia(
  request: TrimExportRequest
): Promise<ExportResult> {
  if (!NativeModule) {
    throw new Error('NativeMediaEngine is only available on Android builds.');
  }
  return NativeModule.trimAndExportMedia(request);
}

export async function writeMediaMetadata(
  request: MetadataWriteRequest
): Promise<MetadataWriteResult> {
  if (!NativeModule) {
    throw new Error('NativeMediaEngine is only available on Android builds.');
  }
  return NativeModule.writeMediaMetadata(request);
}

export async function compressAudioForAi(uri: string): Promise<CompressedAudioResult> {
  if (!NativeModule) {
    throw new Error('NativeMediaEngine is only available on Android builds.');
  }
  return NativeModule.compressAudioForAi(uri);
}

export async function writeBackToSource(
  sourceUri: string,
  workingUri: string
): Promise<WriteBackResult> {
  if (!NativeModule) {
    return { ok: false, errorCode: 'NATIVE_UNAVAILABLE', restored: true };
  }
  return NativeModule.writeBackToSource(sourceUri, workingUri);
}

export async function requestWriteAccess(sourceUri: string): Promise<WriteAccessResult> {
  if (!NativeModule) {
    return { status: 'unsupported', uri: '', fileName: '', sizeBytes: -1 };
  }
  return NativeModule.requestWriteAccess(sourceUri);
}

export async function pickSourceForWrite(initialUri: string): Promise<PickedDocument[]> {
  if (!NativeModule) {
    return [];
  }
  return NativeModule.pickSourceForWrite(initialUri);
}

export async function pickDocuments(multiple = true): Promise<PickedDocument[]> {
  if (!NativeModule) {
    return [];
  }
  return NativeModule.pickDocuments(multiple);
}

export async function consumePendingSharedFiles(): Promise<SharedIntentFile[]> {
  if (!NativeModule) {
    return [];
  }
  return NativeModule.consumePendingSharedFiles();
}

export async function getTrialSecurityStatus(): Promise<TrialStatus> {
  if (!NativeModule) {
    return FALLBACK_TRIAL_STATUS;
  }
  return NativeModule.getTrialSecurityStatus();
}

export async function recordTrialUsage(
  kind: 'edit' | 'export'
): Promise<TrialStatus> {
  if (!NativeModule) {
    return FALLBACK_TRIAL_STATUS;
  }
  return NativeModule.recordTrialUsage(kind);
}

export async function setDeveloperBypass(enabled: boolean): Promise<TrialStatus> {
  if (!NativeModule) {
    return {
      ...FALLBACK_TRIAL_STATUS,
      devBypassActive: enabled,
    };
  }
  return NativeModule.setDeveloperBypass(enabled);
}

export async function notifyProUnlocked(unlocked: boolean): Promise<TrialStatus> {
  if (!NativeModule) {
    return {
      ...FALLBACK_TRIAL_STATUS,
      isProUnlocked: unlocked,
    };
  }
  return NativeModule.notifyProUnlocked(unlocked);
}

export async function enterPictureInPicture(): Promise<boolean> {
  if (!NativeModule) {
    return false;
  }
  return NativeModule.enterPictureInPicture();
}

export interface NativeVideoViewProps extends ViewProps {
  resizeMode?: 'contain' | 'cover' | 'stretch';
}

export const NativeVideoView: React.FC<NativeVideoViewProps> = ({
  style,
  ...rest
}) => {
  return React.createElement(View, { style, ...rest });
};
