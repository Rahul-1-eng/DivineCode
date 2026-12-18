import {getApiBaseUrlForClient} from '../lib/api';
/**
 * @file forgot-password.tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';

const API_BASE_URL = getApiBaseUrlForClient();

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    
    setStatus('loading');
    try {
      const res = await fetch(`${API_BASE_URL}/api/v2/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const data = await res.json();
      
      if (res.ok) {
        setStatus('success');
        setMessage(data.message);
      } else {
        setStatus('error');
        setMessage(data.error || 'Failed to request password reset.');
      }
    } catch (err) {
      setStatus('error');
      setMessage('Network error. Please try again.');
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--light-base, #020617)', fontFamily: 'Inter, sans-serif' }}>
      <Head><title>Forgot Password - DivineCode</title></Head>
      
      <div style={{ background: 'var(--light-panel, #0f172a)', padding: 40, borderRadius: 24, border: '1px solid var(--light-border, #1e293b)', width: '100%', maxWidth: 400, boxShadow: 'var(--light-shadow, 0 25px 50px -12px rgba(0,0,0,0.5))' }}>
        <div style={{ textAlign: 'center', marginBottom: 30 }}>
          <h1 style={{ color: 'var(--tone-ink, #eef2ff)', margin: '0 0 10px 0', fontSize: 24 }}>Reset Password</h1>
          <p style={{ color: 'var(--tone-label, #94a3b8)', margin: 0, fontSize: 14 }}>Enter your email address and we'll send you a link to reset your password.</p>
        </div>

        {status === 'success' ? (
          <div style={{ textAlign: 'center' }}>
            <div style={{ background: 'rgba(74, 222, 128, 0.1)', color: 'var(--tone-positive, #4ade80)', padding: 16, borderRadius: 12, border: '1px solid rgba(74, 222, 128, 0.4)', marginBottom: 20 }}>
              {message}
            </div>
            <p style={{ color: 'var(--tone-label, #94a3b8)', fontSize: 14 }}>
              The reset link was emailed to you — check your inbox and the spam folder.
            </p>
            <button onClick={() => router.push('/signin')} style={{ width: '100%', padding: 12, background: 'transparent', border: '1px solid var(--light-border, #334155)', color: 'var(--tone-ink, #eef2ff)', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold' }}>
              Return to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {status === 'error' && <div style={{ color: 'var(--tone-danger, #f87171)', fontSize: 14, textAlign: 'center' }}>{message}</div>}
            
            <div>
              <label style={{ display: 'block', color: 'var(--tone-label, #94a3b8)', fontSize: 12, marginBottom: 6, fontWeight: 'bold', textTransform: 'uppercase' }}>Email Address</label>
              <input 
                type="email" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="tourist@codeforces.com"
                required
                style={{ width: '100%', padding: '12px 16px', background: 'var(--light-base, #020617)', border: '1px solid var(--light-border, #334155)', borderRadius: 8, color: 'var(--tone-ink, #fff)', outline: 'none' }}
              />
            </div>

            <button disabled={status === 'loading'} type="submit" style={{ background: '#38bdf8', color: '#000', border: 'none', padding: 14, borderRadius: 8, fontWeight: 'bold', cursor: status === 'loading' ? 'not-allowed' : 'pointer', marginTop: 10 }}>
              {status === 'loading' ? 'Sending...' : 'Send Reset Link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}