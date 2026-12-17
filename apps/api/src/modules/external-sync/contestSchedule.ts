import axios from 'axios';

type Schedule = { id:number; name:string; startTimeSeconds:number; durationSeconds:number }[];
let schedule: Schedule = [];
let checked = 0;
let retryAt = 0;
let pending: Promise<void> | undefined;

// Deduplicate overlapping home page visits and keep a short outage from creating a retry storm.
export async function upcomingContests() {
  if (Date.now() >= retryAt) {
    pending ??= axios.get('https://codeforces.com/api/contest.list?gym=false',
      { timeout:8000, maxRedirects:0, maxContentLength:12*1024*1024 }).then(({data}) => {
        if (data?.status !== 'OK' || !Array.isArray(data.result)) throw new Error('Schedule unavailable');
        schedule = data.result.filter((c:any) => c?.phase === 'BEFORE' && Number.isSafeInteger(c.id)
          && typeof c.name === 'string' && Number.isSafeInteger(c.startTimeSeconds))
          .sort((a:any,b:any) => a.startTimeSeconds-b.startTimeSeconds)
          .slice(0,10).map(({ id, name, startTimeSeconds, durationSeconds }) => ({ id, name, startTimeSeconds, durationSeconds }));
        checked = Date.now();
        retryAt = checked + 300_000;
      }).catch(() => { retryAt = Date.now()+60_000; }).finally(() => { pending=undefined; });
    await pending;
  }
  const age = Date.now()-checked;
  const success = Boolean(checked) && age < 3600_000;
  return { success, stale: success && age >= 300_000, contests:success ? schedule.filter(c => c.startTimeSeconds*1000 > Date.now()).slice(0,5) : [] };
}
