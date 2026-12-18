/**
 * @file JitsiRoom.tsx
 * @author Rahul
 * @description Shared live video surface — wraps the Jitsi Meet External API
 * (meet.jit.si, free public infra, no keys). Camera, mic, screen share, tile
 * view and in-call chat all come with it; we skin the shell around it.
 * Used by both the recruiter interview call and DivineLive community rooms.
 */

import { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    JitsiMeetExternalAPI: any;
  }
}

interface JitsiRoomProps {
  roomName: string;
  displayName: string;
  subject?: string;
  // Fired when the user hangs up / the conference is left
  onLeave?: () => void;
}

const videoHost=process.env.NEXT_PUBLIC_JITSI_HOST || 'meet.jit.si';
let scriptPromise: Promise<void> | null = null;
function loadJitsiScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.JitsiMeetExternalAPI) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://'+videoHost+'/external_api.js';
      const timeout=setTimeout(()=>{script.remove();scriptPromise=null;reject(new Error('Video service did not respond.'));},15000);
      script.async = true;
      script.onload = () => {clearTimeout(timeout);if(window.JitsiMeetExternalAPI)resolve();else{scriptPromise=null;reject(new Error('Video service unavailable.'));}};
      script.onerror = () => { clearTimeout(timeout);scriptPromise = null; reject(new Error('Could not load the video engine.')); };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export default function JitsiRoom({ roomName, displayName, subject, onLeave }: JitsiRoomProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [online,setOnline]=useState(true);
  const [devices,setDevices]=useState('');
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    update();window.addEventListener('online',update);window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  async function checkDevices(){
    setDevices('Checking devices…');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:true});
      const ok=stream.getAudioTracks().length && stream.getVideoTracks().length;
      stream.getTracks().forEach(track=>track.stop());
      setDevices(ok?'Camera and microphone ready. Test stopped.':'Check your camera and microphone.');
    }catch{setDevices('Check device access in browser settings. You can still join muted.');}
  }
  const [connected, setConnected] = useState(false);
  const leaveRef = useRef(onLeave);
  leaveRef.current = onLeave;

  useEffect(() => {
    let disposed = false;
    let left = false;
    setError(null); setConnected(false);
    const leave = () => { if (!left && !disposed) { left = true; leaveRef.current?.(); } };

    loadJitsiScript().then(() => {
      if (disposed || !containerRef.current || !window.JitsiMeetExternalAPI) return;

      apiRef.current = new window.JitsiMeetExternalAPI(videoHost, {
        roomName,
        parentNode: containerRef.current,
        width: '100%',
        height: '100%',
        userInfo: { displayName },
        configOverwrite: {
          prejoinConfig: { enabled: true },
          disableDeepLinking: true,
          startWithAudioMuted: true,
          startWithVideoMuted: true,
          subject: subject || 'DivineCode Live'
        },
        interfaceConfigOverwrite: {
          SHOW_JITSI_WATERMARK: false,
          SHOW_BRAND_WATERMARK: false,
          DEFAULT_BACKGROUND: '#0f172a',
          TOOLBAR_BUTTONS: [
            'microphone', 'camera', 'desktop', 'chat', 'raisehand',
            'participants-pane', 'tileview', 'fullscreen', 'settings', 'hangup'
          ]
        }
      });

      if (subject) apiRef.current.executeCommand('subject', subject);
      apiRef.current.on('videoConferenceJoined', () => { if (!disposed) setConnected(true); });
      apiRef.current.on('cameraError',()=>{if(!disposed)setDevices('Camera unavailable. Check permissions.');});
      apiRef.current.on('micError',()=>{if(!disposed)setDevices('Microphone unavailable. Check permissions.');});
      apiRef.current.on('readyToClose', leave);
      apiRef.current.on('videoConferenceLeft', leave);
    }).catch((err: Error) => { if (!disposed) setError(err.message); });

    return () => {
      disposed = true;
      if (apiRef.current) {
        try { apiRef.current.dispose(); } catch { /* already gone */ }
        apiRef.current = null;
      }
    };
    // Room identity is fixed for the lifetime of a call page; re-init only if it truly changes.
  }, [roomName, attempt]);

  if (error) {
    return (
      <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', background: '#0f172a', color: '#f87171', padding: 30, textAlign: 'center' }}>
        <div role="alert">{error}<p>Check your connection, then retry the video engine.</p><button onClick={()=>{setError(null);setAttempt(a=>a+1);}}>Retry connection</button></div>
      </div>
    );
  }

  return <div style={{height:'100%',display:'flex',flexDirection:'column',background:'var(--bg-panel-solid)'}}>
    <div role="status" style={{display:'flex',flexWrap:'wrap',gap:10,padding:10,fontSize:13,color:'var(--text-muted)',alignItems:'center'}}>
      {!online?'Offline · waiting for your network':connected?'Connected':'Choose your camera and microphone before joining.'}
      {!connected && <button onClick={checkDevices}>Check camera &amp; mic</button>}
      <button disabled={!online} onClick={()=>{setDevices('');setAttempt(a=>a+1);}}>Reconnect</button>
      {devices}
    </div>
    <div ref={containerRef} style={{flex:1,minHeight:0,background:'#0f172a'}}/>
  </div>;
}
