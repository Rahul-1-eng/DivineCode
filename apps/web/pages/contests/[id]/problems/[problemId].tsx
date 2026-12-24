import {getApiBaseUrlForClient} from '../../../../lib/api';
import { getApiSocketToken, keepSocketAuthFresh } from '../../../../lib/api';
import { chatScope, useContestChat } from '../../../../lib/contestChat';
/**
 * @file [problemId].tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, useEffect, useMemo, useState, useRef, Fragment } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import dynamic from 'next/dynamic';
import { io, Socket } from 'socket.io-client';
import { motion, AnimatePresence } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';
import { useTheme } from 'next-themes';
import { fetchApi, openSubmissionSocket, waitForSubmissionStatus } from '../../../../lib/api';
import SubmissionRecovery, {useSubmissionRecovery} from '../../../../components/SubmissionRecovery';
import { NativeProblemStatement, OriginalProblemResource, ContestLinkedVideo } from '../../../../components/ProblemPresentation';
import { hasNativeStatement } from '../../../../lib/problemPresentation';
import AuthoredProblemIllustration from '../../../../components/AuthoredProblemIllustration';
import { safeProblemSource } from '../../../../lib/practiceResources';

export async function getServerSideProps() { return { props: {} }; }

const Editor = dynamic(() => import('../../../../lib/monaco'), { ssr: false, loading: () => <div style={{padding: 20, color: 'var(--text-muted)'}}>Loading Editor...</div> });

const API_BASE_URL = getApiBaseUrlForClient();
const ICE_SERVERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] };

type TestCase = { id: string; input: string; expectedOutput: string; output: string; status: 'idle' | 'running' | 'passed' | 'failed' | 'error'; isPublic?: boolean };

function useContestTimer(startTime?: string | Date, endTime?: string | Date) {
  const [timeLeft, setTimeLeft] = useState({ state: 'loading', text: 'Syncing chronometer...' });
  useEffect(() => {
    if (!startTime || !endTime) return;
    const start = new Date(startTime).getTime();
    const end = new Date(endTime).getTime();
    if (isNaN(start) || isNaN(end)) return;

    const interval = setInterval(() => {
      const now = Date.now();
      if (now < start) {
        const diff = Math.floor((start - now) / 1000);
        setTimeLeft({ state: 'scheduled', text: `Starts in: ${Math.floor(diff/3600)}h ${Math.floor((diff%3600)/60)}m ${diff%60}s` });
      } else if (now >= end) {
        setTimeLeft({ state: 'ended', text: '00:00:00 - Contest Ended' });
      } else {
        const diff = Math.floor((end - now) / 1000);
        setTimeLeft({ state: 'running', text: `Time left: ${Math.floor(diff/3600)}h ${Math.floor((diff%3600)/60)}m ${diff%60}s` });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime, endTime]);
  return timeLeft;
}

export default function ContestProblemWorkspace() {
  const router = useRouter();
  const { id, problemId } = router.query;
  const { data: session, status } = useSession();
  const { resolvedTheme } = useTheme();
  
  const [contest, setContest] = useState<any>(null);
  const [code, setCode] = useState('');
  const [draftLabel,setDraftLabel]=useState('');
  const [online,setOnline]=useState(true);
  const [backup,setBackup]=useState('');
  const instance=useRef<any>(null);
  useEffect(()=>{
    const update=()=>setOnline(navigator.onLine);
    update();
    window.addEventListener('online',update); window.addEventListener('offline',update);
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  const [language, setLanguage] = useState('cpp');
  
  const [activeTab, setActiveTab] = useState<'cph' | 'terminal'>('cph');
  const [terminalOutput, setTerminalOutput] = useState<string>('Welcome to DivineCode Integrated Terminal.\nReady to compile and run...\n');
  const [customInput, setCustomInput] = useState<string>('');
  
  const [testcases, setTestcases] = useState<TestCase[]>([]);
  const runningExamples=useRef(false);
  const [executionBusy,setExecutionBusy]=useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [judgeVerdict, setJudgeVerdict] = useState<{ status: string, message: string } | null>(null);
  
  const [aiDebuggerLoading, setAiDebuggerLoading] = useState(false);
  const [aiDebugResult, setAiDebugResult] = useState<any>(null);
  const [showCfModal, setShowCfModal] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedOptions, setSelectedOptions] = useState<number[]>([]);
  const [questionTimeLeft, setQuestionTimeLeft] = useState<number>(0);
  const [redirectResult, setRedirectResult] = useState<{id:string;data:any}|null>(null);
  const [problemType, setProblemType] = useState<'MCQ' | 'EXTERNAL' | 'INTERNAL' | 'UNKNOWN'>('UNKNOWN');

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<{ [socketId: string]: RTCPeerConnection }>({});
  
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('disconnected');
  const scope=chatScope(session?.user?.email || undefined,id,contest?.viewerMember?.teamId,!!contest?.viewerMember?.isOfficial&&contest?.id===id);
  const chat=useContestChat(scope,id,contest?.viewerMember?.teamId);


  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
      audioRef.current = new Audio('/accepted.mp3');
    }
  }, []);

  const playSuccessSound = () => {
    if (audioRef.current) audioRef.current.play().catch(e => console.warn("Audio play blocked", e));
  };

  useEffect(() => {
    if (!id || !session?.user?.email) return;
    const controller=new AbortController();
    setIsLoading(true);
    fetchApi(`/api/v2/contests/${id}`,{signal:controller.signal})
      .then(data => {
        const cData = data.data || data;
        setContest(cData);
        setIsLoading(false);
        setSelectedOptions([]);
      })
      .catch(() => {
        if(!controller.signal.aborted){ setContest(null); setIsLoading(false); }
      });
    return ()=>controller.abort();
  }, [id, session?.user?.email]);

  const problemIdStr = Array.isArray(problemId) ? problemId[0] : problemId;
  const redirectInfo=redirectResult?.id===problemIdStr?redirectResult?.data:null;
  const recovery=useSubmissionRecovery(session?.user?.email,id,problemIdStr);
  const draftKey=JSON.stringify(['dc-draft-v1',session?.user?.email,id,problemIdStr,contest?.viewerMember?.teamId||'solo',language]);
  const problem = useMemo(() => contest?.problems?.find((p: any) => p.id === problemIdStr), [contest, problemIdStr]);
  const timer = useContestTimer(new Date(contest?.startTime || 0), new Date(contest?.endTime || 0));
  
  const isMCQ = useMemo(() => {
    return problem?.isMCQ === true || !!problem?.interviewQuestionId || problemType === 'MCQ';
  }, [problem, problemType]);

  useEffect(() => {
    if (problem && isMCQ && problem.mcqTimeLimitSeconds > 0) {
      setQuestionTimeLeft(problem.mcqTimeLimitSeconds);
    } else if (!isMCQ) {
      setQuestionTimeLeft(0);
    }
  }, [problem, isMCQ, problemIdStr]);

  useEffect(() => {
    setRedirectResult(null);
    if (!problemIdStr||!problem||problem.contentAvailable===false) return;
    const controller = new AbortController();

    fetchApi(`/api/v2/problems/${problemIdStr}/redirect`, { signal: controller.signal })
      .then((data) => {
        if(controller.signal.aborted)return;
        setRedirectResult({id:problemIdStr,data});
        setProblemType(data?.type || (problem?.isMCQ ? 'MCQ' : (problem?.externalUrl ? 'EXTERNAL' : 'INTERNAL')));
      })
      .catch((err) => {
        if(controller.signal.aborted)return;
        setProblemType(problem?.isMCQ ? 'MCQ' : (problem?.externalUrl ? 'EXTERNAL' : 'INTERNAL'));
      });

    return () => controller.abort();
  }, [problemIdStr,problem?.id,problem?.contentAvailable,problem?.isMCQ,problem?.externalUrl,session?.user?.email]);

  // Aggressive Deep-Search MCQ Data Extractor (Breaks through double-stringification)
  const mcqData = useMemo(() => {
    if (!isMCQ) return null;
    
    const searchForMcqFields = (obj: any, depth = 0): any => {
      if (!obj || depth > 5) return null;
      
      if (typeof obj === 'string') {
        try { return searchForMcqFields(JSON.parse(obj), depth + 1); } 
        catch (e) { return null; }
      }
      
      if (Array.isArray(obj)) {
        for (const item of obj) {
          const res = searchForMcqFields(item, depth + 1);
          if (res) return res;
        }
        return null;
      }
      
      if (typeof obj === 'object') {
        if (Array.isArray(obj.options) && obj.options.length > 0) return obj;
        
        if (obj.mcqData) { const res = searchForMcqFields(obj.mcqData, depth + 1); if (res) return res; }
        if (obj.interviewQuestion) { const res = searchForMcqFields(obj.interviewQuestion, depth + 1); if (res) return res; }
        if (obj.customData) { const res = searchForMcqFields(obj.customData, depth + 1); if (res) return res; }
        if (obj.problem) { const res = searchForMcqFields(obj.problem, depth + 1); if (res) return res; }
      }
      return null;
    };
    
    return searchForMcqFields(problem) || searchForMcqFields(redirectInfo);
  }, [isMCQ, problem, redirectInfo]);

  const activeMcqPrompt = mcqData?.prompt || mcqData?.description || problem?.customDescription || problem?.titleSnapshot || 'No description provided';
  const activeMcqOptions: string[] = Array.isArray(mcqData?.options) ? mcqData.options : [];

  useEffect(() => {
    if (!problem || isMCQ) return;
    let tcs = [];
    try {
      if (redirectInfo?.customTestCases?.length) tcs=redirectInfo.customTestCases;
      else if (problem.customTestCases) tcs = typeof problem.customTestCases === 'string' ? JSON.parse(problem.customTestCases) : problem.customTestCases;
      else if (problem.problem?.testcases) tcs = typeof problem.problem.testcases === 'string' ? JSON.parse(problem.problem.testcases) : problem.problem.testcases;
      else if (problem.testcases) tcs = typeof problem.testcases === 'string' ? JSON.parse(problem.testcases) : problem.testcases;
    } catch (e) {}

    // Only an explicitly public, valid example belongs in the sample runner.
    const publicCases=Array.isArray(tcs)?tcs.filter(tc=>tc&&typeof tc.input==='string'&&typeof tc.expectedOutput==='string'&&
      (tc.isPublic===true||(tc.isPublic!==false&&tc.type==='SAMPLE'))&&tc.type!=='HIDDEN').slice(0,30):[];
    setTestcases(publicCases.map((tc:any,i:number)=>({id:String(i),input:tc.input,expectedOutput:tc.expectedOutput,output:'',status:'idle',isPublic:true})));
  }, [problem, isMCQ,redirectInfo]);

  const cleanupAudioElement = (socketId: string) => {
    const audio = document.getElementById(`audio-${socketId}`) as HTMLAudioElement;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.remove();
    }
  };

  const toggleVoice = async () => {
    if (!contest?.viewerMember?.teamId) {
      toast.error("You must be in a team to use voice chat. Solos can only use Text Chat.");
      return;
    }
    if (!socketRef.current) {
      toast.error("Chat connection not established. Please wait...");
      return;
    }
    if (voiceStatus === 'connected' || voiceStatus === 'connecting') {
      setVoiceStatus('disconnected');
      socketRef.current?.emit('leave-voice', contest.viewerMember.teamId);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach(track => track.stop());
        localStreamRef.current = null;
      }
      Object.entries(peersRef.current).forEach(([socketId, pc]) => {
        pc.close();
        cleanupAudioElement(socketId);
      });
      peersRef.current = {};
      toast.success("Voice disconnected.");
    } else {
      setVoiceStatus('connecting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: { echoCancellation: true, noiseSuppression: true }, 
          video: false 
        });
        localStreamRef.current = stream;
        setVoiceStatus('connected');
        socketRef.current?.emit('join-voice', contest.viewerMember.teamId);
        toast.success("Voice channel joined!");
      } catch (err: any) {
        setVoiceStatus('disconnected');
        toast.error(err?.message?.includes('Permission') ? "Microphone access denied by user." : "Could not access microphone. Ensure you are on HTTPS or localhost.");
      }
    }
  };

  useEffect(() => {
    if (!id || !session?.user?.email) return; 
    
    try {
      socketRef.current = io(API_BASE_URL, { auth: cb => { void getApiSocketToken().then(token => cb({ token })); },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: Infinity
      });
      const socket = socketRef.current;
      
      const stopAuthRefresh = keepSocketAuthFresh(socket);
      const stopChat=chat.connect(socket);

      socket.on('team_problem_solved', (data: any) => {
        if (data?.solverId !== contest?.viewerMember?.userId) {
          toast.success(`🎉 A teammate just solved a problem!`, { duration: 5000, icon: '🚀' });
          playSuccessSound();
        }
      });

      socket.on('user-joined-voice', async (remoteSocketId: string) => {
        if (!localStreamRef.current) return;
        
        const pc = new RTCPeerConnection(ICE_SERVERS);
        peersRef.current[remoteSocketId] = pc;
        localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current!));

        pc.onicecandidate = (e) => {
          if (e.candidate) socket.emit('voice-ice-candidate', { to: remoteSocketId, candidate: e.candidate });
        };

        pc.ontrack = (e) => {
          let audio = document.getElementById(`audio-${remoteSocketId}`) as HTMLAudioElement;
          if (!audio) {
            audio = document.createElement('audio');
            audio.id = `audio-${remoteSocketId}`;
            audio.autoplay = true;
            (audio as any).playsInline = true;
            document.body.appendChild(audio);
          }
          audio.srcObject = e.streams[0];
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('voice-offer', { to: remoteSocketId, offer });
      });

      socket.on('voice-offer', async ({ from, offer }) => {
        if (!localStreamRef.current) return;

        const pc = new RTCPeerConnection(ICE_SERVERS);
        peersRef.current[from] = pc;
        localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current!));

        pc.onicecandidate = (e) => {
          if (e.candidate) socket.emit('voice-ice-candidate', { to: from, candidate: e.candidate });
        };

        pc.ontrack = (e) => {
          let audio = document.getElementById(`audio-${from}`) as HTMLAudioElement;
          if (!audio) {
            audio = document.createElement('audio');
            audio.id = `audio-${from}`;
            audio.autoplay = true;
            (audio as any).playsInline = true;
            document.body.appendChild(audio);
          }
          audio.srcObject = e.streams[0];
        };

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('voice-answer', { to: from, answer });
      });

      socket.on('voice-answer', async ({ from, answer }) => {
        const pc = peersRef.current[from];
        if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer));
      });

      socket.on('voice-ice-candidate', async ({ from, candidate }) => {
        const pc = peersRef.current[from];
        if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate));
      });

      socket.on('user-left-voice', (remoteId: string) => {
        if (peersRef.current[remoteId]) {
          peersRef.current[remoteId].close();
          delete peersRef.current[remoteId];
        }
        cleanupAudioElement(remoteId);
      });

      return () => { 
        try { stopAuthRefresh(); stopChat(); socket.disconnect(); } catch (e) { }
        socketRef.current = null; 
        if (localStreamRef.current) {
          localStreamRef.current.getTracks().forEach(track => track.stop());
        }
        Object.entries(peersRef.current).forEach(([socketId, pc]) => {
          pc.close();
          cleanupAudioElement(socketId);
        });
        peersRef.current = {};
      };
    } catch (err) {
      toast.error('Failed to initialize chat');
    }
  }, [id, session?.user?.email, scope]);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [chat.messages, isChatOpen]);

  const handleSendMessage = () => chat.send(socketRef.current);

  const handleAiDebug = async () => {
    if (code.trim() === '' || code.trim() === '// Write your solution here...') {
       return alert("Please write some code in the editor before asking the AI for debug assistance.");
    }
    if (confirm("Using the AI Tutor deducts 50 points from your score. Proceed?")) {
      setAiDebuggerLoading(true);
      try {
        const data = await fetchApi(`/api/v2/contests/${id}/problems/${problemIdStr}/ai-debug`, {
          method: 'POST', 
          body: JSON.stringify({ userCode: code, problemDescription: problem?.titleSnapshot }) 
        });
        setAiDebugResult(data.aiDebugData);
      } catch (err: any) { 
        toast.error(err.message || "AI connection failed. Please retry."); 
      } finally { 
        setAiDebuggerLoading(false); 
      }
    }
  };

  const sendToCPH = async () => {
    if (!problem) return;
    const publicCases = testcases.filter(tc => (tc.input || tc.expectedOutput) && tc.isPublic);
    if (publicCases.length === 0) return toast.error("No public test cases available for CPH. The existing test cases are hidden.");
    
    const cphPayload = {
      name: problem.titleSnapshot || 'Problem',
      group: "DivineCode",
      url: window.location.href,
      interactive: false,
      memoryLimit: 256,
      timeLimit: 2000,
      tests: publicCases.map(tc => ({ input: tc.input, output: tc.expectedOutput })),
      testType: "single",
      input: { type: "stdin" },
      output: { type: "stdout" },
      languages: { java: { taskClass: "Main" } }
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000); 

      const res = await fetch("http://localhost:10043/", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cphPayload),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (res.ok) toast.success(`Sent ${publicCases.length} public test cases to CPH!`);
      else toast.error("Make sure CPH extension is running.");
    } catch (err) {
      toast.error("Could not connect to CPH. Is the extension open?");
    }
  };

  const runCustomCode = async () => {
    if(runningExamples.current)return;
    if (code.trim() === '' || code.trim() === '// Write your solution here...') {
      return alert("Please write your code in the editor before running the terminal.");
    }
    runningExamples.current=true;setExecutionBusy(true);
    setActiveTab('terminal');
    setTerminalOutput(`> Compiling and running...\n`);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const data=await fetchApi('/api/v2/execute',{method:'POST',body:JSON.stringify({sourceCode:code,language,input:customInput}),signal:controller.signal});
      if(data.verdict==='COMPILATION_ERROR')setTerminalOutput(`> COMPILATION ERROR:\n\n${data.compileError||''}`);
      else if(data.verdict==='RUNTIME_ERROR'||data.verdict==='TIME_LIMIT_EXCEEDED')setTerminalOutput(`> ${data.verdict}:\n\n${data.stderr||''}`);
      else if(data.verdict==='EXECUTED'&&typeof data.stdout==='string')setTerminalOutput(`> EXECUTION COMPLETED (not judged):\n\n${data.stdout||'[No output]'}${data.stderr?'\n\nStandard error:\n'+data.stderr:''}`);
      else setTerminalOutput(`> JUDGE ERROR:\n\n${data.stderr||'The execution service did not return a valid result. Please retry.'}`);
    }catch(e:any){
      setTerminalOutput(e.name==='AbortError'?'> Judge connection timed out. Your code may not have been evaluated. Retry later.':`> Error: ${e.message||'Execution engine unreachable.'}`);
    }finally{clearTimeout(timeoutId);runningExamples.current=false;setExecutionBusy(false);}
  };

  const runAllTestcases = async () => {
    if(runningExamples.current)return;
    if (code.trim() === '' || code.trim() === '// Write your solution here...') {
      return alert("Please write your code in the editor before running test cases.");
    }
    if(!testcases.length){setActiveTab('terminal');setTerminalOutput('> No public examples available. Run your own input in the terminal.');return;}
    runningExamples.current=true;setExecutionBusy(true);setActiveTab('cph');
    const newCases:TestCase[]=testcases.map(tc=>({...tc,status:'idle',output:''}));
    setTestcases([...newCases]);
    try{
      for(let i=0;i<newCases.length;i++){
        const tc=newCases[i];
        newCases[i]={...tc,status:'running',output:''};setTestcases([...newCases]);
        const controller=new AbortController();
        const timeoutId=setTimeout(()=>controller.abort(),20000);
        let stop=false;
        try{
          const data=await fetchApi('/api/v2/execute',{method:'POST',body:JSON.stringify({sourceCode:code,language,input:tc.input,expectedOutput:tc.expectedOutput}),signal:controller.signal});
          if((data.verdict==='ACCEPTED'||data.verdict==='WRONG_ANSWER')&&typeof data.stdout==='string'){
            newCases[i]={...tc,status:data.verdict==='ACCEPTED'?'passed':'failed',output:typeof data.stdout==='string'?data.stdout:'[Output unavailable]'};
          } else {
            newCases[i]={...tc,status:'error',output:`[${data.verdict==='EXECUTED'?'JUDGE_ERROR':data.verdict||'JUDGE_ERROR'}] ${data.compileError||data.stderr||'No validated sample result.'}`};
            stop=data.verdict==='COMPILATION_ERROR'||data.verdict==='JUDGE_ERROR'||data.verdict==='EXECUTED'||!data.verdict||data.verdict==='ACCEPTED'||data.verdict==='WRONG_ANSWER';
          }
        }catch(e:any){
          newCases[i]={...tc,status:'error',output:e.name==='AbortError'?'[JUDGE_ERROR] Judge connection timed out. No result confirmed.':e.message||'Network error connecting to execution engine.'};
          stop=true;
        }finally{clearTimeout(timeoutId);}
        setTestcases([...newCases]);if(stop)break;
      }
    }finally{runningExamples.current=false;setExecutionBusy(false);}
  };

  const handleSyncCodeforces = async () => {
    setIsSyncing(true);
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/sync/codeforces?wait=true`, { method: 'POST' });
      if (data.synced?.length > 0) {
        playSuccessSound(); 
        setShowCfModal(false);
        setTimeout(() => router.push(`/contests/${id}`), 1000);
      } else {
        alert("Could not find a matching ACCEPTED submission. Are you sure you submitted it on Codeforces?");
      }
    } catch (e: any) { 
      alert(e.message || "Failed to connect to Codeforces sync engine."); 
    } finally { 
      setIsSyncing(false); 
    }
  };

  const handleSubmitCode = async () => {
    if (isMCQ) {
      if (selectedOptions.length === 0) return alert("Please select an answer before submitting.");
    } else {
      if (code.trim() === '' || code.trim() === '// Write your solution here...') {
         return alert("Please write your code in the editor before submitting.");
      }
      if (problemType === 'EXTERNAL' || problem?.platform === 'CODEFORCES' || problem?.externalUrl?.includes('codeforces')) {
        const redirectUrl = redirectInfo?.redirectUrl || redirectInfo?.externalUrl || problem?.externalUrl;
        if (redirectUrl) {
          window.open(redirectUrl, '_blank');
          return;
        }
        setShowCfModal(true);
        return;
      }
    }
    
    if(!online||submitting)return;
    const attempt=recovery.begin();
    if(!attempt)return;
    setSubmitting(true);
    setJudgeVerdict(null);
    const controller=new AbortController();
    const timeoutId=setTimeout(()=>controller.abort(),90000);
    try {
      const submission=await fetchApi(`/api/v2/contests/${id}/submissions`,{
        method:'POST',body:JSON.stringify({contestProblemId:problemIdStr,code:isMCQ?JSON.stringify(selectedOptions):code,language:isMCQ?'mcq':language}),signal:controller.signal
      });
      if(!recovery.confirmed(attempt,submission?.id))throw new Error('No submission reference returned. Check contest history.');
      let judgeData;
      if(submission.queued===true){
        const socket=await openSubmissionSocket(submission.id);
        try{judgeData=await waitForSubmissionStatus(submission.id,{signal:controller.signal,socket});}
        finally{socket?.disconnect();}
      }else{
        judgeData=await fetchApi(`/api/v2/submissions/${submission.id}/judge?wait=true`,{method:'POST',signal:controller.signal});
      }
      const receipt=recovery.result(attempt,judgeData?.submission);
      if(!recovery.isCurrent(attempt))return;
      if(receipt?.state!=='terminal'){
        setJudgeVerdict({status:'Result pending',message:'The final verdict is not confirmed. Use Check submission status to recover it without resubmitting.'});
      }else if(receipt.verdict==='ACCEPTED'){
        setJudgeVerdict({status:'Accepted',message:isMCQ?'Correct Answer!':'All hidden system tests passed!'});
        playSuccessSound();
        setTimeout(()=>{if(recovery.isCurrent(attempt))router.push(`/contests/${id}`);},1500);
      }else{
        setJudgeVerdict({status:receipt.verdict||'Judge failed',message:judgeData?.submission?.judgeMessage||'Check the final verdict in your submission receipt.'});
      }
    }catch(e:any){
      if(recovery.isCurrent(attempt))setJudgeVerdict({status:attempt.receipt.submissionId?'Result not confirmed':'Submission not confirmed',message:attempt.receipt.submissionId?'Your server reference is saved. Check submission status without resending your code.':'The server did not return a submission reference. Check the contest submission history before attempting again.'});
    }finally{
      clearTimeout(timeoutId);recovery.end(attempt);setSubmitting(false);
    }
  };

  const DynamicLoader = () => (
    <div style={{...modalOverlay, backgroundColor: 'var(--bg-main)', flexDirection: 'column'}}>
      <div style={{ position: 'relative', width: 80, height: 80 }}>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderTop: '4px solid var(--accent-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
      </div>
      <style>{`@keyframes spin { 100% { transform: rotate(360deg); } }`}</style>
      <h2 style={{ color: 'var(--text-main)', marginTop: 24, letterSpacing: '2px', fontWeight: 600 }}>INITIALIZING WORKSPACE</h2>
    </div>
  );

  if (status === 'loading' || isLoading) return <DynamicLoader />;
  if (!contest || !problem) return <div style={{ display: 'flex', flexDirection: 'column', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', padding: 40}}>Problem not found.</div>;

  if(problem.contentAvailable===false)return <main style={{padding:32,color:'var(--text-main)',background:'var(--bg-main)'}}><h1>Problem not available yet</h1><p>The contest has not opened, the problem is locked, or this account is not approved to view it.</p><button onClick={()=>router.reload()}>Check access again</button> · <a href={'/contests/'+encodeURIComponent(String(id))}>Return to contest</a><SubmissionRecovery recovery={recovery} contestId={id} busy={false}/></main>;

  const monacoLanguage = language === 'cpp' ? 'cpp' : language === 'python' ? 'python' : 'java';
  const externalUrl = safeProblemSource(redirectInfo?.redirectUrl) || safeProblemSource(redirectInfo?.externalUrl) || safeProblemSource(problem?.externalUrl);
  const problemDescriptionHtml = [redirectInfo?.customDescription,problem?.customDescription,problem?.problem?.description,problem?.description].find(value=>typeof value==='string'&&hasNativeStatement(value))||'';
  const nativeText = !problemDescriptionHtml && typeof problem?.problem?.statement==='string' && problem.problem.statement.trim()?problem.problem.statement:'';
  const hasDescription=!!(problemDescriptionHtml||nativeText);
  
  const editorTheme = resolvedTheme === 'light' ? 'light' : 'vs-dark';

 return (
    <main style={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100%', overflow: 'hidden', background: 'var(--bg-main)' }}>
      <style>{`
        .workspace-content {
          display: flex;
          flex-direction: row;
          height: calc(100vh - 60px);
          width: 100%;
        }
        .workspace-left {
          width: 45%;
          border-right: 1px solid var(--border-color);
          background: var(--bg-panel);
          display: flex;
          flex-direction: column;
          overflow-y: auto;
        }
        .workspace-right {
          width: 55%;
          display: flex;
          flex-direction: column;
        }
        .mobile-scroll-x {
          display: flex;
          overflow-x: auto;
          white-space: nowrap;
        }
        .mobile-scroll-x::-webkit-scrollbar {
          height: 4px;
        }
        .mobile-scroll-x::-webkit-scrollbar-thumb {
          background: var(--border-color);
          border-radius: 4px;
        }
        @media (max-width: 768px) {
          .workspace-content {
            flex-direction: column;
            overflow-y: auto;
          }
          .workspace-left {
            width: 100%;
            border-right: none;
            border-bottom: 4px solid var(--border-color);
            height: auto;
            min-height: 40vh;
          }
          .workspace-right {
            width: 100%;
            height: 60vh;
            flex-shrink: 0;
          }
        }
        
        /* WebRTC Cursor Styles */
        .yRemoteSelection { background-color: rgba(250, 128, 114, 0.2); }
        .yRemoteSelectionHead {
          position: absolute;
          border-left: 2px solid orange;
          border-top: 2px solid orange;
          border-bottom: 2px solid orange;
          height: 100%;
          box-sizing: border-box;
        }
        .yRemoteSelectionHead::after {
          position: absolute;
          content: attr(data-client-name); 
          top: -18px;
          left: -2px;
          background-color: orange;
          color: #000;
          font-family: Inter, sans-serif;
          font-size: 10px;
          font-weight: bold;
          padding: 2px 6px;
          border-radius: 4px;
          white-space: nowrap;
        }
      `}</style>

      <Toaster position="top-center" toastOptions={{ style: { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)' } }} />
      
      {submitting && (
        <div style={modalOverlay}>
          <div style={{...modalContent, textAlign: 'center'}}>
            <h2 style={{ color: 'var(--text-main)', margin: '0 0 10px 0' }}>{isMCQ ? 'Grading Answer...' : 'Judging Submission...'}</h2>
            <p style={{ color: 'var(--accent-primary)' }}>Evaluating against hidden system modules</p>
          </div>
        </div>
      )}

      {aiDebugResult && (
        <div style={modalOverlay}>
          <div style={{...modalContent, border: '1px solid #a855f7'}}>
            <h2 style={{ margin: '0 0 10px 0', color: 'var(--tone-violet, #a855f7)' }}>🤖 AI Debug Analysis</h2>
            
            <strong style={{ color: 'var(--text-main)' }}>Hint:</strong>
            <p style={{ color: 'var(--text-muted)', marginBottom: 15 }}>{aiDebugResult.hint}</p>

            <strong style={{ color: 'var(--text-main)' }}>Failing Input:</strong>
            <pre style={{ background: 'var(--bg-card)', padding: 10, borderRadius: 8, color: 'var(--text-main)', marginTop: 5, whiteSpace: 'pre-wrap', border: '1px solid var(--border-color)' }}>{aiDebugResult.input}</pre>

            <strong style={{ color: 'var(--text-main)' }}>Expected Output:</strong>
            <pre style={{ background: 'var(--bg-card)', padding: 10, borderRadius: 8, color: 'var(--tone-positive, #4ade80)', marginTop: 5, whiteSpace: 'pre-wrap', border: '1px solid var(--border-color)' }}>{aiDebugResult.expectedOutput}</pre>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
              <button onClick={() => setAiDebugResult(null)} style={{...primaryBtn, background: '#a855f7'}}>Dismiss</button>
            </div>
          </div>
        </div>
      )}

      {judgeVerdict && (
        <div style={modalOverlay}>
          <div style={{...modalContent, border: `1px solid ${judgeVerdict.status.includes('Accept') ? '#4ade80' : '#f87171'}`}}>
            <h2 style={{ margin: '0 0 10px 0', color: judgeVerdict.status.includes('Accept') ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #f87171)' }}>{judgeVerdict.status}</h2>
            <pre style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', padding: 15, borderRadius: 8, color: 'var(--text-main)', whiteSpace: 'pre-wrap', maxHeight: '40vh', overflow: 'auto' }}>
              {judgeVerdict.message}
            </pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
              <button onClick={() => setJudgeVerdict(null)} style={primaryBtn}>Dismiss</button>
            </div>
          </div>
        </div>
      )}

      {showCfModal && (
        <div style={modalOverlay}>
          <div style={modalContent}>
            <h2 style={{ margin: '0 0 15px', color: 'var(--text-main)' }}>Codeforces Submission</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>
              This is a live Codeforces problem. Submit your solution directly on their platform. Once accepted, click below to sync your points back here.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <a href={problem.externalUrl} target="_blank" rel="noreferrer" style={{...primaryBtn, flex: 1, background: 'var(--accent-primary)', color: 'var(--on-accent, #0f172a)'}}>1. Submit on Codeforces</a>
              <button onClick={handleSyncCodeforces} disabled={isSyncing} style={{...primaryBtn, flex: 1, background: '#10b981'}}>{isSyncing ? 'Syncing...' : '2. Sync Accepted Result'}</button>
            </div>
            <button onClick={() => setShowCfModal(false)} style={{...ghostBtn, width: '100%', marginTop: 10}}>Cancel</button>
          </div>
        </div>
      )}

      {/* Unified Header */}
      <header style={headerBar} className="mobile-scroll-x">
        <div style={{ display: 'flex', alignItems: 'center', gap: 15, flex: '1 0 auto' }}>
          <button onClick={() => router.push(`/contests/${id}`)} style={btnDark}>← Standings</button>
          <strong style={{ color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="/divinecode.svg" alt="" style={{ width: 24, height: 24, objectFit: 'contain' }} />
            {problem.titleSnapshot}
          </strong>
        </div>
        <div style={{...timerBox, flex: '0 0 auto', margin: '0 15px'}}>{timer.text}</div>
        
        <div style={{ display: 'flex', gap: 10, flex: '1 0 auto', justifyContent: 'flex-end' }}>
          {!isMCQ && (
            <>
              <button onClick={handleAiDebug} disabled={aiDebuggerLoading || (contest?.isRated && contest?.status!=='ENDED')} style={{...ghostBtn, borderColor: '#a855f7', color: 'var(--tone-violet, #a855f7)'}}>
                {contest?.isRated && contest?.status!=='ENDED'?'AI off for rated play':aiDebuggerLoading?'Analyzing…':'AI Debug'}
              </button>
              <select value={language} onChange={(e) => setLanguage(e.target.value)} style={selectBox}>
                <option value="cpp">C++ 17</option>
                <option value="python">Python 3</option>
                <option value="java">Java</option>
              </select>
              <button onClick={sendToCPH} style={{...ghostBtn, borderColor: '#10b981', color: 'var(--tone-positive, #10b981)'}}>⚡ Send to CPH</button>
              <button onClick={runAllTestcases} disabled={executionBusy} style={ghostBtn}>{executionBusy?'Running…':'Run Test Cases'}</button>
              <button onClick={runCustomCode} disabled={executionBusy} style={runBtn}>Terminal ▶</button>
              <button onClick={handleSubmitCode} disabled={submitting || recovery.blocked || !online || !code.trim()} style={submitBtn}>{submitting ? 'Judging...' : 'Submit 🚀'}</button>
            </>
          )}
        </div>
      </header>

      {isMCQ ? (
        <div style={{ width: '100%', height: 'calc(100vh - 60px)', overflowY: 'auto', background: 'var(--bg-main)', display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: 800, padding: 'clamp(20px, 5vw, 60px) 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 30 }}>
              <strong style={{ color: 'var(--accent-primary)', fontSize: 16, textTransform: 'uppercase', letterSpacing: '0.1em' }}>Question {problem?.label || ''}</strong>
              {problem?.mcqTimeLimitSeconds > 0 && (
                 <div style={{ fontSize: 24, fontWeight: 'bold', color: questionTimeLeft < 30 ? 'var(--tone-danger, #ef4444)' : 'var(--tone-gold, #fbbf24)', background: questionTimeLeft < 30 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(251,191,36,0.1)', padding: '5px 15px', borderRadius: 8 }}>
                   {Math.floor(questionTimeLeft / 60)}:{(questionTimeLeft % 60).toString().padStart(2, '0')}
                 </div>
              )}
            </div>
            
            <SubmissionRecovery recovery={recovery} contestId={id} busy={submitting}/>
            <h2 style={{ fontSize: 'clamp(20px, 4vw, 28px)', lineHeight: 1.6, margin: '0 0 15px', color: 'var(--text-main)' }} dangerouslySetInnerHTML={{ __html: activeMcqPrompt }} />
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginBottom: 40 }}>
              {activeMcqOptions.length > 0 ? (
                activeMcqOptions.map((opt: string, idx: number) => (
                  <button key={idx} onClick={() => setSelectedOptions(mcqData?.isMultiple ? (prev => prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]) : [idx])} style={{ padding: '20px', borderRadius: 12, background: selectedOptions.includes(idx) ? 'var(--accent-glow)' : 'var(--bg-card)', border: selectedOptions.includes(idx) ? '2px solid var(--accent-primary)' : '2px solid var(--border-color)', color: 'var(--text-main)', cursor: 'pointer', textAlign: 'left', transition: '0.2s' }}>
                    {String.fromCharCode(65 + idx)}. {opt}
                  </button>
                ))
              ) : (
                <div style={{ padding: '20px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', borderRadius: 12, color: 'var(--tone-danger, #ef4444)' }}>
                  <p style={{ margin: 0, fontWeight: 'bold' }}>No options were provided for this question.</p>
                </div>
              )}
            </div>

            <button onClick={handleSubmitCode} disabled={submitting || recovery.blocked || !online || (problem.mcqTimeLimitSeconds > 0 && questionTimeLeft <= 0)} style={{...submitBtn, width: '100%', padding: '16px', fontSize: 18}}>
               {submitting ? 'Submitting...' : 'Confirm Answer'}
            </button>
          </div>
        </div>
      ) : (
        <div className="workspace-content">
          <section className="workspace-left" style={{ padding: 20 }}>
            <SubmissionRecovery recovery={recovery} contestId={id} busy={submitting}/>
            {externalUrl&&<OriginalProblemResource source={externalUrl} native={hasDescription} contest/>}
            {problemDescriptionHtml?<NativeProblemStatement key={problemIdStr} html={problemDescriptionHtml} source={externalUrl}/>:nativeText?<div style={{color:'var(--text-main)',lineHeight:1.7,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{nativeText}
              {(['inputFormat','outputFormat','constraints'] as const).map((field,i)=>typeof problem.problem[field]==='string'&&problem.problem[field].trim()?<section key={field}><h3>{['Input','Output','Constraints'][i]}</h3><p>{problem.problem[field]}</p></section>:null)}
              </div>:!externalUrl&&<div style={{padding:16,border:'1px solid var(--border-color)',borderRadius:12,background:'var(--bg-card)'}}><strong>Problem description unavailable</strong><p style={{color:'var(--text-muted)'}}>The problem’s editor is still available.</p></div>}
            <AuthoredProblemIllustration image={redirectInfo?.imageUrl}/>
            <ContestLinkedVideo key={problemIdStr} raw={problem?.videoUrl||problem?.problem?.videoUrl} available={!contest?.isRated||(contest?.status==='ENDED')}/>
          </section>
          
          <section className="workspace-right" style={{ background: 'var(--bg-main)' }}>
            <div style={{height:30,display:'flex',alignItems:'center',gap:12,paddingInline:12,fontSize:12,background:'var(--bg-panel-solid)',color:'var(--text-muted)'}}>
              <span role="status">{online?draftLabel:'Offline · Submissions paused'}</span>
              {backup && <button onClick={()=>{if(instance.current && !instance.current.getValue().trim()){instance.current.setValue(backup);setBackup('');}else toast.error('The team editor already contains code.');}}>Restore previous draft</button>}
            </div>
            <div style={{ height: 'calc(65% - 30px)' }}>
              <Editor key={draftKey} 
                height="100%" 
                theme={editorTheme} 
                language={monacoLanguage} 
                options={{ fontSize: 15, minimap: { enabled: false }, padding: { top: 16 } }} 
                onMount={async editor=>{
                  instance.current=editor;
                  setBackup('');
                  let previous='';
                  try { previous=localStorage.getItem(draftKey)||''; } catch {}
                  const shared=!!contest?.viewerMember?.teamId && !!contest?.viewerMember?.isOfficial && ['RUNNING','FROZEN'].includes(contest.status);
                  if(!shared && previous) editor.setValue(previous);
                  if(shared && previous) setBackup(previous);
                  setCode(editor.getValue());
                  setDraftLabel(!shared&&previous?'Draft restored':'Local autosave');
                  let disposed=false, timer:ReturnType<typeof setTimeout>|undefined;
                  let close=()=>{};
                  let current=editor.getValue();
                  const save=()=>{
                    if(timer)clearTimeout(timer);
                    timer=undefined;
                    try{localStorage.setItem(draftKey,current);if(!disposed)setDraftLabel('Saved on this device');}
                    catch{if(!disposed)setDraftLabel('Autosave unavailable');}
                  };
                  const flush=()=>{if(timer)save();};
                  window.addEventListener('pagehide',flush);
                  editor.onDidDispose(()=>{
                    disposed=true;flush();window.removeEventListener('pagehide',flush);close();
                    if(instance.current===editor)instance.current=null;
                  });
                  editor.onDidChangeModelContent(()=>{
                    current=editor.getValue();
                    setCode(current);
                    if(timer)clearTimeout(timer);
                    timer=setTimeout(save,350);
                  });
                  if(!shared)return;
                  try{
                    const [{key},Y,{WebrtcProvider},{MonacoBinding}]=await Promise.all([
                      fetchApi('/api/v2/competition/'+id+'/editor/'+problemIdStr),import('yjs'),import('y-webrtc'),import('y-monaco')
                    ]);
                    if(disposed || !editor.getModel())return;
                    const doc=new Y.Doc();
                    const provider=new WebrtcProvider('dc-'+key.slice(0,32)+'-'+language,doc,{password:key.slice(32),signaling:['wss://signaling.yjs.dev']});
                    const text=doc.getText('monaco');
                    if(current)text.insert(0,current);
                    provider.awareness.setLocalStateField('user',{name:session?.user?.name||'Teammate',color:'#38bdf8'});
                    const binding=new MonacoBinding(text,editor.getModel()!,new Set([editor]),provider.awareness);
                    close=()=>{binding.destroy();provider.destroy();doc.destroy();};
                  }catch{if(!disposed)toast.error('Team sync unavailable. Keep working locally.');}
                }}
              />
            </div>
            
            <div style={{ height: '35%', background: 'var(--bg-main)', borderTop: '1px solid var(--border-color)' }}>
              <div style={tabsHeader}>
                <button onClick={() => setActiveTab('cph')} style={activeTab === 'cph' ? activeTabStyle : inactiveTabStyle}>TEST CASES</button>
                <button onClick={() => setActiveTab('terminal')} style={activeTab === 'terminal' ? activeTabStyle : inactiveTabStyle}>TERMINAL</button>
              </div>
              <div style={{ padding: 15, height: 'calc(100% - 40px)', overflowY: 'auto' }}>
                {activeTab==='cph'&&!testcases.length&&<p style={{color:'var(--text-muted)'}}>No public examples available. Use the terminal for custom input.</p>}
                {activeTab === 'cph' && testcases.map((tc, index) => (
                  <div key={tc.id} style={{ marginBottom: 15, padding: 12, background: 'var(--bg-panel-solid)', border: `1px solid ${tc.status === 'passed' ? '#4ade80' : tc.status === 'failed' ? '#f87171' : tc.status === 'running' ? '#eab308' : 'var(--border-color)'}`, borderRadius: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                       <strong style={{ color: 'var(--text-main)', fontSize: 14 }}>Test Case {index + 1}</strong>
                       {tc.status !== 'idle' && (
                         <span style={{ color: tc.status === 'passed' ? 'var(--tone-positive, #4ade80)' : tc.status === 'failed' ? 'var(--tone-danger, #f87171)' : 'var(--tone-gold, #eab308)', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', padding: '2px 8px', background: 'rgba(128,128,128,0.1)', borderRadius: 12 }}>
                           {tc.status}
                         </span>
                       )}
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 4 }}>Input:</div>
                    <pre style={{ margin: 0, padding: 8, background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 4, color: 'var(--text-main)', fontSize: 12, whiteSpace: 'pre-wrap' }}>{tc.input}</pre>
                    <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 8, marginBottom: 4 }}>Expected Output:</div>
                    <pre style={{ margin: 0, padding: 8, background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 4, color: 'var(--text-main)', fontSize: 12, whiteSpace: 'pre-wrap' }}>{tc.expectedOutput}</pre>

                    {tc.status !== 'idle' && (
                      <>
                        <div style={{ color: 'var(--text-muted)', fontSize: 12, marginTop: 8, marginBottom: 4 }}>Actual Output:</div>
                        <pre style={{ margin: 0, padding: 8, background: tc.status === 'passed' ? 'rgba(74, 222, 128, 0.1)' : 'rgba(248, 113, 113, 0.1)', border: `1px solid ${tc.status === 'passed' ? '#4ade80' : '#f87171'}`, borderRadius: 4, color: tc.status === 'passed' ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #f87171)', fontSize: 12, whiteSpace: 'pre-wrap' }}>
                          {tc.output || (tc.status==='running'?'[Running]':tc.status==='error'?'[No validated result]':'[Empty output]')}
                        </pre>
                      </>
                    )}
                  </div>
                ))}
                {activeTab === 'terminal' && (
                  <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 10 }}>
                    <div>
                       <div style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 4 }}>Custom Input (stdin):</div>
                       <textarea 
                         value={customInput} 
                         onChange={(e) => setCustomInput(e.target.value)}
                         style={{ width: '100%', height: 80, background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)', borderRadius: 8, padding: 10, fontFamily: 'monospace', outline: 'none', resize: 'vertical', boxSizing: 'border-box' }}
                         placeholder="Enter custom input data here..."
                       />
                    </div>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                       <div style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 4 }}>Terminal Output:</div>
                       <pre style={{ flex: 1, margin: 0, padding: 12, background: 'var(--bg-panel-solid)', color: 'var(--tone-positive, #4ade80)', fontFamily: 'monospace', fontSize: 13, whiteSpace: 'pre-wrap', border: '1px solid var(--border-color)', borderRadius: 8, minHeight: 120, overflowY: 'auto' }}>{terminalOutput}</pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Global / Team Chat Component */}
      <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 999 }}>
        {isChatOpen ? (
          <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} style={{ width: 'clamp(280px, 90vw, 340px)', height: 'clamp(300px, 80vh, 480px)', background: 'var(--bg-panel-solid)', border: '1px solid var(--accent-primary)', borderRadius: 16, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: 'var(--light-shadow, 0 10px 25px rgba(0,0,0,0.5))' }}>
            
            <div style={{ background: 'var(--bg-panel)', padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)' }}>
              <strong style={{ color: 'var(--accent-primary)' }}>{chat.mode==='team'?'Team Chat':'Global Chat'}</strong>
              <div style={{ display: 'flex', gap: 8 }}>
                {contest?.viewerMember?.teamId&&<button onClick={()=>chat.setMode(chat.mode==='team'?'global':'team')} aria-label={chat.mode==='team'?'Switch to global chat':'Switch to team chat'}>{chat.mode==='team'?'Global':'Team'}</button>}
                {contest?.viewerMember?.teamId && (
                  <button onClick={toggleVoice} style={{ background: voiceStatus === 'connected' ? 'rgba(74,222,128,0.2)' : 'var(--bg-card)', color: voiceStatus === 'connected' ? 'var(--tone-positive, #4ade80)' : 'var(--text-main)', border: `1px solid ${voiceStatus === 'connected' ? '#4ade80' : 'transparent'}`, borderRadius: 6, padding: '4px 8px', fontSize: 12, cursor: 'pointer' }}>
                    {voiceStatus === 'connected' ? '🟢 Voice On' : voiceStatus === 'connecting' ? '⏳ Connecting...' : '🎤 Join Voice'}
                  </button>
                )}
                <button onClick={() => setIsChatOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--tone-danger, #f87171)', cursor: 'pointer', fontSize: 18 }}>✖</button>
              </div>
            </div>
            <div style={{ flex: 1, padding: 12, overflowY: 'auto', color: 'var(--text-muted)', fontSize: 14 }}>
              <p role="status" style={{margin:'0 0 8px',fontSize:12}}>{chat.status}</p>
              {chat.messages.length === 0 ? (
                <p style={{ textAlign: 'center', marginTop: '40%', color: 'var(--text-muted)' }}>No messages yet. Say hi! 👋</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {chat.messages.map(msg => {
                    if (!msg || !msg.id) return null;
                    const username = msg.senderName;
                    const timestamp = new Date(msg.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                    const isMe = msg.senderId === (contest?.viewerMember?.userId || session?.user?.email);
                    return (
                      <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} key={msg.id} style={{ alignSelf: isMe ? 'flex-end' : 'flex-start', background: isMe ? 'var(--accent-glow)' : 'var(--bg-card)', border: isMe ? '1px solid var(--accent-primary)' : '1px solid var(--border-color)', padding: '8px 12px', borderRadius: 8, maxWidth: '85%' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12, gap: 10 }}>
                          <strong style={{ color: isMe ? 'var(--accent-primary)' : 'var(--text-main)' }}>{isMe ? 'You' : username}</strong>
                          <span style={{ color: 'var(--text-muted)' }}>{timestamp}</span>
                        </div>
                        <div style={{ color: 'var(--text-main)', wordBreak: 'break-word' }}>{msg.content || '(empty message)'}</div>
                      </motion.div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>
            {chat.ready&&chat.error&&<p role="alert" style={{margin:8,color:'var(--tone-danger)'}}>{chat.error}</p>}
            <div style={{ padding: 12, borderTop: '1px solid var(--border-color)', display: 'flex', gap: 8, background: 'var(--bg-panel)' }}>
              <input aria-label="Contest chat message" disabled={!scope} maxLength={2000} value={chat.draft} onChange={e => chat.setDraft(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSendMessage()} placeholder="Type a message..." style={{ width: '100%', padding: '8px 10px', borderRadius: 6, background: 'var(--bg-card)', color: 'var(--text-main)', border: '1px solid var(--border-color)', outline: 'none' }} />
              <button disabled={!chat.ready||chat.sending||!chat.draft.trim()} onClick={handleSendMessage} style={{ background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', border: 'none', padding: '8px 14px', borderRadius: 6, cursor: 'pointer', fontWeight: 'bold' }}>Send</button>
            </div>
          </motion.div>
        ) : (
          <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={() => setIsChatOpen(true)} style={{ background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', border: 'none', borderRadius: '50%', width: 56, height: 56, cursor: 'pointer', boxShadow: '0 4px 12px var(--accent-glow)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>
          </motion.button>
        )}
      </div>
    </main>
  );
}

// Styles
const headerBar: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 20px', backgroundColor: 'var(--bg-panel-solid)', borderBottom: '1px solid var(--border-color)', height: 60, minHeight: 60, boxSizing: 'border-box' };
const btnDark: CSSProperties = { background: 'var(--button-ghost-bg)', border: '1px solid var(--button-ghost-border)', color: 'var(--text-main)', padding: '8px 14px', cursor: 'pointer', fontWeight: 'bold', borderRadius: 4, whiteSpace: 'nowrap' };
const timerBox: CSSProperties = { background: 'rgba(239, 68, 68, 0.1)', color: 'var(--tone-danger, #ef4444)', padding: '6px 12px', borderRadius: 6, fontWeight: 'bold', whiteSpace: 'nowrap' };
const submitBtn: CSSProperties = { background: '#10b981', border: 'none', color: '#fff', padding: '8px 16px', fontWeight: 'bold', cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap' };
const runBtn: CSSProperties = { background: 'var(--accent-primary)', border: 'none', color: 'var(--on-accent, #000)', padding: '8px 16px', fontWeight: 'bold', cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap' };
const ghostBtn: CSSProperties = { background: 'transparent', border: '1px solid var(--border-color)', color: 'var(--text-main)', padding: '8px 16px', fontWeight: 'bold', cursor: 'pointer', borderRadius: 4, whiteSpace: 'nowrap' };
const selectBox: CSSProperties = { background: 'var(--bg-card)', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '8px', outline: 'none', borderRadius: 4 };
const tabsHeader: CSSProperties = { display: 'flex', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-panel-solid)' };
const activeTabStyle: CSSProperties = { flex: 1, background: 'var(--bg-panel)', border: 'none', borderTop: '2px solid var(--accent-primary)', color: 'var(--accent-primary)', padding: '10px', cursor: 'pointer', fontWeight: 'bold', fontSize: 12, letterSpacing: 1 };
const inactiveTabStyle: CSSProperties = { flex: 1, background: 'transparent', border: 'none', color: 'var(--text-muted)', padding: '10px', cursor: 'pointer', fontSize: 12, letterSpacing: 1, borderTop: '2px solid transparent' };
const modalOverlay: CSSProperties = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(2, 6, 23, 0.8)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 };
const modalContent: CSSProperties = { background: 'var(--bg-panel-solid)', padding: 30, borderRadius: 16, border: '1px solid var(--border-color)', width: '100%', maxWidth: 500, boxShadow: 'var(--light-shadow, 0 25px 50px -12px rgba(0, 0, 0, 0.5))' };
const primaryBtn: CSSProperties = { background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', border: 'none', padding: '10px 16px', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold', textDecoration: 'none', textAlign: 'center', display: 'inline-block' };