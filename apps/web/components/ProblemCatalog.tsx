import { useEffect, useMemo, useState } from 'react';
import { fetchApi } from '../lib/api';

export type CatalogProblem = { id: string; title: string; rating: number; tags: string[]; solvedCount: number; url: string };
type Result = { problems: CatalogProblem[]; total: number; nextOffset: number | null; fetchedAt: string; stale: boolean };
export const TOPICS = ['', 'implementation', 'math', 'greedy', 'constructive algorithms', 'brute force', 'binary search', 'sortings', 'two pointers', 'dp', 'graphs', 'dfs and similar', 'trees', 'data structures', 'strings', 'number theory', 'combinatorics', 'bitmasks', 'dsu', 'shortest paths'];
export const LABELS: Record<string,string> = { '': 'All topics', dp: 'Dynamic programming', dsu: 'Disjoint set union', sortings: 'Sorting', 'dfs and similar': 'DFS & traversal' };
const LEVELS = [{ label:'Beginner · 800–1200', min:800,max:1200 }, { label:'Intermediate · 1300–1800', min:1300,max:1800 }, { label:'Advanced · 1900–2400', min:1900,max:2400 }, { label:'Expert · 2500–3500', min:2500,max:3500 }, { label:'All ratings', min:800,max:3500 }];
const control = { padding:'10px 12px', background:'var(--bg-panel-solid)', color:'var(--text-main)', border:'1px solid var(--border-color)', borderRadius:8, minWidth:0, width:'100%', boxSizing:'border-box' as const };
const action = { ...control, width:'auto', fontWeight:600, cursor:'pointer' };

export default function ProblemCatalog({ selectedIds = [], onAdd, showSolve=false }: { selectedIds?: string[]; onAdd?: (problems: CatalogProblem[]) => void; showSolve?:boolean }) {
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState(0);
  const [sort, setSort] = useState('recent');
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const params = useMemo(() => new URLSearchParams({ topic, q, min:String(LEVELS[level].min), max:String(LEVELS[level].max), sort, offset:String(offset), limit:'15' }).toString(), [topic,q,level,sort,offset]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setResult(null);
    const timer = setTimeout(async () => {
      try {
        const data = await fetchApi('/api/v2/problems/catalog?' + params, { requireAuth:false, signal: controller.signal });
        if (!controller.signal.aborted) setResult(data);
      } catch (err: any) {
        if (!controller.signal.aborted) setError(err?.message || 'Could not load Codeforces problems.');
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 280);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [params,reload]);
  const available = (result?.problems || []).filter(p => !selectedIds.includes(p.id));
  const sorted = [...available].sort((a,b) => a.rating - b.rating);
  const picks = sorted.length >= 3 ? [sorted[0], sorted[Math.floor(sorted.length / 2)], sorted[sorted.length-1]] : sorted;

  return <section aria-label="Codeforces problem recommendations" style={{ color:'var(--text-main)', minWidth:0 }}>
    <div style={{ marginBottom:18 }}>
      <h2 style={{ margin:'0 0 6px', fontSize:22 }}>Find practice problems</h2>
      <p style={{ margin:0, color:'var(--text-muted)', fontSize:14 }}>Choose a topic and rating band from the Codeforces problemset. {onAdd ? 'Select up to 26 problems for a contest; submissions are made on Codeforces.' : 'Open problems on Codeforces to solve them.'}</p>
    </div>
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,170px),1fr))', gap:12, marginBottom:16 }}>
      <label style={{ fontSize:13, color:'var(--text-muted)' }}>Topic<select style={control} value={topic} onChange={e=>{setTopic(e.target.value);setOffset(0);}}>{TOPICS.map(t=><option key={t} value={t}>{LABELS[t] || t}</option>)}</select></label>
      <label style={{ fontSize:13, color:'var(--text-muted)' }}>Rating band<select style={control} value={level} onChange={e=>{setLevel(Number(e.target.value));setOffset(0);}}>{LEVELS.map((l,i)=><option key={i} value={i}>{l.label}</option>)}</select></label>
      <label style={{ fontSize:13, color:'var(--text-muted)' }}>Sort<select style={control} value={sort} onChange={e=>{setSort(e.target.value);setOffset(0);}}><option value="recent">Recent contests</option><option value="popular">Most solved</option><option value="difficulty">Easiest first</option></select></label>
      <label style={{ fontSize:13, color:'var(--text-muted)' }}>Search<input style={control} placeholder="Problem name or ID" value={q} maxLength={100} onChange={e=>{setQ(e.target.value);setOffset(0);}}/></label>
    </div>
    {loading && <div role="status" style={{ ...control,padding:20,color:'var(--text-muted)' }}>Loading current Codeforces catalog…</div>}
    {error && <div role="alert" style={{ ...control,padding:16 }}><p style={{margin:'0 0 10px'}}>{error}</p><button style={action} onClick={()=>setReload(n=>n+1)}>Retry</button></div>}
    {!loading && result && <>
      <div style={{ display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',justifyContent:'space-between',marginBottom:10 }}>
        <div style={{ fontSize:12,color:'var(--text-muted)' }}>{result.total.toLocaleString('en-US')} matches · {result.stale ? 'Cached copy' : 'Catalog fetched'} {new Date(result.fetchedAt).toLocaleString()}</div>
        <div style={{ display:'flex',gap:8,flexWrap:'wrap' }}>
          {onAdd && picks.length>0 && <button style={action} disabled={selectedIds.length>=26} onClick={()=>onAdd(picks)}>Add {picks.length} across this page's rating range</button>}
          <button style={action} onClick={()=>setReload(n=>n+1)}>Refresh results</button>
        </div>
      </div>
      {result.problems.length===0 && <p style={{color:'var(--text-muted)'}}>No matching problems. Try a wider rating band or another topic.</p>}
      <div style={{display:'grid', gap:8}}>
        {result.problems.map(p=><article key={p.id} style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap', padding:'12px 14px', border:'1px solid var(--border-color)', borderRadius:10, background:'var(--bg-card)' }}>
          <div style={{flex:'1 1 180px',minWidth:0}}>
            <a href={p.url} target="_blank" rel="noreferrer noopener" style={{color:'var(--text-main)',fontWeight:650,textDecoration:'underline',overflowWrap:'anywhere'}}>{p.id} · {p.title}</a>
            <div style={{fontSize:12,color:'var(--text-muted)',marginTop:5,overflowWrap:'anywhere'}}>{p.tags.slice(0,5).join(' · ')}</div>
          </div>
          <div style={{minWidth:70,fontSize:13}}><strong>{p.rating}</strong><div style={{fontSize:11,color:'var(--text-muted)'}}>{p.solvedCount.toLocaleString('en-US')} solves</div></div>
          {onAdd && <button style={{...action,opacity:selectedIds.includes(p.id)?0.55:1}} disabled={selectedIds.includes(p.id)||selectedIds.length>=26} onClick={()=>onAdd([p])}>{selectedIds.includes(p.id)?'Added':'Add'}</button>}
          {(!onAdd||showSolve) && <a style={{...action,textDecoration:'none'}} href={p.url} target="_blank" rel="noreferrer noopener">Solve</a>}
        </article>)}
      </div>
      <div style={{display:'flex',gap:10,justifyContent:'space-between',marginTop:15,alignItems:'center'}}>
        <button style={action} disabled={offset===0} onClick={()=>setOffset(n=>Math.max(0,n-15))}>Previous</button>
        <span style={{fontSize:13,color:'var(--text-muted)'}}>{result.total ? offset+1 : 0}–{offset+result.problems.length}</span>
        <button style={action} disabled={result.nextOffset===null} onClick={()=>setOffset(result.nextOffset ?? offset)}>Next</button>
      </div>
      <p style={{ color:'var(--text-muted)',fontSize:12 }}>Recent order uses contest IDs; ratings and solve counts reflect the fetched source. The server refreshes the catalog periodically.</p>
    </>}
  </section>;
}
