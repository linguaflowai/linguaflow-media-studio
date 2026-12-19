import Constants from 'expo-constants';

/**
 * Lyrics-Suche über LRCLIB (https://lrclib.net). Die Schnittstelle benötigt keinen API-Schlüssel.
 * Zeitlich synchronisierte Lyrics kommen im LRC-Format ("[mm:ss.xx] Zeile"), sonst als reiner Text.
 */

const LRCLIB_BASE_URL = ['https://', 'lrclib.net', '/api'].join('');

const APP_VERSION = Constants.expoConfig?.version || '1.0.0';
const USER_AGENT = `LinguaFlowMediaStudio/${APP_VERSION}`;

const REQUEST_TIMEOUT_MS = 12000;
/** Maximal erlaubte Abweichung der Titellänge (in Sekunden) für zeitsynchrone Lyrics. */
const MAX_SYNC_DURATION_DIFF_SEC = 5;

export interface LyricsSearchParams {
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
}

export interface LyricsSearchResult {
  /** Der einzufügende Text (LRC mit Zeitstempeln, falls synchronisiert verfügbar). */
  lyrics: string;
  /** true, wenn der Text Zeitstempel im LRC-Format enthält. */
  synced: boolean;
  trackName: string;
  artistName: string;
}

interface LrclibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      signal: controller.signal,
    });
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new Error(`LRCLIB HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function cleanText(value: string | null | undefined): string {
  return (value ?? '').replace(/\r\n/g, '\n').trim();
}

function hasContent(record: LrclibRecord): boolean {
  return cleanText(record.syncedLyrics).length > 0 || cleanText(record.plainLyrics).length > 0;
}

function durationDiffSec(record: LrclibRecord, durationSec: number): number {
  if (durationSec <= 0 || typeof record.duration !== 'number') {
    return Number.POSITIVE_INFINITY;
  }
  return Math.abs(record.duration - durationSec);
}

function toResult(record: LrclibRecord, allowSynced: boolean): LyricsSearchResult | null {
  const synced = cleanText(record.syncedLyrics);
  const plain = cleanText(record.plainLyrics);

  if (allowSynced && synced) {
    return {
      lyrics: synced,
      synced: true,
      trackName: record.trackName ?? '',
      artistName: record.artistName ?? '',
    };
  }
  if (plain) {
    return {
      lyrics: plain,
      synced: false,
      trackName: record.trackName ?? '',
      artistName: record.artistName ?? '',
    };
  }
  return null;
}

/**
 * Wählt aus Suchergebnissen den besten Treffer:
 * 1. synchronisierte Lyrics, deren Länge höchstens 5 Sekunden abweicht (kleinste Abweichung zuerst),
 * 2. sonst reiner Text mit der kleinsten Längenabweichung.
 * Ist die Titellänge unbekannt, gilt der erste Treffer mit synchronisierten Lyrics.
 */
function pickBest(records: LrclibRecord[], durationSec: number): LyricsSearchResult | null {
  const usable = records.filter((record) => !record.instrumental && hasContent(record));
  if (usable.length === 0) {
    return null;
  }

  const sorted = [...usable].sort(
    (a, b) => durationDiffSec(a, durationSec) - durationDiffSec(b, durationSec)
  );

  const durationKnown = durationSec > 0;
  const syncedMatch = sorted.find((record) => {
    if (!cleanText(record.syncedLyrics)) return false;
    if (!durationKnown) return true;
    return durationDiffSec(record, durationSec) <= MAX_SYNC_DURATION_DIFF_SEC;
  });
  if (syncedMatch) {
    return toResult(syncedMatch, true);
  }

  for (const record of sorted) {
    const result = toResult(record, false);
    if (result) {
      return result;
    }
  }
  return null;
}

/**
 * Sucht Lyrics bei LRCLIB. Gibt null zurück, wenn nichts Passendes gefunden wurde.
 * Wirft einen Fehler bei Netzwerkproblemen oder Serverfehlern.
 */
export async function searchLyricsOnLrclib(
  params: LyricsSearchParams
): Promise<LyricsSearchResult | null> {
  const title = params.title.trim();
  const artist = params.artist.trim();
  const album = (params.album ?? '').trim();
  const durationSec = params.durationMs && params.durationMs > 0 ? Math.round(params.durationMs / 1000) : 0;

  if (!title) {
    return null;
  }

  // 1. Genaue Abfrage (benötigt Interpret, Titel, Album und Dauer)
  if (artist && album && durationSec > 0) {
    const exactUrl =
      `${LRCLIB_BASE_URL}/get` +
      `?track_name=${encodeURIComponent(title)}` +
      `&artist_name=${encodeURIComponent(artist)}` +
      `&album_name=${encodeURIComponent(album)}` +
      `&duration=${durationSec}`;
    try {
      const exact = await fetchJson<LrclibRecord>(exactUrl);
      if (exact && !exact.instrumental && hasContent(exact)) {
        const result = toResult(exact, durationDiffSec(exact, durationSec) <= MAX_SYNC_DURATION_DIFF_SEC);
        if (result) {
          return result;
        }
      }
    } catch {
      // Die genaue Abfrage ist optional, es folgt die Suche.
    }
  }

  // 2. Suche nach Titel (und Interpret)
  const searchUrl = artist
    ? `${LRCLIB_BASE_URL}/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(artist)}`
    : `${LRCLIB_BASE_URL}/search?q=${encodeURIComponent(title)}`;

  const records = await fetchJson<LrclibRecord[]>(searchUrl);
  if (!records || !Array.isArray(records)) {
    return null;
  }
  return pickBest(records, durationSec);
}
