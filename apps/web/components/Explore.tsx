import Icon from './Icon';
import ToolArtwork from './ToolArtwork';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {motion,useReducedMotion} from 'framer-motion';
import {groups,prioritizedFeatures,searchKey} from '../lib/destinations';
import css from './Explore.module.css';

const storageKey='dc:tool-shortcuts';

export function useShortcuts(){
  const [pins,setPins]=useState<string[]>([]);
  const [notice,notify]=useState('');
  useEffect(()=>{
    function sync(){
      try {
        const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');
        const valid=Array.isArray(saved)?saved.filter((href:unknown)=>prioritizedFeatures.some(f=>f.href===href)):[];
        setPins(Array.from(new Set<string>(valid)).slice(0,3));
      } catch {setPins([]);}
    }
    sync();
    const onStorage=(event:StorageEvent)=>{if(!event.key||event.key===storageKey)sync();};
    window.addEventListener('storage',onStorage);
    return ()=>window.removeEventListener('storage',onStorage);
  },[]);
  function toggle(href:string){
    const remove=pins.includes(href);
    if(!remove&&pins.length===3){notify('You have three shortcuts. Unstar a tool to make room.');return;}
    const next=remove?pins.filter(item=>item!==href):[...pins,href];
    setPins(next);
    try{
      localStorage.setItem(storageKey,JSON.stringify(next));
      notify(remove?'Shortcut removed.':'Saved to the top of your home page on this device.');
    }catch{notify('Changes will last until you leave this page.');}
  }
  return {pins,notice,toggle};
}

export function Shortcuts({pins}:{pins:string[]}){
  if(!pins.length)return null;
  return <nav aria-label="Your shortcuts" className={css.shortcuts}>
    <strong><Icon name="star" size={16} filled/> Shortcuts</strong>
    {pins.map(href=>{
      const feature=prioritizedFeatures.find(f=>f.href===href);
      return feature&&<Link key={href} href={href} prefetch={false}>{feature.title}</Link>;
    })}
  </nav>;
}

export default function Explore({pins,notice,toggle}:ReturnType<typeof useShortcuts>){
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
    <p role="status" className={css.tip}>{notice||'Star up to three tools for quick access on this device.'}</p>
    <div className={css.grid}>
      {shown.map((f,i)=><motion.div key={f.href} className={css.tile} data-group={Object.keys(groups).find(g=>groups[g].includes(f.href))} layout={reduced?false:'position'}
        initial={reduced?false:{y:10}} animate={{y:0}} transition={{duration:.22,delay:Math.min(i,4)*.03}}>
        <Link href={f.href} className={css.card} prefetch={false}>
          <ToolArtwork href={f.href}/>
          <small className={css.category}>{Object.keys(groups).find(g=>groups[g].includes(f.href))||'Explore'}</small>
          <h3>{f.title}</h3><p>{f.text}</p><span className={css.open} aria-hidden="true">Open tool <span>↗</span></span>
        </Link>
        <button className={css.pin} aria-pressed={pins.includes(f.href)} aria-label={'Favorite '+f.title}
          title={pins.includes(f.href)?'Remove shortcut':'Add shortcut'} onClick={()=>toggle(f.href)}>
          <Icon name="star" size={20} filled={pins.includes(f.href)}/>
        </button>
      </motion.div>)}
    </div>
    {!shown.length&&<p>No tools match. <button onClick={()=>{type('');change('All')}}>Clear filters</button></p>}
  </section>;
}
