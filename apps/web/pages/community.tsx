import PublicShare from '../components/PublicShare';
import {getApiBaseUrlForClient} from '../lib/api';
/**
 * @file community.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useEffect, useState } from 'react';
import CommunityVideo from '../components/CommunityVideo';
import PracticeVideoPanel from '../components/PracticeVideoPanel';
import { filterTutorials, normalizeTutorial, recentVideoSearch, tutorialTopics, updateTutorialFeed, Tutorial } from '../lib/communityVideo';
import { useSession } from 'next-auth/react';
import { io } from 'socket.io-client';
import toast, { Toaster } from 'react-hot-toast';
import ReactMarkdown from 'react-markdown'; 
import { fetchApi } from '../lib/api';

const API_BASE_URL = getApiBaseUrlForClient();

export default function CommunityHubPage() {
  const { data: session, status } = useSession();
  
  const [posts, setPosts] = useState<Tutorial[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError,setLoadError]=useState('');
  const [connected,setConnected]=useState(false);
  const [query,setQuery]=useState('');
  const [topic,setTopic]=useState('');
  const [videoOnly,setVideoOnly]=useState(false);
  const [visibleCount,setVisibleCount]=useState(12);
  const [playingId,setPlayingId]=useState<string|null>(null);
  const [externalQuery,setExternalQuery]=useState<string>();
  const [recentExternal,setRecentExternal]=useState(true);
  function discoverExternal(recent:boolean){
    const label=tutorialTopics.find(t=>t.id===topic)?.label;
    setExternalQuery([query.trim(),label,!(query.trim()||label)?'data structures algorithms':'','programming tutorial'].filter(Boolean).join(' ').slice(0,240));
    setRecentExternal(recent);setPlayingId(null);
  }
  const filteredPosts=filterTutorials(posts,query,topic,videoOnly);
  const viewerId=(session?.user as {id?:string}|undefined)?.id;

  
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploading, setUploading] = useState(false);
  
  const [formData, setFormData] = useState({ id: '', title: '', videoUrl: '', description: '' });
  const [isEditing, setIsEditing] = useState(false);

  // DivineLive — camera-on community streams for talking through contest problems
  const [liveRooms, setLiveRooms] = useState<any[]>([]);
  const [myRoomId, setMyRoomId] = useState<string | null>(null);
  const [showGoLive, setShowGoLive] = useState(false);
  const [goLiveForm, setGoLiveForm] = useState({ title: '', topic: '', contestId: '' });
  const [contests, setContests] = useState<any[]>([]);
  const [startingLive, setStartingLive] = useState(false);

  const loadLiveRooms = async () => {
    try {
      const res = await fetchApi('/api/v2/live/rooms');
      setLiveRooms(res.rooms || []);
      setMyRoomId(res.myRoomId || null);
    } catch {
      // signed-out visitors just don't see the live rail
    }
  };

  useEffect(() => {
    void loadCommunityPosts();
    let wasConnected=false;
    const socket = io(API_BASE_URL, { transports: ['websocket', 'polling'], reconnection: true, reconnectionAttempts: 8, reconnectionDelayMax: 10000, timeout: 10000 });
    socket.on('connect',()=>{
      setConnected(true);
      if(wasConnected)void loadCommunityPosts();
      wasConnected=true;
    });
    socket.on('disconnect',()=>setConnected(false));
    socket.on('connect_error',()=>setConnected(false));


    socket.on('new_community_post', (raw) => {
      const post=normalizeTutorial(raw);
      if(post)setPosts(prev=>updateTutorialFeed(prev,post));
    });

    socket.on('post_deleted', ({ id }) => {
      setPosts(prev => prev.filter(p => p.id !== id));
    });

    socket.on('live_room_started', (room) => {
      setLiveRooms(prev => [room, ...prev.filter(r => r.id !== room.id && r.hostId !== room.hostId)]);
    });

    socket.on('live_room_ended', ({ id }) => {
      setLiveRooms(prev => prev.filter(r => r.id !== id));
      setMyRoomId(prev => (prev === id ? null : prev));
    });

    return () => { socket.disconnect(); };
  }, []);
  useEffect(()=>{if(status==='authenticated')void loadLiveRooms();else if(status==='unauthenticated'){setMyRoomId(null);}},[status,viewerId]);
  useEffect(()=>{setVisibleCount(12);setPlayingId(null);},[query,topic,videoOnly]);

  const openGoLive = async () => {
    if (!session?.user?.email) return toast.error('Sign in to go live.');
    if (myRoomId) return window.location.assign(`/live/${myRoomId}`);
    setGoLiveForm({ title: '', topic: '', contestId: '' });
    setShowGoLive(true);
    // Contest picker is best-effort decoration; the stream works without it.
    try {
      const list = await fetchApi('/api/v2/contests', { requireAuth: false });
      setContests(Array.isArray(list) ? list : []);
    } catch { setContests([]); }
  };

  const startLiveStream = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goLiveForm.title.trim()) return toast.error('Give your stream a title.');
    setStartingLive(true);
    try {
      const res = await fetchApi('/api/v2/live/rooms', {
        method: 'POST',
        body: JSON.stringify({
          title: goLiveForm.title,
          topic: goLiveForm.topic || undefined,
          contestId: goLiveForm.contestId || undefined
        })
      });
      toast.success('You are LIVE! Everyone online just got notified.', { icon: '🔴' });
      window.location.assign(`/live/${res.room.id}`);
    } catch (err: any) {
      toast.error(err?.message || 'Could not start the stream.');
      setStartingLive(false);
    }
  };

  const loadCommunityPosts = async () => {
    setLoading(true);setLoadError('');
    try {
      const data = await fetchApi('/api/v2/community/problems', { requireAuth: false });
      if(!Array.isArray(data))throw new Error('Invalid tutorial list.');
      setPosts(data.map(normalizeTutorial).filter((p):p is Tutorial=>p!==null).slice(0,50));
    } catch {
      setLoadError('The community library could not refresh. Try again. Previously loaded tutorials remain available.');
    } finally {
      setLoading(false);
    }
  };

  const openUploadModal = () => {
      setIsEditing(false);
      setFormData({ id: '', title: '', videoUrl: '', description: '' });
      setShowUploadModal(true);
  };

  const openEditModal = (post: any) => {
      setIsEditing(true);
      setFormData({ id: post.id, title: post.title, videoUrl: post.videoUrl || '', description: post.description });
      setShowUploadModal(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.user?.email) return toast.error("Must be logged in to modify posts.");
    
    setUploading(true);
    try {
      const payload = {
        title: formData.title,
        videoUrl: formData.videoUrl,
        description: formData.description
      };

      const url = isEditing 
        ? `/api/v2/community/problems/${formData.id}` 
        : `/api/v2/community/upload`;
        
      const method = isEditing ? 'PUT' : 'POST';

      const data = await fetchApi(url, {
        method,
        body: JSON.stringify(payload)
      });

      const post=normalizeTutorial(data?.post);if(post)setPosts(prev=>updateTutorialFeed(prev,post));
      toast.success(isEditing ? "Tutorial Updated!" : "Tutorial Published!");
      setShowUploadModal(false);
    } catch (err: any) {
      toast.error(err.message || "Action failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!confirm("Are you sure you want to delete this tutorial? This cannot be undone.")) return;
    if (!session?.user?.email) return;

    try {
      await fetchApi(`/api/v2/community/problems/${postId}`, {
        method: 'DELETE'
      });
      
      setPosts(prev=>prev.filter(post=>post.id!==postId));
      toast.success("Tutorial deleted.");
    } catch (err: any) {
      toast.error(err.message || "Failed to delete post.");
    }
  };

  return (
    <main style={page}>
      <Toaster position="top-center" toastOptions={{ style: { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)' } }} />

      <style>{`
        @media (max-width: 768px) {
          .tutorial-grid, .live-rooms-grid { gap: 16px !important; }
        }
        @media (max-width: 480px) {
          .tutorial-grid, .live-rooms-grid { grid-template-columns: 1fr !important; }
          .hub-empty { padding: 60px 20px !important; }
          .modal-actions { flex-direction: column !important; }
          .modal-actions button { flex: none !important; width: 100% !important; }
        }
      `}</style>

      <section style={{ maxWidth: 1200, margin: '0 auto' }}>
       <nav style={nav}>
          <a href="/" style={brand}>
            <img src="/divinecode.svg" alt="" style={{ width: 32, height: 32, objectFit: 'contain' }} />
            Community Hub
          </a>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button onClick={openGoLive} style={goLiveBtn}>
              <span style={liveDot} /> {myRoomId ? 'Return to Your Stream' : 'Go Live'}
            </button>
            <button onClick={openUploadModal} style={button}>+ Upload Tutorial</button>
          </div>
        </nav>

        <div style={hero}>
          <p style={eyebrow}>Learn from the Best</p>
          <h1 style={{ fontSize: 'clamp(32px, 5vw, 58px)', margin: '10px 0', color: 'var(--text-main)' }}>Developer Video Hub.</h1>
          <p style={{ color: 'var(--text-muted)', maxWidth: 600 }}>Watch algorithms broken down by top competitive programmers in the community, go live to discuss contest problems face to face, or share your own approaches to earn profile badges.</p>
        </div>

        <section style={{marginBottom:28,padding:18,border:'1px solid var(--border-color)',borderRadius:14,background:'var(--bg-panel-solid)'}}>
          <strong>Original DivineCode micro-lessons</strong><p style={{color:'var(--text-muted)'}}>Watch narrated explainers on caching, job queues and grounded AI with captions and practice questions.</p>
          <a href="/studio" style={{color:'var(--accent-primary)',fontWeight:700}}>Open Engineering Studio →</a>
        </section>
        {/* DivineLive — who's streaming right now */}
        <section style={{ marginBottom: 40 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 20, color: 'var(--text-main)' }}>
              <span style={{ color: 'var(--tone-danger, #ef4444)' }}>●</span> DivineLive
            </h2>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Camera-on rooms — jump in, talk through contest questions, screen-share your approach.
            </span>
          </div>

          {liveRooms.length === 0 ? (
            <div style={{ padding: '26px 24px', borderRadius: 16, border: '1px dashed var(--border-color)', background: 'var(--bg-panel)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>
                Nobody is live right now. Start a room and every online user gets pinged instantly.
              </span>
              <button onClick={openGoLive} style={goLiveBtn}><span style={liveDot} /> Start Streaming</button>
            </div>
          ) : (
            <div className="live-rooms-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 16 }}>
              {liveRooms.map(room => (
                <a key={room.id} href={`/live/${room.id}`} style={{ textDecoration: 'none' }}>
                  <div style={{ ...card, padding: 18, gap: 10, border: '1px solid rgba(239,68,68,0.45)', cursor: 'pointer' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 900, color: 'var(--tone-danger, #ef4444)', letterSpacing: 1 }}>
                        <span style={liveDot} /> LIVE
                      </span>
                      {room.contest && <span style={{ ...tag, fontSize: 11 }}>🏁 {room.contest.title}</span>}
                    </div>
                    <strong style={{ color: 'var(--text-main)', fontSize: 16, lineHeight: 1.4 }}>{room.title}</strong>
                    {room.topic && <span style={{ color: 'var(--text-muted)', fontSize: 13, lineHeight: 1.5, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{room.topic}</span>}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <span style={{ color: 'var(--accent-primary)', fontSize: 12.5, fontWeight: 700 }}>
                        🎙 {room.host?.name || room.host?.username}{room.host?.rating ? ` · ${room.host.rating}` : ''}
                      </span>
                      <span style={{ ...ghostBtn, fontSize: 12, padding: '6px 14px' }}>Join →</span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="tutorial-library" style={{marginBottom:20,padding:'clamp(16px,3vw,24px)',border:'1px solid var(--border-color)',borderRadius:20,background:'var(--bg-panel-solid)'}}>
          <div style={{display:'flex',gap:12,flexWrap:'wrap',justifyContent:'space-between',alignItems:'center'}}>
            <div><h2 id="tutorial-library" style={{margin:'0 0 6px',fontSize:24}}>Discover useful tutorials</h2><p style={{color:'var(--text-muted)',margin:0,lineHeight:1.6}}>Newest approved community submissions appear first. Search by title, topic or author. Thumbnail previews are lightweight; players load only when you choose to play them.</p></div>
            <span role="status" style={{...tag,color:connected?'var(--tone-positive)':'var(--text-muted)'}}>{connected?'● Live updates connected':'○ Live updates reconnecting'}</span>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(200px,100%),1fr))',gap:12,marginTop:16}}>
            <label>Search tutorials<input value={query} maxLength={100} onChange={e=>setQuery(e.target.value)} placeholder="Graphs, DP, system design…" style={input}/></label>
            <label>Topic<select value={topic} onChange={e=>setTopic(e.target.value)} style={input}><option value="">All topics</option>{tutorialTopics.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
          </div>
          <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'center',marginTop:12}}>
            <label style={{display:'flex',gap:8,alignItems:'center',minHeight:44}}><input type="checkbox" checked={videoOnly} onChange={e=>setVideoOnly(e.target.checked)}/> Video tutorials only</label>
            <button type="button" style={ghostBtn} disabled={loading} onClick={()=>void loadCommunityPosts()}>{loading?'Refreshing…':'Refresh newest'}</button>
            <button type="button" style={ghostBtn} onClick={()=>discoverExternal(true)}>Discover recent videos</button>
            <button type="button" style={ghostBtn} onClick={()=>discoverExternal(false)}>Discover relevant videos</button>
            <a href={recentVideoSearch(query,topic)} target="_blank" rel="noopener noreferrer" style={ghostBtn}>Find more on YouTube ↗</a>
            {(query||topic||videoOnly)&&<button type="button" style={ghostBtn} onClick={()=>{setQuery('');setTopic('');setVideoOnly(false)}}>Clear filters</button>}
          </div>
          <p role="status" style={{marginBottom:0,color:'var(--text-muted)',fontSize:13}}>{filteredPosts.length} matching tutorial{filteredPosts.length!==1?'s':''} in the latest {posts.length} approved posts. External searches are not verified or automatically published.</p>
          {loadError&&<p role="alert" style={{color:'var(--tone-danger)'}}>{loadError}</p>}
          {externalQuery&&<section aria-label="External video discovery" style={{padding:16,marginTop:16,border:'1px solid var(--border-color)',borderRadius:14}}>
            <button type="button" style={{...ghostBtn,marginBottom:12}} onClick={()=>setExternalQuery(undefined)}>Close discovery</button>
            <PracticeVideoPanel key={externalQuery+recentExternal} active title={externalQuery} discoveryQuery={externalQuery} recent={recentExternal}/>
          </section>}
        </section>
        {loading&&posts.length===0 ? (
          <div role="status" className="hub-empty" style={{textAlign:'center',padding:60,color:'var(--text-muted)'}}>Loading videos...</div>
        ) : filteredPosts.length === 0 ? (
          <div className="hub-empty" style={{textAlign:'center',padding:60,background:'var(--bg-panel)',borderRadius:24,border:'1px solid var(--border-color)',color:'var(--text-muted)'}}>
            {loadError?'Unable to refresh tutorials.':posts.length?'No tutorials match these filters.':'No community videos uploaded yet. Be the first!'}
          </div>
        ) : (
          <div className="tutorial-grid" style={grid}>
            {filteredPosts.slice(0,visibleCount).map(post => {
              const isAuthor = !!viewerId && (post.authorId===viewerId || post.author?.id===viewerId);
              return (
                <div key={post.id} style={{ ...card, position: 'relative' }}>
                  
                  {isAuthor && (
                    <div style={{ position: 'absolute', top: 10, right: 10, zIndex: 10, display: 'flex', gap: 8 }}>
                      <button 
                        onClick={() => openEditModal(post)}
                        style={{ background: 'var(--bg-panel-solid)', border: '1px solid var(--accent-primary)', color: 'var(--accent-primary)', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', opacity: 0.9 }}
                      >
                        ✏️ Edit
                      </button>
                      <button 
                        onClick={() => handleDeletePost(post.id)}
                        style={{ background: 'var(--bg-panel-solid)', border: '1px solid rgba(248, 113, 113, 0.5)', color: 'var(--tone-danger, #f87171)', padding: '6px 10px', borderRadius: '8px', cursor: 'pointer', opacity: 0.9 }}
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  )}
                  
                  <CommunityVideo url={post.videoUrl} title={post.title||'Tutorial'} active={playingId===post.id} onToggle={()=>{setExternalQuery(undefined);setPlayingId(id=>id===post.id?null:post.id)}}/>
                  <div style={{ padding: 20, flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <h3 style={{ margin: '0 0 4px 0', color: 'var(--text-main)', fontSize: 18 }}>{post.title}</h3>
                    <div style={{ color: 'var(--accent-primary)', fontSize: 12, marginBottom: 8, fontWeight: 'bold' }}>
                      By {post.author?.username || post.author?.name || 'Community'}
                    </div>
                    
                    <div className="markdown-preview" style={{ color: 'var(--text-muted)', fontSize: 14, margin: '0 0 16px 0', lineHeight: 1.5, maxHeight: '80px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                       <ReactMarkdown>{post.description}</ReactMarkdown>
                    </div>
                    
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 10 }}>
                      <span style={tag}>Tutorial</span>
                      <a href={`/practice/${post.id}`} style={ghostBtn}>Open Workspace →</a>
                    </div>
                    <PublicShare item={post} kind="community"/>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {filteredPosts.length>visibleCount&&<div style={{display:'flex',justifyContent:'center',marginTop:20}}><button style={button} onClick={()=>setVisibleCount(n=>n+12)}>Show more tutorials ({filteredPosts.length-visibleCount} remaining)</button></div>}
      </section>

      {showGoLive && (
        <div style={modalOverlay}>
          <div style={modalContent}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ margin: 0, color: 'var(--text-main)' }}><span style={{ color: 'var(--tone-danger, #ef4444)' }}>●</span> Go Live</h2>
              <button onClick={() => setShowGoLive(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: 24, cursor: 'pointer' }}>×</button>
            </div>

            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 24 }}>
              Your camera and mic go live in a public room. Everyone online gets notified, and anyone can hop in on video to discuss with you.
            </p>

            <form onSubmit={startLiveStream} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={label}>Stream Title</label>
                <input placeholder="e.g. Walking through today's Div 2 problem C" value={goLiveForm.title} onChange={e => setGoLiveForm({ ...goLiveForm, title: e.target.value })} style={input} required />
              </div>

              <div>
                <label style={label}>Discussing a contest? (optional)</label>
                <select value={goLiveForm.contestId} onChange={e => setGoLiveForm({ ...goLiveForm, contestId: e.target.value })} style={{ ...input, appearance: 'auto' }}>
                  <option value="">— No specific contest —</option>
                  {contests.map((c: any) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </div>

              <div>
                <label style={label}>Topic / what you'll cover (optional)</label>
                <textarea placeholder="Which problems, which approaches, Q&A at the end…" value={goLiveForm.topic} onChange={e => setGoLiveForm({ ...goLiveForm, topic: e.target.value })} style={{ ...input, minHeight: 90, resize: 'vertical' }} />
              </div>

              <div className="modal-actions" style={{ display: 'flex', gap: 12, marginTop: 10 }}>
                <button type="button" onClick={() => setShowGoLive(false)} style={{ ...ghostBtn, flex: 1 }}>Cancel</button>
                <button type="submit" disabled={startingLive} style={{ ...goLiveBtn, flex: 2, justifyContent: 'center', opacity: startingLive ? 0.6 : 1 }}>
                  {startingLive ? 'Starting…' : '🔴 Start Streaming & Notify Everyone'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div style={modalOverlay}>
          <div style={modalContent}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ margin: 0, color: 'var(--text-main)' }}>{isEditing ? 'Edit Tutorial' : 'Upload Video Tutorial'}</h2>
              <button onClick={() => setShowUploadModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: 24, cursor: 'pointer' }}>×</button>
            </div>
            
            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 24 }}>
              {isEditing ? 'Update your video details or problem description below. Supports Markdown!' : 'Upload your YouTube walkthrough. A global notification will immediately be sent to all online users!'}
            </p>
            
            <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={label}>Tutorial Title</label>
                <input placeholder="e.g. O(N) approach to Kadane's Algorithm" value={formData.title} onChange={e => setFormData({...formData, title: e.target.value})} style={input} required />
              </div>
              
              <div>
                <label style={label}>YouTube Video URL</label>
                <input placeholder="https://youtube.com/watch?v=..." value={formData.videoUrl} onChange={e => setFormData({...formData, videoUrl: e.target.value})} style={input} required />
              </div>

              <div>
                <label style={label}>Description (Supports Markdown)</label>
                <textarea placeholder="Briefly describe the algorithm using markdown formatting (e.g., **bold**, `code`)." value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} style={{...input, minHeight: 120, fontFamily: 'monospace', resize: 'vertical'}} required />
              </div>

              <div className="modal-actions" style={{ display: 'flex', gap: 12, marginTop: 10 }}>
                <button type="button" onClick={() => setShowUploadModal(false)} style={{...ghostBtn, flex: 1}}>Cancel</button>
                <button type="submit" disabled={uploading} style={{...button, flex: 2, background: uploading ? 'var(--border-color)' : 'linear-gradient(135deg,#a5b4fc,#22d3ee)'}}>
                  {uploading ? 'Saving...' : isEditing ? 'Save Changes' : 'Publish & Notify Community 🚀'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

const page: CSSProperties = { minHeight: '100vh', padding: 'clamp(16px, 4vw, 32px)', fontFamily: 'Inter, Arial, sans-serif', color: 'var(--text-main)', background: 'var(--bg-main)', boxSizing: 'border-box' };
const nav: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 30 };
const brand: CSSProperties = { color: 'var(--text-main)', textDecoration: 'none', fontWeight: 950, fontSize: 'clamp(20px, 4vw, 28px)' };
const hero: CSSProperties = { padding: 'clamp(30px, 5vw, 60px)', borderRadius: 32, border: '1px solid var(--border-color)', background: 'var(--bg-panel)', marginBottom: 40, boxSizing: 'border-box' };
const eyebrow: CSSProperties = { color: 'var(--accent-primary)', fontWeight: 900, letterSpacing: '.14em', textTransform: 'uppercase', margin: 0 };
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 24 };
const card: CSSProperties = { borderRadius: 16, border: '1px solid var(--border-color)', background: 'var(--bg-card)', overflow: 'hidden', display: 'flex', flexDirection: 'column', transition: 'transform 0.2s', boxShadow: 'var(--light-shadow, 0 10px 30px rgba(0,0,0,0.1))' };
const videoContainer: CSSProperties = { position: 'relative', width: '100%', paddingTop: '56.25%', background: '#000' };
const tag: CSSProperties = { color: 'var(--accent-primary)', background: 'var(--accent-glow)', padding: '4px 10px', borderRadius: 6, fontWeight: 800, fontSize: 12, border: '1px solid var(--accent-primary)' };
const button: CSSProperties = { padding: '12px 24px', borderRadius: 999, border: 0, background: 'linear-gradient(135deg,#a5b4fc,#22d3ee)', color: '#000', fontWeight: 900, cursor: 'pointer', fontSize: 15 };
const goLiveBtn: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 24px', borderRadius: 999, border: '1px solid #ef4444', background: 'rgba(239,68,68,0.12)', color: 'var(--tone-danger, #ef4444)', fontWeight: 900, cursor: 'pointer', fontSize: 15 };
const liveDot: CSSProperties = { width: 8, height: 8, borderRadius: '50%', background: '#ef4444', boxShadow: '0 0 10px #ef4444', display: 'inline-block' };
const ghostBtn: CSSProperties = { padding: '8px 16px', borderRadius: 999, border: '1px solid var(--border-color)', background: 'var(--bg-panel-solid)', color: 'var(--text-main)', fontWeight: 800, cursor: 'pointer', fontSize: 13, textDecoration: 'none', textAlign: 'center' };
const label: CSSProperties = { display: 'block', color: 'var(--text-muted)', fontSize: 13, fontWeight: 'bold', marginBottom: 6 };
const input: CSSProperties = { width: '100%', padding: 14, borderRadius: 12, background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)', boxSizing: 'border-box', outline: 'none', fontSize: 15, fontFamily: 'inherit' };
const modalOverlay: CSSProperties = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(2,6,23,0.85)', backdropFilter: 'blur(8px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 100, padding: 20 };
const modalContent: CSSProperties = { background: 'var(--bg-panel)', padding: 'clamp(20px, 4vw, 32px)', borderRadius: 24, width: '100%', maxWidth: 550, border: '1px solid var(--border-color)', boxShadow: 'var(--light-shadow, 0 40px 100px rgba(0,0,0,0.5))', boxSizing: 'border-box', maxHeight: '85vh', overflowY: 'auto' };