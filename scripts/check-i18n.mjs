import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const localesDir = path.resolve(__dirname, '../src/i18n/locales');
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

const deMap = flattenEntries(readJson(dePath));
const enMap = flattenEntries(readJson(enPath));

let hasErrors = false;

for (const key of deMap.keys()) {
  if (!enMap.has(key)) {
    console.error(`[check-i18n] Fehlender Key in en.json: "${key}"`);
    hasErrors = true;
  }
}

for (const key of enMap.keys()) {
  if (!deMap.has(key)) {
    console.error(`[check-i18n] Fehlender Key in de.json: "${key}"`);
    hasErrors = true;
  }
}

for (const [key, deVal] of deMap.entries()) {
  if (!enMap.has(key)) continue;
  const enVal = enMap.get(key);

  if (typeof deVal !== typeof enVal) {
    console.error(`[check-i18n] Typ-Abweichung bei "${key}": de=${typeof deVal}, en=${typeof enVal}`);
    hasErrors = true;
    continue;
  }

  if (typeof deVal === 'string' && deVal.trim().length === 0) {
    console.error(`[check-i18n] Leerer Wert in de.json bei "${key}"`);
    hasErrors = true;
  }

  if (typeof enVal === 'string' && enVal.trim().length === 0) {
    console.error(`[check-i18n] Leerer Wert in en.json bei "${key}"`);
    hasErrors = true;
  }

  const deVars = extractPlaceholders(deVal);
  const enVars = extractPlaceholders(enVal);
  if (JSON.stringify(deVars) !== JSON.stringify(enVars)) {
    console.error(
      `[check-i18n] Platzhalter-Abweichung bei "${key}": de=${JSON.stringify(deVars)}, en=${JSON.stringify(enVars)}`
    );
    hasErrors = true;
  }
}

if (hasErrors) {
  console.error('[check-i18n] Prüfung fehlgeschlagen.');
  process.exit(1);
}

console.log(`[check-i18n] OK – ${deMap.size} Übersetzungs-Keys in de.json und en.json sind synchron.`);
