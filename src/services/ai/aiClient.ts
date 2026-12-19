import { getGeminiApiKey } from '@/storage/secureKeys';

export type AiKind = 'limit' | 'region' | 'key' | 'network' | 'other';

export type AttemptReport = {
  model: string;
  url: string;
  status: number | null;
  kind: AiKind | 'ok';
  ms: number;
  message: string;
  raw: string;
};

export class AiError extends Error {
  kind: AiKind;
  attempts: AttemptReport[];
  constructor(kind: AiKind, message: string, attempts: AttemptReport[] = []) {
    super(message);
    Object.setPrototypeOf(this, AiError.prototype);
    this.kind = kind;
    this.attempts = attempts;
  }
}

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const PRIMARY_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODELS: string[] = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
];

const AUDIO_TIMEOUT_MS = 150000;
const TOTAL_TIMEOUT_MS = 330000;
const RETRY_WAIT_MS = 1500;
const HEAL_TIMEOUT_MS = 10000;
const MODEL_BLOCK_MS = 2 * 60 * 1000;
const RAW_LIMIT = 6000;
const TIMEOUT_PREFIX = 'Zeitüberschreitung';

const timeoutMessage = (ms: number) => `${TIMEOUT_PREFIX} nach ${ms / 1000} Sekunden`;

const modelBlockedUntil = new Map<string, number>();
let healedGemini: { model: string | null } | null = null;
let healing: Promise<string | null> | null = null;

export function blockModel(model: string): void {
  modelBlockedUntil.set(model, Date.now() + MODEL_BLOCK_MS);
}

export function resetAiBlocks(): void {
  modelBlockedUntil.clear();
  healedGemini = null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function redact(text: string, key: string): string {
  let out = key ? text.split(key).join('***') : text;
  out = out.replace(/[A-Za-z0-9_-]{32,}/g, '***');
  return out;
}

function extractReason(raw: string): string {
  try {
    const d = JSON.parse(raw);
    const e = d?.error ?? d;
    const seen = new Set<string>();
    for (const part of [e?.code, e?.status, e?.type, e?.message ?? d?.message ?? d?.detail]) {
      if (typeof part === 'string' || typeof part === 'number') {
        const s = String(part).trim();
        if (s) seen.add(s);
      }
    }
    if (seen.size > 0) return [...seen].join(' · ').slice(0, 260);
  } catch {
    // kein JSON
  }
  return raw.replace(/\s+/g, ' ').trim().slice(0, 200);
}

function classifyHttp(status: number, raw: string): AiKind {
  if (status === 429 || status === 402 || status === 413) return 'limit';
  if (/FAILED_PRECONDITION/.test(raw)) return 'region';
  if (status === 401 || status === 403 || (status === 400 && /API key/i.test(raw))) return 'key';
  return 'other';
}

export function describeAttempt(a: AttemptReport): string {
  const status = a.status === null ? 'kein HTTP' : `HTTP ${a.status}`;
  return `Gemini · ${a.model} · ${status} · ${a.message || a.kind}`;
}

export function isSwitchable(status: number | null): boolean {
  return (
    status === 404 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  );
}

export function shouldSwitch(report: AttemptReport): boolean {
  return isSwitchable(report.status) || report.message.startsWith(TIMEOUT_PREFIX);
}

function authHeaders(key: string): Record<string, string> {
  return { 'x-goog-api-key': key };
}

export function modelChain(): string[] {
  const healed = healedGemini?.model ?? null;
  const all = [
    ...(healed ? [healed] : []),
    PRIMARY_GEMINI_MODEL,
    ...FALLBACK_GEMINI_MODELS,
  ];
  const unique = all.filter((m, i) => all.indexOf(m) === i);
  const now = Date.now();
  const ready = unique.filter((m) => (modelBlockedUntil.get(m) ?? 0) <= now);
  return ready.length > 0 ? ready : unique;
}

function pickLiteModel(models: string[]): string | null {
  let best: { name: string; major: number; minor: number } | null = null;
  for (const name of models) {
    const m = name.match(/^gemini-(\d+)(?:\.(\d+))?-flash-lite(?:-\d+)?$/);
    if (!m) continue;
    const major = Number(m[1]);
    const minor = m[2] ? Number(m[2]) : 0;
    const better =
      !best ||
      major > best.major ||
      (major === best.major && minor > best.minor) ||
      (major === best.major && minor === best.minor && name.length < best.name.length);
    if (better) best = { name, major, minor };
  }
  return best ? best.name : null;
}
export async function listGeminiModels(
  keyOverride?: string
): Promise<{ report: AttemptReport; models: string[] }> {
  const key = (keyOverride ?? (await getGeminiApiKey()) ?? '').trim();
  const url = `${GEMINI_BASE}/models?pageSize=200`;
  const t0 = Date.now();
  const make = (
    kind: AiKind | 'ok',
    status: number | null,
    message: string,
    raw = '',
    models: string[] = []
  ) => ({
    report: { model: PRIMARY_GEMINI_MODEL, url, status, kind, ms: Date.now() - t0, message, raw },
    models,
  });

  if (!key) return make('key', null, 'Kein Schlüssel hinterlegt');

  let res: Response;
  try {
    res = await fetch(url, { headers: authHeaders(key) });
  } catch (e) {
    return make('network', null, `Netzwerkfehler: ${String((e as Error)?.message ?? e)}`);
  }

  let full = '';
  try {
    full = await res.text();
  } catch {
    full = '';
  }
  const body = redact(full, key);
  const raw = body.slice(0, RAW_LIMIT);

  if (!res.ok) {
    return make(classifyHttp(res.status, body), res.status, extractReason(body), raw);
  }

  try {
    const json = JSON.parse(full);
    const models = (json?.models ?? [])
      .filter((m: { supportedGenerationMethods?: string[] }) =>
        (m.supportedGenerationMethods ?? []).includes('generateContent')
      )
      .map((m: { name?: string }) => String(m.name ?? '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort();
    return make('ok', res.status, `${models.length} Modelle`, raw, models);
  } catch {
    return make('other', res.status, 'Modellliste ist kein gültiges JSON', raw);
  }
}

export async function healGemini(keyOverride?: string): Promise<string | null> {
  if (healedGemini) return healedGemini.model;
  if (healing) return healing;
  healing = (async () => {
    let model: string | null = null;
    try {
      const out = await Promise.race([
        listGeminiModels(keyOverride),
        sleep(HEAL_TIMEOUT_MS).then(() => null),
      ]);
      if (out && out.report.kind === 'ok') model = pickLiteModel(out.models);
    } catch {
      model = null;
    }
    healedGemini = { model };
    return model;
  })().finally(() => {
    healing = null;
  });
  return healing;
}

export async function verifyGeminiConnection(apiKey: string): Promise<boolean> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return false;
  const { report } = await listGeminiModels(cleanKey);
  return report.kind === 'ok';
}

export interface GeminiAudioJsonRequest {
  apiKey?: string;
  system: string;
  userPrompt: string;
  audioBase64: string;
  mimeType: string;
  responseSchema: Record<string, unknown>;
  temperature?: number;
}

export async function generateAudioJsonWithGemini(
  req: GeminiAudioJsonRequest
): Promise<{ text: string; model: string; ms: number }> {
  const key = (req.apiKey ?? (await getGeminiApiKey()) ?? '').trim();
  const chain = modelChain();
  const urlFor = (model: string) => `${GEMINI_BASE}/models/${model}:generateContent`;
  const t0 = Date.now();
  const reports: AttemptReport[] = [];

  if (!key) {
    throw new AiError('key', 'Kein Gemini API-Key hinterlegt');
  }

  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: req.userPrompt },
          { inlineData: { mimeType: req.mimeType, data: req.audioBase64 } },
        ],
      },
    ],
    generationConfig: {
      temperature: req.temperature ?? 0.1,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: req.responseSchema,
    },
  });

  const attempt = async (model: string): Promise<string | null> => {
    const url = urlFor(model);
    const t1 = Date.now();
    const log = (kind: AiKind, status: number | null, message: string) => {
      reports.push({ model, url, status, kind, ms: Date.now() - t1, message, raw: '' });
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUDIO_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { ...authHeaders(key), 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: payload,
      });
    } catch (e) {
      clearTimeout(timer);
      if (controller.signal.aborted) {
        log('network', null, timeoutMessage(AUDIO_TIMEOUT_MS));
      } else {
        log('network', null, `Netzwerkfehler: ${String((e as Error)?.message ?? e)}`);
      }
      return null;
    }

    let full = '';
    try {
      full = await res.text();
    } catch {
      full = '';
    }
    clearTimeout(timer);
    if (controller.signal.aborted) {
      log('network', null, timeoutMessage(AUDIO_TIMEOUT_MS));
      return null;
    }
    const body = redact(full, key);

    if (!res.ok) {
      log(classifyHttp(res.status, body), res.status, extractReason(body));
      return null;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const json: any = JSON.parse(full);
      const cand = json?.candidates?.[0];
      const text = (cand?.content?.parts ?? [])
        .map((p: { text?: string }) => p.text ?? '')
        .join('');
      if (!text.trim()) {
        const note = cand?.finishReason ? `finishReason ${cand.finishReason}` : 'Leere Antwort';
        log('other', res.status, json?.error ? extractReason(body) : note);
        return null;
      }
      return text;
    } catch {
      log('other', res.status, 'Antwort ist kein gültiges JSON');
      return null;
    }
  };

  for (let i = 0; i < chain.length; i++) {
    if (i > 0) {
      if (Date.now() - t0 + RETRY_WAIT_MS >= TOTAL_TIMEOUT_MS) break;
      await sleep(RETRY_WAIT_MS);
    }
    const text = await attempt(chain[i]);
    if (text) {
      return { text, model: chain[i], ms: Date.now() - t0 };
    }
    const last = reports[reports.length - 1];
    if (!shouldSwitch(last)) break;
    blockModel(chain[i]);
  }

  if (
    reports.length > 0 &&
    reports.every((x) => x.status === 404) &&
    Date.now() - t0 + RETRY_WAIT_MS < TOTAL_TIMEOUT_MS
  ) {
    const healed = await healGemini(key);
    if (healed && !chain.includes(healed)) {
      const text = await attempt(healed);
      if (text) {
        return { text, model: healed, ms: Date.now() - t0 };
      }
    }
  }

  const last = reports[reports.length - 1];
  throw new AiError(last.kind as AiKind, reports.map(describeAttempt).join('\n'), reports);
}
