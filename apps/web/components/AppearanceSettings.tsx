import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useTheme } from 'next-themes';

export function atmosphereAt(date: Date): { key: string; name: string } {
  const month = date.getMonth()+1, day = date.getDate();
  if ((month===1 && day===26) || (month===8 && day===15)) return { key:'india', name:month===1?'Republic Day':'Independence Day' };
  if (month===1 && day===1) return { key:'newyear',name:'New Year' };
  if (month===12 && day===25) return { key:'winter',name:'Christmas' };
  const hour = date.getHours();
  if (hour>=5 && hour<10) return {key:'morning',name:'Morning'};
  if (hour>=10 && hour<17) return {key:'day',name:'Daytime'};
  if (hour>=17 && hour<21) return {key:'evening',name:'Evening'};
  return {key:'night',name:'Night'};
}

const SCENE='dc:landscape';
const scenes:Record<string,string>={auto:'Local time & special days',morning:'Dawn',day:'Clear day',evening:'Sunset',night:'Stargazing',rain:'Monsoon',lamps:'Diwali lights',color:'Holi colours',winter:'Snowfall'};
const MOTION = 'divinecode-scenery-motion';
const STORAGE = 'divinecode-adaptive-background';
export default function AppearanceSettings({ inline=false }: { inline?:boolean }) {
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [scene,setScene]=useState('auto');
  const [moving,setMoving] = useState(true);
  const [adaptive, setAdaptive] = useState(true);
  const [name, setName] = useState('Adaptive');
  useEffect(() => {
    setMounted(true);
    try{const selected=localStorage.getItem(SCENE);if(selected && Object.prototype.hasOwnProperty.call(scenes,selected))setScene(selected);}catch{}
    try { setMoving(localStorage.getItem(MOTION)!=='off'); setAdaptive(localStorage.getItem(STORAGE)!=='off'); } catch {}
    const sync = (e:StorageEvent) => { if(e.key===SCENE)setScene(e.newValue&&Object.prototype.hasOwnProperty.call(scenes,e.newValue)?e.newValue:'auto'); if(e.key===MOTION) setMoving(e.newValue!=='off'); if(e.key===STORAGE) setAdaptive(e.newValue!=='off'); };
    window.addEventListener('storage',sync);
    return () => window.removeEventListener('storage',sync);
  },[]);
  useEffect(() => {
    if (!mounted) return;
    function update() {
      const atmosphere=scene==='auto'?atmosphereAt(new Date()):{key:scene,name:scenes[scene]};
      document.documentElement.dataset.atmosphere=adaptive?atmosphere.key:'neutral';
      setName(adaptive?atmosphere.name:'Neutral');
    }
    update();
    const timer=setInterval(update,60_000);
    document.addEventListener('visibilitychange',update);
    return () => { clearInterval(timer);document.removeEventListener('visibilitychange',update); };
  },[mounted,adaptive,scene]);
  useEffect(() => {
    if (!mounted) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      document.documentElement.dataset.scenery = moving && !media.matches && !document.hidden ? 'on' : 'off';
    };
    update();
    media.addEventListener('change',update);
    document.addEventListener('visibilitychange',update);
    return () => { media.removeEventListener('change',update);document.removeEventListener('visibilitychange',update); };
  },[moving,mounted]);
  const menu=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    if(!inline || !mounted)return;
    const close=()=>{if(menu.current)menu.current.open=false;};
    const outside=(event:Event)=>{
      if(menu.current?.open && !event.composedPath().includes(menu.current)) close();
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape' && menu.current?.open){
        close(); menu.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    document.addEventListener('keydown',escape);
    router.events.on('routeChangeStart',close);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside,true);
      document.removeEventListener('keydown',escape);
      router.events.off('routeChangeStart',close);
    };
  },[mounted,inline,router.events]);
  // Other routes still apply saved preferences and honour reduced motion.
  if(!mounted || !inline)return null;
  return <details ref={menu} style={{position:'relative',zIndex:50}}>
    <summary aria-label="Appearance settings" style={{cursor:'pointer',listStyle:'none',border:'1px solid var(--border-color)',background:'var(--bg-panel-solid)',color:'var(--text-main)',borderRadius:10,padding:'9px 13px',fontSize:13,fontWeight:600,boxShadow:'var(--light-shadow, 0 3px 12px rgba(0,0,0,.10))'}}>
      <svg aria-hidden="true" className="appearance-symbol" viewBox="0 0 24 24" width="20" height="20">
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8"/>
        <path fill="currentColor" d="M12 3.5a8.5 8.5 0 0 1 0 17Z"/>
      </svg>
      <span className="appearance-label">Appearance</span>
    </summary>
    <div style={{position:'absolute',top:'calc(100% + 8px)',right:0,maxHeight:'min(70vh,440px)',overflowY:'auto',width:250,maxWidth:'calc(100vw - 32px)',boxSizing:'border-box',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',boxShadow:'var(--light-shadow, 0 8px 30px rgba(0,0,0,.2))',padding:15,borderRadius:12}}>
      <label htmlFor="dc-color-theme" style={{fontSize:12,color:'var(--text-muted)',fontWeight:600}}>Color mode</label>
      <select id="dc-color-theme" value={theme || 'system'} onChange={e=>setTheme(e.target.value)} style={{display:'block',width:'100%',margin:'6px 0 14px',padding:8,color:'var(--text-main)',background:'var(--bg-card)',border:'1px solid var(--border-color)',borderRadius:6}}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Follow system</option></select>
      <label style={{display:'flex',gap:8,alignItems:'center',fontSize:13}}><input type="checkbox" checked={adaptive} onChange={e=>{const next=e.target.checked;setAdaptive(next);try{localStorage.setItem(STORAGE,next?'on':'off');}catch{}}}/> Adaptive background</label>
      {adaptive && <label style={{display:'block',marginTop:12,fontSize:13}}>Landscape
        <select value={scene} onChange={e=>{setScene(e.target.value);try{localStorage.setItem(SCENE,e.target.value);}catch{}}} style={{width:'100%',padding:8,marginTop:5,borderRadius:8,color:'var(--text-main)',background:'var(--bg-card)',border:'1px solid var(--border-color)'}}>
          {Object.entries(scenes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>}
      <label style={{display:'flex',gap:8,alignItems:'center',fontSize:13,marginTop:9}}><input type="checkbox" checked={moving} onChange={e=>{const next=e.target.checked;setMoving(next);try{localStorage.setItem(MOTION,next?'on':'off');}catch{}}}/> Animate scenery</label>
      <p style={{fontSize:12,color:'var(--text-muted)',margin:'8px 0 0'}}>{name}. {adaptive && scene==='auto'?'Uses your local clock.':''} Reduced motion follows your device.</p>
    </div>
  </details>;
}
