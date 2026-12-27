/**
 * @file VoiceInterviewer.tsx
 * @author Rahul
 * @description Neural voice screening terminal utilizing native Web Speech API.
 * Handles hardware stream buffering, real-time transcript mutation, and inference gateway signaling.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { fetchApi } from '../lib/api';
import { speakText, stopSpeaking, primeVoices } from '../lib/voice';
import InterviewFaceRoom from './InterviewFaceRoom';

// --- Structural Types ---
interface QuestionPayload {
  id: string;
  title?: string;
  prompt?: string;
  context?: string;
  track?: { title?: string };
  videoUrl?: string; // Explicit video reference if provided by the DB
}

// YouTube killed search-based embeds (listType=search) ages ago, they just show
// an error player now. So only embed when a real 11-char video id can be pulled
// out of the stored link; otherwise the UI shows the search-link card instead.
function buildReferenceVideoUrl(question: QuestionPayload): string | null {
  if (!question.videoUrl) return null;
  const match = question.videoUrl.trim().match(
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|shorts\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/i
  );
  return match ? `https://www.youtube.com/embed/${match[1]}` : null;
}

function buildReferenceSearchUrl(question: QuestionPayload) {
  const seed = [question.title, question.prompt, question.context, question.track?.title]
    .filter(Boolean)
    .join(' ')
    .trim();
  const query = seed || 'software engineering interview explanation';
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

interface EvaluationMetrics {
  tech: number;
  fluency: number;
  tips: string;
}

interface ChatTranscript {
  role: 'interviewer' | 'candidate';
  text: string;
}

interface VoiceInterviewerProps {
  currentQuestion: QuestionPayload;
  code?: string;
  onSuccess: () => void;
}

// Augment Window for Webkit Speech API access without TS compiler errors
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

export default function VoiceInterviewer({ currentQuestion, code, onSuccess }: VoiceInterviewerProps) {
  // Application State
  const [isListening, setIsListening] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  const [spoken,setSpoken]=useState(false),[micConsent,setMicConsent]=useState(false);
  const live=useRef(true),evaluation=useRef<AbortController>(),successTimer=useRef<ReturnType<typeof setTimeout>>();
  const [transcript, setTranscript] = useState('');
  const [chatLog, setChatLog] = useState<ChatTranscript[]>([]);
  const [isSupported, setIsSupported] = useState(true);
  const [typedAnswer, setTypedAnswer] = useState('');
  const requestInFlight = useRef(false);
  const [metrics, setMetrics] = useState<EvaluationMetrics | null>(null);
  const [videoError, setVideoError] = useState(false);
  
  // Hardware Interface Refs
  const recognitionRef = useRef<any>(null);
  const transcriptBuffer = useRef('');
  const capture=useRef(false);

  const activeVideoUrl = buildReferenceVideoUrl(currentQuestion);
  const referenceSearchUrl = buildReferenceSearchUrl(currentQuestion);
  const hasQuestionContext = Boolean(currentQuestion?.title || currentQuestion?.prompt || currentQuestion?.context);

  useEffect(() => {
    setVideoError(false);
  }, [currentQuestion?.id, currentQuestion?.title]);

  // 1. Hardware Initialization Pipeline
  useEffect(() => {
    if (typeof window === 'undefined') return;

    live.current=true;
    // Warm the shared TTS engine (async voice list + first-gesture audio unlock)
    primeVoices();

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setIsSupported(false);
      return ()=>{live.current=false;evaluation.current?.abort();if(successTimer.current)clearTimeout(successTimer.current);stopSpeaking();};
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true; 
    recognition.interimResults = true;
    // Set to en-IN to ensure maximum fidelity for local accents based on target demographic
    recognition.lang = 'en-IN'; 
    
    recognition.onresult = (event: any) => {
      if(!capture.current)return;
      let currentTranscript = '';
      for (let i = 0; i < event.results.length; i++) {
        currentTranscript += event.results[i][0].transcript;
      }
      // Mutate ref directly to avoid dependency cycle re-renders during high-frequency audio polling
      transcriptBuffer.current = currentTranscript.slice(0,5000);
      setTranscript(transcriptBuffer.current);
    };

    recognition.onerror = (event: any) => {
      capture.current=false;setIsListening(false);if(transcriptBuffer.current.trim())setTypedAnswer(transcriptBuffer.current);
      // Safely ignore no-speech timeouts, but alert on hard hardware/permission faults
      if (event.error === 'not-allowed') {
        toast.error("Hardware constraint: Microphone access denied.");
        setIsListening(false);
      } else if (event.error !== 'no-speech') {
        console.warn(`Speech recognition fault: ${event.error}`);
      }
    };

    recognition.onend = () => {
      if(capture.current&&transcriptBuffer.current.trim())setTypedAnswer(transcriptBuffer.current);capture.current=false;
      // The Web Speech API natively stops on long pauses. 
      // Only UI state is updated here to prevent prematurely submitting incomplete algorithmic thoughts.
      setIsListening(false);
    };

    recognitionRef.current = recognition;

    const hidden=()=>{if(document.hidden){capture.current=false;recognition.abort();setIsListening(false);if(transcriptBuffer.current.trim())setTypedAnswer(transcriptBuffer.current);stopSpeaking();setSpoken(false);setIsAiSpeaking(false);}};
    document.addEventListener('visibilitychange',hidden);
    // Critical cleanup: ensure no hanging audio hardware allocations survive unmount
    return () => {
      live.current=false;capture.current=false;document.removeEventListener('visibilitychange',hidden);evaluation.current?.abort();if(successTimer.current)clearTimeout(successTimer.current);
      recognition.onresult=null;recognition.onend=null;recognition.onerror=null;
      if (recognitionRef.current) recognitionRef.current.abort();
      stopSpeaking();
    };
  }, []);

  // 2. Inference & Evaluation Pipeline
  const processAudioToAi = useCallback(async (userText: string) => {
    if (requestInFlight.current) return;
    if (userText.trim().length < 10) {
      toast.error("Audio buffer insufficient for technical evaluation.");
      return;
    }

    requestInFlight.current = true;
    const ctrl=new AbortController();evaluation.current=ctrl;const timeout=setTimeout(()=>ctrl.abort(),30000);
    setMetrics(null);
    setChatLog(prev => [...prev, { role: 'candidate', text: userText }]);
    setTranscript('');
    transcriptBuffer.current = '';
    setIsAiSpeaking(true);

    try {
      const data = await fetchApi(`/api/v2/interview/questions/${currentQuestion.id}/mock`, {
        method: 'POST',
        signal:ctrl.signal,
        body: JSON.stringify({ 
            userResponse: userText, 
            history: chatLog, 
            code: code || "" // Force empty string if code is undefined
        })
      });
      
      if (!live.current)return;
      if (data?.evaluation) {
        const aiResponseText = `${data.evaluation.feedback} ${data.evaluation.followUpQuestion || ""}`;
        setChatLog(prev => [...prev, { role: 'interviewer', text: aiResponseText }]);
        
        setMetrics({
          tech: data.evaluation.technicalScore || 0,
          fluency: data.evaluation.fluencyScore || 0,
          tips: data.evaluation.pronunciationTips || "Execution clear."
        });

        // Trigger upstream success callback if algorithmic thresholds are satisfied
        if (data.evaluation.isPassed) {
          toast.success("Technical Module Resolved Successfully", { icon: '🏆' });
          successTimer.current=setTimeout(() => {if(live.current)onSuccess();}, 2000);
        }
        
        executeSpeechSynthesis(aiResponseText);
      } else {
        const fallbackText = 'The evaluation service is temporarily unavailable. Your answer is available in the text box for retry. Please summarize the core idea, the complexity, and a small example.';
        setChatLog(prev => [...prev, { role: 'interviewer', text: fallbackText }]);
        setTypedAnswer(userText);
        executeSpeechSynthesis(fallbackText);
      }
    } catch (err) {
      if(!live.current)return;
      const fallbackText = 'The evaluation service is temporarily unavailable. Your answer is available in the text box for retry. Please summarize your thought process and time complexity.';
      setChatLog(prev => [...prev, { role: 'interviewer', text: fallbackText }]);
      setTypedAnswer(userText);
      executeSpeechSynthesis(fallbackText); // onEnd clears isAiSpeaking
    } finally { clearTimeout(timeout);requestInFlight.current = false;if(evaluation.current===ctrl)evaluation.current=undefined; }
  }, [chatLog, currentQuestion.id, code, onSuccess]);

  // 3. Audio Synthesis Execution — delegated to the shared lib/voice.ts engine
  // (chunking, voice-list loading, cancel/speak race, keep-alive all handled there)
  const executeSpeechSynthesis = (text: string) => {
    // Halt input stream while AI is broadcasting to prevent recursive microphone feedback loops
    capture.current=false;if (recognitionRef.current) recognitionRef.current.abort();
    if(document.hidden){setIsAiSpeaking(false);return;}
    setIsAiSpeaking(true);
    speakText(text, {
      rate: 1.0,
      pitch: 1.05,
      onStart:()=>setSpoken(true),
      onEnd: () => {setIsAiSpeaking(false);setSpoken(false);},
      onBlocked: () => {
        setIsAiSpeaking(false);setSpoken(false);
        toast('Tap anywhere on the page to enable the interviewer voice.', { icon: '🔊' });
      }
    });
  };

  // 4. Hardware Input Toggle
  const toggleMic = () => {
    if (isListening) {
      // Review transcript first; no automatic submission.
      recognitionRef.current?.stop();
      if(transcriptBuffer.current.trim())setTypedAnswer(transcriptBuffer.current);
      // Keep the review submission disabled until recognition's final onend.
    } else {
      // Clear previous states and engage microphone hardware
      if(!micConsent||!recognitionRef.current||requestInFlight.current||capture.current)return;
      stopSpeaking();
      setIsAiSpeaking(false);setSpoken(false);
      setTranscript('');
      transcriptBuffer.current = '';
      
      try {
        capture.current=true;recognitionRef.current?.start();
        setIsListening(true);
      } catch (e) {
        // Handle cases where the mic is already silently listening in the background OS layer
        capture.current=false;console.warn("Hardware initialization overlapping:", e);
      }
    }
  };

  return (
    <div style={STYLES.container}>
      {/* Active Recording State Visualizer */}
      <AnimatePresence>
        {isListening && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
            exit={{ opacity: 0 }} 
            style={STYLES.recordingAura} 
          />
        )}
      </AnimatePresence>

      <div style={STYLES.headerRow}>
        <h3 style={{ color: 'var(--accent-primary)', margin: 0, fontSize: 20 }}>AI Interview Practice</h3>
        <div style={STYLES.badge}>
          <span style={{ color: '#fbbf24' }}>★</span> Practice feedback
        </div>
      </div>
      
      <InterviewFaceRoom speaking={spoken} listening={isListening} disabled={isListening||isAiSpeaking||requestInFlight.current} onReadQuestion={()=>executeSpeechSynthesis(chatLog.length?chatLog.filter(x=>x.role==='interviewer').slice(-1)[0]?.text||currentQuestion.prompt||currentQuestion.title||'Explain your approach.':currentQuestion.prompt||currentQuestion.title||'Explain your approach.')}/>
      <details style={STYLES.referenceBar}><summary>Optional reference video</summary>
        {activeVideoUrl&&!videoError?<div style={STYLES.videoWrapper}><iframe src={activeVideoUrl} allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowFullScreen style={{width:'100%',height:'100%',border:'none'}} title="Reference Material" onError={()=>setVideoError(true)}/></div>:<a href={referenceSearchUrl} target="_blank" rel="noreferrer" style={STYLES.referenceLink}>Open matching lesson</a>}
      </details>
      <div style={STYLES.referenceBar}>
        <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{hasQuestionContext ? 'Reference search ready for this topic.' : 'Reference material is being prepared for the selected practice problem.'}</span>
        <a href={referenceSearchUrl} target="_blank" rel="noreferrer" style={STYLES.referenceLink}>
          Open matching YouTube lesson
        </a>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', position: 'relative', zIndex: 2 }}>
      </div>

      <div style={{ minHeight: 60, marginBottom: 20, position: 'relative', zIndex: 2 }}>
        <p style={{ color: isListening ? 'var(--text-main)' : 'var(--text-muted)', fontSize: 18, margin: 0, fontStyle: isListening ? 'normal' : 'italic', transition: 'color 0.3s' }}>
          {isAiSpeaking ? "Interviewer responding…" : isListening ? (transcript || "Listening…") : "Speak or type your answer, then review and submit."}
        </p>
      </div>

      <label style={{display:'block',textAlign:'left',marginBottom:12,fontSize:13}}><input type="checkbox" checked={micConsent} onChange={e=>{setMicConsent(e.target.checked);if(!e.target.checked){capture.current=false;recognitionRef.current?.abort();setIsListening(false);}}}/> Allow browser microphone recognition for this session. Your browser may process speech remotely; review the transcript before sending it to the AI evaluator.</label>
      <button
        onClick={toggleMic} 
        disabled={isAiSpeaking || !isSupported || !micConsent}
        style={{ ...STYLES.toggleBtn, background: isListening ? '#ef4444' : 'var(--accent-primary)', color: isListening ? '#fff' : '#020617', boxShadow: isListening ? '0 10px 30px rgba(239,68,68,0.4)' : '0 10px 30px var(--accent-glow)', opacity: isAiSpeaking ? 0.5 : 1 }}
      >
        {isListening ? 'Stop and review answer' : 'Start speaking'}
      </button>

      <div style={{ marginTop: 20, textAlign: 'left', position: 'relative', zIndex: 2 }}>
        <label htmlFor="typed-interview-answer">Type or edit your answer {!isSupported ? '(microphone not supported)' : '(optional)'}</label>
        <textarea id="typed-interview-answer" value={typedAnswer} onChange={e => setTypedAnswer(e.target.value)} maxLength={5000} rows={4} style={{ width:'100%', boxSizing:'border-box', margin:'8px 0', padding:12, color:'var(--text-main)', background:'var(--bg-card)', border:'1px solid var(--border-color)', borderRadius:10 }} />
        <button disabled={isAiSpeaking || isListening || requestInFlight.current || typedAnswer.trim().length < 10} onClick={() => { const answer = typedAnswer; setTypedAnswer(''); void processAudioToAi(answer); }}>Submit answer to AI</button>
      </div>
      {/* Post-Inference Telemetry */}
      {metrics && (
        <div style={STYLES.metricsGrid}>
          <div style={STYLES.metricCardPrimary}>
            <div style={STYLES.metricLabel}>Technical Logic</div>
            <div style={{ fontSize: 28, color: 'var(--accent-primary)', fontWeight: 'bold' }}>{metrics.tech}/100</div>
          </div>
          <div style={STYLES.metricCardSecondary}>
            <div style={STYLES.metricLabel}>English Fluency</div>
            <div style={{ fontSize: 28, color: '#a855f7', fontWeight: 'bold' }}>{metrics.fluency}/100</div>
          </div>
          <div style={STYLES.evaluationBlock}>
            <strong style={{ color: '#a855f7' }}>Execution Log:</strong> {metrics.tips}
          </div>
        </div>
      )}

      {/* Synchronized Transcript Buffer */}
      <div style={STYLES.chatContainer}>
        {chatLog.length === 0 && <div style={{ color: 'var(--text-muted)', textAlign: 'center', fontStyle: 'italic', padding: '20px 0' }}>Telemetry logs will append dynamically during the screening.</div>}
        {chatLog.map((log, i) => (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} key={i} style={{ marginBottom: 20, color: log.role === 'interviewer' ? 'var(--accent-primary)' : 'var(--text-main)', lineHeight: 1.6, background: log.role === 'interviewer' ? 'transparent' : 'var(--table-hover)', padding: log.role === 'interviewer' ? 0 : '12px 16px', borderRadius: 12 }}>
            <strong style={{ display: 'block', marginBottom: 6, color: log.role === 'interviewer' ? 'var(--accent-primary)' : 'var(--text-muted)', fontSize: 13, textTransform: 'uppercase', letterSpacing: 1 }}>{log.role === 'interviewer' ? 'Neural Recruiter' : 'Candidate Vector'}</strong>
            {log.text}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Component Style Dictionary
// -----------------------------------------------------------------------------
const STYLES: Record<string, React.CSSProperties> = {
  unsupportedPane: { background: 'var(--bg-panel-solid)', padding: 40, borderRadius: 24, textAlign: 'center', border: '1px solid rgba(248, 113, 113, 0.4)' },
  container: { background: 'var(--bg-panel-solid)', borderRadius: 24, padding: 'clamp(20px, 4vw, 30px)', border: '1px solid var(--border-color)', textAlign: 'center', position: 'relative', overflow: 'hidden' },
  recordingAura: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'radial-gradient(circle at center, rgba(239,68,68,0.1) 0%, transparent 70%)', pointerEvents: 'none' },
  headerRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, position: 'relative', zIndex: 2, flexWrap: 'wrap', gap: 10 },
  badge: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 'bold', color: 'var(--text-muted)', background: 'var(--bg-card)', padding: '6px 12px', borderRadius: 999, border: '1px solid var(--border-color)' },
  avatarWrapper: { display: 'flex', justifyContent: 'center', alignItems: 'center', height: 160 },
  videoWrapper: { display: 'flex', justifyContent: 'center', alignItems: 'center', height: 160, background: '#000', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' },
  referenceBar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, margin: '10px 0 20px', padding: '10px 14px', borderRadius: 12, background: 'var(--bg-card)', border: '1px solid var(--border-color)', position: 'relative', zIndex: 2, flexWrap: 'wrap' },
  referenceLink: { color: 'var(--accent-primary)', fontWeight: 700, textDecoration: 'none' },
  aiAvatar: { width: 100, height: 100, borderRadius: '50%', background: 'linear-gradient(135deg, var(--accent-primary), #818cf8)', display: 'grid', placeItems: 'center', boxShadow: '0 0 40px var(--accent-glow)', fontSize: 40 },
  idleAvatar: { width: 100, height: 100, borderRadius: '50%', background: 'var(--bg-main)', border: '2px solid var(--border-color)', display: 'grid', placeItems: 'center', fontSize: 40 },
  toggleBtn: { position: 'relative', zIndex: 2, border: 'none', padding: '16px 32px', borderRadius: 999, fontSize: 15, fontWeight: 'bold', cursor: 'pointer', transition: 'all 0.2s' },
  metricsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginTop: 30, position: 'relative', zIndex: 2 },
  metricCardPrimary: { background: 'var(--accent-glow)', padding: 15, borderRadius: 12, border: '1px solid var(--accent-primary)' },
  metricCardSecondary: { background: 'rgba(168,85,247,0.1)', padding: 15, borderRadius: 12, border: '1px solid rgba(168,85,247,0.3)' },
  metricLabel: { fontSize: 12, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 1 },
  evaluationBlock: { gridColumn: '1 / -1', background: 'var(--bg-card)', padding: 12, borderRadius: 12, fontSize: 13, color: 'var(--text-main)', textAlign: 'left', border: '1px solid var(--border-color)' },
  chatContainer: { marginTop: 25, textAlign: 'left', maxHeight: 300, overflowY: 'auto', background: 'var(--bg-card)', padding: 20, borderRadius: 16, border: '1px solid var(--border-color)', position: 'relative', zIndex: 2 }
};