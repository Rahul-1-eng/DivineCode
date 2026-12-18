import Icon from "./Icon";
import {destinations,searchKey} from '../lib/destinations';
import {getApiBaseUrlForClient} from '../lib/api';
/**
 * @file CommandPalette.tsx
 * @author Rahul Kumar Sahoo
 * @description Reusable UI component for the product experience.
 */

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';



export default function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState({ users: [], contests: [], problems: [] });
  const links=destinations.filter(x=>searchKey(x.title+' '+x.href).includes(searchKey(query)));
  const [offline,setOffline]=useState(false);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  // Handle Cmd+K / Ctrl+K to open, and Escape to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const open=()=>setIsOpen(true);
    window.addEventListener('divinecode:search',open);
    return () => {
      window.removeEventListener('keydown',handleKeyDown);
      window.removeEventListener('divinecode:search',open);
    };
  }, []);

  // Auto-focus input when opened
  useEffect(() => {
    if (isOpen) {
      const previous = document.activeElement;
      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => {
        cancelAnimationFrame(frame);
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
      };
    } else {
      setQuery('');
      setResults({ users: [], contests: [], problems: [] });
    }
  }, [isOpen]);

  // Debounced Search API Call
  useEffect(() => {
    setOffline(false);
    setResults({users:[],contests:[],problems:[]});
    setLoading(false);
    if (query.trim().length < 2) {
      setResults({ users: [], contests: [], problems: [] });
      return;
    }

    const ctrl=new AbortController();
    const delayDebounce = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`${getApiBaseUrlForClient()}/api/v2/search?q=${encodeURIComponent(query)}`,{signal:ctrl.signal});
        if (res.ok) {
          const data = await res.json();
          if(![data.users,data.contests,data.problems].every(Array.isArray))throw Error();
          if(!ctrl.signal.aborted)setResults(data);
        }else if(!ctrl.signal.aborted){
          setOffline(true);
        }
      } catch (err) {
        if(!ctrl.signal.aborted)setOffline(true);
      } finally {
        if(!ctrl.signal.aborted)setLoading(false);
      }
    }, 300);

    return () => {clearTimeout(delayDebounce);ctrl.abort()};
  }, [query]);

  const navigateTo = (path: string) => {
    setIsOpen(false);
    router.push(path);
  };

  const hasResults = results.users.length > 0 || results.contests.length > 0 || results.problems.length > 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', paddingTop: '10vh', background: 'rgba(0, 0, 0, 0.6)', backdropFilter: 'blur(4px)' }} onClick={() => setIsOpen(false)}>
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -20 }}
            transition={{ duration: 0.15 }}
            role="dialog" aria-label="Find a page"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '90%', maxWidth: 600, background: 'var(--bg-panel-solid)', borderRadius: 16, border: '1px solid var(--border-color)', boxShadow: 'var(--light-shadow, 0 25px 50px -12px rgba(0,0,0,0.5))', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
          >
            {/* Input Area */}
            <div style={{ display: 'flex', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: 20, marginRight: 12 }}><Icon name="search" size={20}/></span>
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages, coders or problems"
                aria-label="Search DivineCode" onKeyDown={e=>{if(e.key==='Enter'&&query.trim()&&links[0])navigateTo(links[0].href)}}
                style={{ minWidth:0, flex: 1, background: 'transparent', border: 'none', color: 'var(--text-main)', fontSize: 18, outline: 'none' }}
              />
              <button aria-label="Close search" style={{cursor:"pointer",padding:8,border:0,background:"var(--bg-card)",color:"var(--text-main)"}} onClick={()=>setIsOpen(false)}>Close</button>
            </div>

            {/* Results Area */}
            <div style={{ maxHeight: '60vh', overflowY: 'auto', padding: 12 }}>
              {links.slice(0,6).map(link=><button key={link.href} onClick={()=>navigateTo(link.href)}
                style={{cursor:'pointer',display:'block',fontSize:15,fontWeight:600,textAlign:'left',borderRadius:8,width:'100%',padding:12,border:'none',background:'var(--bg-card)',marginBottom:5,color:'var(--text-main)'}}>{link.title} →</button>)}
              {offline&&<p role="status">Online search is unavailable. You can still open a page.</p>}
              {loading && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>Searching the arena...</div>}
              
              {!loading && query.length >= 2 && !offline && !links.length && !hasResults && (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>No results found for "{query}"</div>
              )}

              {!loading && hasResults && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  
                  {/* Coders */}
                  {results.users.length > 0 && (
                    <div>
                      <div style={{ padding: '0 12px 8px', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Coders</div>
                      {results.users.map((u: any) => (
                        <div key={u.id} onClick={() => navigateTo(`/u/${u.username}`)} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px', borderRadius: 8, cursor: 'pointer', background: 'transparent', transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--table-hover)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                          <div style={{ color: 'var(--text-main)', fontWeight: 500 }}>{u.name} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>@{u.username}</span></div>
                          <div style={{ color: 'var(--accent-primary)', fontSize: 14 }}>Rating: {u.rating || 0}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Contests */}
                  {results.contests.length > 0 && (
                    <div>
                      <div style={{ padding: '0 12px 8px', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Contests</div>
                      {results.contests.map((c: any) => (
                        <div key={c.id} onClick={() => navigateTo(`/contests/${c.id}`)} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px', borderRadius: 8, cursor: 'pointer', background: 'transparent', transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--table-hover)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                          <div style={{ color: 'var(--text-main)', fontWeight: 500 }}>{c.title}</div>
                          <div style={{ color: c.status === 'RUNNING' ? 'var(--tone-positive, #4ade80)' : 'var(--text-muted)', fontSize: 14, fontWeight: 'bold' }}>{c.status}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Problems */}
                  {results.problems.length > 0 && (
                    <div>
                      <div style={{ padding: '0 12px 8px', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Practice Problems</div>
                      {results.problems.map((p: any) => (
                        <div key={p.id} onClick={() => navigateTo(`/practice/${p.id}`)} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px', borderRadius: 8, cursor: 'pointer', background: 'transparent', transition: 'background 0.2s' }} onMouseEnter={(e) => e.currentTarget.style.background = 'var(--table-hover)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                          <div style={{ color: 'var(--text-main)', fontWeight: 500 }}>{p.title}</div>
                          <div style={{ color: p.difficultyLabel === 'Easy' ? 'var(--tone-positive, #4ade80)' : p.difficultyLabel === 'Medium' ? 'var(--tone-gold, #fbbf24)' : 'var(--tone-danger, #f87171)', fontSize: 14 }}>{p.difficultyLabel || 'Unrated'}</div>
                        </div>
                      ))}
                    </div>
                  )}

                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
