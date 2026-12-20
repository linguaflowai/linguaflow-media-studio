import { getDatabase } from './schema';
import {
  MediaFilterKind,
  MediaItem,
  MediaKind,
  MediaTags,
  Playlist,
} from '@/types/media';
import { stripExtension } from '@/utils/formatters';

interface MediaRow {
  id: string;
  uri: string;
  file_name: string;
  mime_type: string;
  kind: MediaKind;
  duration_ms: number;
  size_bytes: number;
  width: number | null;
  height: number | null;
  bitrate: number | null;
  sample_rate: number | null;
  cover_uri: string | null;
  title: string;
  artist: string;
  album: string;
  album_artist: string;
  year: string;
  track_number: string;
  genre: string;
  comment: string;
  lyrics: string | null;
  source_uri: string | null;
  source_name: string | null;
  source_size: number | null;
  is_favorite: number;
  play_count: number;
  last_played_at: number | null;
  created_at: number;
  updated_at: number;
}

interface PlaylistRow {
  id: string;
  name: string;
  description: string;
  created_at: number;
  updated_at: number;
}

function mapRowToMediaItem(row: MediaRow): MediaItem {
  return {
    id: row.id,
    uri: row.uri,
    fileName: row.file_name,
    mimeType: row.mime_type,
    kind: row.kind,
    durationMs: row.duration_ms ?? 0,
    sizeBytes: row.size_bytes ?? 0,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
    bitrate: row.bitrate ?? undefined,
    sampleRate: row.sample_rate ?? undefined,
    coverUri: row.cover_uri ?? null,
    sourceUri: row.source_uri ?? null,
    sourceName: row.source_name ?? null,
    sourceSize: row.source_size ?? null,
    tags: {
      title: row.title || stripExtension(row.file_name),
      artist: row.artist || '',
      album: row.album || '',
      albumArtist: row.album_artist || '',
      year: row.year || '',
      trackNumber: row.track_number || '',
      genre: row.genre || '',
      comment: row.comment || '',
      lyrics: row.lyrics || '',
    },
    isFavorite: row.is_favorite === 1,
    playCount: row.play_count ?? 0,
    lastPlayedAt: row.last_played_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createEntityId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export interface UpsertMediaInput {
  id?: string;
  uri: string;
  fileName: string;
  mimeType: string;
  kind: MediaKind;
  durationMs?: number;
  sizeBytes?: number;
  width?: number;
  height?: number;
  bitrate?: number;
  sampleRate?: number;
  coverUri?: string | null;
  tags?: Partial<MediaTags>;
  /** Originaldatei (content://-URI), nur beim Import über den Dokument-Picker gesetzt. */
  sourceUri?: string | null;
  sourceName?: string | null;
  sourceSize?: number | null;
}

export interface MediaQueryOptions {
  filterKind?: MediaFilterKind;
  searchQuery?: string;
  artist?: string;
  album?: string;
  genre?: string;
}

export async function upsertMediaItem(input: UpsertMediaInput): Promise<MediaItem> {
  const db = await getDatabase();
  const now = Date.now();

  const existing = await db.getFirstAsync<MediaRow>(
    `SELECT * FROM media_items WHERE uri = ? LIMIT 1;`,
    [input.uri]
  );

  const id = existing?.id ?? input.id ?? createEntityId('med');
  const fallbackTitle = stripExtension(input.fileName);

  const mergedTags: MediaTags = {
    title: input.tags?.title?.trim() || existing?.title || fallbackTitle,
    artist: input.tags?.artist?.trim() ?? existing?.artist ?? '',
    album: input.tags?.album?.trim() ?? existing?.album ?? '',
    albumArtist: input.tags?.albumArtist?.trim() ?? existing?.album_artist ?? '',
    year: input.tags?.year?.trim() ?? existing?.year ?? '',
    trackNumber: input.tags?.trackNumber?.trim() ?? existing?.track_number ?? '',
    genre: input.tags?.genre?.trim() ?? existing?.genre ?? '',
    comment: input.tags?.comment?.trim() ?? existing?.comment ?? '',
    lyrics: input.tags?.lyrics?.trim() ?? existing?.lyrics ?? '',
  };

  const coverUri =
    input.coverUri !== undefined ? input.coverUri : (existing?.cover_uri ?? null);

  await db.runAsync(
    `INSERT INTO media_items (
      id, uri, file_name, mime_type, kind, duration_ms, size_bytes,
      width, height, bitrate, sample_rate, cover_uri,
      title, artist, album, album_artist, year, track_number, genre, comment, lyrics,
      is_favorite, play_count, last_played_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uri) DO UPDATE SET
      file_name = excluded.file_name,
      mime_type = excluded.mime_type,
      kind = excluded.kind,
      duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE media_items.duration_ms END,
      size_bytes = CASE WHEN excluded.size_bytes > 0 THEN excluded.size_bytes ELSE media_items.size_bytes END,
      width = COALESCE(excluded.width, media_items.width),
      height = COALESCE(excluded.height, media_items.height),
      bitrate = COALESCE(excluded.bitrate, media_items.bitrate),
      sample_rate = COALESCE(excluded.sample_rate, media_items.sample_rate),
      cover_uri = excluded.cover_uri,
      title = excluded.title,
      artist = excluded.artist,
      album = excluded.album,
      album_artist = excluded.album_artist,
      year = excluded.year,
      track_number = excluded.track_number,
      genre = excluded.genre,
      comment = excluded.comment,
      lyrics = excluded.lyrics,
      updated_at = excluded.updated_at;`,
    [
      id,
      input.uri,
      input.fileName,
      input.mimeType,
      input.kind,
      input.durationMs ?? existing?.duration_ms ?? 0,
      input.sizeBytes ?? existing?.size_bytes ?? 0,
      input.width ?? existing?.width ?? null,
      input.height ?? existing?.height ?? null,
      input.bitrate ?? existing?.bitrate ?? null,
      input.sampleRate ?? existing?.sample_rate ?? null,
      coverUri,
      mergedTags.title,
      mergedTags.artist,
      mergedTags.album,
      mergedTags.albumArtist,
      mergedTags.year,
      mergedTags.trackNumber,
      mergedTags.genre,
      mergedTags.comment,
      mergedTags.lyrics ?? '',
      existing?.is_favorite ?? 0,
      existing?.play_count ?? 0,
      existing?.last_played_at ?? null,
      existing?.created_at ?? now,
      now,
    ]
  );

  if (input.sourceUri) {
    await db.runAsync(
      `UPDATE media_items SET source_uri = ?, source_name = ?, source_size = ? WHERE id = ?;`,
      [input.sourceUri, input.sourceName ?? null, input.sourceSize ?? null, id]
    );
  }

  const saved = await db.getFirstAsync<MediaRow>(
    `SELECT * FROM media_items WHERE id = ? LIMIT 1;`,
    [id]
  );

  if (!saved) {
    throw new Error('Failed to retrieve saved MediaItem');
  }

  return mapRowToMediaItem(saved);
}

export async function updateMediaSourceSize(id: string, sourceSize: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`UPDATE media_items SET source_size = ? WHERE id = ?;`, [sourceSize, id]);
}

export async function findMediaBySourceUri(sourceUri: string): Promise<MediaItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MediaRow>(
    `SELECT * FROM media_items WHERE source_uri = ? LIMIT 1;`,
    [sourceUri]
  );
  return row ? mapRowToMediaItem(row) : null;
}

export async function queryMediaItems(options: MediaQueryOptions = {}): Promise<MediaItem[]> {
  const db = await getDatabase();
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (options.filterKind === 'audio' || options.filterKind === 'video') {
    conditions.push('kind = ?');
    params.push(options.filterKind);
  } else if (options.filterKind === 'favorites') {
    conditions.push('is_favorite = 1');
  }

  if (options.artist && options.artist.trim()) {
    conditions.push('artist = ? COLLATE NOCASE');
    params.push(options.artist.trim());
  }

  if (options.album && options.album.trim()) {
    conditions.push('album = ? COLLATE NOCASE');
    params.push(options.album.trim());
  }

  if (options.genre && options.genre.trim()) {
    conditions.push('genre = ? COLLATE NOCASE');
    params.push(options.genre.trim());
  }

  if (options.searchQuery && options.searchQuery.trim()) {
    const like = `%${options.searchQuery.trim()}%`;
    conditions.push(
      '(title LIKE ? COLLATE NOCASE OR artist LIKE ? COLLATE NOCASE OR album LIKE ? COLLATE NOCASE OR file_name LIKE ? COLLATE NOCASE OR genre LIKE ? COLLATE NOCASE)'
    );
    params.push(like, like, like, like, like);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = await db.getAllAsync<MediaRow>(
    `SELECT * FROM media_items ${whereClause} ORDER BY created_at DESC;`,
    params
  );

  return rows.map(mapRowToMediaItem);
}

export async function getMediaItemById(id: string): Promise<MediaItem | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MediaRow>(
    `SELECT * FROM media_items WHERE id = ? LIMIT 1;`,
    [id]
  );
  return row ? mapRowToMediaItem(row) : null;
}
export async function updateMediaMetadataInDb(
  id: string,
  updates: {
    uri?: string;
    fileName?: string;
    tags: MediaTags;
    coverUri?: string | null;
  }
): Promise<MediaItem | null> {
  const db = await getDatabase();
  const now = Date.now();

  await db.runAsync(
    `UPDATE media_items SET
      uri = COALESCE(?, uri),
      file_name = COALESCE(?, file_name),
      title = ?,
      artist = ?,
      album = ?,
      album_artist = ?,
      year = ?,
      track_number = ?,
      genre = ?,
      comment = ?,
      lyrics = COALESCE(?, lyrics),
      cover_uri = ?,
      updated_at = ?
    WHERE id = ?;`,
    [
      updates.uri ?? null,
      updates.fileName ?? null,
      updates.tags.title,
      updates.tags.artist,
      updates.tags.album,
      updates.tags.albumArtist,
      updates.tags.year,
      updates.tags.trackNumber,
      updates.tags.genre,
      updates.tags.comment,
      updates.tags.lyrics ?? null,
      updates.coverUri !== undefined ? updates.coverUri : null,
      now,
      id,
    ]
  );

  return getMediaItemById(id);
}

export async function toggleMediaFavorite(id: string): Promise<boolean> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE media_items
     SET is_favorite = CASE WHEN is_favorite = 1 THEN 0 ELSE 1 END,
         updated_at = ?
     WHERE id = ?;`,
    [Date.now(), id]
  );
  const row = await db.getFirstAsync<{ is_favorite: number }>(
    `SELECT is_favorite FROM media_items WHERE id = ?;`,
    [id]
  );
  return row?.is_favorite === 1;
}

export async function recordMediaPlayback(id: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    `UPDATE media_items
     SET play_count = play_count + 1,
         last_played_at = ?
     WHERE id = ?;`,
    [now, id]
  );
}

export async function deleteMediaItem(id: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM media_items WHERE id = ?;`, [id]);
}

export async function getDistinctFacets(): Promise<{
  artists: string[];
  albums: string[];
  genres: string[];
}> {
  const db = await getDatabase();
  const [artistRows, albumRows, genreRows] = await Promise.all([
    db.getAllAsync<{ val: string }>(
      `SELECT DISTINCT artist AS val FROM media_items WHERE TRIM(artist) <> '' ORDER BY artist COLLATE NOCASE ASC;`
    ),
    db.getAllAsync<{ val: string }>(
      `SELECT DISTINCT album AS val FROM media_items WHERE TRIM(album) <> '' ORDER BY album COLLATE NOCASE ASC;`
    ),
    db.getAllAsync<{ val: string }>(
      `SELECT DISTINCT genre AS val FROM media_items WHERE TRIM(genre) <> '' ORDER BY genre COLLATE NOCASE ASC;`
    ),
  ]);

  return {
    artists: artistRows.map((r) => r.val),
    albums: albumRows.map((r) => r.val),
    genres: genreRows.map((r) => r.val),
  };
}

export async function getAllPlaylists(): Promise<Playlist[]> {
  const db = await getDatabase();
  const playlists = await db.getAllAsync<PlaylistRow>(
    `SELECT * FROM playlists ORDER BY updated_at DESC;`
  );
  const items = await db.getAllAsync<{ playlist_id: string; media_id: string }>(
    `SELECT playlist_id, media_id FROM playlist_items ORDER BY position ASC, added_at ASC;`
  );

  const grouped = new Map<string, string[]>();
  for (const row of items) {
    const list = grouped.get(row.playlist_id) ?? [];
    list.push(row.media_id);
    grouped.set(row.playlist_id, list);
  }

  return playlists.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description || undefined,
    itemIds: grouped.get(p.id) ?? [],
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  }));
}

export async function createPlaylist(name: string, description = ''): Promise<Playlist> {
  const db = await getDatabase();
  const id = createEntityId('pl');
  const now = Date.now();
  const cleanName = name.trim() || 'Playlist';

  await db.runAsync(
    `INSERT INTO playlists (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?);`,
    [id, cleanName, description.trim(), now, now]
  );

  return {
    id,
    name: cleanName,
    description: description.trim() || undefined,
    itemIds: [],
    createdAt: now,
    updatedAt: now,
  };
}

export async function addMediaToPlaylist(playlistId: string, mediaId: string): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  const maxRow = await db.getFirstAsync<{ max_pos: number | null }>(
    `SELECT MAX(position) AS max_pos FROM playlist_items WHERE playlist_id = ?;`,
    [playlistId]
  );
  const nextPos = (maxRow?.max_pos ?? -1) + 1;

  await db.runAsync(
    `INSERT OR IGNORE INTO playlist_items (playlist_id, media_id, position, added_at) VALUES (?, ?, ?, ?);`,
    [playlistId, mediaId, nextPos, now]
  );

  await db.runAsync(`UPDATE playlists SET updated_at = ? WHERE id = ?;`, [now, playlistId]);
}

export async function removeMediaFromPlaylist(
  playlistId: string,
  mediaId: string
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `DELETE FROM playlist_items WHERE playlist_id = ? AND media_id = ?;`,
    [playlistId, mediaId]
  );
  await db.runAsync(`UPDATE playlists SET updated_at = ? WHERE id = ?;`, [
    Date.now(),
    playlistId,
  ]);
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM playlists WHERE id = ?;`, [playlistId]);
}
