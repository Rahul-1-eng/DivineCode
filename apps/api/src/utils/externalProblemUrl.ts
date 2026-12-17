const hosts = new Set(['codeforces.com', 'www.codeforces.com', 'leetcode.com', 'www.leetcode.com', 'atcoder.jp', 'www.codechef.com', 'codechef.com', 'cses.fi', 'open.kattis.com', 'www.spoj.com', 'spoj.com', 'hackerrank.com', 'www.hackerrank.com']);
export function validateExternalProblemUrl(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 2048) throw new Error('Invalid problem URL');
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.has(url.hostname)) throw new Error('Unsupported coding platform URL');
  url.hash = '';
  return url.toString();
}
export const externalFetchOptions = { timeout: 5000, maxRedirects: 0, maxContentLength: 2 * 1024 * 1024, maxBodyLength: 2 * 1024 * 1024 };
