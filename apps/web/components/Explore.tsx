import {useState} from 'react';
import Link from 'next/link';
import {motion,useReducedMotion} from 'framer-motion';
import {groups,prioritizedFeatures,searchKey} from '../lib/destinations';
import css from './Explore.module.css';

const icons:Record<string,string>={
  '/training':'M4 19V5M4 19H20M7 14l4-5 3 3 6-8M15 4h5v5',
  '/contests':'M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3q0 6 5 6M17 6h4q0 6-5 6M12 14v6M8 20h8',
  '/duel':'M3 3l4 1 13 15-1 1L4 7ZM14 18l4-4M21 3l-4 1-3 4M21 3l-1 4-4 3M8 14l-5 5 2 2 5-5M6 14l4 4',
  '/recruiter':'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v3M9 21h6',
  '/incident-room':'M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8 12l3 3 5-6',
  '/resume':'M5 3h10l4 4v14H5ZM14 3v5h5M9 12h6M9 16h4',
  '/clubs':'M3 20v-2a6 6 0 0 1 12 0v2M5 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0M16 4q6 3 0 7M17 13q5 1 4 7',
  '/project-mentor':'M4 6l8-4 8 4v12l-8 4-8-4ZM4 6l8 5 8-5M12 11v11',
  '/interview':'M4 4h16v13H9l-5 4ZM8 9h8M8 13h5',
  '/contests/create':'M4 5h16v15H4ZM8 3v4M16 3v4M4 10h16M12 13v4M10 15h4',
  '/practice':'M4 4h16v16H4ZM8 9l3 3-3 3M13 15h3',
  '/recruiter/book':'M3 6h12v12H3ZM15 10l6-3v10l-6-3',
  '/community':'M3 6q4-3 9 0 5-3 9 0v14q-4-3-9 0-5-3-9 0ZM12 6v14',
  '/judge':'M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18'
};
export default function Explore(){
  const [group,change]=useState('All');
  const [query,type]=useState('');
  const reduced=useReducedMotion();
  const shown=prioritizedFeatures.filter(f=>(group==='All'||groups[group].includes(f.href))
    &&searchKey(f.title+' '+f.text).includes(searchKey(query)));
  return <section className={css.section} aria-labelledby="explore-title">
    <div className={css.top}>
      <h2 id="explore-title">Explore DivineCode</h2>
      <input type="search" value={query} aria-label="Find a tool" placeholder="Find a tool…" onChange={e=>type(e.target.value)}/>
    </div>
    <div className={css.top}>
      <div className={css.tabs} role="group" aria-label="Filter tools">
        {['All',...Object.keys(groups)].map(name=><button key={name} aria-pressed={name===group} onClick={()=>change(name)}>{name}</button>)}
      </div>
      <span aria-live="polite">{shown.length} {shown.length===1?'tool':'tools'}</span>
    </div>
    <div className={css.grid}>
      {shown.map((f,i)=><motion.div key={f.href} layout={reduced?false:'position'}
        initial={reduced?false:{y:10}} animate={{y:0}} transition={{duration:.22,delay:Math.min(i,4)*.03}}>
        <Link href={f.href} className={css.card} prefetch={false}>
          <div className={css.mark} aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[f.href]}/></svg>
            <span>↗</span>
          </div>
          <h3>{f.title}</h3><p>{f.text}</p>
        </Link>
      </motion.div>)}
    </div>
    {!shown.length&&<p>No tools match. <button onClick={()=>{type('');change('All')}}>Clear filters</button></p>}
  </section>;
}
