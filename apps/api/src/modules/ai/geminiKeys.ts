import axios from 'axios';
import { enqueueGeneration } from '../../queues/aiQueue';
import { sendMail, adminEmail, emailEnabled } from '../email/emailService';

/** Only the process making Gemini requests needs these secrets. */
export function geminiKeyPool(): string[] {
  const values = [
    ...(process.env.GEMINI_API_KEYS || '').split(','),
    process.env.GEMINI_API_KEY || '',
    process.env.AI_API_KEY || '',
    // Render updates replace an entire variable. Keep supplemental keys separate and last.
    ...(process.env.GEMINI_BACKUP_API_KEYS || '').split(/[,\r\n]+/)
  ];
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
}

export function geminiConfigured(): boolean {
  return process.env.AI_QUEUE_ENABLED === 'true' || geminiKeyPool().length > 0;
}

export function geminiModel(): string {
  return process.env.AI_MODEL?.trim() || 'gemini-flash-latest';
}

function modelUrl(model: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(model)) throw new Error('Invalid Gemini model name.');
  return 'https://generativelanguage.googleapis.com/v1beta/models/' + model;
}

function requestOptions(key: string, timeout: number) {
  return { headers: { 'x-goog-api-key': key }, timeout, maxRedirects: 0 };
}

// An Axios error carries the credential, request body and potentially a provider echo.
// Preserve only the HTTP status used by the model fallback and worker retry logic.
function safeError(status: number | undefined) {
  return Object.assign(new Error(status ? 'Gemini request failed (HTTP ' + status + ').' : 'Gemini request failed.'),
    { response: { status } });
}

function statusOf(error: any): number | undefined {
  const status = error?.response?.status;
  return Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}

/** Operator check. No generation, user data or key fragments in the output. */
export async function checkGeminiAccess() {
  const keys = geminiKeyPool();
  if (!keys.length) throw new Error('No Gemini credentials on this process. Check the API or dedicated AI worker.');
  const url = modelUrl(geminiModel());
  const results: string[] = [];
  for (const key of keys) {
    try {
      const { data } = await axios.get(url, requestOptions(key, 10000));
      results.push(Array.isArray(data?.supportedGenerationMethods) && data.supportedGenerationMethods.includes('generateContent')
        ? 'OK' : 'Model does not advertise generateContent');
    } catch (error) {
      results.push(safeError(statusOf(error)).message);
    }
  }
  return results;
}

// Quotas can differ by model. Authentication failures apply to all models.
const cooldowns = new Map<string, number>();
const quotaScope = (key: string, model: string) => key + '\0' + model;
const alerts = new Map<string, number>();
let cursor = 0;

function pauseCredential(key: string, model: string, slot: number, status: number, retryAfter: unknown) {
  const now = Date.now();
  const header = String(retryAfter ?? '').trim();
  const until = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  const resumeAt = Number.isFinite(until) && until > now ? until : now + 60000;
  cooldowns.set(status === 429 ? quotaScope(key, model) : key, resumeAt);
  if ((alerts.get(key) || 0) > now) return;
  alerts.set(key, now + 3600000);
  const summary = 'Gemini credential ' + slot + ' returned HTTP ' + status;
  console.warn('[Gemini] ' + summary);
  if (emailEnabled()) {
    const advice = status === 429
      ? 'Check project usage and limits in Google AI Studio. Keys from the same project share quota.'
      : 'Check the credential and API restrictions in Google AI Studio. Replace revoked credentials on the server.';
    void sendMail(adminEmail(), '[DivineCode] ' + summary, summary, advice).catch(() => {
      console.warn('[Gemini] Could not deliver the configuration alert.');
    });
  }
}

export async function geminiGenerateContent(model: string, body: unknown, timeoutMs = 45000): Promise<any> {
  if (process.env.AI_QUEUE_ENABLED === 'true') return enqueueGeneration(model, body, timeoutMs);
  return generateDirect(model, body, timeoutMs);
}

export async function generateDirect(model: string, body: unknown, timeoutMs: number) {
  const url = modelUrl(model) + ':generateContent';
  const end = Date.now() + timeoutMs;
  const keys = geminiKeyPool();
  if (!keys.length) throw new Error('Gemini is unavailable.');
  let lastStatus: number | undefined;
  const rotate = process.env.GEMINI_ROUND_ROBIN === 'true';
  const start = rotate ? cursor % keys.length : 0;
  if (rotate) cursor = (start + 1) % keys.length;
  for (let offset = 0; offset < keys.length; offset++) {
    const index = (start + offset) % keys.length;
    const key = keys[index];
    const scope = quotaScope(key, model);
    if ((cooldowns.get(key) || 0) > Date.now()) {
      lastStatus ??= 401;
      continue;
    }
    if ((cooldowns.get(scope) || 0) > Date.now()) {
      lastStatus = 429;
      continue;
    }
    const remaining = end - Date.now();
    if (remaining <= 0) throw new Error('AI request timed out.');
    try {
      const { data } = await axios.post(url, body, requestOptions(key, remaining));
      // A concurrent request may have set a newer cooldown while this one was in flight.
      if ((cooldowns.get(key) || 0) <= Date.now()) cooldowns.delete(key);
      if ((cooldowns.get(scope) || 0) <= Date.now()) cooldowns.delete(scope);
      return data;
    } catch (error: any) {
      const status = statusOf(error);
      const details = error?.response?.data?.error?.details;
      const invalidKey = status === 400 && Array.isArray(details) &&
        details.some(item => item?.reason === 'API_KEY_INVALID');
      if (status !== 429 && status !== 401 && !invalidKey) throw safeError(status);
      lastStatus = status;
      pauseCredential(key, model, index + 1, status, error?.response?.headers?.['retry-after']);
    }
  }
  throw safeError(lastStatus);
}
