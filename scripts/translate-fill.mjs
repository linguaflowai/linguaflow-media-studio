// Ergänzt fehlende Texte aus src/i18n/locales/de.json in allen anderen Sprachen von LinguaFlow Media Studio.
// Läuft in GitHub Actions. Der Schlüssel kommt aus dem Secret GEMINI_API_KEY.
import fs from 'node:fs';

const KEY = process.env.GEMINI_API_KEY || '';
const MAX = Number(process.env.MAX_LANGS || '5');
const ONLY = (process.env.ONLY || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const PAUSE_MS = Number(process.env.PAUSE_MS || '4500');
const CHUNK = 40;
// Nach so vielen fehlgeschlagenen Sprachen in Folge wird der Lauf beendet (spart Action-Minuten)
const MAX_FAILS = Number(process.env.MAX_FAILS || '3');

const SRC = 'src/i18n/locales/de.json';
const OUT = 'src/i18n/locales';
const LANGUAGES_FILE = 'src/i18n/languages.json';
const SOURCE_CODE = 'de';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_A = process.env.MODEL_A || 'gemini-3.5-flash-lite';
const MODEL_B = process.env.MODEL_B || 'gemini-3.1-flash-lite';

const SCRIPT_LIST = [
  'Latin', 'Cyrillic', 'Arabic', 'Hebrew', 'Greek', 'Armenian', 'Georgian',
  'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada',
  'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Khmer', 'Myanmar', 'Tibetan', 'Ethiopic',
  'Han', 'Hangul', 'Hiragana', 'Katakana', 'Cherokee',
];

const PLACEHOLDER = /\{\{[a-zA-Z0-9_.]+\}\}/g;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class QuotaError extends Error {}

function flatten(obj, prefix = '') {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object') Object.assign(out, flatten(v, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = v;
  }
  return out;
}

function unflatten(flat) {
  const out = {};
  for (const [k, v] of Object.entries(flat)) {
    const parts = k.split('.');
    let cur = out;
    for (const p of parts.slice(0, -1)) {
      cur[p] = cur[p] || {};
      cur = cur[p];
    }
    cur[parts[parts.length - 1]] = v;
  }
  return out;
}

function group(script) {
  return script === 'Hiragana' || script === 'Katakana' ? 'Han' : script;
}

function dominant(text) {
  const counts = {};
  for (const sc of SCRIPT_LIST) {
    const m = text.match(new RegExp(`\\p{Script=${sc}}`, 'gu'));
    if (m) counts[group(sc)] = (counts[group(sc)] || 0) + m.length;
  }
  let best = '';
  let max = 0;
  for (const [sc, n] of Object.entries(counts)) {
    if (n > max) {
      max = n;
      best = sc;
    }
  }
  return best;
}

function translatePrompt(code, name, source) {
  return `You are a professional localization translator for a mobile app: "LinguaFlow Media Studio", an offline audio and video player, trimmer, and metadata/cover-art tag editor with a live color theme studio.
Translate the values of the following JSON object from German into ${name} (language code "${code}").
Rules:
1. Return ONLY one JSON object with exactly the same keys. Do not add, remove or rename keys.
2. Translate naturally and idiomatically, as a native speaker would write it. Use a friendly, neutral tone as usual in mobile apps. Keep button texts short.
3. Keep placeholders like {{count}}, {{version}}, {{editsUsed}}, {{editsLimit}}, {{exportsUsed}}, {{exportsLimit}} exactly as they are. Do not translate the names LinguaFlow Media Studio, LinguaFlow, JSON, AMOLED, Hex, M4A/AAC, PiP and Tags.
4. Use only the script and the official spelling and punctuation of ${name}. Do not leave German or English words (except the names in rule 3).
5. Translate exactly what the German says. "Thema" or "Themeneditor" means the visual color theme of the app, "Kartenfläche" or "Fläche" means a card or panel surface color, "Akzent" means the accent color, "Eckenradius" means the corner radius of buttons and cards, "Tonspur" means audio track, "Warteschlange" means playback queue.

${JSON.stringify(source, null, 1)}`;
}

function reviewPrompt(code, name, source, draft) {
  return `You are a native-speaker proofreader of ${name} (language code "${code}") for a mobile media player and audio/video editor app.
Below are a German source and a draft translation as JSON with identical keys.
Check every value for meaning errors, unnatural wording, wrong grammar and spelling. Fix everything that is wrong.
Return ONLY one JSON object with exactly the same keys, containing the corrected translation. Keep placeholders like {{count}} unchanged. Do not use German or English words (the names LinguaFlow Media Studio, LinguaFlow, JSON, AMOLED, Hex, M4A/AAC, PiP and Tags stay as they are).

German source:
${JSON.stringify(source, null, 1)}

Draft translation:
${JSON.stringify(draft, null, 1)}`;
}

async function generate(model, prompt) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    let res;
    try {
      res = await fetch(`${API}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      });
    } catch {
      await sleep(10000 * attempt);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const body = await res.text();
      if (/PerDay|per day/i.test(body)) throw new QuotaError('Tageslimit erreicht');
      await sleep(20000 * attempt);
      continue;
    }
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
    }
    const data = await res.json();
    const cand = data?.candidates?.[0];
    if (cand?.finishReason && cand.finishReason !== 'STOP') {
      throw new Error(`Abbruch: ${cand.finishReason}`);
    }
    const text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
    await sleep(PAUSE_MS);
    return text;
  }
  throw new Error('Zu viele Fehlversuche');
}
function parseJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const data = JSON.parse(cleaned);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Kein JSON-Objekt');
  return flatten(data);
}

function validate(part, out, known) {
  const problems = [];
  for (const [k, src] of Object.entries(part)) {
    const v = out[k];
    if (typeof v !== 'string' || !v.trim()) {
      problems.push(`fehlt: ${k}`);
      continue;
    }
    const a = (src.match(PLACEHOLDER) || []).sort().join();
    const b = (v.match(PLACEHOLDER) || []).sort().join();
    if (a !== b) problems.push(`Platzhalter: ${k}`);
    if (v.length > src.length * 4 + 20) problems.push(`zu lang: ${k}`);
  }
  const want = dominant(known);
  const got = dominant(Object.keys(part).map((k) => out[k] || '').join(' '));
  if (want && got && want !== got) problems.push('falsche Schrift');
  return problems;
}

async function translateOne(code, name, source, known) {
  const keys = Object.keys(source);
  const result = {};
  for (let i = 0; i < keys.length; i += CHUNK) {
    const part = Object.fromEntries(keys.slice(i, i + CHUNK).map((k) => [k, source[k]]));
    let draft = null;
    let problem = 'unbekannt';
    for (let round = 1; round <= 3 && !draft; round++) {
      try {
        const model = round === 2 ? MODEL_B : MODEL_A;
        const out = parseJson(await generate(model, translatePrompt(code, name, part)));
        const problems = validate(part, out, known);
        if (problems.length === 0) draft = out;
        else problem = problems.slice(0, 3).join('; ');
      } catch (e) {
        if (e instanceof QuotaError) throw e;
        problem = String(e.message || e).slice(0, 120);
      }
    }
    if (!draft) return { ok: false, note: problem };
    let final = draft;
    try {
      const out = parseJson(await generate(MODEL_B, reviewPrompt(code, name, part, draft)));
      if (validate(part, out, known).length === 0) final = out;
    } catch (e) {
      if (e instanceof QuotaError) throw e;
    }
    for (const k of Object.keys(part)) result[k] = final[k];
  }
  return { ok: true, result };
}

// Schnelle Vorabprüfung: Ist Gemini erreichbar und der Schlüssel gültig? Verbraucht kein Übersetzungskontingent.
async function preflight() {
  try {
    const res = await fetch(`${API}/models/${MODEL_A}`, {
      headers: { 'x-goog-api-key': KEY },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, note: `Der API-Schlüssel wurde abgelehnt (HTTP ${res.status}). Prüfe das Secret GEMINI_API_KEY.` };
    }
    if (res.status === 400) {
      const body = await res.text();
      if (/API key/i.test(body)) {
        return { ok: false, note: 'Der API-Schlüssel ist ungültig. Prüfe das Secret GEMINI_API_KEY.' };
      }
    }
    if (res.status === 429 || res.status >= 500) {
      return { ok: false, note: `Gemini ist gerade nicht erreichbar (HTTP ${res.status}). Bitte später erneut starten.` };
    }
    if (!res.ok) {
      console.log(`Hinweis: Die Vorabprüfung lieferte HTTP ${res.status}. Der Lauf wird trotzdem versucht.`);
    }
    return { ok: true, note: '' };
  } catch {
    return { ok: false, note: 'Gemini ist nicht erreichbar (Netzwerkfehler oder Zeitüberschreitung). Bitte später erneut starten.' };
  }
}

function writeSummary(rows, totalKeys, textsDone, remainingLanguages, remainingTexts, note = '') {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = [
    '## Nachübersetzen',
    '',
    ...(note ? [`**${note}**`, ''] : []),
    `- Quelltexte in de.json: **${totalKeys}**`,
    `- In diesem Lauf ergänzt: **${textsDone} Texte**`,
    `- Noch offen: **${remainingLanguages} Sprachen** mit **${remainingTexts} Texten**`,
    '',
    '| Sprache | Fehlende Texte | Ergebnis |',
    '|---|---|---|',
    ...rows.map((r) => `| ${r.code} (${r.name}) | ${r.missing} von ${totalKeys} | ${r.status} |`),
    '',
  ];
  fs.appendFileSync(file, lines.join('\n'));
}

async function main() {
  if (!KEY) throw new Error('Das Secret GEMINI_API_KEY fehlt.');
  const source = flatten(JSON.parse(fs.readFileSync(SRC, 'utf8')));
  const languages = JSON.parse(fs.readFileSync(LANGUAGES_FILE, 'utf8'));
  const totalKeys = Object.keys(source).length;

  const jobs = [];
  for (const lang of languages) {
    if (lang.code === SOURCE_CODE) continue;
    if (ONLY.length && !ONLY.includes(lang.code)) continue;
    const file = `${OUT}/${lang.code}.json`;
    const flat = fs.existsSync(file)
      ? flatten(JSON.parse(fs.readFileSync(file, 'utf8')))
      : {};
    const missing = Object.keys(source).filter(
      (k) => typeof flat[k] !== 'string' || !flat[k].trim()
    );
    if (missing.length) jobs.push({ code: lang.code, name: lang.name, native: lang.native, file, flat, missing });
  }

  const runJobs = jobs.slice(0, MAX);
  const countTexts = (list) => list.reduce((sum, job) => sum + job.missing.length, 0);

  console.log(`Quelltexte in de.json: ${totalKeys}`);
  console.log(`Sprachen mit fehlenden Texten: ${jobs.length} (zusammen ${countTexts(jobs)} Texte)`);
  console.log(`In diesem Lauf: ${runJobs.length} Sprachen (${countTexts(runJobs)} Texte)`);
  for (const job of runJobs) {
    console.log(`  ${job.code} (${job.name}): ${job.missing.length} von ${totalKeys} Texten fehlen`);
  }

  const status = new Map(jobs.map((job) => [job.code, 'nicht gestartet']));
  const summaryRows = () =>
    jobs.map((job) => ({ code: job.code, name: job.name, missing: job.missing.length, status: status.get(job.code) }));

  if (runJobs.length > 0) {
    const check = await preflight();
    if (!check.ok) {
      console.log(`Abbruch: ${check.note}`);
      console.log(`Noch offen: ${jobs.length} Sprachen mit ${countTexts(jobs)} Texten.`);
      writeSummary(summaryRows(), totalKeys, 0, jobs.length, countTexts(jobs), `Abbruch: ${check.note}`);
      process.exitCode = 1;
      return;
    }
  }

  let done = 0;
  let failed = 0;
  let textsDone = 0;
  let streak = 0;
  let abortNote = '';
  try {
    for (const [index, job] of runJobs.entries()) {
      console.log(`[${index + 1}/${runJobs.length}] ${job.code} (${job.name}): übersetze ${job.missing.length} Texte ...`);
      status.set(job.code, 'unterbrochen');
      // Referenztext für die Schriftprüfung: Eigenname der Sprache plus bereits vorhandene Texte
      const known = [
        job.native,
        ...Object.values(job.flat).filter((v) => typeof v === 'string'),
      ].join(' ');
      const part = Object.fromEntries(job.missing.map((k) => [k, source[k]]));
      const r = await translateOne(job.code, job.name, part, known);
      if (r.ok) {
        const merged = { ...job.flat, ...r.result };
        const ordered = Object.fromEntries(
          Object.keys(source).filter((k) => k in merged).map((k) => [k, merged[k]])
        );
        fs.writeFileSync(job.file, JSON.stringify(unflatten(ordered), null, 2) + '\n');
        console.log(`    ${job.missing.length} Texte ergänzt`);
        status.set(job.code, 'ergänzt');
        textsDone += job.missing.length;
        done++;
        streak = 0;
      } else {
        console.log(`    abgelehnt (${r.note})`);
        status.set(job.code, `abgelehnt (${r.note})`);
        failed++;
        streak++;
        if (streak >= MAX_FAILS) {
          abortNote = `${streak} Sprachen hintereinander fehlgeschlagen. Gemini ist vermutlich nicht erreichbar. Der Lauf wurde beendet, um Action-Minuten zu sparen.`;
          console.log(`Abbruch: ${abortNote}`);
          process.exitCode = 1;
          break;
        }
      }
    }
  } catch (e) {
    if (e instanceof QuotaError) console.log('Tageslimit von Google erreicht. Der Stand wird gespeichert.');
    else console.log(`Lauf unterbrochen: ${String(e.message || e).slice(0, 200)}`);
  }

  const remaining = jobs.filter((job) => status.get(job.code) !== 'ergänzt');
  console.log(`Fertig. Ergänzt: ${done} Sprachen mit ${textsDone} Texten, abgelehnt: ${failed}.`);
  console.log(`Noch offen: ${remaining.length} Sprachen mit ${countTexts(remaining)} Texten.`);
  writeSummary(summaryRows(), totalKeys, textsDone, remaining.length, countTexts(remaining), abortNote);
}

main().catch((e) => {
  console.error(String(e.message || e));
  process.exit(1);
});
