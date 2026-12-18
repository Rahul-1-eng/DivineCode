import {getApiBaseUrlForClient} from '../../lib/api';
import LiveRating from '../../components/LiveRating';
import { getApiSocketToken, keepSocketAuthFresh } from '../../lib/api';
/**
 * @file [id].tsx
 * @author Rahul Kumar Sahoo
 * @description Page-level experience and view logic.
 */

import { CSSProperties, FormEvent, Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { useSession } from 'next-auth/react';
import { motion, AnimatePresence } from 'framer-motion';
import toast, { Toaster } from 'react-hot-toast';
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx';
import cpp from 'react-syntax-highlighter/dist/esm/languages/prism/cpp';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
SyntaxHighlighter.registerLanguage('jsx', jsx);
SyntaxHighlighter.registerLanguage('cpp', cpp);
SyntaxHighlighter.registerLanguage('python', python);
SyntaxHighlighter.registerLanguage('typescript', typescript);
import { vscDarkPlus } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { io, Socket } from 'socket.io-client';
import { fetchApi } from '../../lib/api';

const API_BASE_URL = getApiBaseUrlForClient();
const contestAnnouncementsEnabled = process.env.NEXT_PUBLIC_CONTEST_ANNOUNCEMENTS_ENABLED === 'true';
const contestGlickoPreviewEnabled = process.env.NEXT_PUBLIC_CONTEST_GLICKO2_PREVIEW_ENABLED === 'true';
const contestRanklistEnabled = process.env.NEXT_PUBLIC_CONTEST_RANKLIST_ENABLED === 'true';
const contestScoreboardControlsEnabled = process.env.NEXT_PUBLIC_CONTEST_SCOREBOARD_CONTROLS_ENABLED === 'true';

function PreContestGlickoPreview({ contestId, participantCount }: { contestId: string; participantCount: number }) {
  const [predictedRank, setPredictedRank] = useState(1);
  const [preview, setPreview] = useState<any>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState('');

  async function loadPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoadingPreview(true);
    setPreviewError('');
    try {
      const result = await fetchApi(
        `/api/v2/contests/${contestId}/rating-preview?predictedRank=${encodeURIComponent(predictedRank)}`
      );
      setPreview(result.preview);
    } catch (error: any) {
      setPreview(null);
      setPreviewError(error.message || 'Could not estimate the rating change.');
    } finally {
      setLoadingPreview(false);
    }
  }

  return (
    <section aria-labelledby="glicko-preview-heading" style={{ ...panel, marginTop: 18 }}>
      <h2 id="glicko-preview-heading" style={{ margin: '0 0 8px', color: 'var(--text-main)' }}>Contest rating preview</h2>
      <p style={{ color: 'var(--text-muted)', margin: '0 0 14px' }}>
        Explore an illustrative Glicko-2 estimate for a predicted finish. It is not the official result.
      </p>
      <form onSubmit={loadPreview} style={{ display: 'flex', alignItems: 'end', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ color: 'var(--text-muted)', display: 'grid', gap: 6 }}>
          Predicted rank (1–{participantCount})
          <input
            aria-label="Predicted contest rank"
            type="number"
            min={1}
            max={participantCount}
            required
            value={predictedRank}
            onChange={(event) => setPredictedRank(Number(event.target.value))}
            style={{ ...smallInput, width: 140 }}
          />
        </label>
        <button type="submit" disabled={loadingPreview || participantCount < 2} style={{ ...primaryButton, margin: 0 }}>
          {loadingPreview ? 'Estimating…' : 'Estimate rating'}
        </button>
      </form>
      {previewError && <p role="alert" style={{ color: 'var(--tone-danger, #f87171)', marginBottom: 0 }}>{previewError}</p>}
      {preview && (
        <div aria-live="polite" style={{ marginTop: 16, padding: 14, borderRadius: 10, background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
          <strong style={{ color: 'var(--text-main)' }}>
            {Math.round(preview.ratingBefore)} → {Math.round(preview.estimatedRatingAfter)}
          </strong>
          <span style={{ marginLeft: 10, color: preview.estimatedChange >= 0 ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #f87171)' }}>
            ({preview.estimatedChange >= 0 ? '+' : ''}{preview.estimatedChange.toFixed(1)})
          </span>
          <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: '8px 0 0' }}>{preview.assumptions}</p>
        </div>
      )}
    </section>
  );
}

export function PostContestAiRecommendations({ contestId, contestStatus }: { contestId: string, contestStatus: string }) {
  const [recommendations, setRecommendations] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (contestStatus !== 'ENDED') return;
    setLoading(true);
    fetchApi(`/api/v2/contests/${contestId}/ai-recommendations`, { method: 'POST' })
      .then(data => { if (data.success) setRecommendations(data.recommendations || []); })
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [contestId, contestStatus]);

  if (contestStatus !== 'ENDED') return null;

  return (
    <div style={{ marginBottom: '18px', background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.3)', padding: '24px', borderRadius: '16px' }}>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--tone-violet, #a5b4fc)', margin: '0 0 10px 0' }}>🤖 AI Tutor Recommendations</h2>
      <p style={{ color: 'var(--text-muted)', marginBottom: '20px' }}>Based on the mechanics of today's problems, practice these to level up:</p>
      {loading ? ( <div style={{ color: 'var(--text-muted)' }}>Analyzing contest data...</div> ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '15px' }}>
          {recommendations.map((prob) => (
            <a key={prob.id} href={prob.originalUrl || prob.externalUrl || prob.link || '#'} target="_blank" rel="noreferrer" style={{ display: 'block', background: 'var(--bg-panel-solid)', border: '1px solid var(--border-color)', padding: '16px', borderRadius: '12px', textDecoration: 'none' }}>
              <h3 style={{ margin: '0 0 8px 0', color: 'var(--text-main)', fontSize: '16px' }}>{prob.title}</h3>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11px', background: 'rgba(56, 189, 248, 0.2)', color: 'var(--accent-primary)', padding: '2px 8px', borderRadius: '12px', fontWeight: 'bold' }}>{prob.difficulty}</span>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ContestRoomPage() {
  const router = useRouter();
  const { id } = router.query;
  const [revision, setRevision] = useState(0);
  const isFinal = router.pathname.includes('/final');
  const { data: session, status } = useSession();
  
  const [contest, setContest] = useState<any>(null);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [selectedSubmission, setSelectedSubmission] = useState<any>(null);
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [error, setError] = useState('');
  
  const [syncing, setSyncing] = useState(false);
  const [loadingText, setLoadingText] = useState('Loading...');
  
  const [lastSync, setLastSync] = useState('Not synced yet');
  const [newProblemCode, setNewProblemCode] = useState('');
  const [newProblemPlatform, setNewProblemPlatform] = useState('Codeforces');
  const [reportReason, setReportReason] = useState('');
  const [overridePoints, setOverridePoints] = useState<number | ''>('');
  
  const [isRegistering, setIsRegistering] = useState(false);
  const [startingVirtual, setStartingVirtual] = useState(false); 
  const [regMode, setRegMode] = useState<'SOLO' | 'TEAM_NEW' | 'TEAM_REQUEST' | 'TEAM_INVITE'>('SOLO');
  const [regHandle, setRegHandle] = useState('');
  const [regTeamName, setRegTeamName] = useState('');
  const [regTeamId, setRegTeamId] = useState('');
  const [regInviteCode, setRegInviteCode] = useState('');


  const [ownerMode, setOwnerMode] = useState<'ADMIN' | 'PARTICIPANT'>('ADMIN');

  const [nowTick, setNowTick] = useState(Date.now());
  const syncingRef = useRef(false);
  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [standingsMode, setStandingsMode] = useState<'team' | 'individual'>('team');
  const [isRecommending, setIsRecommending] = useState(false);
  const [generatingTcFor, setGeneratingTcFor] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState<any[]>([]);
  const [updatingScoreboardFreeze, setUpdatingScoreboardFreeze] = useState(false);
  
  const [voiceStatus, setVoiceStatus] = useState('disconnected');
  const [lobbyMessages, setLobbyMessages] = useState<any[]>([]);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [clarifications, setClarifications] = useState<any[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementMessage, setAnnouncementMessage] = useState('');
  const [postingAnnouncement, setPostingAnnouncement] = useState(false);
  const [clarificationQuestion, setClarificationQuestion] = useState('');
  const [clarificationAnswers, setClarificationAnswers] = useState<Record<string, string>>({});
  const [respondingClarificationId, setRespondingClarificationId] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<{ [socketId: string]: RTCPeerConnection }>({});

  const isOwner = Boolean(contest?.canManage);
  const viewerMember = contest?.viewerMember || null;
  const canSeeProblemMeta = Boolean(contest?.visibility?.canSeeProblemMeta);
  const availableTeams = contest?.teams || [];
  const isPendingViewer = Boolean(viewerMember && viewerMember.isOfficial === false);
  const isTeamLeader = Boolean(viewerMember?.teamId && ['OWNER', 'MANAGER'].includes(String(viewerMember?.role || '')));

  const startTimeMs = contest ? new Date(contest.startTime).getTime() : 0;
  const isEndedDynamically = contest ? nowTick >= (contest.endTime ? Date.parse(contest.endTime) : startTimeMs + contest.durationMinutes * 60000) : false;
  useEffect(()=>{
    if(!contest || contest.resultsReady || (!isEndedDynamically && !(contest.status==='SCHEDULED' && Date.now()>=startTimeMs)))return;
    const poll=setInterval(()=>{if(!document.hidden)void loadContest();},12000);
    return ()=>clearInterval(poll);
  },[id,contest?.status,contest?.resultsReady,isEndedDynamically,nowTick>=startTimeMs]);
  const displayStatus = isEndedDynamically ? 'ENDED' : contest?.status;
  const isActuallyOwnerMode = isOwner && ownerMode === 'ADMIN';

  const isScheduledLockScreen = nowTick < startTimeMs;
  const halfTimeMs = startTimeMs + ((contest?.durationMinutes || 0) * 60000 / 2);
  const canUnregister = viewerMember && nowTick < halfTimeMs && displayStatus !== 'ENDED';

  const playSuccessSound = () => { try { new Audio('/accepted.mp3').play().catch(()=>{}); } catch (e) {} };

  async function loadAnnouncements() {
    if (!id || !contestAnnouncementsEnabled) return;
    setLoadingAnnouncements(true);
    try {
      const result = await fetchApi(`/api/v2/contests/${id}/announcements`);
      setAnnouncements(Array.isArray(result.announcements) ? result.announcements : []);
      setClarifications(Array.isArray(result.clarifications) ? result.clarifications : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load contest announcements.');
    } finally {
      setLoadingAnnouncements(false);
    }
  }

  async function askClarification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id) return;
    try {
      const result = await fetchApi(`/api/v2/contests/${id}/clarifications`, {
        method: 'POST',
        body: JSON.stringify({ question: clarificationQuestion })
      });
      setClarifications(current => [result.clarification, ...current.filter(item => item.id !== result.clarification.id)].slice(0, 50));
      setClarificationQuestion('');
      toast.success('Question sent to the contest owner.');
    } catch (err: any) {
      toast.error(err.message || 'Could not submit the clarification.');
    }
  }

  async function answerClarification(event: FormEvent<HTMLFormElement>, clarificationId: string) {
    event.preventDefault();
    if (!id || respondingClarificationId) return;
    setRespondingClarificationId(clarificationId);
    try {
      const result = await fetchApi(`/api/v2/contests/${id}/clarifications/${clarificationId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ answer: clarificationAnswers[clarificationId] || '' })
      });
      setClarifications(current => current.map(item => item.id === clarificationId ? result.clarification : item));
      setClarificationAnswers(current => ({ ...current, [clarificationId]: '' }));
      toast.success('Clarification answered.');
    } catch (err: any) {
      toast.error(err.message || 'Could not answer the clarification.');
    } finally {
      setRespondingClarificationId(null);
    }
  }

  useEffect(() => {
    if (id) {
      const savedTeam = localStorage.getItem(`team_chat_${id}`);
      const savedLobby = localStorage.getItem(`lobby_chat_${id}`);
      if (savedTeam) setMessages(JSON.parse(savedTeam));
      if (savedLobby) setLobbyMessages(JSON.parse(savedLobby));
    }
  }, [id]);

  useEffect(() => {
    if (id && messages.length > 0) localStorage.setItem(`team_chat_${id}`, JSON.stringify(messages));
  }, [messages, id]);

  useEffect(() => {
    if (id && lobbyMessages.length > 0) localStorage.setItem(`lobby_chat_${id}`, JSON.stringify(lobbyMessages));
  }, [lobbyMessages, id]);

  function formatCountdown(ms: number) {
    if (ms <= 0) return '00:00:00';
    const s = Math.floor((ms / 1000) % 60);
    const m = Math.floor((ms / 1000 / 60) % 60);
    const h = Math.floor((ms / (1000 * 60 * 60)) % 24);
    const d = Math.floor(ms / (1000 * 60 * 60 * 24));
    const parts = [];
    if (d > 0) parts.push(`${d}d`);
    if (h > 0 || d > 0) parts.push(`${h}h`);
    parts.push(`${String(m).padStart(2, '0')}m`);
    parts.push(`${String(s).padStart(2, '0')}s`);
    return parts.join(' : ');
  }

  useEffect(() => { const ticker = setInterval(() => setNowTick(Date.now()), 1000); return () => clearInterval(ticker); }, []);

  const { mcqCount, codingCount } = useMemo(() => {
    const problems = contest?.problems || [];
    return {
      mcqCount: problems.filter((p: any) => !!p.interviewQuestionId || p.isMCQ).length,
      codingCount: problems.filter((p: any) => !p.interviewQuestionId && !p.isMCQ).length
    };
  }, [contest]);

  async function registerForContest() {
    if (!id || !session) return toast.error("Session expired");
    if (!regHandle.trim()) return toast.error("Codeforces handle is required");
    
    if (regMode === 'TEAM_NEW' && !regTeamName.trim()) return toast.error("Team name required");
    if (regMode === 'TEAM_REQUEST' && !regTeamId && !regTeamName.trim()) return toast.error("Choose a group to request approval.");
    if (regMode === 'TEAM_INVITE') {
        const trimmedCode = regInviteCode.trim();
        if (trimmedCode.length < 3) return toast.error("Please enter a valid 6-character invite code");
    }

    setIsRegistering(true); 
    setLoadingText('Connecting to Lobby...'); 
    setSyncing(true);

    let endpoint = `/api/v2/contests/${id}/register`;
    const payload: any = { codeforcesHandle: regHandle.trim(), isOfficial: regMode !== 'TEAM_REQUEST' };

    if (regMode === 'SOLO') payload.teamName = 'Individuals';
    if (regMode === 'TEAM_NEW') {
      endpoint = `/api/v2/contests/${id}/team/create`;
      payload.teamName = regTeamName.trim();
    }
    if (regMode === 'TEAM_INVITE') {
      endpoint = `/api/v2/contests/${id}/team/join-invite`;
      payload.inviteCode = regInviteCode.trim();
    }
    if (regMode === 'TEAM_REQUEST') {
      endpoint = `/api/v2/contests/${id}/team/request-join`;
      if (regTeamId) payload.teamId = regTeamId;
      else payload.teamName = regTeamName.trim();
    }

    try {
      const data = await fetchApi(endpoint, { method: 'POST', body: JSON.stringify(payload) });
      setContest(data); await loadSubmissions(); playSuccessSound(); toast.success("Successfully registered!");
      if (regMode === 'TEAM_NEW') {
        const invite = data.viewerMember?.teamInviteCode || data.teams?.find((team: any) => team.id === data.viewerMember?.teamId)?.inviteCode;
        if (invite) alert(`Team Created! Share this invite code with your friends: ${invite}`);
      }
      if (regMode === 'TEAM_REQUEST') {
        toast.success('Join request sent to the group owner.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to register');
    } finally {
      setIsRegistering(false); setSyncing(false);
    }
  }

  async function approveMember(participantId: string) {
    if (!id || !session) return;
    try {
      await fetchApi(`/api/v2/contests/${id}/participants/${participantId}/approve`, { method: 'POST' });
      toast.success('Player approved!');
      await loadContest();
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve');
    }
  }

  async function unregisterFromContest() {
    if (!confirm("Are you sure you want to unregister?")) return;
    setLoadingText('Unregistering...'); 
    setSyncing(true);

    try {
      const data = await fetchApi(`/api/v2/contests/${id}/unregister`, { method: 'POST' });
      toast.success('Successfully unregistered.');
      data.viewerMember = null;
      setContest(data);
      await loadSubmissions(); 
    } catch (err: any) { 
      toast.error(err.message || 'Failed to unregister'); 
    } finally { 
      setSyncing(false); 
    }
  }

  const handleStartVirtualContest = async () => {
    if (!session?.user) {
      toast.error("Please log in to practice virtually.");
      return;
    }

    if (confirm("This will start a timed, solo replica of this contest. Ready?")) {
      setStartingVirtual(true);
      try {
        const data = await fetchApi(`/api/v2/contests/${contest.id}/virtual`, { method: 'POST' });
        if (data.virtualContestId) {
          router.push(`/contests/${data.virtualContestId}`);
        } else {
          toast.error("Failed to start virtual contest.");
          setStartingVirtual(false);
        }
      } catch (err: any) {
        toast.error(err.message || "Network error.");
        setStartingVirtual(false);
      }
    }
  };

  async function loadContest() {
    if (!id) return;
    try {
      const data = await fetchApi(`/api/v2/contests/${id}`);
      setContest(data);
      const elapsed = Math.max(0, Math.floor((Date.now() - new Date(data.startTime).getTime()) / 1000));
      setTimeLeft(Math.max(0, data.durationMinutes * 60 - elapsed));
      if (contestAnnouncementsEnabled && (data.canManage || data.viewerMember)) loadAnnouncements();
    } catch (err: any) {
      setError(err.message || 'Contest not found');
    }
  }

  async function toggleScoreboardFreeze() {
    if (!id || !contestScoreboardControlsEnabled) return;
    const freeze = !contest?.scoreboardFrozen;
    setUpdatingScoreboardFreeze(true);
    try {
      await fetchApi(`/api/v2/contests/${encodeURIComponent(String(id))}/scoreboard/${freeze ? 'freeze' : 'unfreeze'}`, {
        method: 'POST'
      });
      toast.success(freeze ? 'Scoreboard frozen.' : 'Scoreboard unfrozen.');
      await loadContest();
    } catch (error: any) {
      toast.error(error.message || 'Could not update scoreboard visibility.');
    } finally {
      setUpdatingScoreboardFreeze(false);
    }
  }

  async function publishAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id || postingAnnouncement) return;
    setPostingAnnouncement(true);
    try {
      const result = await fetchApi(`/api/v2/contests/${id}/announcements`, {
        method: 'POST',
        body: JSON.stringify({ title: announcementTitle, message: announcementMessage })
      });
      setAnnouncements((current) => [result.announcement, ...current.filter(item => item.id !== result.announcement.id)].slice(0, 50));
      setAnnouncementTitle('');
      setAnnouncementMessage('');
      toast.success('Announcement published.');
    } catch (err: any) {
      toast.error(err.message || 'Could not publish the announcement.');
    } finally {
      setPostingAnnouncement(false);
    }
  }

  async function loadSubmissions() {
    if (!id) return;
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/submissions`);
      setSubmissions(Array.isArray(data) ? data : []);
    } catch (err) {}
  }

  async function syncCodeforces(silent = false) {
    if (!id || syncingRef.current || isFinal) return;
    syncingRef.current = true;
    if (!silent) { setLoadingText('Syncing Submissions...'); setSyncing(true); }
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/sync/codeforces`, { method: 'POST' });
      await loadContest(); await loadSubmissions();
      setLastSync(data.queued ? `${new Date().toLocaleTimeString()} - sync queued` : `${new Date().toLocaleTimeString()} - ${data.synced?.length || 0} accepted`);
      if (!silent) toast.success(data.queued ? 'Codeforces sync queued.' : `Synced ${data.synced?.length || 0} accepted submission(s).`);
    } catch (err: any) {
      if (!silent) toast.error(err.message || 'Sync failed');
    } finally {
      syncingRef.current = false; setSyncing(false);
    }
  }

  async function extendTime(minutes: number) {
    if (!id || !session) return;
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/extend`, { method: 'POST', body: JSON.stringify({ minutes }) });
      toast.success(`Time extended by ${minutes} minutes.`);
      setContest(data);
    } catch (err: any) {
      toast.error(err.message || 'Could not extend');
    }
  }

  async function deleteContest() {
    if (!id || !session || !confirm('Delete this live mashup and its submissions?')) return;
    try {
      await fetchApi(`/api/v2/contests/${id}`, { method: 'DELETE' });
      toast.success('Contest deleted successfully.');
      router.push('/contests');
    } catch (err: any) {
      toast.error(err.message || 'Could not delete contest');
    }
  }

  async function addProblem() {
    if (!id || !session || !newProblemCode.trim()) return toast.error('Enter a problem code.');
    setLoadingText('Fetching Problem Data...'); setSyncing(true);
    try {
      const p = await fetchApi(`/api/v2/problems/lookup?platform=${encodeURIComponent(newProblemPlatform)}&code=${encodeURIComponent(newProblemCode)}`);
      const data = await fetchApi(`/api/v2/contests/${id}/problems`, { method: 'POST', body: JSON.stringify(p) });
      toast.success('Problem added successfully.'); setContest(data); setNewProblemCode('');
    } catch (e: any) { 
      toast.error(e.message || 'Could not add problem'); 
    } finally {
      setSyncing(false);
    }
  }

  async function generateAITestcases(problemId: string) {
    const masterSolution = prompt('To generate accurate system test cases, the AI needs a correct Master Solution. Please paste working code here:');
    if (!masterSolution) return;
    setGeneratingTcFor(problemId);
    try {
      const data = await fetchApi(`/api/v2/problems/${problemId}/generate-ai-testcases`, { method: 'POST', body: JSON.stringify({ masterSolution }) });
      if (data.success) toast.success(`Successfully generated ${data.generatedCount} new system test cases!`);
    } catch (e: any) { 
      toast.error(e.message || 'Failed to generate test cases.'); 
    } finally { 
      setGeneratingTcFor(null); 
    }
  }

  async function generateAIRecommendations() {
    if (!id || !session) return;
    setIsRecommending(true); setLoadingText('Curating Recommendations...'); setSyncing(true);
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/recommend-problems`, { method: 'POST' });
      if (data.success) toast.success(`AI Recommended: ${data.recommendations.map((r: any) => r.name || r.title).join(', ')}`);
    } catch (e: any) { 
      toast.error(e.message || 'Failed to fetch AI recommendations'); 
    } finally { 
      setIsRecommending(false); setSyncing(false); 
    }
  }

  async function removeProblem(problemId: string) {
    if (!id || !session || !confirm('Remove this problem from the live contest?')) return;
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/problems/${problemId}`, { method: 'DELETE' });
      toast.success('Problem removed.'); setContest(data);
    } catch (err: any) {
      toast.error(err.message || 'Could not remove problem');
    }
  }

  async function replaceProblem(problemId: string) {
    if (!id || !session) return;
    const code = prompt('Enter replacement Codeforces problem code, e.g. 1805A');
    if (!code) return;
    setLoadingText('Replacing Problem...'); setSyncing(true);
    try {
      const p = await fetchApi(`/api/v2/problems/lookup?platform=Codeforces&code=${encodeURIComponent(code)}`);
      const data = await fetchApi(`/api/v2/contests/${id}/problems/${problemId}`, { method: 'PUT', body: JSON.stringify(p) });
      toast.success('Problem replaced successfully.'); setContest(data);
    } catch (e: any) { 
      toast.error(e.message || 'Could not replace problem'); 
    } finally {
      setSyncing(false);
    }
  }

  async function submitReport() {
    if (!selectedSubmission || !reportReason.trim()) return;
    try {
      await fetchApi(`/api/v2/submissions/${selectedSubmission.id}/report`, { method: 'POST', body: JSON.stringify({ reason: reportReason }) });
      toast.success('Report submitted successfully to the contest owner.'); setReportReason('');
    } catch (err: any) {
      toast.error(err.message || 'Failed to report submission');
    }
  }
  
  async function finalizeContest() {
    if (!id || !session || !confirm('End this contest immediately and calculate final ratings/coins? This cannot be undone.')) return;
    setLoadingText('Calculating Final Ratings & Coins...'); setSyncing(true); 
    try {
      const data = await fetchApi(`/api/v2/contests/${id}/finalize`, { method: 'POST' });
      playSuccessSound(); toast.success(data.message || 'Contest finalized!'); router.push(`/contests/${id}/final`);
    } catch (err: any) {
      toast.error(err.message || 'Could not finalize contest');
    } finally {
      setSyncing(false);
    }
  }

  async function submitOverride() {
    if (!selectedSubmission || overridePoints === '') return;
    try {
      await fetchApi(`/api/v2/contests/${id}/submissions/${selectedSubmission.id}/override`, { method: 'POST', body: JSON.stringify({ manualPoints: Number(overridePoints) }) });
      toast.success('Points overridden successfully. Standings will recalculate instantly.');
      setSelectedSubmission(null); await loadSubmissions(); await loadContest(); 
    } catch (err: any) {
      toast.error(err.message || 'Failed to override points');
    }
  }

  const handleSendMessage = () => {
    if (!chatInput.trim() || !socketRef.current) return;
    
    if (contest?.viewerMember?.teamId) {
      socketRef.current.emit('sendTeamMessage', {
        contestId: id, 
        teamId: contest.viewerMember.teamId, 
        senderId: contest.viewerMember.userId || session?.user?.email, 
        content: chatInput.trim()
      });
    } else {
      socketRef.current.emit('sendLobbyMessage', { 
        contestId: id, 
        sender: session?.user?.name || 'Guest', 
        text: chatInput.trim()
      });
    }
    setChatInput('');
  };

  const cleanupAudioElement = (peerId: string) => {
    const audio = document.getElementById(`audio-${peerId}`) as HTMLAudioElement;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.remove();
    }
  };

  const toggleVoice = async () => {
    if (!contest?.viewerMember?.teamId) return toast.error("You must be in a team to use voice chat. Solos can only use Text Chat.");

    if (voiceStatus === 'connected' || voiceStatus === 'connecting') {
      setVoiceStatus('disconnected');
      socketRef.current?.emit('leave-voice', contest.viewerMember.teamId);
      if (localStreamRef.current) { 
        localStreamRef.current.getTracks().forEach(track => track.stop()); 
        localStreamRef.current = null; 
      }
      Object.keys(peersRef.current).forEach(peerId => {
        peersRef.current[peerId].close();
        cleanupAudioElement(peerId);
      }); 
      peersRef.current = {};
      toast.success("Voice disconnected.");
    } else {
      setVoiceStatus('connecting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, 
            video: false 
        });
        localStreamRef.current = stream; 
        setVoiceStatus('connected');
        socketRef.current?.emit('join-voice', contest.viewerMember.teamId);
        toast.success("Voice channel joined!");
      } catch (err) {
        console.error('Mic access denied:', err); 
        setVoiceStatus('disconnected'); 
        toast.error("Microphone access denied.");
      }
    }
  };

  useEffect(() => {
    if (status === 'loading') return;
    if (session) {
      loadContest(); 
      loadSubmissions();
    }
  }, [id, session, status]);
  
  useEffect(() => {
      if (!id || !contest || isFinal) return; 
      
      socketRef.current = io(API_BASE_URL, { auth: cb => { void getApiSocketToken().then(token => cb({ token })); }, transports: ['websocket', 'polling'], reconnection: true, reconnectionDelayMax: 5000, timeout: 10000 });
      const socket = socketRef.current;
      
      const stopAuthRefresh = keepSocketAuthFresh(socket);
      let refreshTimer: ReturnType<typeof setTimeout> | undefined;
      function requestStandings(){
        if(refreshTimer) return;
        refreshTimer=setTimeout(()=>{
          refreshTimer=undefined;
          setRevision(n=>n+1);
          void loadContest();
          void loadSubmissions();
        },800);
      }
      socket.on('connect', () => {
        requestStandings();
        socket.emit('joinContest', id); 
        if (contest.viewerMember?.teamId) socket.emit('joinTeam', contest.viewerMember.teamId);
      });

      socket.on('lobbyMessage', (msg) => { setLobbyMessages(prev => [...prev, msg]); });
      socket.on('standings:update',requestStandings);
      
      socket.on('submission:judged', (sub) => { 
        loadSubmissions();
        if (sub.verdict === 'ACCEPTED' && sub.userId === (session?.user?.name || session?.user?.email)) playSuccessSound();
      });

      socket.on('teamMessage', (incomingMessage) => {
        setMessages((prev) => {
          if (prev.some(m => m.id === incomingMessage.id)) return prev;
          return [...prev, incomingMessage];
        });
      });

      socket.on('team_problem_solved', (data) => {
        if (data.userId !== (session.user?.name || session.user?.email)) {
          toast.success(`🎉 A teammate just solved a problem!`, { duration: 5000, icon: '🚀' }); playSuccessSound();
        }
        loadSubmissions();
      });

      // Fortified WebRTC Architecture
      socket.on('user-joined-voice', async (peerId) => {
        if (!localStreamRef.current) return;
        const pc = new RTCPeerConnection({ 
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' }, 
                { urls: 'stun:global.stun.twilio.com:3478' }
            ] 
        });
        peersRef.current[peerId] = pc;
        
        localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current!));
        
        pc.ontrack = (event) => { 
            let globalAudioNode = document.getElementById(`audio-${peerId}`) as HTMLAudioElement;
            if (!globalAudioNode) {
              globalAudioNode = document.createElement('audio');
              globalAudioNode.id = `audio-${peerId}`;
              globalAudioNode.autoplay = true;
              document.body.appendChild(globalAudioNode);
            }
            globalAudioNode.srcObject = event.streams[0];
        };
        
        pc.onicecandidate = (event) => { 
            if (event.candidate) socket.emit('voice-ice-candidate', { to: peerId, candidate: event.candidate }); 
        };
        
        pc.oniceconnectionstatechange = () => {
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
                pc.close();
                delete peersRef.current[peerId];
                cleanupAudioElement(peerId);
            }
        };

        const offer = await pc.createOffer(); 
        await pc.setLocalDescription(offer); 
        socket.emit('voice-offer', { to: peerId, offer });
      });

      socket.on('voice-offer', async ({ from, offer }) => {
        if (!localStreamRef.current) return;
        const pc = new RTCPeerConnection({ 
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:global.stun.twilio.com:3478' }
            ] 
        });
        peersRef.current[from] = pc;
        
        localStreamRef.current.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current!));
        
        pc.ontrack = (event) => { 
            let globalAudioNode = document.getElementById(`audio-${from}`) as HTMLAudioElement;
            if (!globalAudioNode) {
              globalAudioNode = document.createElement('audio');
              globalAudioNode.id = `audio-${from}`;
              globalAudioNode.autoplay = true;
              document.body.appendChild(globalAudioNode);
            }
            globalAudioNode.srcObject = event.streams[0];
        };
        
        pc.onicecandidate = (event) => { 
            if (event.candidate) socket.emit('voice-ice-candidate', { to: from, candidate: event.candidate }); 
        };
        
        pc.oniceconnectionstatechange = () => {
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
                pc.close();
                delete peersRef.current[from];
                cleanupAudioElement(from);
            }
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
          if (pc && pc.remoteDescription) { 
              try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } 
              catch(e){} 
          } 
      });
      
      socket.on('user-left-voice', (peerId) => { 
          if (peersRef.current[peerId]) { 
              peersRef.current[peerId].close(); 
              delete peersRef.current[peerId]; 
          } 
          cleanupAudioElement(peerId);
      });

      return () => { 
        clearTimeout(refreshTimer); stopAuthRefresh(); socket.disconnect(); socketRef.current = null;
        if (localStreamRef.current) localStreamRef.current.getTracks().forEach(track => track.stop());
        Object.keys(peersRef.current).forEach(peerId => {
          peersRef.current[peerId].close();
          cleanupAudioElement(peerId);
        });
      };
  }, [id, session, isFinal, !!contest, contest?.viewerMember?.teamId]);
  
  useEffect(() => { 
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); 
  }, [messages, lobbyMessages, isChatOpen]);
  
 
  
  useEffect(() => { if (isFinal) playSuccessSound(); }, [isFinal]);

  const problemById = useMemo(() => Object.fromEntries((contest?.problems || []).map((p: any, i: number) => [p.id, { ...p, label: String.fromCharCode(65 + i) }])), [contest]);
  const memberById = useMemo(() => Object.fromEntries((contest?.members || contest?.participants || []).map((m: any) => [m.id, m])), [contest]);
  
  const teamSolvedProblemIds = useMemo(() => {
    const solvedSet = new Set<string>();
    const myMemberInfo = contest?.viewerMember;
    if (!myMemberInfo) return solvedSet;
    const myTeam = myMemberInfo.team || myMemberInfo.teamName || 'Individuals';
    submissions.forEach((sub) => {
      const verdict = String(sub.verdict).toUpperCase();
      if (verdict === 'OK' || verdict === 'ACCEPTED') {
        const rowMemberId = sub.memberId || sub.participantId;
        const member = memberById[rowMemberId] || {};
        const subTeam = member.team || member.teamName || 'Individuals';
        if (rowMemberId === myMemberInfo.id || (myTeam !== 'Individuals' && subTeam === myTeam)) solvedSet.add(sub.problemId);
      }
    });
    return solvedSet;
  }, [contest, submissions, memberById]);

  const individualStandings = useMemo(() => {
    return [...(contest?.standings || [])].sort((a: any, b: any) => a.rank - b.rank).map((s: any) => ({
      ...s, name: memberById[s.memberId]?.name || memberById[s.memberId]?.user?.name || 'Unknown', team: memberById[s.memberId]?.teamName || memberById[s.memberId]?.team || 'Individuals'
    }));
  }, [contest, memberById]);

  const teamStandings = useMemo(() => {
    const grouped: Record<string, any> = {};
    (contest?.standings || []).forEach((standing: any) => {
      const member = memberById[standing.memberId] || {};
      const key = member.teamId ? 'team:'+member.teamId : 'solo:'+standing.memberId;
      const team = member.teamId ? member.teamName || member.team : member.name || standing.name;
      if (!grouped[key]) {
        grouped[key] = {
            key, team, rank: standing.rank,
            solved: standing.solved || 0, 
            penalty: standing.penalty || 0, 
            score: standing.score || 0, 
            players: [] 
        };
      }
      
      grouped[key].players.push({
          ...standing, 
          codeforcesHandle: member.codeforcesHandle || member.externalHandle?.handle, 
          team, 
          score: standing.individualScore || 0,
          solved: standing.individualSolved || 0,
          penalty: standing.individualPenalty || 0
      });
    });
    
    return Object.values(grouped)
      .map((team: any) => ({ 
          ...team, 
          players: team.players.sort((a: any, b: any) => b.score - a.score || a.penalty - b.penalty) 
      }))
      .sort((a: any, b: any) => a.rank - b.rank || String(a.team).localeCompare(String(b.team)));
  }, [contest, memberById]);

  const canInspectMember = (memberId: string) => {
    if (isOwner || isFinal || timeLeft === 0) return true;
    const member = memberById[memberId];
    return Boolean(viewerMember && (viewerMember.id === memberId || (viewerMember.teamId && member?.teamId === viewerMember.teamId) || (viewerMember.team && viewerMember.team !== 'Individuals' && member?.team === viewerMember.team)));
  };

  const canApproveMember = (member: any) => {
    if (!member || member.isOfficial) return false;
    if (isOwner) return true;
    return Boolean(isTeamLeader && viewerMember?.teamId && member.teamId === viewerMember.teamId);
  };

  const visibleSubmissions = useMemo(() => {
    if (isActuallyOwnerMode || isFinal || displayStatus === 'ENDED') return submissions;
    if (!viewerMember) return [];
    
    return submissions.filter(sub => {
      const subMember = memberById[sub.memberId || sub.participantId];
      if (!subMember) return false;
      
      if (viewerMember.teamId) {
        return subMember.teamId === viewerMember.teamId;
      } else {
        return (sub.memberId || sub.participantId) === viewerMember.id;
      }
    });
  }, [submissions, isActuallyOwnerMode, isFinal, displayStatus, viewerMember, memberById]);

  const memberSubmissions = selectedMember ? submissions.filter((submission) => submission.memberId === selectedMember.memberId || submission.participantId === selectedMember.memberId) : [];
  const mySubmissions = viewerMember ? submissions.filter((s) => s.memberId === viewerMember.id || s.participantId === viewerMember.id || s.userId === (session?.user?.name || session?.user?.email)) : [];
  const myTotalAttempts = mySubmissions.length;

  const myAccepted = mySubmissions.filter(s => String(s.verdict).includes('ACCEPT') || String(s.verdict) === 'OK').length;
  const myAccuracy = myTotalAttempts > 0 ? Math.round((myAccepted / myTotalAttempts) * 100) : 0;
  const myStanding = viewerMember ? individualStandings.find((s: any) => s.memberId === viewerMember.id || s.participantId === viewerMember.id) : null;

  const totalPlayers = individualStandings.length || 1;
  const myRank = myStanding?.rank || totalPlayers;
  const percentile = Math.round(((totalPlayers - myRank) / totalPlayers) * 100);

  const ratingBefore = viewerMember?.ratingBefore;
  const ratingAfter = viewerMember?.ratingAfter;
  const ratingDelta = ratingBefore != null && ratingAfter != null && contest?.isRated ? ratingAfter-ratingBefore : null;
  const ratingText = !contest?.isRated ? 'Unrated' : !contest?.resultsReady ? 'Processing' :
    ratingDelta == null ? 'No rated entry' : String(ratingAfter)+' ('+(ratingDelta>0?'+':'')+ratingDelta+')';
  const glickoRatingBefore = viewerMember?.contestGlickoRatingBefore;
  const glickoRatingAfter = viewerMember?.contestGlickoRatingAfter;
  const glickoRatingDelta = typeof glickoRatingBefore === 'number' && typeof glickoRatingAfter === 'number'
    ? glickoRatingAfter - glickoRatingBefore
    : null;
  const coins = viewerMember?.coinsEarned;
  const earnedCoins = coins == null ? '—' : (coins>0?'+':'')+coins;

  const performanceMatrix = (contest?.problems || []).map((p: any) => {
    const subs = mySubmissions.filter(s => s.problemId === (p.problemId || p.id) || s.contestProblemId === p.id);
    const isAccepted = subs.some(s => String(s.verdict) === 'ACCEPTED' || String(s.verdict) === 'OK');
    const isWrong = subs.length > 0 && !isAccepted;
    return { label: p.label, title: p.titleSnapshot || p.title, status: isAccepted ? 'Correct' : isWrong ? 'Wrong' : 'Unattempted' };
  });

  const CentralSpinner = ({ text }: { text: string }) => (
    <main style={{ ...page, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
      <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} style={{ width: 48, height: 48, border: '4px solid var(--accent-glow)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%' }} />
      <h2 style={{ color: 'var(--text-muted)', marginTop: 16 }}>{text}</h2>
    </main>
  );

  if (status === 'loading') return <CentralSpinner text="Checking account..." />;
  if (!session) return <main style={page}><section style={gate}><h1>Sign in required</h1><p style={{ color: 'var(--text-muted)' }}>Sign in first.</p><a href="/signin" style={primaryLink}>Sign in with Google</a></section></main>;
  if (error) return <main style={page}><h1>{error}</h1><a href="/contests" style={link}>Back to contests</a></main>;
  if (!contest) return <CentralSpinner text="Loading contest room..." />;

  return (
    <main style={page}>
      <Toaster position="top-center" toastOptions={{ style: { background: 'var(--bg-panel-solid)', color: 'var(--text-main)', border: '1px solid var(--border-color)' } }} />

      <AnimatePresence>
        {syncing && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.85)', backdropFilter: 'blur(8px)', zIndex: 9999, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
          >
            <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }} style={{ width: 64, height: 64, border: '5px solid var(--accent-glow)', borderTopColor: 'var(--accent-primary)', borderRadius: '50%' }} />
            <motion.h2 initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} style={{ color: 'var(--accent-primary)', marginTop: 24, fontSize: 24 }}>{loadingText}</motion.h2>
          </motion.div>
        )}
      </AnimatePresence>

      {selectedMember && (
        <div style={overlay}>
          <div style={{...overlayModal, width: '90%', maxWidth: 900, maxHeight: '85vh', display: 'flex', flexDirection: 'column'}}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20}}>
              <h2 style={{margin: 0, color: 'var(--text-main)'}}>{selectedMember.name}'s Submissions</h2>
              <button onClick={() => setSelectedMember(null)} style={{background: 'transparent', border: 'none', color: 'var(--tone-danger, #f87171)', cursor: 'pointer', fontSize: 24, fontWeight: 'bold'}}>✖</button>
            </div>
            <div style={{overflowY: 'auto', flex: 1}}>
               {memberSubmissions.length === 0 ? <p style={{color: 'var(--text-muted)'}}>No visible submissions found.</p> : (
                 <table style={table}>
                   <thead><tr><th style={th}>Time</th><th style={th}>Problem</th><th style={th}>Verdict</th><th style={th}>Language</th><th style={th}>Action</th></tr></thead>
                   <tbody>
                     {memberSubmissions.map(sub => (
                        <tr key={sub.id} style={clickRow} onClick={() => setSelectedSubmission(sub)}>
                          <td style={td}>{new Date(sub.createdAt).toLocaleString()}</td>
                          <td style={td}>{problemById[sub.problemId]?.label || ''} {canSeeProblemMeta ? problemById[sub.problemId]?.titleSnapshot : ''}</td>
                          <td style={{...td, color: sub.verdict.includes('ACCEPT') ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #f87171)'}}>{sub.verdict}</td>
                          <td style={td}>{sub.language}</td>
                          <td style={td}><button style={ghostButton}>View</button></td>
                        </tr>
                     ))}
                   </tbody>
                 </table>
               )}
            </div>
          </div>
        </div>
      )}

      <section style={{ maxWidth: 1240, margin: '0 auto' }}>
        <nav style={nav}>
          <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
            <a href="/" style={link}>DivineCode</a>
            {isOwner && !isFinal && (
              <div style={{ background: 'var(--bg-panel-solid)', borderRadius: 8, padding: 4, display: 'flex', border: '1px solid var(--border-color)' }}>
                <button onClick={() => setOwnerMode('ADMIN')} style={{ ...ghostButton, margin: 0, background: ownerMode === 'ADMIN' ? 'var(--accent-primary)' : 'transparent', color: ownerMode === 'ADMIN' ? 'var(--on-accent, #000)' : 'var(--text-muted)', border: 'none' }}>🛡️ Edit Mode</button>
                <button onClick={() => setOwnerMode('PARTICIPANT')} style={{ ...ghostButton, margin: 0, background: ownerMode === 'PARTICIPANT' ? 'var(--accent-primary)' : 'transparent', color: ownerMode === 'PARTICIPANT' ? 'var(--on-accent, #000)' : 'var(--text-muted)', border: 'none' }}>🎮 Play Mode</button>
              </div>
            )}
          </div>
          <div style={userPill}>{session.user?.name || session.user?.email}</div>
        </nav>

      {isFinal && viewerMember && (
          <div style={{ background: 'linear-gradient(135deg, rgba(99,102,241,0.2), rgba(34,211,238,0.2))', border: '1px solid var(--accent-primary)', padding: 24, borderRadius: 20, marginBottom: 32, textAlign: 'center', marginTop: 24 }}>
            <h2 style={{ margin: '0 0 8px', color: 'var(--text-main)' }}>🏆 Contest Allocation Finalized!</h2>
            <p style={{ color: 'var(--text-muted)', margin: '0 0 16px 0' }}>
              {contest.communityRated?'Community':'Official'} rating <strong style={{color:ratingDelta!=null && ratingDelta<0?'var(--tone-danger,#f87171)':'var(--text-main)'}}>{ratingText}</strong> |
              Coin change <strong style={{ color: 'var(--tone-gold, #fbbf24)' }}>🪙 {earnedCoins} Coins</strong>
            </p>
            <button 
              onClick={() => router.push(`/contests/${id}`)}
              style={{ background: 'transparent', color: 'var(--text-main)', border: '1px solid var(--border-color)', padding: '6px 16px', borderRadius: '20px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}
            >
              ← Return to Contest Room
            </button>
          </div>
        )}

        <div style={hero}>
          <div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
               <strong style={{color:'var(--accent-primary)',fontSize:14}}>{contest.isRated?(contest.communityRated?'Community rated':'Official rated'):'Unrated'}</strong>
               {displayStatus==='ENDED' && viewerMember && <a href={'/contests/'+id+'/final'} style={{color:'var(--accent-primary)'}}>{contest.resultsReady?'View result':'Check results'}</a>}
               {displayStatus === 'SCHEDULED' && <span style={badgeScheduled}>⏳ Scheduled</span>}
               {displayStatus === 'RUNNING' && <span style={badgeLive}>🔴 Ongoing Live</span>}
               {displayStatus === 'ENDED' && <span style={badgeEnded}>✅ Completed</span>}
               <p style={{...eyebrow, margin: 0}}>{isFinal ? 'Final standings' : isActuallyOwnerMode ? 'Owner control room' : 'Player contest room'}</p>
            </div>
            
            <h1 style={{ fontSize: 46, margin: 0 }}>{contest.title}</h1>
            
            {viewerMember?.teamInviteCode && (
              <div style={{ background: 'var(--bg-card)', border: '1px dashed var(--accent-primary)', padding: '8px 16px', borderRadius: 8, display: 'inline-block', marginTop: 12 }}>
                <span style={{ color: 'var(--text-muted)', fontSize: 12, marginRight: 8, textTransform: 'uppercase' }}>TEAM INVITE CODE:</span>
                <strong style={{ color: 'var(--accent-primary)', letterSpacing: 2, fontSize: 16 }}>{viewerMember.teamInviteCode}</strong>
              </div>
            )}

            <p style={{ color: 'var(--text-muted)', marginTop: 12 }}>{isActuallyOwnerMode ? 'You are viewing as Admin. You can edit, sync, and delete this mashup.' : 'Problem ratings and hidden tests are sealed during the live contest.'}</p>
            <p style={{ color: 'var(--accent-primary)' }}>{isFinal ? 'Read-only final board' : `Last sync: ${lastSync}`}</p>
          </div>
          <div style={timerCard}>
            <strong>{displayStatus === 'ENDED' || isFinal ? 'FINAL' : isScheduledLockScreen ? 'WAITING' : `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`}</strong>
            <span>{displayStatus === 'ENDED' || isFinal ? 'standings' : isScheduledLockScreen ? 'to start' : 'remaining'}</span>
          </div>
        </div>

        {typeof id==='string' && contest.isRated && !isFinal && viewerMember?.isOfficial &&
          viewerMember.role!=='OBSERVER' && (viewerMember.role!=='OWNER'||viewerMember.teamId) &&
          (displayStatus==='RUNNING'||displayStatus==='FROZEN') &&
          <LiveRating key={id+viewerMember.id} id={id} revision={revision}/>}

        {contestGlickoPreviewEnabled && !contest.communityRated &&
          !isFinal &&
          contest.isRated &&
          displayStatus === 'SCHEDULED' &&
          nowTick < startTimeMs &&
          viewerMember?.isOfficial &&
          !viewerMember?.teamId &&
          !(contest.members || []).some((member: any) => member.teamId) &&
          (contest.members || []).filter((member: any) => member.isOfficial && member.userId).length > 1 && (
            <PreContestGlickoPreview
              contestId={id as string}
              participantCount={(contest.members || []).filter((member: any) => member.isOfficial && member.userId).length}
            />
          )}

        {contestAnnouncementsEnabled && !isFinal && (
          <section aria-labelledby="contest-announcements-heading" style={{ ...panel, marginTop: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
              <h2 id="contest-announcements-heading" style={{ margin: 0, color: 'var(--text-main)' }}>Contest announcements</h2>
              <button type="button" onClick={loadAnnouncements} disabled={loadingAnnouncements} style={{ ...ghostButton, margin: 0 }}>
                {loadingAnnouncements ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
            {isActuallyOwnerMode && (
              <form onSubmit={publishAnnouncement} style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
                <label style={{ color: 'var(--text-muted)' }}>
                  Title
                  <input aria-label="Announcement title" required maxLength={120} value={announcementTitle} onChange={event => setAnnouncementTitle(event.target.value)} style={smallInput} />
                </label>
                <label style={{ color: 'var(--text-muted)' }}>
                  Message
                  <textarea aria-label="Announcement message" required maxLength={2000} value={announcementMessage} onChange={event => setAnnouncementMessage(event.target.value)} style={{ ...smallInput, minHeight: 90, resize: 'vertical' }} />
                </label>
                <button type="submit" disabled={postingAnnouncement} style={{ ...primaryButton, justifySelf: 'start', opacity: postingAnnouncement ? 0.7 : 1 }}>
                  {postingAnnouncement ? 'Publishing…' : 'Publish announcement'}
                </button>
              </form>
            )}
            {announcements.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>No announcements yet.</p>
            ) : announcements.map(announcement => (
              <article key={announcement.id} style={{ borderTop: '1px solid var(--border-color)', padding: '14px 0' }}>
                <h3 style={{ margin: '0 0 6px', color: 'var(--accent-primary)' }}>{announcement.title}</h3>
                <p style={{ margin: '0 0 8px', color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>{announcement.message}</p>
                <small style={{ color: 'var(--text-muted)' }}>
                  {announcement.author?.name || announcement.author?.username || 'Contest owner'} · {new Date(announcement.createdAt).toLocaleString()}
                </small>
              </article>
            ))}
            <div style={{ borderTop: '1px solid var(--border-color)', marginTop: 8, paddingTop: 18 }}>
              <h3 style={{ margin: '0 0 12px', color: 'var(--text-main)' }}>Clarifications</h3>
              {viewerMember && !isOwner && (
                <form onSubmit={askClarification} style={{ display: 'grid', gap: 10, marginBottom: 18 }}>
                  <label style={{ color: 'var(--text-muted)' }}>
                    Ask the contest owner
                    <textarea aria-label="Clarification question" required maxLength={2000} value={clarificationQuestion} onChange={event => setClarificationQuestion(event.target.value)} style={{ ...smallInput, minHeight: 75, resize: 'vertical' }} />
                  </label>
                  <button type="submit" style={{ ...ghostButton, justifySelf: 'start', margin: 0 }}>Submit question</button>
                </form>
              )}
              {clarifications.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>No clarifications yet.</p>
              ) : clarifications.map(clarification => (
                <article key={clarification.id} style={{ borderTop: '1px solid var(--border-color)', padding: '14px 0' }}>
                  <p style={{ margin: '0 0 6px', color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                    <strong>Question:</strong> {clarification.question}
                  </p>
                  <small style={{ color: 'var(--text-muted)' }}>
                    Asked by {clarification.askedBy?.name || clarification.askedBy?.username || 'Participant'} · {new Date(clarification.createdAt).toLocaleString()}
                  </small>
                  {clarification.answer ? (
                    <p style={{ margin: '10px 0 0', color: 'var(--accent-primary)', whiteSpace: 'pre-wrap' }}>
                      <strong>Answer:</strong> {clarification.answer}
                    </p>
                  ) : isActuallyOwnerMode ? (
                    <form onSubmit={event => answerClarification(event, clarification.id)} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
                      <textarea
                        aria-label={`Answer clarification: ${clarification.question}`}
                        required
                        maxLength={2000}
                        value={clarificationAnswers[clarification.id] || ''}
                        onChange={event => setClarificationAnswers(current => ({ ...current, [clarification.id]: event.target.value }))}
                        style={{ ...smallInput, minHeight: 75, resize: 'vertical' }}
                      />
                      <button type="submit" disabled={respondingClarificationId === clarification.id} style={{ ...primaryButton, justifySelf: 'start', width: 'auto', margin: 0 }}>
                        {respondingClarificationId === clarification.id ? 'Sending…' : 'Publish answer'}
                      </button>
                    </form>
                  ) : (
                    <p style={{ margin: '10px 0 0', color: 'var(--text-muted)' }}>Awaiting the contest owner’s response.</p>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}

        <div style={{ display: 'flex', gap: 12, marginTop: 20 }}>
          {contestScoreboardControlsEnabled && isOwner && displayStatus === 'RUNNING' && !isFinal && (
            <button
              type="button"
              onClick={() => void toggleScoreboardFreeze()}
              disabled={updatingScoreboardFreeze}
              aria-pressed={Boolean(contest.scoreboardFrozen)}
              style={{ padding: '12px 24px', background: contest.scoreboardFrozen ? '#22c55e' : '#475569', color: '#fff', borderRadius: 8, fontWeight: 'bold', border: 'none', cursor: updatingScoreboardFreeze ? 'wait' : 'pointer' }}
            >
              {updatingScoreboardFreeze ? 'Updating…' : contest.scoreboardFrozen ? 'Unfreeze scoreboard' : 'Freeze scoreboard'}
            </button>
          )}
          {isOwner && displayStatus !== 'ENDED' && !isFinal && (
            <button 
              onClick={async () => {
                if (confirm('Are you sure? This will distribute Ratings & Coins and close the contest.')) {
                  await fetchApi(`/api/v2/contests/${contest.id}/finalize`, { method: 'POST' });
                  window.location.reload();
                }
              }} 
              style={{ padding: '12px 24px', background: '#fbbf24', color: '#000', borderRadius: 8, fontWeight: 'bold', border: 'none', cursor: 'pointer' }}
            >
              Finalize & Distribute Ratings
            </button>
          )}
        </div>

        {displayStatus === 'ENDED' && !isActuallyOwnerMode && (
          <div style={{ marginBottom: 18, textAlign: 'right' }}>
            {contestRanklistEnabled && (
              <button
                type="button"
                onClick={() => router.push(`/contests/${encodeURIComponent(String(id))}/ranklist`)}
                style={{
                  background: 'var(--bg-panel-solid)',
                  color: 'var(--accent-primary)',
                  border: '1px solid var(--accent-primary)',
                  padding: '12px 24px',
                  borderRadius: '8px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  marginRight: 10
                }}
              >
                🏅 Public Ranklist
              </button>
            )}
            
            <button 
              onClick={() => router.push(`/contests/${id}/final`)}
              style={{ 
                background: 'var(--bg-panel-solid)', 
                color: 'var(--accent-primary)', 
                border: '1px solid var(--accent-primary)', 
                padding: '12px 24px', 
                borderRadius: '8px', 
                fontWeight: 'bold', 
                cursor: 'pointer' 
              }}
            >
              📊 View Final Report
            </button>
            <button 
              onClick={handleStartVirtualContest} 
              disabled={startingVirtual}
              style={{ 
                background: 'linear-gradient(135deg, #a855f7, #6366f1)', 
                color: '#fff', 
                border: 'none', 
                padding: '12px 24px', 
                borderRadius: '8px', 
                fontWeight: 'bold', 
                cursor: 'pointer',
                boxShadow: '0 4px 15px rgba(99, 102, 241, 0.4)',
                opacity: startingVirtual ? 0.7 : 1
              }}
            >
              {startingVirtual ? 'Provisioning Arena...' : '▶ Start Virtual Contest'}
            </button>
          </div>
        )}

        {isFinal && viewerMember && (
          <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} style={{ ...panel, marginBottom: 18, background: 'linear-gradient(145deg, var(--bg-panel-solid), var(--bg-panel))', border: '1px solid #6366f1' }}>
            <h2 style={{ color: 'var(--tone-violet, #a5b4fc)', margin: '0 0 15px 0' }}>🏆 Post-Contest Performance Report</h2>
            
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 15, marginBottom: 20 }}>
              <div style={{ background: 'var(--bg-panel-solid)', padding: 15, borderRadius: 12, border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 5 }}>Final Rank</div>
                <div style={{ color: 'var(--tone-gold, #fbbf24)', fontSize: 32, fontWeight: 'bold' }}>#{myRank}</div>
              </div>
              <div style={{ background: 'var(--bg-panel-solid)', padding: 15, borderRadius: 12, border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 5 }}>Percentile</div>
                <div style={{ color: percentile >= 80 ? 'var(--tone-positive, #4ade80)' : 'var(--tone-gold, #fbbf24)', fontSize: 32, fontWeight: 'bold' }}>Top {100 - percentile}%</div>
              </div>
              <div style={{ background: 'var(--bg-panel-solid)', padding: 15, borderRadius: 12, border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 5 }}>Rating Update</div>
                <div style={{ color: ratingDelta > 0 ? 'var(--tone-positive, #4ade80)' : ratingDelta < 0 ? 'var(--tone-danger, #f87171)' : 'var(--text-main)', fontSize: 32, fontWeight: 'bold' }}>
                  {ratingText}
                </div>
              </div>
              {glickoRatingDelta !== null && (
                <div style={{ background: 'var(--bg-panel-solid)', padding: 15, borderRadius: 12, border: '1px solid var(--border-color)', textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 5 }}>Contest Glicko-2</div>
                  <div style={{ color: glickoRatingDelta > 0 ? 'var(--tone-positive, #4ade80)' : glickoRatingDelta < 0 ? 'var(--tone-danger, #f87171)' : 'var(--text-main)', fontSize: 32, fontWeight: 'bold' }}>
                    {Math.round(glickoRatingAfter)} <span style={{ fontSize: 16 }}>{glickoRatingDelta > 0 ? `(+${glickoRatingDelta.toFixed(1)})` : `(${glickoRatingDelta.toFixed(1)})`}</span>
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                    {Math.round(glickoRatingBefore)} → {Math.round(glickoRatingAfter)}
                    {typeof viewerMember?.contestGlickoDeviationAfter === 'number' && ` · RD ${Math.round(viewerMember.contestGlickoDeviationAfter)}`}
                  </div>
                </div>
              )}
              <div style={{ background: 'var(--bg-panel-solid)', padding: 15, borderRadius: 12, border: '1px solid var(--border-color)', textAlign: 'center' }}>
                <div style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 5 }}>Coins Earned</div>
                <div style={{ color: 'var(--tone-gold, #fcd34d)', fontSize: 32, fontWeight: 'bold' }}>{earnedCoins}</div>
              </div>
            </div>

            <h3 style={{ color: 'var(--text-main)', margin: '0 0 10px 0' }}>Problem Matrix</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 10 }}>
              {performanceMatrix.map(pm => (
                <div key={pm.label} style={{ background: pm.status === 'Correct' ? 'rgba(74, 222, 128, 0.15)' : pm.status === 'Wrong' ? 'rgba(248, 113, 113, 0.15)' : 'var(--bg-card)', border: `1px solid ${pm.status === 'Correct' ? '#4ade80' : pm.status === 'Wrong' ? '#f87171' : 'var(--border-color)'}`, padding: 12, borderRadius: 8, textAlign: 'center' }}>
                  <strong style={{ display: 'block', color: 'var(--text-main)', fontSize: 18 }}>{pm.label}</strong>
                  <span style={{ fontSize: 12, color: pm.status === 'Correct' ? 'var(--tone-positive, #4ade80)' : pm.status === 'Wrong' ? 'var(--tone-danger, #f87171)' : 'var(--text-muted)' }}>{pm.status}</span>
                </div>
              ))}
            </div>

            <div style={{ background: 'var(--accent-glow)', border: '1px solid var(--accent-primary)', padding: 15, borderRadius: 12, marginTop: 20 }}>
              <h3 style={{ margin: '0 0 10px 0', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', gap: 8 }}>🤖 AI Mentor Analysis</h3>
              <p style={{ color: 'var(--text-main)', margin: 0, lineHeight: 1.6 }}>
                {myAccuracy >= 80 
                  ? "Excellent problem-solving accuracy! To reach the next rating tier, focus on speed and minimizing testcase penalties on the hardest problems." 
                  : "Your accuracy can be improved. You spent significant time on edge cases. Review the hidden test cases generated by the AI and practice the recommended problems below."}
              </p>
            </div>
          </motion.section>
        )}

        {contest && (
            <PostContestAiRecommendations contestId={id as string} contestStatus={displayStatus} />
        )}

        {!isActuallyOwnerMode && !viewerMember && displayStatus !== 'ENDED' && (
          <section style={{ ...panel, marginBottom: 18, border: '1px solid var(--accent-primary)', background: 'linear-gradient(180deg, var(--bg-panel-solid), var(--accent-glow))', textAlign: 'center' }}>
            <h2 style={{color: 'var(--accent-primary)', margin: '0 0 10px 0', fontSize: 28}}>Register for {contest.title}</h2>
            <p style={{color: 'var(--text-muted)', marginBottom: 25}}>Configure your play style to enter the lobby.</p>
            
            {availableTeams.length > 0 && (
              <div style={{ textAlign: 'left', maxWidth: 720, margin: '0 auto 20px', padding: 14, background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 12 }}>
                <strong style={{ color: 'var(--text-main)', display: 'block', marginBottom: 10 }}>Groups already formed</strong>
                <div style={{ display: 'grid', gap: 8 }}>
                  {availableTeams.map((team: any) => (
                    <button key={team.id} onClick={() => { setRegMode('TEAM_REQUEST'); setRegTeamId(team.id); setRegTeamName(team.name); }} style={{ ...inactiveTabBox, textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{team.name}</span>
                      <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>{team.membersCount || 0} joined{team.pendingCount ? `, ${team.pendingCount} pending` : ''}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 15, marginBottom: 20, flexWrap: 'wrap' }}>
              <button onClick={() => setRegMode('SOLO')} style={regMode === 'SOLO' ? activeTabBox : inactiveTabBox}>👤 Register as Solo</button>
              <button onClick={() => setRegMode('TEAM_NEW')} style={regMode === 'TEAM_NEW' ? activeTabBox : inactiveTabBox}>👥 Create a Team</button>
              <button onClick={() => setRegMode('TEAM_REQUEST')} style={regMode === 'TEAM_REQUEST' ? activeTabBox : inactiveTabBox}>Request Approval</button>
              <button onClick={() => setRegMode('TEAM_INVITE')} style={regMode === 'TEAM_INVITE' ? activeTabBox : inactiveTabBox}>Join via Invite Code</button>
            </div>

            <div style={{ maxWidth: 400, margin: '0 auto', textAlign: 'left' }}>
              <label style={tcLabel}>Codeforces Handle (Required for sync)</label>
              <input placeholder="tourist" style={smallInput} value={regHandle} onChange={e => setRegHandle(e.target.value)} />

              {regMode === 'TEAM_NEW' && (
                <>
                  <label style={tcLabel}>New Team Name</label>
                  <input placeholder="Runtime Terrors" style={smallInput} value={regTeamName} onChange={e => setRegTeamName(e.target.value)} />
                </>
              )}

              {regMode === 'TEAM_REQUEST' && (
                <>
                  <label style={tcLabel}>Group to Join</label>
                  {availableTeams.length > 0 ? (
                    <select style={smallInput} value={regTeamId} onChange={e => {
                      const team = availableTeams.find((t: any) => t.id === e.target.value);
                      setRegTeamId(e.target.value);
                      setRegTeamName(team?.name || '');
                    }}>
                      <option value="">Choose a group</option>
                      {availableTeams.map((team: any) => <option key={team.id} value={team.id}>{team.name}</option>)}
                    </select>
                  ) : (
                    <input placeholder="Team name" style={smallInput} value={regTeamName} onChange={e => setRegTeamName(e.target.value)} />
                  )}
                </>
              )}

              {regMode === 'TEAM_INVITE' && (
                <>
                  <label style={tcLabel}>6-Digit Invite Code</label>
                  <input placeholder="ABC-123" style={smallInput} value={regInviteCode} onChange={e => setRegInviteCode(e.target.value)} />
                </>
              )}

              <p style={{color:'var(--text-muted)',lineHeight:1.5}}>
                {contest.isRated ? 'Rated contest. Official entries count toward Elo.' : 'Unrated contest. Your Elo will stay the same.'}
                {regMode==='TEAM_REQUEST' && ' Your entry becomes official when the team approves it.'}
              </p>

              <button onClick={registerForContest} disabled={isRegistering} style={{...primaryButton, marginTop: 15}}>{isRegistering ? 'Registering...' : regMode === 'TEAM_REQUEST' ? 'Send Join Request' : 'Complete Registration'}</button>
            </div>
          </section>
        )}

        {viewerMember && !isActuallyOwnerMode && (
          <section style={{ ...panel, marginBottom: 18 }}>
            <h2 style={{ marginTop: 0 }}>Groups</h2>
            {availableTeams.length === 0 ? <p style={{ color: 'var(--text-muted)' }}>No groups have been created yet.</p> : (
              <div style={{ display: 'grid', gap: 10 }}>
                {availableTeams.map((team: any) => {
                  const teamMembers = (contest.members || []).filter((m: any) => m.teamId === team.id);
                  const pendingMembers = teamMembers.filter((m: any) => !m.isOfficial);
                  return (
                    <div key={team.id} style={{ padding: 14, borderRadius: 12, background: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                        <strong style={{ color: 'var(--text-main)' }}>{team.name}</strong>
                        <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{team.membersCount || 0} joined{team.pendingCount ? `, ${team.pendingCount} pending` : ''}</span>
                      </div>
                      {team.inviteCode && viewerMember?.teamId === team.id && (
                        <div style={{ marginTop: 8, color: 'var(--accent-primary)', fontWeight: 'bold', letterSpacing: 2 }}>Invite: {team.inviteCode}</div>
                      )}
                      {pendingMembers.length > 0 && (
                        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                          {pendingMembers.map((m: any) => (
                            <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, color: 'var(--text-main)' }}>
                              <span>{m.name || m.displayName} <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>({m.codeforcesHandle || 'missing handle'})</span></span>
                              {canApproveMember(m) && <button onClick={() => approveMember(m.id)} style={{ ...primaryButton, width: 'auto', margin: 0, padding: '7px 12px', fontSize: 12 }}>Approve</button>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {isPendingViewer && !isActuallyOwnerMode ? (
          <section style={{...panel, textAlign: 'center', padding: '50px 20px', border: '1px solid rgba(251, 191, 36, 0.4)', background: 'linear-gradient(180deg, var(--bg-panel-solid), rgba(251,191,36,0.05))'}}>
            <h2 style={{ color: 'var(--tone-gold, #fbbf24)', marginTop: 0 }}>Approval pending</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 17 }}>Your request to join {viewerMember.teamName || 'this group'} is waiting for the group owner or contest owner.</p>
            <button onClick={unregisterFromContest} style={{...dangerButton, width: 'auto', marginTop: 20}}>Cancel request</button>
          </section>
        ) : isScheduledLockScreen && !isActuallyOwnerMode ? (
          <section style={{...panel, textAlign: 'center', padding: '60px 20px', border: '1px solid rgba(251, 191, 36, 0.4)', background: 'linear-gradient(180deg, var(--bg-panel-solid), rgba(251,191,36,0.05))'}}>
             <h2 style={{ fontSize: 32, marginBottom: 10, color: 'var(--tone-gold, #fbbf24)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>Contest has not started yet</h2>
             <p style={{color: 'var(--text-muted)', fontSize: 18}}>Problems will be revealed when the countdown reaches zero.</p>
             <div style={{fontSize: 48, fontWeight: 'bold', color: 'var(--accent-primary)', marginTop: 20, fontFamily: 'monospace'}}>{formatCountdown(startTimeMs - nowTick)}</div>
             
             {canUnregister && (
               <div style={{ marginTop: 30 }}>
                 <button onClick={unregisterFromContest} style={{...dangerButton, width: 'auto'}}>Unregister from Contest</button>
               </div>
             )}
          </section>
        ) : (
          <>
            {canUnregister && (
              <section style={{ ...panel, marginBottom: 18, padding: 16 }}>
                <p style={{ color: 'var(--text-muted)', display: 'inline-block', marginRight: 15 }}>Not ready? You can unregister before half-time.</p>
                <button onClick={unregisterFromContest} style={{...dangerButton, width: 'auto', marginBottom: 0}}>Unregister from Contest</button>
              </section>
            )}

            <div style={grid}>
              {isActuallyOwnerMode && !isFinal && <section style={panel}>
                <h2>Owner controls</h2>
                <a href={`/contests/${contest.id}/edit`} style={primaryButton}>Open editing page</a>
                <button onClick={() => syncCodeforces(false)} style={primaryButton}>Sync Codeforces now</button>
                <button onClick={() => extendTime(15)} style={ghostButton}>+15 min</button>
                <button onClick={() => extendTime(30)} style={ghostButton}>+30 min</button>
                <button onClick={finalizeContest} style={{...primaryButton, background: 'linear-gradient(135deg, #f59e0b, #fbbf24)', color: '#000'}}>End Contest & Calculate Ratings</button>
                <button onClick={deleteContest} style={dangerButton}>Delete mashup</button>
                
                <h3>Add live problem</h3>
                <select value={newProblemPlatform} onChange={(e) => setNewProblemPlatform(e.target.value)} style={smallInput}><option>Codeforces</option><option>LeetCode</option><option>AtCoder</option><option>CodeChef</option></select>
                <input value={newProblemCode} onChange={(e) => setNewProblemCode(e.target.value)} placeholder="1805A" style={smallInput} />
                <button onClick={addProblem} style={primaryButton}>Add Problem</button>
                
                <button onClick={generateAIRecommendations} disabled={isRecommending} style={{ ...ghostButton, color: 'var(--tone-gold, #fbbf24)', borderColor: 'rgba(251, 191, 36, 0.4)' }}>
                  {isRecommending ? '✨ Curating...' : '✨ Suggest Missing Problems'}
                </button>

                <h2>Players</h2>
                {(contest.participants || contest.members || []).map((m: any) => (
                  <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)', padding: '8px 12px', borderRadius: 8, marginBottom: 8, border: '1px solid var(--border-color)' }}>
                    <p style={{ color: 'var(--text-main)', margin: 0, lineHeight: '1.4' }}>
                      <strong style={{ color: m.isOfficial ? 'var(--text-main)' : 'var(--text-muted)' }}>{m.user?.name || m.name || m.displayName || 'Unknown Player'}</strong>
                      {!m.isOfficial && <span style={{ color: 'var(--tone-danger, #f87171)', fontSize: 12, marginLeft: 8 }}>[PENDING APPROVAL]</span>}<br/>
                      <span style={{ color: 'var(--accent-primary)', fontSize: 13 }}>{m.teamName || m.team || 'Individuals'} - CF: {m.externalHandle?.handle || m.codeforcesHandle || m.handle || 'missing'}</span>
                    </p>
                   {canApproveMember(m) && (
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <span style={{ color: 'var(--tone-danger, #f87171)', fontSize: 11, fontWeight: 'bold' }}>Pending</span>
                        <button 
                      disabled={syncing} 
                      onClick={() => approveMember(m.id)} 
                      style={{ 
                        ...primaryButton, 
                        width: 'auto', 
                        margin: 0, 
                        padding: '6px 12px', 
                        fontSize: 12, 
                        opacity: syncing ? 0.5 : 1 
                      }}
                    >
                      {syncing ? 'Processing...' : 'Approve'}
                    </button>
                      </div>
                    )}
                  </div>
                ))}
                
                <h3 style={{ marginTop: 20 }}>Group Invite Codes</h3>
                {availableTeams.map((team: any) => (
                   <div key={team.id} style={{ padding: '8px 12px', background: 'var(--accent-glow)', border: '1px solid var(--accent-primary)', borderRadius: 8, marginBottom: 8, display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-main)' }}>{team.name}</span>
                      <strong style={{ color: 'var(--accent-primary)', letterSpacing: 2 }}>{team.inviteCode}</strong>
                   </div>
                ))}
              </section>}

              <section style={isActuallyOwnerMode && !isFinal ? panelWide : { ...panelWide, gridColumn: '1 / -1' }}>
                <h2>Problems</h2>
                
                <div style={{ marginBottom: '20px', padding: '15px', background: 'var(--bg-panel-solid)', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <h3 style={{ margin: '0 0 10px 0', color: 'var(--text-muted)' }}>Contest Breakdown</h3>
                  <div style={{ display: 'flex', gap: '20px' }}>
                    <span style={{ color: 'var(--text-main)' }}>Coding Problems: <strong style={{ color: 'var(--accent-primary)'}}>{codingCount}</strong></span>
                    <span style={{ color: 'var(--text-main)' }}>Theory / MCQs: <strong style={{ color: 'var(--tone-gold, #fbbf24)'}}>{mcqCount}</strong></span>
                  </div>
                </div>

                {contest.problems.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>No problems queued yet.</p>
                ) : (
                  <div style={{ display: 'grid', gap: 12 }}>
                    {contest.problems.map((p: any, index: number) => {
                      const label = String.fromCharCode(65 + index);
                      const actualTitle = p.titleSnapshot || p.problem?.title || `Problem ${label}`;
                      const visibleTitle = canSeeProblemMeta ? actualTitle : `Problem ${label}`;
                      const safeProblemHref = `/contests/${contest.id}/problems/${p.id}`; 
                      const isSolvedByTeam = teamSolvedProblemIds.has(p.id);

                      return <div key={p.id} style={{ ...problemRow, borderColor: isSolvedByTeam ? 'rgba(74, 222, 128, 0.4)' : 'var(--border-color)' }}>
                        <strong style={{ color: 'var(--accent-primary)', fontSize: 22 }}>{label}</strong>
                        <div>
                          <a href={safeProblemHref} style={{ color: 'var(--text-main)', fontWeight: 900, textDecoration: 'none' }}>{visibleTitle}</a>
                          <p style={{ margin: '6px 0 0', color: 'var(--text-muted)' }}>
                            {canSeeProblemMeta ? `${p.platform} - Rating ${p.problem?.rating || p.rating || p.difficulty || 'Practice'} · ${p.points || 1000} pts` : `${p.platform} - rating hidden during contest`}
                          </p>
                        </div>
                        
                        {isSolvedByTeam && (
                          <div style={{ display: 'flex', alignItems: 'center', color: 'var(--tone-positive, #4ade80)', fontWeight: 'bold' }}>
                            <svg style={{ width: 20, height: 20, marginRight: 4 }} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" /></svg>
                            Solved
                          </div>
                        )}

                        {!isFinal && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <a href={safeProblemHref} style={primaryLink}>{isSolvedByTeam ? 'Review problem' : 'Open problem'}</a>
                          {isActuallyOwnerMode && displayStatus !== 'ENDED' && (
                            <>
                              <button onClick={() => generateAITestcases(p.problemId || p.id)} disabled={generatingTcFor === (p.problemId || p.id)} style={{...ghostButton, color: 'var(--tone-violet, #a5b4fc)', borderColor: 'rgba(99, 102, 241, 0.4)'}}>
                                {generatingTcFor === (p.problemId || p.id) ? 'Generating...' : '🤖 Generate Hidden Test Cases'}
                              </button>
                              <button onClick={() => replaceProblem(p.id)} style={ghostButton}>Replace</button>
                              <button onClick={() => removeProblem(p.id)} style={dangerButton}>✖ Delete</button>
                            </>
                          )}
                        </div>}
                      </div>;
                    })}
                  </div>
                )}
              </section>
            </div>

            <section style={{ ...panel, marginTop: 18 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2 style={{ margin: 0 }}>Leaderboard</h2>
                <div style={{ display: 'flex', background: 'var(--bg-panel-solid)', borderRadius: 8, padding: 4, border: '1px solid var(--border-color)' }}>
                  <button onClick={() => setStandingsMode('team')} style={{ ...ghostButton, margin: 0, border: 'none', background: standingsMode === 'team' ? 'var(--accent-glow)' : 'transparent', color: standingsMode === 'team' ? 'var(--accent-primary)' : 'var(--text-muted)' }}>Teams</button>
                  <button onClick={() => setStandingsMode('individual')} style={{ ...ghostButton, margin: 0, border: 'none', background: standingsMode === 'individual' ? 'var(--accent-glow)' : 'transparent', color: standingsMode === 'individual' ? 'var(--accent-primary)' : 'var(--text-muted)' }}>Individuals</button>
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={table}>
                  <thead>
                    <tr>
                      <th style={th}>Rank</th><th style={th}>{standingsMode === 'team' ? 'Group' : 'Player'}</th><th style={th}>Solved</th><th style={th}>Penalty</th><th style={th}>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standingsMode === 'team' && teamStandings.length === 0 && <tr><td colSpan={5} style={{ ...td, textAlign: 'center', color: 'var(--text-muted)' }}>No teams on the board yet.</td></tr>}
                    {standingsMode === 'individual' && individualStandings.length === 0 && <tr><td colSpan={5} style={{ ...td, textAlign: 'center', color: 'var(--text-muted)' }}>No individuals on the board yet.</td></tr>}

                    {standingsMode === 'team' 
                      ? teamStandings.map((team: any) => (
                          <Fragment key={team.key}>
                            <tr onClick={() => setOpenTeam(openTeam === team.key ? null : team.key)} style={clickRow}>
                              <td style={td}>#{team.rank}</td><td style={td}>{team.team}</td><td style={td}>{team.solved}</td><td style={td}>{team.penalty}</td><td style={{...td, color: 'var(--tone-gold, #fbbf24)', fontWeight: 'bold'}}>{team.score}</td>
                            </tr>
                            {openTeam === team.key && team.players.map((player: any, pi: number) => (
                              <tr key={player.memberId} onClick={() => canInspectMember(player.memberId) && setSelectedMember(player)} style={canInspectMember(player.memberId) ? subRow : mutedRow}>
                                <td style={td}>#{pi + 1}</td><td style={td}>{player.name}</td><td style={td}>{player.solved}</td><td style={td}>{player.penalty}</td><td style={td}>{player.score}</td>
                              </tr>
                            ))}
                          </Fragment>
                        ))
                      : individualStandings.map((player: any) => (
                          <tr key={player.memberId} onClick={() => canInspectMember(player.memberId) && setSelectedMember(player)} style={canInspectMember(player.memberId) ? clickRow : mutedRow}>
                            <td style={td}>#{player.rank}</td><td style={td}>{player.name} <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>({player.team})</span></td><td style={td}>{player.solved || 0}</td><td style={td}>{player.penalty || 0}</td><td style={{...td, color: 'var(--tone-gold, #fbbf24)', fontWeight: 'bold'}}>{player.score || 0}</td>
                          </tr>
                        ))
                    }
                  </tbody>
                </table>
              </div>
            </section>
            
            <section style={{ ...panel, marginTop: 18 }}>
              <h2>
                {isFinal || timeLeft === 0 ? 'All submissions' : isActuallyOwnerMode ? 'All submissions' : contest.visibility?.submissionScope === 'team' ? 'Team submissions' : 'Your submissions'}
              </h2>
              {visibleSubmissions.length === 0 && <p style={{ color: 'var(--text-muted)' }}>No visible submissions yet.</p>}
              
              {visibleSubmissions.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table style={table}>
                    <thead>
                      <tr>
                        <th style={th}>Time</th>
                        <th style={th}>User</th>
                        <th style={th}>Problem</th>
                        <th style={th}>Verdict</th>
                        <th style={th}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleSubmissions.map((sub: any, index: number) => (
                        <tr key={sub.id || index} style={{ borderBottom: '1px solid var(--border-color)' }}>
                          <td style={td}>{new Date(sub.createdAt).toLocaleTimeString()}</td>
                          <td style={td}>{sub.userId}</td>
                          <td style={td}>{problemById[sub.problemId]?.label || sub.problemId}</td>
                          <td style={td}>
                            <strong style={{ color: String(sub.verdict).includes('ACCEPT') ? 'var(--tone-positive, #4ade80)' : 'var(--tone-danger, #f87171)' }}>
                              {sub.verdict}
                            </strong>
                          </td>
                          <td style={td}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                              <button onClick={() => setSelectedSubmission(sub)} style={{...ghostButton, margin: 0, padding: '5px 10px', fontSize: 12}}>View Code</button>
                              {sub.externalSubmissionUrl && (
                                <a href={sub.externalSubmissionUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-primary)', textDecoration: 'underline', fontSize: '12px' }}>
                                  View original
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {selectedSubmission && <section style={{ ...panel, marginTop: 18 }}>
              <h2>Submission detail</h2>
              <button onClick={() => setSelectedSubmission(null)} style={ghostButton}>Close Panel</button>
              <div style={detailCard}>
                <p><b>User:</b> {selectedSubmission.userId}</p>
                <p><b>Problem:</b> {canSeeProblemMeta ? problemById[selectedSubmission.problemId]?.titleSnapshot || selectedSubmission.problemId : problemById[selectedSubmission.problemId]?.label || selectedSubmission.problemId}</p>
                <p><b>Verdict:</b> {selectedSubmission.verdict}</p>
                <p><b>Language:</b> {selectedSubmission.language || 'Unknown'}</p>
                
                {selectedSubmission.code && (
                  <div style={{marginTop: 12}}>
                    <strong style={{color: 'var(--text-main)'}}>Source Code:</strong>
                    <div style={{ marginTop: 8, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                      <SyntaxHighlighter language={selectedSubmission.language?.toLowerCase().includes('python') ? 'python' : selectedSubmission.language?.toLowerCase().includes('java') ? 'java' : 'cpp'} style={vscDarkPlus} customStyle={{ margin: 0, padding: 16, maxHeight: 400, background: 'var(--bg-panel-solid)' }} showLineNumbers={true}>{selectedSubmission.code}</SyntaxHighlighter>
                    </div>
                  </div>
                )}
                
                {selectedSubmission.manualPoints !== null && selectedSubmission.manualPoints !== undefined && <p style={{ color: 'var(--tone-gold, #fbbf24)', marginTop: 10 }}><b>Manual Override Points:</b> {selectedSubmission.manualPoints}</p>}
                
                {isActuallyOwnerMode && selectedSubmission.externalSubmissionId && <a href={`https://codeforces.com/contest/${problemById[selectedSubmission.problemId]?.contestCode}/submission/${selectedSubmission.externalSubmissionId}`} target="_blank" rel="noreferrer" style={{...primaryLink, marginTop: 10}}>Open Codeforces submission</a>}
                
                {isFinal && !isActuallyOwnerMode && selectedSubmission.userId !== (session?.user?.name || session?.user?.email) && (
                  <div style={{ marginTop: 16, borderTop: '1px solid var(--border-color)', paddingTop: 16 }}>
                    <h4 style={{ margin: '0 0 8px 0', color: 'var(--tone-danger, #f87171)' }}>Report Discrepancy</h4>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{...smallInput, marginBottom: 0}} placeholder="Suspected AI, Hardcoded, etc." value={reportReason} onChange={e => setReportReason(e.target.value)} />
                      <button style={{...ghostButton, borderColor: 'rgba(248,113,113,.4)', color: 'var(--tone-danger, #fecaca)', marginBottom: 0}} onClick={submitReport}>Report</button>
                    </div>
                  </div>
                )}

                {isActuallyOwnerMode && (
                  <div style={{ marginTop: 16, borderTop: '1px solid var(--border-color)', paddingTop: 16 }}>
                    <h4 style={{ margin: '0 0 8px 0', color: 'var(--tone-gold, #fbbf24)' }}>Owner Controls</h4>
                    {selectedSubmission.reports?.length > 0 && (
                      <div style={{ marginBottom: 12, padding: 12, background: 'rgba(248,113,113,.1)', borderRadius: 8, border: '1px solid rgba(248,113,113,.3)' }}>
                        <strong style={{ color: 'var(--tone-danger, #f87171)', display: 'block', marginBottom: 6 }}>Flagged by peers:</strong>
                        {selectedSubmission.reports.map((r: any) => <p key={r.id} style={{ margin: '4px 0', fontSize: 13, color: 'var(--tone-danger, #fecaca)' }}>- {r.reason}</p>)}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input style={{...smallInput, width: '120px', marginBottom: 0}} type="number" placeholder="New Points" value={overridePoints} onChange={e => setOverridePoints(e.target.value === '' ? '' : Number(e.target.value))} />
                      <button style={{...primaryButton, marginBottom: 0, width: 'auto'}} onClick={submitOverride}>Override Points</button>
                    </div>
                  </div>
                )}
              </div>
            </section>}
          </>
        )}
      </section>

      {!isFinal && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, zIndex: 999 }}>
          {isChatOpen ? (
            <motion.div initial={{ opacity: 0, scale: 0.9, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }} style={{ width: 320, height: 400, background: 'var(--bg-panel-solid)', border: '1px solid #6366f1', borderRadius: 16, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: 'var(--light-shadow, 0 10px 25px rgba(0,0,0,0.5))' }}>
              
              <div style={{ background: 'var(--bg-panel)', padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)' }}>
                <strong style={{ color: 'var(--tone-violet, #a5b4fc)' }}>{contest?.viewerMember?.teamId ? 'Team Chat' : 'Global Contest Chat'}</strong>
                <div style={{ display: 'flex', gap: 8 }}>
                  {contest?.viewerMember?.teamId && (
                    <button onClick={toggleVoice} style={{ background: voiceStatus === 'connected' ? 'rgba(74,222,128,0.2)' : 'var(--bg-card)', color: voiceStatus === 'connected' ? 'var(--tone-positive, #4ade80)' : 'var(--text-main)', border: `1px solid ${voiceStatus === 'connected' ? '#4ade80' : 'transparent'}`, borderRadius: 6, padding: '4px 8px', fontSize: 12, cursor: 'pointer' }}>
                      {voiceStatus === 'connected' ? '🟢 Voice On' : voiceStatus === 'connecting' ? '⏳ Connecting...' : '🎤 Join Voice'}
                    </button>
                  )}
                  <button onClick={() => setIsChatOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--tone-danger, #f87171)', cursor: 'pointer', fontSize: 18 }}>✖</button>
                </div>
              </div>

              <div style={{ flex: 1, padding: 12, overflowY: 'auto', color: 'var(--text-muted)', fontSize: 14 }}>
                {viewerMember?.teamId ? (
                  messages.length === 0 ? <p style={{ textAlign: 'center', marginTop: '40%' }}>No messages yet. Say hi!</p> : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {messages.map(msg => (
                        <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} key={msg.id} style={{ background: 'var(--bg-card)', padding: '8px 12px', borderRadius: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}><strong style={{ color: 'var(--accent-primary)' }}>{msg.sender?.username || 'Teammate'}</strong><span style={{ color: 'var(--text-muted)' }}>{new Date(msg.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
                          <div style={{ color: 'var(--text-main)', wordBreak: 'break-word' }}>{msg.content}</div>
                        </motion.div>
                      ))}
                      <div ref={messagesEndRef} />
                    </div>
                  )
                ) : (
                  lobbyMessages.length === 0 ? <p style={{ textAlign: 'center', marginTop: '40%' }}>No global messages yet.</p> : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {lobbyMessages.map((msg, i) => (
                        <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} key={i} style={{ background: 'var(--bg-card)', padding: '8px 12px', borderRadius: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4, fontSize: 12 }}><strong style={{ color: 'var(--tone-violet, #a5b4fc)' }}>{msg.sender}</strong></div>
                          <div style={{ color: 'var(--text-main)', wordBreak: 'break-word' }}>{msg.text}</div>
                        </motion.div>
                      ))}
                      <div ref={messagesEndRef} />
                    </div>
                  )
                )}
              </div>
              <div style={{ padding: 12, borderTop: '1px solid var(--border-color)', display: 'flex', gap: 8 }}>
                <input value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleSendMessage(); }} placeholder="Type a message..." style={{ ...smallInput, margin: 0, flex: 1 }} />
                <button onClick={handleSendMessage} style={{ ...primaryButton, width: 'auto', margin: 0 }}>Send</button>
              </div>
            </motion.div>
          ) : (
            <motion.button whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} onClick={() => setIsChatOpen(true)} style={{ background: '#6366f1', color: '#fff', border: 'none', borderRadius: '50%', width: 56, height: 56, cursor: 'pointer', boxShadow: '0 4px 12px rgba(99,102,241,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="24" height="24" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>
            </motion.button>
          )}
        </div>
      )}
    </main>
  );
}

const page: CSSProperties = { minHeight: '100vh', padding: 28, fontFamily: 'Inter, Arial, sans-serif', color: 'var(--text-main)', background: 'transparent' };
const nav: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 };
const userPill: CSSProperties = { padding: '10px 14px', borderRadius: 999, background: 'var(--bg-panel)', border: '1px solid var(--border-color)' };
const gate: CSSProperties = { maxWidth: 620, margin: '15vh auto', padding: 34, borderRadius: 28, border: '1px solid var(--border-color)', background: 'var(--bg-panel)' };
const link: CSSProperties = { color: 'var(--accent-primary)', textDecoration: 'none', fontWeight: 800 };
const primaryLink: CSSProperties = { display: 'inline-block', padding: '11px 15px', borderRadius: 999, border: 0, background: 'linear-gradient(135deg,#a5b4fc,#22d3ee)', color: '#020617', fontWeight: 900, cursor: 'pointer', textDecoration: 'none' };
const primaryButton: CSSProperties = { ...primaryLink, width: '100%', marginBottom: 10 };
const ghostButton: CSSProperties = { padding: '11px 15px', borderRadius: 999, border: '1px solid var(--button-ghost-border)', background: 'var(--button-ghost-bg)', color: 'var(--text-main)', fontWeight: 800, cursor: 'pointer', marginBottom: 10 };
const dangerButton: CSSProperties = { ...ghostButton, width: '100%', border: '1px solid rgba(248,113,113,.4)', color: 'var(--tone-danger, #fecaca)' };
const smallInput: CSSProperties = { width: '100%', padding: 11, marginBottom: 10, border: '1px solid var(--border-color)', borderRadius: 12, background: 'var(--bg-card)', color: 'var(--text-main)', outline: 'none' };
const eyebrow: CSSProperties = { color: 'var(--accent-primary)', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase' };
const hero: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 18, flexWrap: 'wrap', margin: '24px 0' };
const timerCard: CSSProperties = { minWidth: 170, padding: 22, borderRadius: 24, background: 'linear-gradient(135deg,#a5b4fc,#22d3ee)', color: '#020617', display: 'grid', gap: 4, textAlign: 'center' };
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 18 };
const panel: CSSProperties = { padding: 24, borderRadius: 26, border: '1px solid var(--border-color)', background: 'var(--bg-panel)' };
const panelWide: CSSProperties = { ...panel };
const problemRow: CSSProperties = { display: 'grid', gridTemplateColumns: '40px 1fr auto', gap: 14, alignItems: 'center', padding: 16, borderRadius: 18, background: 'var(--bg-card)', border: '1px solid var(--border-color)' };
const table: CSSProperties = { width: '100%', borderCollapse: 'collapse' };
const th: CSSProperties = { textAlign: 'left', padding: 12, color: 'var(--accent-primary)', borderBottom: '1px solid var(--border-color)' };
const td: CSSProperties = { padding: 12, borderBottom: '1px solid var(--border-color)' };
const clickRow: CSSProperties = { cursor: 'pointer' };
const subRow: CSSProperties = { cursor: 'pointer', background: 'var(--accent-glow)' };
const mutedRow: CSSProperties = { opacity: .58, cursor: 'not-allowed' };
const detailCard: CSSProperties = { marginTop: 10, padding: 16, borderRadius: 18, background: 'var(--bg-card)', border: '1px solid var(--border-color)', display: 'grid', gap: 6 };
const overlay: CSSProperties = { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(2,6,23,0.8)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 50 };
const overlayModal: CSSProperties = { padding: 30, backgroundColor: 'var(--bg-panel-solid)', border: '1px solid var(--accent-glow)', borderRadius: 20, textAlign: 'center', boxShadow: 'var(--light-shadow, 0 20px 40px rgba(0,0,0,0.5))' };

const badgeScheduled: CSSProperties = { background: 'rgba(251, 191, 36, 0.1)', color: 'var(--tone-gold, #fbbf24)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(251, 191, 36, 0.4)', fontSize: 12, fontWeight: 'bold' };
const badgeLive: CSSProperties = { background: 'rgba(248, 113, 113, 0.1)', color: 'var(--tone-danger, #f87171)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(248, 113, 113, 0.4)', fontSize: 12, fontWeight: 'bold' };
const badgeEnded: CSSProperties = { background: 'rgba(74, 222, 128, 0.1)', color: 'var(--tone-positive, #4ade80)', padding: '4px 10px', borderRadius: 8, border: '1px solid rgba(74, 222, 128, 0.4)', fontSize: 12, fontWeight: 'bold' };
const activeTabBox: CSSProperties = { padding: '12px 18px', background: 'var(--accent-primary)', color: 'var(--on-accent, #000)', borderRadius: 12, fontWeight: 'bold', border: 'none', cursor: 'pointer', flex: 1 };
const inactiveTabBox: CSSProperties = { padding: '12px 18px', background: 'var(--bg-card)', color: 'var(--text-muted)', borderRadius: 12, border: '1px solid var(--border-color)', cursor: 'pointer', flex: 1 };
const tcLabel: CSSProperties = { fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, display: 'block' };