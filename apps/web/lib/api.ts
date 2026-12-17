/**
 * @file api.ts
 * @author Rahul Kumar Sahoo
 * @description Shared web API helpers that resolve the correct backend origin for local and deployed environments.
 */
import type { Socket } from 'socket.io-client';

// HTTP Host headers include the port; window.location.hostname does not.
function isLocalHost(value?: string | null): boolean {
  if (!value) return false;
  try {
    const host = new URL(value.includes('://') ? value : 'http://' + value.trim()).hostname.toLowerCase();
    return ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(host) || host.endsWith('.local');
  } catch { return false; }
}

function getApiBaseUrl(hostname?: string | null): string {
  // Preserve the browser-side origin used by existing clients and use IPv4 for server-to-server requests.
  if (typeof window !== 'undefined' && (isLocalHost(hostname) || isLocalHost(window.location.hostname))) return 'http://localhost:4000';
  if (isLocalHost(hostname)) return 'http://127.0.0.1:4000';
  if (typeof window === 'undefined' && isLocalHost(process.env.NEXTAUTH_URL)) return 'http://127.0.0.1:4000';
  return process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
}

let pendingToken: Promise<string | null> | null = null;

interface FetchOptions extends RequestInit { requireAuth?: boolean; }

async function getApiToken(): Promise<string | null> {
  if (pendingToken) return pendingToken;
  pendingToken = (async () => {
    try {
      const res = await fetch('/api/auth/api-token', { cache: 'no-store' });
      return res.ok ? (await res.json()).token || null : null;
    } catch { return null; }
  })();
  try { return await pendingToken; } finally { pendingToken = null; }
}

export async function fetchApiResponse(url: string, options: RequestInit = {}) {
  const base = getApiBaseUrl();
  const target = new URL(url, base);
  if (target.origin !== new URL(base).origin) throw new Error('Unexpected API origin');
  const headers = new Headers(options.headers);
  for (const key of ['x-user-id', 'x-user-email', 'x-user-name']) headers.delete(key);
  const token = await getApiToken();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  for (const key of ['viewerId', 'viewerEmail', 'viewerName']) target.searchParams.delete(key);
  return fetch(target.toString(), { ...options, headers });
}

export async function getApiSocketToken(): Promise<string | null> {
  return getApiToken();
}

export function keepSocketAuthFresh(socket: Socket) {
  const timer = setInterval(async () => {
    if (!socket.connected) return;
    const token = await getApiToken();
    if (token && socket.connected) socket.emit('refresh-auth', token);
  }, 8 * 60_000);
  return () => clearInterval(timer);
}

export function getApiBaseUrlForClient(hostname?: string | null): string {
  return getApiBaseUrl(hostname);
}

export async function openSubmissionSocket(submissionId: string): Promise<Socket | null> {
  if (process.env.NEXT_PUBLIC_SUBMISSION_SOCKET_EVENTS_ENABLED !== 'true') return null;
  const token = await getApiToken();
  if (!token) return null;
  const { io } = await import('socket.io-client');

  const socket = io(getApiBaseUrl(), {
    autoConnect: false,
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    reconnectionAttempts: Infinity
  });
  socket.on('connect', () => socket.emit('joinSubmission', submissionId));
  socket.connect();
  return socket;
}

export class ApiError extends Error {
  status: number;
  data: any;
  retryable: boolean;

  constructor(message: string, status: number, data: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
    this.retryable = !!(data && typeof data === 'object' && (data as any).retryable);
  }
}

export async function fetchApi(endpoint: string, options: FetchOptions = {}) {
  const { requireAuth = true, headers: customHeaders, ...restOptions } = options;
  
  const headers = new Headers(customHeaders);
  
  // Set default content type for JSON bodies
  if (restOptions.body && typeof restOptions.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Inject authentication token seamlessly
  if (requireAuth) {
    const token = await getApiToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  // Ensure endpoint format is clean
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${getApiBaseUrl()}${cleanEndpoint}`;

  const response = await fetch(url, {
    ...restOptions,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    throw new ApiError((data as any)?.error || response.statusText || 'API Request Failed', response.status, data);
  }

  return data;
}

export interface RetryOptions {
  maxAttempts?: number;
  initialDelayMs?: number;
  maxDelayMs?: number;
  timeoutMs?: number;
}

function isRetryable(error: unknown) {
  if (error instanceof ApiError) {
    return error.status === 408 || error.status === 429 || error.status >= 500 || error.retryable;
  }
  return error instanceof TypeError || (error instanceof Error && error.name === 'AbortError');
}

export async function fetchApiWithRetry<T = any>(
  endpoint: string,
  options: FetchOptions = {},
  retryOptions: RetryOptions = {}
): Promise<T> {
  const maxAttempts = Math.max(1, retryOptions.maxAttempts ?? 4);
  const maxDelayMs = Math.max(0, retryOptions.maxDelayMs ?? 4000);
  const timeoutMs = Math.max(1, retryOptions.timeoutMs ?? 8000);
  let delayMs = Math.max(0, retryOptions.initialDelayMs ?? 400);

  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const abortFromCaller = () => controller.abort();
    if (options.signal?.aborted) controller.abort();
    else options.signal?.addEventListener('abort', abortFromCaller, { once: true });

    try {
      return await fetchApi(endpoint, { ...options, signal: controller.signal }) as T;
    } catch (error) {
      const timedOut = controller.signal.aborted && !options.signal?.aborted;
      if (options.signal?.aborted || attempt >= maxAttempts || (!timedOut && !isRetryable(error))) throw error;
      await new Promise(resolve => setTimeout(resolve, delayMs));
      delayMs = Math.min(maxDelayMs, Math.max(delayMs * 2, 100));
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', abortFromCaller);
    }
  }
}

export function guestDemosEnabled() {
  return process.env.NEXT_PUBLIC_ENABLE_GUEST_DEMOS !== 'false';
}

export function phase0RecoveryEnabled() {
  return process.env.NEXT_PUBLIC_PHASE0_RECOVERY_ENABLED !== 'false';
}

export async function waitForSubmissionStatus(
  submissionId: string,
  options: { timeoutMs?: number; pollIntervalMs?: number; signal?: AbortSignal; socket?: Socket | null } = {}
) {
  const timeoutMs = options.timeoutMs ?? 120000;
  const pollIntervalMs = options.pollIntervalMs ?? 1500;
  const deadline = Date.now() + timeoutMs;
  let submissionEventReceived = false;
  const onSubmissionJudged = (submission: { id?: string }) => {
    if (submission?.id === submissionId) submissionEventReceived = true;
  };
  options.socket?.on('submission:judged', onSubmissionJudged);

  try {
    while (Date.now() < deadline) {
      if (options.signal?.aborted) throw new DOMException('Submission status wait was cancelled', 'AbortError');
      const result = await fetchApiWithRetry(
        `/api/v2/submissions/${encodeURIComponent(submissionId)}/status`,
        { signal: options.signal },
        { maxAttempts: 3, initialDelayMs: 300, maxDelayMs: 1500, timeoutMs: 8000 }
      );
      if (result?.submission?.status === 'FINISHED' || result?.submission?.status === 'FAILED') return result;
      const delayMs = submissionEventReceived ? 0 : pollIntervalMs;
      submissionEventReceived = false;
      await new Promise<void>((resolve, reject) => {
        const cleanup = () => options.signal?.removeEventListener('abort', abort);
        const timer = setTimeout(() => {
          options.socket?.off('submission:judged', onWake);
          cleanup();
          resolve();
        }, delayMs);
        const abort = () => {
          clearTimeout(timer);
          options.socket?.off('submission:judged', onWake);
          cleanup();
          reject(new DOMException('Submission status wait was cancelled', 'AbortError'));
        };
        const onWake = (submission: { id?: string }) => {
          if (submission?.id !== submissionId) return;
          submissionEventReceived = true;
          clearTimeout(timer);
          options.socket?.off('submission:judged', onWake);
          cleanup();
          resolve();
        };
        options.socket?.on('submission:judged', onWake);
        options.signal?.addEventListener('abort', abort, { once: true });
        if (options.signal?.aborted) abort();
      });
    }
  } finally {
    options.socket?.off('submission:judged', onSubmissionJudged);
  }

  throw new Error('Timed out while waiting for the judge. Your submission may still be processing.');
}