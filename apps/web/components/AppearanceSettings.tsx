import { useEffect, useState } from 'react';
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

const STORAGE = 'divinecode-adaptive-background';
export default function AppearanceSettings({ inline=false }: { inline?:boolean }) {
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [adaptive, setAdaptive] = useState(true);
  const [name, setName] = useState('Adaptive');
  useEffect(() => {
    setMounted(true);
    try { setAdaptive(localStorage.getItem(STORAGE)!=='off'); } catch {}
    const sync = (e:StorageEvent) => { if(e.key===STORAGE) setAdaptive(e.newValue!=='off'); };
    window.addEventListener('storage',sync);
    return () => window.removeEventListener('storage',sync);
  },[]);
  useEffect(() => {
    if (!mounted) return;
    function update() {
      const atmosphere=atmosphereAt(new Date());
      document.documentElement.dataset.atmosphere=adaptive?atmosphere.key:'neutral';
      setName(adaptive?atmosphere.name:'Neutral');
    }
    update();
    const timer=setInterval(update,60_000);
    document.addEventListener('visibilitychange',update);
    return () => { clearInterval(timer);document.removeEventListener('visibilitychange',update); };
  },[mounted,adaptive]);
  if (!mounted || router.pathname.startsWith('/recruiter/session') || router.pathname.startsWith('/recruiter/call')) return null;

  return <details style={inline?{position:'relative',zIndex:50}:{position:'fixed',bottom:16,left:16,zIndex:1100}}>
    <summary aria-label="Appearance settings" style={{cursor:'pointer',listStyle:'none',border:'1px solid var(--border-color)',background:'var(--bg-panel-solid)',color:'var(--text-main)',borderRadius:10,padding:'9px 13px',fontSize:13,fontWeight:600,boxShadow:'0 3px 12px rgba(0,0,0,.10)'}}>Appearance</summary>
    <div style={{position:'absolute',...(inline?{top:'calc(100% + 8px)',right:0}:{bottom:'calc(100% + 8px)',left:0}),width:228,maxWidth:'calc(100vw - 32px)',boxSizing:'border-box',background:'var(--bg-panel-solid)',color:'var(--text-main)',border:'1px solid var(--border-color)',boxShadow:'0 8px 30px rgba(0,0,0,.2)',padding:15,borderRadius:12}}>
      <label htmlFor="dc-color-theme" style={{fontSize:12,color:'var(--text-muted)',fontWeight:600}}>Color mode</label>
      <select id="dc-color-theme" value={theme || 'system'} onChange={e=>setTheme(e.target.value)} style={{display:'block',width:'100%',margin:'6px 0 14px',padding:8,color:'var(--text-main)',background:'var(--bg-card)',border:'1px solid var(--border-color)',borderRadius:6}}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Follow system</option></select>
      <label style={{display:'flex',gap:8,alignItems:'center',fontSize:13}}><input type="checkbox" checked={adaptive} onChange={e=>{const next=e.target.checked;setAdaptive(next);try{localStorage.setItem(STORAGE,next?'on':'off');}catch{}}}/> Adaptive background</label>
      <p style={{fontSize:12,color:'var(--text-muted)',margin:'8px 0 0'}}>{name}. Follows your local clock and selected calendar days.</p>
    </div>
  </details>;
}
