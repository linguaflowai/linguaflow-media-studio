import {
  pickSourceForWrite,
  requestWriteAccess,
  writeBackToSource,
  WriteBackResult,
} from 'native-media-engine';
import { updateMediaSourceSize } from '@/database/mediaRepository';
import { MediaItem } from '@/types/media';

/** true, wenn der Eintrag über den Dokument-Picker hinzugefügt wurde und ein Original hat. */
export function hasOriginal(item: MediaItem): boolean {
  return Boolean(item.sourceUri);
}

/** Passt eine gefundene Datei (Name, Größe) zum Original vom Import? Unbekannte Werte zählen als passend. */
function matchesOriginal(item: MediaItem, fileName: string, sizeBytes: number): boolean {
  const nameMismatch = Boolean(item.sourceName) && Boolean(fileName) && fileName !== item.sourceName;
  const sizeMismatch = Boolean(item.sourceSize) && sizeBytes >= 0 && sizeBytes !== item.sourceSize;
  return !nameMismatch && !sizeMismatch;
}

async function finishWrite(
  item: MediaItem,
  targetUri: string,
  workingUri: string
): Promise<WriteBackResult> {
  const result = await writeBackToSource(targetUri, workingUri);
  if (result.ok && result.bytesWritten) {
    await updateMediaSourceSize(item.id, result.bytesWritten);
  }
  return result;
}

/** Ausweg: Dateidialog, in dem die Originaldatei einmal angetippt wird. */
async function saveViaPicker(item: MediaItem, workingUri: string): Promise<WriteBackResult> {
  const picked = await pickSourceForWrite(item.sourceUri ?? '');
  if (picked.length === 0) {
    return { ok: false, errorCode: 'CANCELLED', restored: true };
  }
  const doc = picked[0];
  if (!matchesOriginal(item, doc.fileName, doc.sizeBytes)) {
    return { ok: false, errorCode: 'WRONG_FILE', restored: true };
  }
  return finishWrite(item, doc.uri, workingUri);
}

/**
 * Schreibt die bearbeitete Arbeitskopie in die Originaldatei.
 *
 * 1. Android fragt per Systemdialog, ob die App diese Datei ändern darf (ab Android 11).
 *    Es bleibt kein Recht gespeichert.
 * 2. Ist das nicht möglich oder scheitert es, öffnet sich der Dateidialog als Ausweg.
 * Name und Größe werden gegen das Original vom Import geprüft. Das Original wird vor dem
 * Schreiben gesichert und bei einem Fehler wiederhergestellt.
 */
export async function saveToOriginal(
  item: MediaItem,
  workingUri: string
): Promise<WriteBackResult> {
  if (!item.sourceUri) {
    return { ok: false, errorCode: 'NOT_A_SOURCE', restored: true };
  }

  const access = await requestWriteAccess(item.sourceUri);

  if (access.status === 'denied') {
    return { ok: false, errorCode: 'CANCELLED', restored: true };
  }

  if (access.status === 'granted') {
    if (!matchesOriginal(item, access.fileName, access.sizeBytes)) {
      return { ok: false, errorCode: 'WRONG_FILE', restored: true };
    }
    const result = await finishWrite(item, access.uri, workingUri);
    if (result.ok) {
      return result;
    }
    // Erlaubnis reichte nicht aus (z. B. Original nicht lesbar): Ausweg über den Dateidialog
    if (result.errorCode !== 'NO_WRITE_PERMISSION' && result.errorCode !== 'SOURCE_UNREADABLE') {
      return result;
    }
  }

  return saveViaPicker(item, workingUri);
}
