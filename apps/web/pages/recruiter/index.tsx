import {useSession} from 'next-auth/react';
import Link from 'next/link';
import Icon from '../../components/Icon';
import InterviewHistory from '../../components/InterviewHistory';
/**
 * @file index.tsx
 * @author Rahul Kumar Sahoo
 * @description Entry gateway for the AI Recruiter pipeline. 
 * Manages the 3-step configuration wizard and the atomic 100-coin deduction transaction.
 */

import { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';
import { fetchApi } from '../../lib/api';

// -----------------------------------------------------------------------------
// Component Style Dictionary (Matches global DivineCode theme vars)
// -----------------------------------------------------------------------------
const STYLES: Record<string, React.CSSProperties> = {
  main: { minHeight: '100vh', padding: 'clamp(20px, 5vw, 60px)', background: 'var(--bg-main-gradient)', color: 'var(--text-main)', display: 'flex', justifyContent: 'center', alignItems: 'center', boxSizing: 'border-box' },
  card: { maxWidth: 650, width: '100%', background: 'var(--bg-panel-solid)', padding: 'clamp(30px, 5vw, 50px)', borderRadius: 24, border: '1px solid var(--border-color)', boxShadow: 'var(--light-shadow, 0 20px 40px rgba(0,0,0,0.3))', position: 'relative', overflow: 'hidden' },
  title: { fontSize: 'clamp(28px, 4vw, 36px)', margin: '10px 0', color: 'var(--text-main)', fontWeight: 900, letterSpacing: '-0.02em' },
  subtitle: { color: 'var(--text-muted)', fontSize: 16, lineHeight: 1.6, marginBottom: 30 },
  featureBox: { background: 'var(--bg-card)', padding: 25, borderRadius: 16, border: '1px solid var(--border-color)', marginBottom: 35 },
  label: { display: 'block', marginBottom: 10, fontWeight: 700, color: 'var(--text-main)', fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 },
  input: { width: '100%', padding: 16, borderRadius: 12, background: 'var(--bg-main)', color: 'var(--text-main)', border: '1px solid var(--border-color)', boxSizing: 'border-box', fontSize: 15, outline: 'none', transition: 'border-color 0.2s' },
  primaryBtn: { width: '100%', padding: '18px', borderRadius: 999, border: 0, background: 'linear-gradient(135deg, #a5b4fc, #22d3ee)', color: '#020617', fontWeight: 900, fontSize: 16, cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, transition: 'transform 0.2s, opacity 0.2s' },
  secondaryBtn: { padding: '18px', borderRadius: 999, border: '1px solid var(--border-color)', background: 'transparent', color: 'var(--text-main)', cursor: 'pointer', fontWeight: 700, fontSize: 15, transition: 'background 0.2s' }
};

export default function AiRecruiterGateway() {
  const router = useRouter();
  
  // Pipeline State
  const [step, setStep] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  
  // Candidate Configuration Profile
  const [field, setField] = useState('Software Engineering');
  const [goal, setGoal] = useState('Software Engineering Internship');
  const [techStack, setTechStack] = useState('');

  // Resume ingestion pipeline (PDF → pdf-parse → LLM-structured profile)
  const [resumeParsed, setResumeParsed] = useState<any>(null);
  const [resumeName, setResumeName] = useState<string | null>(null);
  const [isParsingResume, setIsParsingResume] = useState(false);
  const resumeInputRef = useRef<HTMLInputElement>(null);

  // The server quotes the price and remaining starter eligibility.
  const [entitlement, setEntitlement] = useState<any>(null);
  const [phone, setPhone] = useState('');

  // Only verified SMS can unlock an award.
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const {status,data}=useSession();
  const [issue,report]=useState('');
  const request=useRef<AbortController>();
  const saved=useRef<{input:string,id:string}>();
  const seq=useRef(0);

  // Coupon for coin-paid sessions
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<any>(null);

  async function loadEntitlement(){
    const version=++seq.current;
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    const timeout=setTimeout(()=>controller.abort(),15000);
    report('');
    try{
      const info=await fetchApi('/api/v2/recruiter/entitlement',{cache:'no-store',signal:controller.signal});
      if(!info?.success)throw Error('Could not confirm your interview access.');
      if(seq.current===version)setEntitlement(info);
    }catch(e:any){
      if(seq.current===version)report(controller.signal.aborted?'The interview service is slow to respond. You can warm up while you wait.':e.message);
    }finally{clearTimeout(timeout);}
  }
  useEffect(()=>{
    setEntitlement(null);
    saved.current=undefined;
    if(status==='authenticated')void loadEntitlement();
    return ()=>{seq.current++;request.current?.abort();};
  },[status,data?.user?.email]);

  const baseCost = entitlement?.sessionCost ?? 100;
  const luckyCost = entitlement?.sessionCostToday ?? baseCost;
  const couponCost = coupon ? Math.max(0, Math.round(baseCost * (100 - coupon.percentOff) / 100)) : baseCost;
  const todayCost = Math.min(luckyCost, couponCost); // best-of, mirroring the server
  const priceLabel = entitlement?.isAdmin ? 'Admin' : todayCost===0 ? 'Free offer' : todayCost+' coins';
  const needsOtpFlow = entitlement && !entitlement.isAdmin && !entitlement.phoneVerified && todayCost===0;
  const member=status==='authenticated'&&entitlement&&!entitlement.guest&&!issue;
  const needsFunds=member&&!entitlement.isAdmin&&entitlement.coins<todayCost;

  const requestOtp = async () => {
    if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10))) {
      return toast.error('Enter a valid 10-digit mobile number.');
    }
    setOtpBusy(true);
    try {
      const res = await fetchApi('/api/v2/recruiter/phone/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone })
      });
      setOtpSent(true);
      toast.success('If this number is eligible, a code will arrive by SMS. It expires in 5 minutes.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not send the OTP.');
    } finally {
      setOtpBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!/^\d{6}$/.test(otpCode.trim())) return toast.error('Enter the 6-digit OTP.');
    setOtpBusy(true);
    try {
      const result=await fetchApi('/api/v2/recruiter/phone/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ code: otpCode.trim() })
      });
      toast.success(result.credited ? 'Verified. '+result.credited+' starter coins added.' : 'Mobile verified. No additional starter award.');
      setOtpSent(false);
      setOtpCode('');
      loadEntitlement();
    } catch (err: any) {
      toast.error(err?.message || 'OTP verification failed.');
    } finally {
      setOtpBusy(false);
    }
  };

  const applyCoupon = async () => {
    const code = couponInput.trim();
    if (!code) return;
    try {
      const res = await fetchApi('/api/v2/coins/coupons/preview', {
        method: 'POST',
        body: JSON.stringify({ code, context: 'AI_SESSION' })
      });
      setCoupon(res);
      toast.success(`Coupon ${res.code} applied — ${res.percentOff}% off this session!`, { icon: '🎟️' });
    } catch (err: any) {
      setCoupon(null);
      toast.error(err?.message || 'Invalid coupon.');
    }
  };

  const handleResumeUpload = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      return toast.error('Please upload a PDF resume.');
    }
    if (file.size > 5 * 1024 * 1024) {
      return toast.error('Resume must be under 5MB.');
    }

    setIsParsingResume(true);
    const parsingToast = toast.loading('Extracting and structuring your resume…');

    try {
      const formData = new FormData();
      formData.append('resume', file);
      const res = await fetchApi('/api/v2/recruiter/resume', { method: 'POST', body: formData });

      setResumeParsed(res.resumeParsed);
      setResumeName(file.name);

      // Prefill the competency matrix from extracted skills if it's still empty
      if (res.structured && Array.isArray(res.resumeParsed?.skills) && res.resumeParsed.skills.length > 0) {
        setTechStack(prev => prev.trim().length > 0 ? prev : res.resumeParsed.skills.join(', '));
        toast.success(`Resume parsed — ${res.resumeParsed.skills.length} skills extracted. Round 2 will drill into YOUR projects.`, { id: parsingToast, icon: '📄', duration: 5000 });
      } else {
        toast.success('Resume text captured. The interviewer will reference it in Round 2.', { id: parsingToast, icon: '📄' });
      }
    } catch (err: any) {
      toast.error(err?.message || 'Resume parsing failed — you can still continue without it.', { id: parsingToast });
    } finally {
      setIsParsingResume(false);
      if (resumeInputRef.current) resumeInputRef.current.value = '';
    }
  };

  // -----------------------------------------------------------------------------
  // Transaction Execution Engine
  // -----------------------------------------------------------------------------
  const executePipelineInitialization = async () => {
    if (techStack.trim().length < 5) {
      return toast.error("Please provide a valid tech stack so the interviewer can tailor your rounds.");
    }
    if(!member||isProcessing)return;
    if(needsOtpFlow)return toast.error('Verify your mobile before using a free offer.');
    if(needsFunds)return toast.error('Check your balance or apply a coupon before starting.');
    setIsProcessing(true);
    const loadingToast = toast.loading('Preparing your first question…');
    try {
      const input=JSON.stringify({field,goal,techStack:techStack.split(',').map(t=>t.trim()),resumeParsed});
      if(saved.current?.input!==input){
        const response=await fetchApi('/api/v2/recruiter/profile',{method:'POST',body:input});
        saved.current={input,id:response.profile.id};
      }
      const sessionRes = await fetchApi('/api/v2/recruiter/sessions', {
        method: 'POST',
        body: JSON.stringify({
          profileId:saved.current.id,expectedCost:todayCost,
          ...(coupon ? { couponCode: coupon.code } : {})
        })
      });
      if (sessionRes.success) {
        toast.success("Your interview is ready.", { id: loadingToast, icon: '⚡' });
        router.push(`/recruiter/session/${sessionRes.session.id}`);
      }
    } catch (err: any) {
      const code = err?.data?.code;
      if (code === 'PHONE_TAKEN') {
        toast.error("This mobile number is already linked to another account. Free trials are one set per person.", { id: loadingToast, duration: 6000 });
      } else if (code === 'PHONE_REQUIRED' || code === 'PHONE_OTP_REQUIRED') {
        toast.error("Verify your mobile number to claim the free interviews.", { id: loadingToast });
      } else if (code === 'COUPON_INVALID' || code === 'COUPON_USED') {
        toast.error(err.message, { id: loadingToast, duration: 6000 });
        setCoupon(null);
      } else if (err?.status === 402 || err.message?.includes('coins') || err.message?.includes('Insufficient')) {
        toast.error('Your balance changed. Check the updated cost or apply a coupon. Your setup is still here.', { id: loadingToast, duration: 6000 });
      } else {
        toast.error(`${err.message || 'Could not start the interview.'}`, { id: loadingToast });
      }
      void loadEntitlement();
    } finally {
      setIsProcessing(false);
    }
  };

  // -----------------------------------------------------------------------------
  // Render Pipeline
  // -----------------------------------------------------------------------------
  return (
    <main style={STYLES.main}>
      <Toaster position="top-center" toastOptions={{ style: { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)' } }} />

      <style>{`
        .wizard-card{box-sizing:border-box}
        .dc-rehearse{display:flex;align-items:center;gap:14px;text-align:left;padding:16px;border-radius:16px;background:var(--table-hover);border:1px solid var(--border-color);color:var(--accent-primary)!important;text-decoration:none;line-height:1.5}
        .dc-rehearse:hover{border-color:currentColor}
        .dc-rehearse small{display:block;color:var(--text-muted);font-size:14px}
        .dc-rehearse strong{font-size:16px}
        @media (max-width: 480px) {
          .wizard-card { padding: 26px 18px !important; }
          .wizard-actions { flex-direction: column-reverse !important; }
          .wizard-actions button { flex: none !important; width: 100%; }
        }
      `}</style>

      <div className="wizard-card" style={STYLES.card}>
        <div aria-label="Interview setup" style={{display:'flex',gap:10,marginBottom:22}}>
          {['Overview','Role','Skills'].map((label,i)=><div key={label} aria-current={step===i?'step':undefined}
            style={{flex:1,color:i===step?'var(--text-main)':'var(--text-muted)',fontSize:13,fontWeight:650}}>
            {i+1} · {label}
            <div style={{background:'var(--border-color)',height:3,borderRadius:5,marginTop:8}}>
              <motion.div animate={{scaleX:i<=step?1:0}} style={{transformOrigin:'left',height:3,background:'var(--accent-primary)',borderRadius:5}}/>
            </div>
          </div>)}
        </div>
        <AnimatePresence mode="wait">
          
          {/* Node 0: The Paywall */}
          {step === 0 && (
            <motion.div key="step0" initial={false} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }}>
              <div style={{marginBottom:20}}>
                <h1 style={STYLES.title}>Mock interview</h1>
                <p style={{...STYLES.subtitle,marginBottom:16}}>Try a short rehearsal or set up three rounds with the AI interviewer.</p>
                <Link href="/recruiter/warmup" prefetch={false} className="dc-rehearse">
                  <Icon name="mic" size={26}/>
                  <span><strong>Free interview warm-up</strong><small>Two timed prompts · No sign-in or coins</small></span>
                  <span style={{marginLeft:'auto'}} aria-hidden="true">→</span>
                </Link>
                <p><Link style={{color:'var(--accent-primary)',fontWeight:650}} href="/studio#career-signals" prefetch={false}>Explore recruiter-aligned skills and visual lessons →</Link></p>
                <InterviewHistory/>
                <p><Link style={{color:'var(--accent-primary)',fontWeight:650}} href="/resume" prefetch={false}>Review my résumé before the interview →</Link></p>
              </div>

              <details style={{...STYLES.featureBox,padding:16,marginBottom:18}}>
                <summary style={{ margin: '0 0 15px 0', color: 'var(--accent-primary)', fontSize: 15, textTransform: 'uppercase', letterSpacing: 1 }}>What to expect in the full interview</summary>
                <ul style={{ color: 'var(--text-main)', paddingLeft: 20, lineHeight: 1.8, margin: 0, fontSize: 15 }}>
                  <li><strong>Round 1</strong> · Solve a coding problem in the editor</li>
                  <li><strong>Round 2</strong> · Discuss your résumé and system design</li>
                  <li><strong>Round 3</strong> · Work through a behavioral question</li>
                  <li><strong>Feedback</strong> · Strengths, areas to improve and an interview verdict</li>
                </ul>
              </details>

              {!entitlement?.dailyClaimed && entitlement?.luckyDeal?.label && (
                <div style={{ marginBottom: 18, padding: '12px 18px', borderRadius: 12, background: 'rgba(74,222,128,0.09)', border: '1px solid rgba(74,222,128,0.4)', color: 'var(--tone-positive, #4ade80)', fontWeight: 700, fontSize: 13.5, textAlign: 'center' }}>
                  {entitlement.luckyDeal.label}
                </div>
              )}

              {status==='unauthenticated'||entitlement?.guest ? <>
                <p>Use a regular account to save your rounds and feedback. Guest sessions can explore the interview tracks.</p>
                <a style={{...STYLES.primaryBtn,display:'block',boxSizing:'border-box',textDecoration:'none'}} href="/signin?next=recruiter">Sign in for an interview</a>
                <p><a href="/interview">Browse interview tracks</a></p>
              </> : issue ? <p role="alert">{issue} <button onClick={loadEntitlement}>Retry</button> <a href="/status">Check connection</a></p>
              : !member ? <p role="status">Checking interview access…</p> :
                <button onClick={()=>setStep(1)} style={STYLES.primaryBtn}>Set up interview · {priceLabel}</button>}
              {member && !entitlement.phoneVerified && (entitlement.starterCoins>0||needsOtpFlow) && (
                <p role="status" style={{lineHeight:1.6,color:'var(--text-muted)'}}>
                  {entitlement.otpChannel==='SMS'
                    ? entitlement.starterCoins>0?'Verify your mobile during setup to claim '+entitlement.starterCoins+' starter coins once.':'Verify your mobile during setup to use this offer.'
                    : <>SMS verification is unavailable. Starter coins and free offers that need verification are paused. <button onClick={loadEntitlement}>Check again</button></>}
                </p>
              )}
              {member && !entitlement.isAdmin && (
                <p style={{ textAlign: 'center', marginTop: 14, marginBottom: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                  Balance: <strong style={{ color: 'var(--tone-gold, #fbbf24)' }}>{entitlement.coins} 🪙</strong>
                  {' '}· <a href="/coins" style={{ color: 'var(--tone-link, #22d3ee)', cursor: 'pointer', textDecoration: 'underline dotted' }}>
                    Open wallet →
                  </a>
                </p>
              )}

              <button
                onClick={() => router.push('/recruiter/book')}
                style={{ width: '100%', marginTop: 18, padding: '15px', borderRadius: 999, border: '1px solid var(--border-color)', background: 'transparent', color: 'var(--text-main)', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
              >
                Book a live session with a recruiter →
              </button>
            </motion.div>
          )}

          {/* Node 1: Target Definition */}
          {step === 1 && (
            <motion.div key="step1" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }}>
              <h2 style={{ ...STYLES.title, fontSize: 28, marginTop: 0 }}>Which role are you preparing for?</h2>
              <p style={STYLES.subtitle}>Choose a field and a target role. These shape your interview questions.</p>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: 25, marginTop: 10 }}>
                <div>
                  <label style={STYLES.label} htmlFor="field">Field</label>
                  <select id="field" value={field} onChange={(e) => setField(e.target.value)} style={STYLES.input}>
                    <option value="Software Engineering">Software Engineering (Full-Stack/Backend)</option>
                    <option value="Data Science">Data Science / Machine Learning</option>
                    <option value="Frontend Engineering">Frontend Engineering</option>
                  </select>
                </div>
                <div>
                  <label style={STYLES.label} htmlFor="goal">Target role</label>
                  <input type="text" id="goal" maxLength={200} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g., Google 2026 Associate SWE" style={STYLES.input} />
                </div>
              </div>

              <div className="wizard-actions" style={{ display: 'flex', gap: 15, marginTop: 40 }}>
                <button onClick={() => setStep(0)} style={{ ...STYLES.secondaryBtn, flex: 1 }}>Back</button>
                <button disabled={!goal.trim()} onClick={() => setStep(2)} style={{ ...STYLES.primaryBtn, flex: 2 }}>Skills and résumé</button>
              </div>
            </motion.div>
          )}

          {/* Node 2: What have you worked with? */}
          {step === 2 && (
            <motion.div key="step2" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20, transition: { duration: 0.2 } }}>
              <h2 style={{ ...STYLES.title, fontSize: 28, marginTop: 0 }}>What have you worked with?</h2>
              <p style={STYLES.subtitle}>List your tools and languages. An optional résumé helps tailor the second round. Upload only details you want to share with the interview provider.</p>

              {/* Resume Ingestion: optional but powers a personalized Round 2 */}
              <div style={{ marginBottom: 25 }}>
                <label style={STYLES.label} htmlFor="pdf">Résumé (PDF, optional)</label>
                <input
                  id="pdf" ref={resumeInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleResumeUpload(f); }}
                />
                {resumeParsed ? (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 18px', borderRadius: 12, background: 'rgba(74, 222, 128, 0.08)', border: '1px solid rgba(74, 222, 128, 0.35)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span style={{ fontSize: 20 }}>📄</span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resumeName}</div>
                        <div style={{ fontSize: 12, color: 'var(--tone-positive, #4ade80)' }}>
                          {Array.isArray(resumeParsed?.skills) && resumeParsed.skills.length > 0
                            ? `Parsed · ${resumeParsed.skills.length} skills · ${resumeParsed.projects?.length || 0} projects extracted`
                            : 'Text captured for the Round 2 deep dive'}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => { setResumeParsed(null); setResumeName(null); }}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: 18, flexShrink: 0 }}
                      title="Remove resume"
                    >✕</button>
                  </div>
                ) : (
                  <button
                    disabled={isParsingResume}
                    onClick={() => resumeInputRef.current?.click()}
                    style={{ width: '100%', padding: '18px', borderRadius: 12, border: '2px dashed var(--border-color)', background: 'var(--bg-main)', color: 'var(--text-muted)', cursor: isParsingResume ? 'wait' : 'pointer', fontSize: 14, fontWeight: 600 }}
                  >
                    {isParsingResume ? 'Reading your résumé…' : 'Choose a PDF for round 2'}
                  </button>
                )}
              </div>

              <div style={{ marginTop: 10 }}>
                <label style={STYLES.label} htmlFor="stack">Skills, separated by commas</label>
                <textarea 
                  id="stack" maxLength={800} value={techStack} 
                  onChange={(e) => setTechStack(e.target.value)} 
                  placeholder="e.g. React, Next.js, Node.js, Prisma, PostgreSQL..." 
                  style={{ ...STYLES.input, minHeight: 140, resize: 'vertical', fontFamily: 'monospace' }} 
                />
              </div>

              {member && !entitlement.isAdmin && (!entitlement.phoneVerified && (entitlement.starterCoins>0||needsOtpFlow||entitlement.otpChannel==="SMS")) && (
                <div style={{marginTop:24}}>
                  <h3>{entitlement.starterCoins ? 'Claim '+entitlement.starterCoins+' starter coins' : 'Verify your free offer'}</h3>
                  <p>One starter award per Indian mobile number. The number stays linked to this account. We keep a protected record of the claim to prevent repeats.</p>
                  {entitlement.otpChannel!=='SMS' ? <p role="status">SMS is unavailable. You can still use existing coins for paid interviews. <a href="/status">Service status</a></p> : <>
                  <label htmlFor="interview-phone" style={STYLES.label}>Mobile number (+91)</label>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      id="interview-phone" type="tel" autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      maxLength={20}
                      disabled={otpSent}
                      style={{ ...STYLES.input, flex: '1 1 200px', width: 'auto', opacity: otpSent ? 0.6 : 1 }}
                    />
                    {entitlement?.otpRequired && (
                      <button
                        onClick={requestOtp}
                        disabled={otpBusy}
                        style={{ ...STYLES.primaryBtn, width: 'auto', padding: '14px 22px', fontSize: 14, opacity: otpBusy ? 0.6 : 1 }}
                      >
                        {otpBusy && !otpSent ? 'Sending…' : otpSent ? 'Resend OTP' : 'Send OTP'}
                      </button>
                    )}
                  </div>

                  {otpSent && (
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                      <input
                        type="text"
                        aria-label="SMS code" autoComplete="one-time-code" inputMode="numeric"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6-digit OTP"
                        style={{ ...STYLES.input, flex: '1 1 140px', width: 'auto', letterSpacing: 6, fontFamily: 'monospace' }}
                      />
                      <button
                        onClick={verifyOtp}
                        disabled={otpBusy}
                        style={{ ...STYLES.primaryBtn, width: 'auto', padding: '14px 22px', fontSize: 14, opacity: otpBusy ? 0.6 : 1 }}
                      >
                        {otpBusy ? 'Verifying…' : '✓ Verify'}
                      </button>
                      <button onClick={()=>{setOtpSent(false);setOtpCode('')}} disabled={otpBusy}>Change number</button>
                    </div>
                  )}
                  </>}
                </div>
              )}
              {issue&&<p role="alert">{issue} <button onClick={loadEntitlement}>Retry</button></p>}
              {needsFunds && <p role="status">You have {entitlement.coins} coins. This interview costs {todayCost}. <a href="/coins">Open wallet</a></p>}

              {/* Coin payers can drop an admin coupon for a discounted session */}
              {!entitlement?.isAdmin && (
                <div style={{ marginTop: 25 }}>
                  <label style={STYLES.label} htmlFor="coupon">Coupon code (optional)</label>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      id="coupon" value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="e.g. DIVINE50"
                      style={{ ...STYLES.input, flex: '1 1 160px', width: 'auto', fontFamily: 'monospace', letterSpacing: 2 }}
                    />
                    <button
                      onClick={coupon ? () => { setCoupon(null); setCouponInput(''); } : applyCoupon}
                      style={{ ...STYLES.secondaryBtn, width: 'auto', padding: '14px 22px', fontSize: 14 }}
                    >
                      {coupon ? `✕ Remove (−${coupon.percentOff}%)` : 'Apply'}
                    </button>
                  </div>
                </div>
              )}

              <div className="wizard-actions" style={{ display: 'flex', gap: 15, marginTop: 40 }}>
                <button disabled={isProcessing} onClick={() => setStep(1)} style={{ ...STYLES.secondaryBtn, flex: 1, opacity: isProcessing ? 0.5 : 1 }}>Back</button>
                <button disabled={isProcessing||isParsingResume||!member||!!needsOtpFlow||!!needsFunds||otpBusy} onClick={executePipelineInitialization} style={{ ...STYLES.primaryBtn, flex: 2, opacity: isProcessing ? 0.7 : 1 }}>
                  {isProcessing ? 'Preparing…' : 'Start interview · '+priceLabel}
                </button>
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </main>
  );
}