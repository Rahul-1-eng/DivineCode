import { Platform } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { estimateUnifiedRating } from '../ratings/recommendationMath';
import axios from 'axios';

const options = { timeout: 9000, maxRedirects: 0 };
type Stats = { rating: number | null; maxRating: number | null };
const supported: Platform[] = [Platform.CODEFORCES, Platform.LEETCODE, Platform.ATCODER, Platform.CODECHEF];

function rating(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 100000) {
    throw new Error('Unexpected platform rating');
  }
  return value;
}

async function fetchStats(platform: Platform, handle: string): Promise<Stats> {
  const id = encodeURIComponent(handle);
  if (platform === Platform.CODEFORCES) {
    const {data} = await axios.get('https://codeforces.com/api/user.info?handles=' + id, options);
    const profile = data?.result?.[0];
    if (data?.status !== 'OK' || profile?.handle?.toLowerCase() !== handle.toLowerCase()) {
      throw new Error('Profile unavailable');
    }
    // Codeforces omits both numbers until the first rated contest.
    if (profile.rating == null && profile.maxRating == null) return {rating:null, maxRating:null};
    return {rating:rating(profile.rating), maxRating:rating(profile.maxRating ?? profile.rating)};
  }
  if (platform === Platform.LEETCODE) {
    const {data} = await axios.post('https://leetcode.com/graphql', {
      query: 'query userStats($username: String!) { matchedUser(username: $username) { submitStatsGlobal { acSubmissionNum { difficulty count } } } }',
      variables: { username: handle }
    }, {...options, headers: { 'Content-Type': 'application/json', Referer: 'https://leetcode.com' }});
    const stats = data?.data?.matchedUser?.submitStatsGlobal?.acSubmissionNum;
    const count = rating(stats?.find((s:any)=>s.difficulty === 'All')?.count);
    // This is the existing solved-count estimate, not an official LeetCode rating.
    return {rating:Math.round(1200 + count * 1.5), maxRating:null};
  }
  if (platform === Platform.ATCODER) {
    const {data} = await axios.get('https://atcoder.jp/users/' + id + '/history/json', options);
    if (!Array.isArray(data)) throw new Error('History unavailable');
    const history = data.filter(row=>row.IsRated !== false).map(row=>rating(row.NewRating));
    return history.length ? {rating:history[history.length-1], maxRating:Math.max(...history)}
      : {rating:null, maxRating:null};
  }
  const {data} = await axios.get('https://www.codechef.com/users/' + id, {
    ...options, headers:{'User-Agent':'Mozilla/5.0 (compatible; DivineCode)'}
  });
  const match = String(data).match(/class="rating-number"[^>]*>\s*(\d{3,4})/);
  if (!match) throw new Error('Rating unavailable');
  return {rating:rating(Number(match[1])), maxRating:null};
}

const fields = {id:true, platform:true, handle:true, rating:true, maxRating:true, status:true,
  verifiedAt:true, lastSyncAt:true, updatedAt:true} as const;

export async function syncUserRatings(userId: string) {
  const before = await prisma.externalHandle.findMany({
    where: {userId, platform:{in:supported}}, select:fields
  });
  // One request per distinct provider. Never hold a database connection while waiting for the network.
  const fetched = await Promise.all(before.map(async h=>{
    try {
      return await fetchStats(h.platform,h.handle);
    } catch (err) {
      const status = axios.isAxiosError(err) ? err.response?.status ?? 'network' : 'no data';
      console.warn('[Profile sync]', h.platform, status);
      return null;
    }
  }));
  const results = await Promise.all(before.map(async (h,i)=>{
      const stats = fetched[i];
      if (!stats) return {platform:h.platform, updated:false};
      // A late response must never overwrite a newer sync or a replacement handle.
      const saved = await prisma.externalHandle.updateMany({
        where:{id:h.id, userId, handle:h.handle, updatedAt:h.updatedAt},
        data:{...stats, lastSyncAt:new Date()}
      });
      return {platform:h.platform, updated:saved.count === 1};
  }));
  const handles = await prisma.externalHandle.findMany({where:{userId}, select:fields});
  // Keep the last known values of temporarily unreachable platforms. A site's
  // estimate never writes to the contest rating or its history.
  const scores = handles.flatMap(h=>supported.includes(h.platform) && h.rating != null && h.rating > 0
    ? [h.rating + (h.platform === Platform.ATCODER ? 400 : 0)] : []);
  const updated = results.filter(r=>r.updated).map(r=>r.platform);
  const unavailable = results.filter(r=>!r.updated).map(r=>r.platform);
  let globalRating: number | null = null;
  if (updated.length && scores.length) {
    globalRating = estimateUnifiedRating(...scores);
    await prisma.user.update({where:{id:userId},data:{globalRating}});
  } else {
    globalRating = (await prisma.user.findUnique({where:{id:userId}, select:{globalRating:true}}))?.globalRating ?? null;
  }
  return {globalRating, handles, updated, unavailable};
}
