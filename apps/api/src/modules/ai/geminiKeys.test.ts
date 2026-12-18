import axios from 'axios';
import { enqueueGeneration } from '../../queues/aiQueue';
import { sendMail } from '../email/emailService';
import { generateToughTestCases } from './aiService';
import { checkGeminiAccess, geminiConfigured, geminiKeyPool, generateDirect } from './geminiKeys';

jest.mock('axios', () => ({ get: jest.fn(), post: jest.fn() }));
jest.mock('../../queues/aiQueue', () => ({ enqueueGeneration: jest.fn() }));
jest.mock('../email/emailService', () => ({
  emailEnabled: () => true, adminEmail: () => 'ops@example.org',
  sendMail: jest.fn().mockResolvedValue(true)
}));

const get = jest.mocked(axios.get);
const post = jest.mocked(axios.post);
const env = process.env;
const model = 'gemini-flash-latest';
const base = 'https://generativelanguage.googleapis.com/v1beta/models/' + model;
const prompt = { contents: [{ parts: [{ text: 'private prompt' }] }] };

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...env, GEMINI_ROUND_ROBIN: 'false', GEMINI_API_KEY: '', GEMINI_API_KEYS: '', GEMINI_BACKUP_API_KEYS: '', AI_API_KEY: '', AI_MODEL: model, AI_QUEUE_ENABLED: 'false' };
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  process.env = env;
  jest.restoreAllMocks();
});

it('trims, deduplicates and preserves the priority of all supported variables', () => {
  expect(geminiConfigured()).toBe(false);
  Object.assign(process.env, { GEMINI_API_KEYS: ' , first,second, first,', GEMINI_API_KEY: 'second', AI_API_KEY: 'third' });
  expect(geminiKeyPool()).toEqual(['first', 'second', 'third']);
});

it('uses the Google header on a fixed origin and prevents credential forwarding', async () => {
  process.env.GEMINI_API_KEY = 'header-fixture';
  post.mockResolvedValueOnce({ data: { ok: true } });
  await expect(generateDirect(model, prompt, 5000)).resolves.toEqual({ ok: true });
  expect(post).toHaveBeenCalledWith(base + ':generateContent', prompt, {
    headers: { 'x-goog-api-key': 'header-fixture' }, maxRedirects: 0, timeout: expect.any(Number)
  });
  await expect(generateDirect('../other?x=1', prompt, 5000)).rejects.toThrow('Invalid Gemini model');
  expect(post).toHaveBeenCalledTimes(1);
});

it('retains retry status without returning request data, authorization or provider text', async () => {
  process.env.GEMINI_API_KEYS = 'secret-fixture,unused';
  post.mockRejectedValueOnce({
    message: 'secret-fixture', config: { headers: { 'x-goog-api-key': 'secret-fixture' }, data: prompt },
    response: { status: 503, data: { error: { message: 'echo secret-fixture' } } }
  });
  const error = await generateDirect(model, prompt, 5000).catch(e => e);
  expect(error.response.status).toBe(503);
  expect(error.config).toBeUndefined();
  expect(JSON.stringify(error) + error.stack).not.toMatch(/secret-fixture|private prompt/);
  expect(post).toHaveBeenCalledTimes(1);
});

it('backs off on a quota error without leaking key fragments or blocking other models', async () => {
  process.env.GEMINI_API_KEY = 'test-secret-tail';
  post.mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': '30' } } })
    .mockResolvedValueOnce({ data: 'ok' });
  await expect(generateDirect(model, prompt, 5000)).rejects.toMatchObject({ response: { status: 429 } });
  await expect(generateDirect(model, prompt, 5000)).rejects.toMatchObject({ response: { status: 429 } });
  await expect(generateDirect('other-model', prompt, 5000)).resolves.toBe('ok');
  expect(post).toHaveBeenCalledTimes(2);
  expect(sendMail).toHaveBeenCalledTimes(1);
  expect(JSON.stringify([jest.mocked(sendMail).mock.calls, jest.mocked(console.warn).mock.calls])).not.toMatch(/test|tail|private prompt/);
});

it('uses a configured backup on a rejected key and skips the rejected key while cooling down', async () => {
  process.env.GEMINI_API_KEYS = 'retired,replacement';
  post.mockRejectedValueOnce({ response: { status: 400, data: { error: { details: [{ reason: 'API_KEY_INVALID' }] } } } })
    .mockResolvedValueOnce({ data: 'ok' }).mockResolvedValueOnce({ data: 'ok' });
  await expect(generateDirect(model, prompt, 5000)).resolves.toBe('ok');
  await expect(generateDirect(model, prompt, 5000)).resolves.toBe('ok');
  expect(post.mock.calls.map(call => call[2]?.headers?.['x-goog-api-key'])).toEqual(['retired', 'replacement', 'replacement']);
});

it('checks only metadata on the server and never echoes error text', async () => {
  await expect(checkGeminiAccess()).rejects.toThrow('No Gemini credentials');
  process.env.GEMINI_API_KEYS = 'credential-a,credential-b';
  get.mockResolvedValueOnce({ data: { supportedGenerationMethods: ['generateContent'] } })
    .mockRejectedValueOnce({ response: { status: 403, data: 'credential-b' } });
  await expect(checkGeminiAccess()).resolves.toEqual(['OK', 'Gemini request failed (HTTP 403).']);
  expect(get).toHaveBeenCalledWith(base, { headers: { 'x-goog-api-key': 'credential-a' }, maxRedirects: 0, timeout: 10000 });
  expect(post).not.toHaveBeenCalled();
});

it('allows a queue producer with no credential to request test generation', async () => {
  process.env.AI_QUEUE_ENABLED = 'true';
  expect(geminiConfigured()).toBe(true);
  const cases = [{ input: '1', expectedOutput: '2' }];
  jest.mocked(enqueueGeneration).mockResolvedValueOnce({ candidates: [{ content: { parts: [{ text: JSON.stringify(cases) }] } }] });
  expect(await generateToughTestCases('Add one')).toEqual(cases);
  expect(enqueueGeneration).toHaveBeenCalledWith(model, expect.objectContaining({ contents: expect.any(Array) }), expect.any(Number));
  expect(post).not.toHaveBeenCalled();
});

it('preserves the original list and both legacy variables before eight unique backups', () => {
  const additional = Array.from({ length: 8 }, (_, i) => 'backup-' + i);
  Object.assign(process.env, {
    GEMINI_API_KEYS: 'primary, other',
    GEMINI_API_KEY: 'single',
    AI_API_KEY: 'legacy',
    GEMINI_BACKUP_API_KEYS: 'primary, ' + additional.join('\r\n') + ', backup-0, '
  });
  expect(geminiKeyPool()).toEqual(['primary', 'other', 'single', 'legacy', ...additional]);
  delete process.env.GEMINI_BACKUP_API_KEYS;
  expect(geminiKeyPool()).toEqual(['primary', 'other', 'single', 'legacy']);
});

it('tries the supplemental credential last and returns to the original after Retry-After', async () => {
  const now = Date.UTC(2026, 11, 18, 12);
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  process.env.GEMINI_API_KEYS = 'original-quota';
  process.env.GEMINI_BACKUP_API_KEYS = 'secondary-quota';
  post.mockRejectedValueOnce({ response: { status: 429, headers: { 'retry-after': new Date(now + 120000).toUTCString() } } })
    .mockResolvedValueOnce({ data: 'secondary' })
    .mockResolvedValueOnce({ data: 'secondary' })
    .mockResolvedValueOnce({ data: 'primary' });
  await expect(generateDirect(model, prompt, 3000)).resolves.toBe('secondary');
  clock.mockReturnValue(now + 90000);
  await expect(generateDirect(model, prompt, 3000)).resolves.toBe('secondary');
  clock.mockReturnValue(now + 121000);
  await expect(generateDirect(model, prompt, 3000)).resolves.toBe('primary');
  expect(post.mock.calls.map(call => call[2]?.headers?.['x-goog-api-key'])).toEqual([
    'original-quota', 'secondary-quota', 'secondary-quota', 'original-quota'
  ]);
});

it('does not retry permission denials on the backup list', async () => {
  process.env.GEMINI_API_KEY = 'blocked-credential';
  process.env.GEMINI_BACKUP_API_KEYS = 'unneeded-backup';
  post.mockRejectedValueOnce({ response: { status: 403 } });
  await expect(generateDirect(model, prompt, 3000)).rejects.toMatchObject({ response: { status: 403 } });
  expect(post).toHaveBeenCalledTimes(1);
});

it('keeps a newer quota pause if an earlier concurrent request succeeds late', async () => {
  process.env.GEMINI_API_KEY = 'concurrent-credential';
  let resolve: (data: any) => void;
  post.mockReturnValueOnce(new Promise(accept => { resolve = accept; }))
    .mockRejectedValueOnce({ response: { status: 429 } });
  const earlier = generateDirect(model, prompt, 3000);
  await expect(generateDirect(model, prompt, 3000)).rejects.toMatchObject({ response: { status: 429 } });
  resolve({ data: 'finished' });
  expect(await earlier).toBe('finished');
  await expect(generateDirect(model, prompt, 3000)).rejects.toMatchObject({ response: { status: 429 } });
  expect(post).toHaveBeenCalledTimes(2);
});

it('rotates the starting key only on opt-in and skips keys still cooling down', async () => {
  Object.assign(process.env, { GEMINI_API_KEYS: 'roll-a,roll-b', GEMINI_BACKUP_API_KEYS: 'roll-c' });
  post.mockResolvedValue({ data: {} });
  for (let i = 0; i < 2; i++) await generateDirect(model, prompt, 5000);
  process.env.GEMINI_ROUND_ROBIN = 'true';
  post.mockRejectedValueOnce({ response: { status: 429 } });
  for (let i = 0; i < 4; i++) await generateDirect(model, prompt, 5000);
  expect(post.mock.calls.map(call => call[2]?.headers?.['x-goog-api-key'])).toEqual([
    'roll-a', 'roll-a', 'roll-a', 'roll-b', 'roll-b', 'roll-c', 'roll-b'
  ]);
});
