import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const localesDir = path.resolve(__dirname, '../src/i18n/locales');
const languagesTsPath = path.resolve(__dirname, '../src/i18n/languages.ts');
const dePath = path.join(localesDir, 'de.json');
const enPath = path.join(localesDir, 'en.json');

function readJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error(`[check-i18n] Fehler beim Lesen von ${filePath}:`, err.message);
    process.exit(1);
  }
}

function flattenEntries(obj, prefix = '', out = new Map()) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    out.set(prefix, obj);
    return out;
  }

  for (const key of Object.keys(obj)) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    flattenEntries(obj[key], nextPrefix, out);
  }

  return out;
}

function extractPlaceholders(value) {
  if (typeof value !== 'string') return [];
  const matches = value.match(/\{\{\s*[\w.]+\s*\}\}/g) || [];
  return matches.map((m) => m.replace(/\s+/g, '')).sort();
}

function validateAgainstBase(baseMap, targetMap, label) {
  let ok = true;

  for (const key of baseMap.keys()) {
    if (!targetMap.has(key)) {
      console.error(`[check-i18n] Fehlender Key in ${label}: "${key}"`);
      ok = false;
    }
  }

  for (const key of targetMap.keys()) {
    if (!baseMap.has(key)) {
      console.error(`[check-i18n] Unbekannter Extra-Key in ${label}: "${key}"`);
      ok = false;
    }
  }

  for (const [key, baseVal] of baseMap.entries()) {
    if (!targetMap.has(key)) continue;
    const targetVal = targetMap.get(key);

    if (typeof baseVal !== typeof targetVal) {
      console.error(
        `[check-i18n] Typ-Abweichung in ${label} bei "${key}": base=${typeof baseVal}, target=${typeof targetVal}`
      );
      ok = false;
      continue;
    }

    if (typeof targetVal === 'string' && targetVal.trim().length === 0) {
      console.error(`[check-i18n] Leerer Wert in ${label} bei "${key}"`);
      ok = false;
    }

    const baseVars = extractPlaceholders(baseVal);
    const targetVars = extractPlaceholders(targetVal);
    if (JSON.stringify(baseVars) !== JSON.stringify(targetVars)) {
      console.error(
        `[check-i18n] Platzhalter-Abweichung in ${label} bei "${key}": erwartet=${JSON.stringify(baseVars)}, gefunden=${JSON.stringify(targetVars)}`
      );
      ok = false;
    }
  }

  return ok;
}

function extractSupportedCodesFromTs(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const codeMatches = [...content.matchAll(/code:\s*'([^']+)'/g)].map((m) => m[1]);
  return codeMatches;
}

let hasErrors = false;

const supportedCodes = extractSupportedCodesFromTs(languagesTsPath);
const uniqueCodes = new Set(supportedCodes);

if (supportedCodes.length === 0) {
  console.error('[check-i18n] Keine Sprachcodes in src/i18n/languages.ts gefunden.');
  hasErrors = true;
}

if (uniqueCodes.size !== supportedCodes.length) {
  console.error('[check-i18n] Doppelte Sprachcodes in src/i18n/languages.ts gefunden.');
  hasErrors = true;
}

if (!uniqueCodes.has('de') || !uniqueCodes.has('en')) {
  console.error('[check-i18n] Basissprachen "de" und "en" müssen in languages.ts enthalten sein.');
  hasErrors = true;
}

const enMap = flattenEntries(readJson(enPath));
const deMap = flattenEntries(readJson(dePath));

if (!validateAgainstBase(enMap, deMap, 'de.json')) {
  hasErrors = true;
}

const localeFiles = fs
  .readdirSync(localesDir)
  .filter((file) => file.endsWith('.json') && file !== 'en.json' && file !== 'de.json');

for (const file of localeFiles) {
  const code = file.replace(/\.json$/, '');
  if (!uniqueCodes.has(code)) {
    console.error(`[check-i18n] Datei "${file}" hat keinen passenden Eintrag in languages.ts.`);
    hasErrors = true;
    continue;
  }

  const map = flattenEntries(readJson(path.join(localesDir, file)));
  if (!validateAgainstBase(enMap, map, file)) {
    hasErrors = true;
  }
}

if (hasErrors) {
  console.error('[check-i18n] Prüfung fehlgeschlagen.');
  process.exit(1);
}

console.log(
  `[check-i18n] OK – ${enMap.size} Keys geprüft (${localeFiles.length + 2} Locale-Dateien, ${supportedCodes.length} unterstützte Sprachen).`
);
