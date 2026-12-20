import * as SQLite from 'expo-sqlite';

export const DATABASE_NAME = 'linguaflow_media_studio.db';
export const DATABASE_VERSION = 3;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS schema_meta (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_items (
      id TEXT PRIMARY KEY NOT NULL,
      uri TEXT NOT NULL UNIQUE,
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('audio', 'video')),
      duration_ms INTEGER NOT NULL DEFAULT 0,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      width INTEGER,
      height INTEGER,
      bitrate INTEGER,
      sample_rate INTEGER,
      cover_uri TEXT,
      title TEXT NOT NULL DEFAULT '',
      artist TEXT NOT NULL DEFAULT '',
      album TEXT NOT NULL DEFAULT '',
      album_artist TEXT NOT NULL DEFAULT '',
      year TEXT NOT NULL DEFAULT '',
      track_number TEXT NOT NULL DEFAULT '',
      genre TEXT NOT NULL DEFAULT '',
      comment TEXT NOT NULL DEFAULT '',
      is_favorite INTEGER NOT NULL DEFAULT 0,
      play_count INTEGER NOT NULL DEFAULT 0,
      last_played_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_media_items_kind ON media_items (kind);
    CREATE INDEX IF NOT EXISTS idx_media_items_favorite ON media_items (is_favorite);
    CREATE INDEX IF NOT EXISTS idx_media_items_created_at ON media_items (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_media_items_title ON media_items (title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_artist ON media_items (artist COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_media_items_album ON media_items (album COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_playlists_updated_at ON playlists (updated_at DESC);

    CREATE TABLE IF NOT EXISTS playlist_items (
      playlist_id TEXT NOT NULL,
      media_id TEXT NOT NULL,
      position INTEGER NOT NULL DEFAULT 0,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (playlist_id, media_id),
      FOREIGN KEY (playlist_id) REFERENCES playlists (id) ON DELETE CASCADE,
      FOREIGN KEY (media_id) REFERENCES media_items (id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_playlist_items_order ON playlist_items (playlist_id, position ASC);
  `);

  // Migration auf Version 2: Spalte "lyrics" (idempotent, auch für neue Installationen)
  const columns = await db.getAllAsync<{ name: string }>(
    `PRAGMA table_info(media_items);`
  );
  if (!columns.some((column) => column.name === 'lyrics')) {
    await db.execAsync(
      `ALTER TABLE media_items ADD COLUMN lyrics TEXT NOT NULL DEFAULT '';`
    );
  }

  // Migration auf Version 3: Verweis auf die Originaldatei (content://-URI), Name und Größe
  if (!columns.some((column) => column.name === 'source_uri')) {
    await db.execAsync(`ALTER TABLE media_items ADD COLUMN source_uri TEXT;`);
  }
  if (!columns.some((column) => column.name === 'source_name')) {
    await db.execAsync(`ALTER TABLE media_items ADD COLUMN source_name TEXT;`);
  }
  if (!columns.some((column) => column.name === 'source_size')) {
    await db.execAsync(`ALTER TABLE media_items ADD COLUMN source_size INTEGER;`);
  }
  await db.execAsync(
    `CREATE INDEX IF NOT EXISTS idx_media_items_source_uri ON media_items (source_uri);`
  );

  await db.runAsync(
    `INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?);`,
    ['schema_version', String(DATABASE_VERSION)]
  );
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await runMigrations(db);
      return db;
    })().catch((err) => {
      dbPromise = null;
      throw err;
    });
  }
  return dbPromise;
}
