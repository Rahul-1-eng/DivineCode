/**
 * @file signin.tsx
 * @author Rahul Kumar Sahoo
 * @description Sign-in and sign-up experience for the DivineCode platform.
 */
import { signIn } from 'next-auth/react';
import React, { useState, useEffect, useRef, FormEvent } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Icon from '../components/Icon';
import { fetchApi, fetchApiWithRetry, ApiError } from '../lib/api';

type AuthMode = 'signin' | 'signup';

export default function SignInPage() {
  const router = useRouter();
  const destination=router.query.next==='judge'?'/judge':router.query.next==='recruiter'?'/recruiter':router.query.next==='incident'?'/incident-room':router.query.next==='resume'?'/resume':router.query.next==='career'?'/career':router.query.next==='coins'?'/coins':router.query.next==='booking'?'/recruiter/book':'/';
  const [mode, setMode] = useState<AuthMode>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending,setPending]=useState<'google'|'guest'|'form'|null>(null);
  const inFlight=useRef(false);
  const [waking,setWaking]=useState(false);
  const [visible,showPassword]=useState(false);
  const [dismissed,dismiss]=useState(false);
  const loading=pending!==null;
  const authError=router.query.error;
  const message=authError==='AccessDenied'
    ? 'Google sign-in could not verify this account. Try a verified Google address or sign in with your password.'
    : 'Sign-in was interrupted. Please try again.';
  const displayedError=error||(!dismissed&&authError?message:'');

  useEffect(()=>{
    const reset=(event:PageTransitionEvent)=>{if(event.persisted){inFlight.current=false;setPending(null);}};
    window.addEventListener('pageshow',reset);
    return ()=>window.removeEventListener('pageshow',reset);
  },[]);
  function selectMode(next:AuthMode) {
    if(mode!==next){setPassword('');showPassword(false);}
    setMode(next);
    dismiss(true);
    setError('');
  }
  async function authenticate(kind:'google'|'guest'|'form'){
    if(inFlight.current)return;
    dismiss(true);
    setError('');
    const username=handle.trim();
    if(kind==='form'&&(!username||!password.trim()||(mode==='signup'&&!email.trim()))){
      setError('Please fill in all required fields.');
      return;
    }
    inFlight.current=true;
    setPending(kind);
    let registered=false;
    let leaving=false;
    try{
      if(kind==='google'){
        await signIn('google',{callbackUrl:destination});
        leaving=true;
        return;
      }
      if(kind==='form'&&mode==='signup'){
        await fetchApi('/api/v2/auth/register',{
          requireAuth:false,method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
          body:JSON.stringify({username,email:email.trim().toLowerCase(),name:name.trim()||username,password})
        });
        registered=true;
        setMode('signin');
      }
      const guest=kind==='guest';
      if(guest){
        // Wake the free backend with safe GET retries before creating a
        // session. Never blindly replay the account-creating POST.
        setWaking(true);
        const release=await fetchApiWithRetry('/api/v2/release',{requireAuth:false,cache:'no-store',signal:AbortSignal.timeout(50000)},
          {maxAttempts:4,timeoutMs:12000,initialDelayMs:500,maxDelayMs:1500});
        if(release?.app!=='DivineCode')throw Error('Unexpected release response');
        setWaking(false);
      }
      const result=await signIn('credentials',{
        redirect:false,callbackUrl:destination,
        ...(guest?{guest:'true'}:{handle:username,password})
      });
      if(!result?.ok||result.error){
        setError(registered?'Account created. Sign in to continue.':guest
          ?'Guest mode is unavailable. Try again or use your account.'
          :'Could not sign in. Check your username and password, then retry.');
        return;
      }
      await router.replace(destination);
    } catch(e) {
      setError(registered?'Account created. Sign in to continue.':
        e instanceof ApiError&&e.status>=400&&e.status<500?e.message:
        'Could not reach the sign-in service. Please retry.');
    } finally {
      if(!leaving){inFlight.current=false;setPending(null);setWaking(false);}
    }
  }
  function handleAuthSubmit(e:FormEvent){
    e.preventDefault();
    void authenticate('form');
  }

  return (
    <main className="auth-page" style={{ minHeight: '100vh', boxSizing:'border-box', padding: 'clamp(16px,4vw,28px)', fontFamily: 'Inter, Arial, sans-serif', color: 'var(--text-main)', background: 'var(--bg-main-gradient)', backgroundColor: 'var(--bg-main)' }}>
      
      <style jsx>{`
        section { grid-template-columns: minmax(0,1fr); }
        .auth-grid {
          width: 100%;
          max-width: 1040px;
          display: grid;
          grid-template-columns: repeat(2,minmax(0,1fr));
          gap: 40px;
          align-items: center;
          overflow-wrap: anywhere;
        }
        .auth-form { min-width: 0; padding: clamp(16px,4vw,30px); }
        button { font-size: 15px; }
        button:disabled { opacity:.65; cursor:wait!important }
        .guest {display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;padding:10px;margin-top:15px;color:var(--accent-primary);background:transparent;border:none;cursor:pointer;font-weight:650;font-size:14px}
        .guest:hover {text-decoration:underline}
        .field {position:relative}
        .field button {position:absolute;right:4px;top:7px;height:42px;width:44px;border:0;background:none;color:var(--text-muted);cursor:pointer}
        .auth-page input:focus-visible { outline: 2px solid var(--accent-primary) !important; outline-offset: 2px; }
        @media(max-width: 760px) {
          .auth-grid { max-width: 460px; grid-template-columns: minmax(0,1fr); gap: 18px; padding: 24px 0; }
          .auth-intro p, .auth-intro div { display: none; }
          .auth-intro h1 { font-size: clamp(29px, 7.5vw, 36px) !important; line-height: 1.1 !important; letter-spacing: -.045em !important; margin: 0 !important; }
          input { font-size: 16px; }
        }
      `}</style>
      <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-main)', textDecoration: 'none', fontWeight: 900, fontSize: 20 }}>
        <img src="/divinecode.svg" alt="" style={{ width: 32, height: 32, objectFit: 'contain' }} />
        DivineCode
      </Link>

      <section style={{ minHeight: 'calc(100vh - 80px)', display: 'grid', placeItems: 'center' }}>
        <div className="auth-grid">
          <div className="auth-intro">
            <p style={{ color: 'var(--accent-primary)', fontWeight: 900, letterSpacing: '.14em', textTransform: 'uppercase', margin: 0 }}>DivineCode Arena</p>
            <h1 style={{ fontSize: 'clamp(42px,5.2vw,68px)', lineHeight: 1.05, margin: '12px 0', letterSpacing: '-.055em', color: 'var(--text-main)' }}>Pick up where you left off.</h1>
            <p style={{ color: 'var(--text-muted)', fontSize: 18, lineHeight: 1.75 }}>Sign in with Google or use your DivineCode username and password.</p>
            
            <div style={{ marginTop: 30, padding: 18, background: 'var(--table-hover)', borderLeft: '2px solid var(--accent-primary)', borderRadius: '0 12px 12px 0' }}>
              <h3 style={{ color: 'var(--accent-primary)', margin: '0 0 8px 0', fontSize: 16 }}>Exploring as a recruiter?</h3>
              <p style={{ color: 'var(--text-main)', margin: 0, fontSize: 14, lineHeight: 1.5 }}>
                Explore without a member account. Sign in normally to save interviews, private team drills and your own history.
              </p>
            </div>
          </div>

          <div className="auth-form" style={{ borderRadius: 30, border: '1px solid var(--border-color)', background: 'var(--bg-panel)', boxShadow: 'var(--light-shadow, 0 28px 90px rgba(0,0,0,.15))' }}>
            
            <div style={{ display: 'flex', gap: 20, marginBottom: 24, borderBottom: '1px solid var(--border-color)' }}>
              <button aria-pressed={mode==='signin'} disabled={loading} onClick={()=>selectMode('signin')} style={{ background: 'transparent', border: 'none', paddingBottom: 10, borderBottom: mode === 'signin' ? '2px solid var(--accent-primary)' : '2px solid transparent', color: mode === 'signin' ? 'var(--accent-primary)' : 'var(--text-muted)', fontSize: 18, fontWeight: 'bold', cursor: 'pointer', transition: '0.2s' }}>Sign In</button>
              <button aria-pressed={mode==='signup'} disabled={loading} onClick={()=>selectMode('signup')} style={{ background: 'transparent', border: 'none', paddingBottom: 10, borderBottom: mode === 'signup' ? '2px solid var(--accent-primary)' : '2px solid transparent', color: mode === 'signup' ? 'var(--accent-primary)' : 'var(--text-muted)', fontSize: 18, fontWeight: 'bold', cursor: 'pointer', transition: '0.2s' }}>Sign Up</button>
            </div>

            {/* The callback is routed back to the home experience after sign-in. */}
            <button disabled={loading} onClick={()=>authenticate('google')} style={{ width: '100%', padding: 14, borderRadius: 16, border: '1px solid var(--border-color)', background: 'var(--bg-panel-solid)', color: 'var(--text-main)', fontWeight: 900, cursor: 'pointer', marginBottom: 18, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, transition: '0.2s' }}>
              <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
              {pending==='google'?'Opening Google…':'Continue with Google'}
            </button>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'var(--text-muted)', margin: '18px 0' }}>
              <span style={{ height: 1, flex: 1, background: 'var(--border-color)' }} />or use your password<span style={{ height: 1, flex: 1, background: 'var(--border-color)' }} />
            </div>

            <form onSubmit={handleAuthSubmit}>
              {mode === 'signup' && (
                <>
                  <label htmlFor="auth-name" style={labelStyle}>Full Name</label>
                  <input id="auth-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Rahul Kumar" style={inputStyle} />
                  
                  <label htmlFor="auth-email" style={labelStyle}>Email Address *</label>
                  <input id="auth-email" autoComplete="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="coder@example.com" style={inputStyle} required />
                </>
              )}

              <label htmlFor="auth-handle" style={labelStyle}>{mode==='signup'?'Username':'Username or email'} *</label>
              <input id="auth-handle" autoComplete="username" autoCapitalize="none" spellCheck={false} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Coder_123" style={inputStyle} required />
              
              <label htmlFor="auth-password" style={labelStyle}>Password *</label>
              <div className="field">
                <input id="auth-password" type={visible?'text':'password'} autoComplete={mode==='signin'?'current-password':'new-password'}
                  value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" style={{...inputStyle,paddingRight:52}} required />
                <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>showPassword(!visible)}>
                  <Icon name={visible?'hidden':'eye'} size={20}/>
                </button>
              </div>
              {mode === 'signin' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-10px', marginBottom: '16px' }}>
                  <a 
                    href="/forgot-password" 
                    style={{ color: 'var(--accent-primary)', fontSize: '12px', textDecoration: 'none', fontWeight: 'bold' }}
                  >
                    Forgot password?
                  </a>
                </div>
              )}

              {displayedError && <p role="alert" style={{ color: 'var(--tone-danger, #ef4444)', fontSize: 14, marginTop: -8, marginBottom: 12 }}>{displayedError} <Link style={{color:'var(--accent-primary)'}} href="/status" prefetch={false}>Check connection</Link></p>}
              
              <button type="submit" disabled={loading} style={{ width: '100%', padding: 14, borderRadius: 16, border: '1px solid var(--border-color)', background: 'var(--accent-primary)', color: 'var(--on-accent,#062433)', fontWeight: 800, cursor: 'pointer', opacity: loading ? 0.6 : 1, transition: '0.2s' }}>
                {pending==='form' ? 'Signing in…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
              </button>
            </form>
            <button className="guest" onClick={()=>authenticate('guest')} disabled={loading}>
              <Icon name="play" size={19}/>{pending==='guest'?(waking?'Waking server…':'Starting guest session…'):'Recruiter Test Drive (Guest Mode)'}
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

const labelStyle: React.CSSProperties = { fontSize: 13, color: 'var(--text-muted)', fontWeight: 600 };
const inputStyle: React.CSSProperties = { width: '100%', padding: 13, margin: '6px 0 16px', border: '1px solid var(--border-color)', borderRadius: 14, background: 'var(--bg-card)', color: 'var(--text-main)', outline: 'none', boxSizing: 'border-box' };