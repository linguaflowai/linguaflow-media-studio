// Entfernt einen Text-Schluessel (z. B. settings.legal.localOnlyNote) aus allen Sprachdateien
// ausser de.json und en.json. Danach uebersetzt der Workflow "Nachuebersetzen" ihn neu.
import fs from 'node:fs';
import path from 'node:path';

const KEY = (process.env.KEY || '').trim();
const DIR = 'src/i18n/locales';
const SOURCES = ['de.json', 'en.json'];

if (!KEY) {
  console.error('Kein Schluessel angegeben.');
  process.exit(1);
}

const parts = KEY.split('.');

const has = (obj) => {
  let cur = obj;
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object' || !(p in cur)) return false;
    cur = cur[p];
  }
  return typeof cur === 'string';
};

const remove = (obj) => {
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    cur = cur[parts[i]];
    if (cur === null || typeof cur !== 'object') return false;
  }
  const last = parts[parts.length - 1];
  if (!(last in cur)) return false;
  delete cur[last];
  return true;
};

// Sicherheit: Der Schluessel muss in beiden Quellsprachen vorhanden sein.
for (const name of SOURCES) {
  const data = JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8'));
  if (!has(data)) {
    console.error(`Der Schluessel ${KEY} fehlt in ${name}. Abbruch, es wurde nichts geaendert.`);
    process.exit(1);
  }
}

let changed = 0;
for (const name of fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))) {
  if (SOURCES.includes(name)) continue;
  const file = path.join(DIR, name);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (remove(data)) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
    changed++;
  }
}
console.log(`Schluessel ${KEY} in ${changed} Sprachdateien entfernt.`);
