import { pickSourceForWrite, writeBackToSource, WriteBackResult } from 'native-media-engine';
import { updateMediaSourceSize } from '@/database/mediaRepository';
import { MediaItem } from '@/types/media';

/** true, wenn der Eintrag über den Dokument-Picker hinzugefügt wurde und ein Original hat. */
export function hasOriginal(item: MediaItem): boolean {
  return Boolean(item.sourceUri);
}

/**
 * Schreibt die bearbeitete Arbeitskopie in die Originaldatei.
 *
 * Das Schreibrecht wird nur für diesen Vorgang erteilt: Der Systemdialog öffnet sich, du
 * tippst die Originaldatei an, danach wird geschrieben und das Recht verfällt wieder.
 * Vorher prüft die App Dateiname und Größe der gewählten Datei gegen das Original vom
 * Import, damit nicht versehentlich eine andere Datei überschrieben wird.
 * Das Original wird vor dem Schreiben gesichert und bei einem Fehler wiederhergestellt.
 */
export async function saveToOriginal(
  item: MediaItem,
  workingUri: string
): Promise<WriteBackResult> {
  if (!item.sourceUri) {
    return { ok: false, errorCode: 'NOT_A_SOURCE', restored: true };
  }

  const picked = await pickSourceForWrite(item.sourceUri);
  if (picked.length === 0) {
    return { ok: false, errorCode: 'CANCELLED', restored: true };
  }

  const doc = picked[0];
  const nameMismatch = Boolean(item.sourceName) && doc.fileName !== item.sourceName;
  const sizeMismatch = Boolean(item.sourceSize) && doc.sizeBytes !== item.sourceSize;
  if (nameMismatch || sizeMismatch) {
    return { ok: false, errorCode: 'WRONG_FILE', restored: true };
  }

  const result = await writeBackToSource(doc.uri, workingUri);
  if (result.ok && result.bytesWritten) {
    await updateMediaSourceSize(item.id, result.bytesWritten);
  }
  return result;
}
