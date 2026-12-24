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
  const browser=typeof window!=='undefined';
  const local=isLocalHost(hostname) || (browser ? isLocalHost(window.location.hostname) : isLocalHost(process.env.NEXTAUTH_URL));
  const configured=process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  // The public setting is an origin. Accept a copied /api/v2 URL without doubling the prefix.
  if(configured){
    try{
      const url=new URL(configured);
      if(!['https:','http:'].includes(url.protocol)||url.username||url.password||
          !/^\/(?:api(?:\/v2)?)?\/*$/.test(url.pathname) || url.search || url.hash)throw Error();
      if(!local || isLocalHost(url.hostname)){
        if(!browser && url.hostname==='localhost')url.hostname='127.0.0.1';
        return url.origin;
      }
    }catch{throw new Error('Check NEXT_PUBLIC_API_BASE_URL. Use an HTTP or HTTPS origin.');}
  }
  if(local || !browser)return browser?'http://localhost:4000':'http://127.0.0.1:4000';
  return window.location.origin;
}

let pendingToken: Promise<string | null> | null = null;

interface FetchOptions extends RequestInit { requireAuth?: boolean; requireVerifiedAuth?: boolean; }

async function requestToken(): Promise<string | null> {
  if (pendingToken) return pendingToken;
  pendingToken = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch('/api/auth/api-token', { cache: 'no-store', signal:controller.signal });
      return res.ok ? (await res.json()).token || null : null;
    } catch { return null; } finally { clearTimeout(timer); }
  })();
  try { return await pendingToken; } finally { pendingToken = null; }
}

// A screen can leave while another still needs the same session token.
function getApiToken(signal?:AbortSignal|null):Promise<string|null> {
  if (!signal) return requestToken();
  return new Promise((resolve,reject)=>{
    const cancel=()=>reject(new DOMException('Request cancelled','AbortError'));
    if(signal.aborted){cancel();return;}
    signal.addEventListener('abort',cancel,{once:true});
    requestToken().then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel));
  });
}

function waitForRetry(delay:number,signal?:AbortSignal|null) {
  return new Promise<void>((resolve,reject)=>{
    const cancel=()=>{clearTimeout(timer);reject(new DOMException('Retry cancelled','AbortError'));};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},delay);
    if(signal?.aborted)cancel();
    else signal?.addEventListener('abort',cancel,{once:true});
  });
}

export async function fetchApiResponse(url: string, options: RequestInit = {}) {
  const base = getApiBaseUrl();
  const target = new URL(url, base);
  if (target.origin !== new URL(base).origin) throw new Error('Unexpected API origin');
  const headers = new Headers(options.headers);
  for (const key of ['x-user-id', 'x-user-email', 'x-user-name']) headers.delete(key);
  const token = await getApiToken(options.signal);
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
  const { requireAuth = true, requireVerifiedAuth = false, headers: customHeaders, ...restOptions } = options;
  
  const headers = new Headers(customHeaders);
  
  // Set default content type for JSON bodies
  if (restOptions.body && typeof restOptions.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Inject authentication token seamlessly
  if (requireAuth || requireVerifiedAuth) {
    let token = await getApiToken(restOptions.signal);
    // For explicitly protected actions only, fail closed before sending the
    // request if the session-token service cannot supply a usable token.
    const usable = (value:unknown):value is string => typeof value==='string' && /^[A-Za-z0-9._~+\/-]+=*$/.test(value) && value.length<=8192;
    if(requireVerifiedAuth){
      headers.delete('Authorization');
      if(!usable(token)){
        await waitForRetry(200,restOptions.signal);
        token=await getApiToken(restOptions.signal);
      }
      if(!usable(token))throw new ApiError('Could not verify your member session. Reconnect your account before running.',401,{code:'MEMBER_TOKEN_UNAVAILABLE'});
    }
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  // Ensure endpoint format is clean
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${getApiBaseUrl()}${cleanEndpoint}`;

  let response:Response;
  try{
    response=await fetch(url,{...restOptions,headers});
  }catch(e:any){
    if(e.name==='AbortError')throw e;
    const local=isLocalHost(getApiBaseUrl());
    throw new ApiError(local?'Cannot connect to the local API. Start the API and check its health page.':
      'Cannot reach DivineCode. Check your connection and try again.',0,{retryable:true});
  }
  const json=response.headers.get('content-type')?.includes('json');
  const text=await response.text();
  let data:any=text;
  if(json && text){
    try{data=JSON.parse(text);}catch{throw new ApiError('The API returned an incomplete response. Retry shortly.',502,{});}
  }
  if(!response.ok || (!json && /^\s*<(?:!doctype|html)/i.test(text))){
    const reason=typeof data?.error==='string'?data.error:typeof data?.message==='string'?data.message:'';
    const code=response.ok?502:response.status;
    const fallback:Record<number,string>={
      401:'Your session has expired. Sign in again.',
      403:'This action is unavailable for your account.',
      404:'This service route was not found (404). Check the connection before retrying.',
      413:'That upload is too large. Choose a smaller file.',
      429:'Too many requests. Please wait a minute and retry.',
      502:'The API returned an unexpected response. Check the API address or retry shortly.',
      503:'This service is temporarily unavailable. Please retry shortly.',
      504:'The server took too long. Please try again.'
    };
    if(code===404 && (!reason || data?.code==='UNKNOWN_API_ROUTE')){
      const sameOrigin=typeof window!=='undefined' && getApiBaseUrl()===window.location.origin;
      throw new ApiError(sameOrigin?'The website could not find its API route (404). Check the API address.':fallback[404],
        404,{code:'UNKNOWN_API_ROUTE',retryable:false});
    }
    throw new ApiError(reason||fallback[code]||'Could not complete the request (HTTP '+code+').',code,data);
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
      await waitForRetry(delayMs,options.signal);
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