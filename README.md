# LinguaFlow Media Studio

Android-App zum Abspielen, Verwalten, Taggen und Schneiden von Audio- und Videodateien. Erstellt mit Expo und React Native.

## Funktionen

### Mediathek
- Import über die Dateiauswahl, Geräte-Suche sowie Empfang von Dateien, die aus anderen Apps geteilt oder geöffnet werden
- Ansichten: Kacheln, Raster und Liste
- Filter: Alle, Audio, Video, Favoriten, Playlists
- Audio-Gruppierung nach Titel, Künstler, Album und Genre
- Suche nach Titel, Interpret, Album oder Dateiname
- Playlists anlegen, Titel hinzufügen und entfernen
- Antippen spielt nur den gewählten Titel, in einer Playlist läuft die ganze Playlist

### Player
- Audio- und Videowiedergabe
- Wiedergabe im Hintergrund mit Steuerung in der Systemsteuerung (inklusive 10 Sekunden vor und zurück)
- Bild-in-Bild und Vollbild für Videos
- Warteschlange, Zufallswiedergabe, Wiederholen, Wiedergabegeschwindigkeit

### Lyrics
- Karaoke-Anzeige mit zwei Zeilen und Wort-für-Wort-Hervorhebung (Wortzeiten werden aus den Zeilenzeiten geschätzt)
- Zeitversatz pro Titel in Schritten von 0,25 Sekunden
- Lyrics ohne Zeitstempel als scrollbarer Text
- Online-Suche über LRCLIB
- Lyrics per KI erstellen (Google Gemini, eigener API-Schlüssel nötig)
- Zeitstempel per KI zu vorhandenem Text ergänzen

### Tag-Editor
- Titel, Interpret, Album, Album-Interpret, Jahr, Track-Nummer, Genre, Kommentar und Lyrics bearbeiten
- Cover aus Galerie oder Kamera wählen oder entfernen (nur Audiodateien)
- Online-Suche nach Tags und Cover (MusicBrainz, Cover Art Archive, iTunes)
- Speichern in die Originaldatei nach Bestätigung im Android-Dialog, mit temporärer Sicherung

### Audio- und Video-Editor
- Schneiden mit Wellenform und Vorhören der Auswahl
- Tonspur behalten, entfernen oder ersetzen
- Nur Audio extrahieren (M4A/AAC)
- Export in die Mediathek oder direkt teilen
- Beim Audio-Export bleiben Tags, Liedtext und Cover erhalten

### Darstellung und Sprache
- Vorlagen: Dunkel, Hell, AMOLED und eigenes Design
- Live-Themeneditor für Farben, Eckenradius und Textgröße, mit JSON-Export und -Import
- 68 Sprachen, Auswahl mit Flagge oder Systemsprache

## Testphase und Vollversion
- Testphase: 7 Tage, höchstens 10 Tag-Bearbeitungen und 10 Exporte. Sie endet, sobald eine dieser Grenzen erreicht ist.
- Vollversion: Einmalkauf über Google Play (Produkt-ID `linguaflow_media_studio_pro`), mit "Kauf wiederherstellen"

## Datenschutz
Dateien bleiben auf dem Gerät, die App sammelt keine Nutzungsdaten. Online-Funktionen senden nur die dafür nötigen Angaben an den jeweiligen Dienst. Bei den KI-Funktionen wird eine komprimierte Audiokopie (bei der Zeitstempel-Ergänzung zusätzlich der Liedtext) an Google Gemini gesendet. Der Gemini-Schlüssel wird verschlüsselt auf dem Gerät gespeichert.

- [Datenschutzerklärung](https://linguaflowai.github.io/linguaflow-recht/Media-Studio/datenschutz) / [Privacy Policy](https://linguaflowai.github.io/linguaflow-recht/Media-Studio/privacy)
- [Impressum](https://linguaflowai.github.io/linguaflow-recht/Media-Studio/impressum) / [Imprint](https://linguaflowai.github.io/linguaflow-recht/Media-Studio/imprint)

## Technik
- Expo 57, React Native 0.86, TypeScript
- Eigenes natives Kotlin-Modul `modules/native-media-engine` (Media3 für Wiedergabesteuerung und Export, jaudiotagger für Tags)
- SQLite für die Mediathek, expo-iap für den Kauf
- Paketname: `com.linguaflow.mediastudio`

## Projektstruktur
```
src/        Oberfläche, Dienste, Datenbank, Übersetzungen
modules/    Natives Android-Modul
plugins/    Expo-Config-Plugins
scripts/    Hilfsskripte für Übersetzungen und Lizenzen
.github/    GitHub-Actions-Workflows
```

## Bauen (GitHub Actions)

| Workflow (Datei) | Zweck |
|---|---|
| `schnelltest.yml` | Prüft Übersetzungen, TypeScript und das Bündeln |
| `android-release.yml` | Erstellt signierte APK und AAB |
| `translate.yml` | Übersetzt fehlende Texte |
| `schluessel-entfernen.yml` | Entfernt einen Textschlüssel aus den Sprachdateien |
| `upload-schluessel-erzeugen.yml` | Einmalige Erzeugung des Upload-Schlüssels |

Für den signierten Bau sind diese Repository-Secrets nötig: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

Neue Texte werden nur in `src/i18n/locales/de.json` und `en.json` eingetragen.
