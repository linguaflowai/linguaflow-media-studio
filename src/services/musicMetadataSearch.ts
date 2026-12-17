import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system';
import { CoverArtPayload, MediaTags } from '@/types/media';

export interface OnlineMetadataCandidate {
  id: string;
  releaseId?: string;
  source: 'musicbrainz' | 'itunes';
  tags: MediaTags;
  coverPreviewUrl: string | null;
  score: number;
}

const MB_API_URL = ['https://', 'musicbrainz.org', '/ws/2/recording'].join('');
const CAA_BASE = ['https://', 'coverartarchive.org'].join('');
const ITUNES_API_URL = ['https://', 'itunes.', 'apple.com', '/search'].join('');

const APP_VERSION = Constants.expoConfig?.version || '1.0.0';
const SUPPORT_EMAIL =
  (Constants.expoConfig?.extra?.supportEmail as string | undefined) ||
  'support@linguaflow.app';

const USER_AGENT = `LinguaFlowMediaStudio/${APP_VERSION} (${SUPPORT_EMAIL})`;

let lastMbRequestAt = 0;

async function waitForMusicBrainzRateLimit(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastMbRequestAt;
  if (elapsed < 1050) {
    await new Promise((resolve) => setTimeout(resolve, 1050 - elapsed));
  }
  lastMbRequestAt = Date.now();
}

function escapeLuceneTerm(raw: string): string {
  return raw.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1').trim();
}

function buildMusicBrainzQuery(params: {
  title?: string;
  artist?: string;
  album?: string;
}): string {
  const clauses: string[] = [];
  if (params.title?.trim()) {
    clauses.push(`recording:"${escapeLuceneTerm(params.title)}"`);
  }
  if (params.artist?.trim()) {
    clauses.push(`artist:"${escapeLuceneTerm(params.artist)}"`);
  }
  if (params.album?.trim()) {
    clauses.push(`release:"${escapeLuceneTerm(params.album)}"`);
  }
  return clauses.join(' AND ');
}

async function resolveCoverArtArchiveUrl(releaseId: string): Promise<string | null> {
  try {
    const res = await fetch(`${CAA_BASE}/release/${encodeURIComponent(releaseId)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });
    if (!res.ok) {
      return null;
    }
    const json = (await res.json()) as {
      images?: Array<{
        front?: boolean;
        image?: string;
        thumbnails?: { '500'?: string; large?: string; small?: string };
      }>;
    };
    const images = json.images || [];
    const front = images.find((img) => img.front) || images[0];
    if (!front) return null;
    return (
      front.thumbnails?.['500'] ||
      front.thumbnails?.large ||
      front.image ||
      null
    );
  } catch {
    return null;
  }
}

async function searchItunesFallback(
  term: string,
  limit = 6
): Promise<OnlineMetadataCandidate[]> {
  try {
    const url = `${ITUNES_BASE}?term=${encodeURIComponent(term)}&entity=song&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        collectionName?: string;
        collectionArtistName?: string;
        releaseDate?: string;
        trackNumber?: number;
        primaryGenreName?: string;
        artworkUrl100?: string;
      }>;
    };

    return (json.results || []).map((item, idx) => {
      const highResCover = item.artworkUrl100
        ? item.artworkUrl100.replace(/100x100bb\.(jpg|png)$/i, '600x600bb.$1')
        : null;
      const year = item.releaseDate ? item.releaseDate.slice(0, 4) : '';
      return {
        id: `itunes_${item.trackId ?? idx}`,
        source: 'itunes',
        score: Math.max(50, 90 - idx * 5),
        coverPreviewUrl: highResCover,
        tags: {
          title: item.trackName || '',
          artist: item.artistName || '',
          album: item.collectionName || '',
          albumArtist: item.collectionArtistName || item.artistName || '',
          year,
          trackNumber: item.trackNumber ? String(item.trackNumber) : '',
          genre: item.primaryGenreName || '',
          comment: '',
        },
      };
    });
  } catch {
    return [];
  }
}
const MB_API_URL = ['https://', 'musicbrainz.org', '/ws/2/recording'].join('');
const ITUNES_API_URL = ['https://', 'itunes.', 'apple.com', '/search'].join('');

interface MbRecordingResponse {
  recordings?: Array<{
    id: string;
    score?: number;
    title?: string;
    'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>;
    releases?: Array<{
      id: string;
      title?: string;
      date?: string;
      'artist-credit'?: Array<{ name?: string }>;
      media?: Array<{
        'track-offset'?: number;
        track?: Array<{ number?: string; position?: number }>;
      }>;
    }>;
    tags?: Array<{ name?: string; count?: number }>;
  }>;
}

export async function searchOnlineMetadata(params: {
  title?: string;
  artist?: string;
  album?: string;
}): Promise<OnlineMetadataCandidate[]> {
  const query = buildMusicBrainzQuery(params);
  if (!query) {
    return [];
  }

  const results: OnlineMetadataCandidate[] = [];

  try {
    await waitForMusicBrainzRateLimit();
    const url = `${MB_API_URL}?query=${encodeURIComponent(query)}&fmt=json&limit=6`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
    });

    if (res.ok) {
      const data = (await res.json()) as MbRecordingResponse;
      const recordings = data.recordings || [];

      for (const rec of recordings) {
        const artistName =
          (rec['artist-credit'] || [])
            .map((ac) => ac.name || ac.artist?.name || '')
            .filter(Boolean)
            .join(', ') || params.artist || '';

        const primaryRelease = rec.releases?.[0];
        const albumTitle = primaryRelease?.title || params.album || '';
        const albumArtist =
          (primaryRelease?.['artist-credit'] || [])
            .map((ac) => ac.name || '')
            .filter(Boolean)
            .join(', ') || artistName;

        const year = primaryRelease?.date ? primaryRelease.date.slice(0, 4) : '';
        const firstTrack = primaryRelease?.media?.[0]?.track?.[0];
        const trackNumber =
          firstTrack?.number ||
          (typeof firstTrack?.position === 'number'
            ? String(firstTrack.position)
            : '');

        const topGenre = (rec.tags || [])
          .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))[0]?.name || '';

        const releaseId = primaryRelease?.id;
        const coverUrl = releaseId
          ? await resolveCoverArtArchiveUrl(releaseId)
          : null;

        results.push({
          id: `mb_${rec.id}_${releaseId ?? 'single'}`,
          releaseId,
          source: 'musicbrainz',
          score: rec.score ?? 80,
          coverPreviewUrl: coverUrl,
          tags: {
            title: rec.title || params.title || '',
            artist: artistName,
            album: albumTitle,
            albumArtist,
            year,
            trackNumber,
            genre: topGenre
              ? topGenre.charAt(0).toUpperCase() + topGenre.slice(1)
              : '',
            comment: '',
          },
        });
      }
    }
  } catch {
    // Fall back to iTunes Search API below
  }

  const fallbackTerm = [params.artist, params.title, params.album]
    .filter((v) => Boolean(v && v.trim()))
    .join(' ');

  if (fallbackTerm && (results.length === 0 || results.every((r) => !r.coverPreviewUrl))) {
    const itunesUrl = `${ITUNES_API_URL}?term=${encodeURIComponent(fallbackTerm)}&entity=song&limit=6`;
    try {
      const itRes = await fetch(itunesUrl);
      if (itRes.ok) {
        const itJson = (await itRes.json()) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            artistName?: string;
            collectionName?: string;
            collectionArtistName?: string;
            releaseDate?: string;
            trackNumber?: number;
            primaryGenreName?: string;
            artworkUrl100?: string;
          }>;
        };
        const mapped = (itJson.results || []).map((item, idx) => {
          const cover = item.artworkUrl100
            ? item.artworkUrl100.replace(/100x100bb\.(jpg|png)$/i, '600x600bb.$1')
            : null;
          return {
            id: `itunes_${item.trackId ?? idx}`,
            source: 'itunes' as const,
            score: Math.max(50, 88 - idx * 5),
            coverPreviewUrl: cover,
            tags: {
              title: item.trackName || '',
              artist: item.artistName || '',
              album: item.collectionName || '',
              albumArtist: item.collectionArtistName || item.artistName || '',
              year: item.releaseDate ? item.releaseDate.slice(0, 4) : '',
              trackNumber: item.trackNumber ? String(item.trackNumber) : '',
              genre: item.primaryGenreName || '',
              comment: '',
            },
          };
        });

        if (results.length === 0) {
          results.push(...mapped);
        } else if (mapped[0]?.coverPreviewUrl) {
          results[0] = {
            ...results[0],
            coverPreviewUrl: mapped[0].coverPreviewUrl,
          };
        }
      }
    } catch {
      // Ignore network fallback failure
    }
  }

  return results;
}

export async function downloadCoverAsPayload(
  imageUrl: string
): Promise<{ payload: CoverArtPayload; localUri: string } | null> {
  try {
    const cacheDir = `${FileSystem.cacheDirectory}online_covers/`;
    await FileSystem.makeDirectoryAsync(cacheDir, { intermediates: true });
    const isPng = imageUrl.toLowerCase().includes('.png');
    const ext = isPng ? 'png' : 'jpg';
    const localUri = `${cacheDir}cover_${Date.now()}.${ext}`;

    const download = await FileSystem.downloadAsync(imageUrl, localUri);
    if (download.status !== 200) {
      return null;
    }

    return {
      localUri: download.uri,
      payload: {
        base64OrUri: download.uri,
        mimeType: isPng ? 'image/png' : 'image/jpeg',
        removeExisting: false,
      },
    };
  } catch {
    return null;
  }
}
