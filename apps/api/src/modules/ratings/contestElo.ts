export type EloEntry = { id:string; teamId:string|null; rating:number; rank:number };

// A teammate is never an opponent. Keep the final payout and live estimate on the same rule.
export function contestElo(me:EloEntry, field:EloEntry[]) {
  let expected = 0, wins = 0, draws = 0, opponents = 0;
  for (const other of field) {
    if (other.id === me.id || (me.teamId && me.teamId === other.teamId)) continue;
    opponents++;
    expected += 1/(1+10**((other.rating-me.rating)/400));
    if (other.rank > me.rank) wins++;
    if (other.rank === me.rank) draws++;
  }
  const change = Math.round(32*(wins+draws/2-expected)/Math.max(1,opponents));
  const after = opponents ? Math.max(100,me.rating+change) : me.rating;
  return {before:me.rating, after, delta:after-me.rating, opponents,wins,draws,expected};
}

// Place one team (or solo entrant) in a distinct finishing position. Preserve
// the number of opposing players in every team when evaluating a hypothetical.
export function placementCurve(me:EloEntry,field:EloEntry[],estimate=contestElo(me,field)) {
  const groups=new Map<string,{rank:number;size:number}>();
  for (const row of field) {
    if(row.id===me.id || (me.teamId && me.teamId===row.teamId)) continue;
    const key=row.teamId ? 'team:'+row.teamId : 'solo:'+row.id;
    const group=groups.get(key) ?? {rank:row.rank,size:0};
    group.size++;
    groups.set(key,group);
  }
  const ordered=[...groups].sort((a,b)=>a[1].rank-b[1].rank || a[0].localeCompare(b[0]));
  let below=estimate.opponents;
  const delta=()=>Math.max(100-me.rating,Math.round(32*(below-estimate.expected)/Math.max(1,estimate.opponents)));
  const curve=[delta()];
  for(const [,g] of ordered) { below-=g.size; curve.push(delta()); }
  return curve;
}
