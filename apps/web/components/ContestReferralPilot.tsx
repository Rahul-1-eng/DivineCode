import {useEffect,useState} from 'react';
import {fetchApi} from '../lib/api';

const consentVersion='contest-referral-v1';
const tokenPattern=/^[A-Za-z0-9_-]{32}$/;
const safeId=/^[A-Za-z0-9_-]{1,128}$/;
const origin='https://divine-code-web.vercel.app';
type OpenStatus={enabled:true;canGenerate:boolean;coinsPerInvitee:number;maxPerReferrer:number;deadline:string;ownPendingCoins:number;ownClaims:number};
type Status=OpenStatus|{enabled:false};
type State={key:string;status:Status};
function openStatus(value:unknown):value is OpenStatus{
 const x=value as OpenStatus;
 return !!x&&x.enabled===true&&typeof x.canGenerate==='boolean'&&Number.isInteger(x.coinsPerInvitee)&&x.coinsPerInvitee>=1&&x.coinsPerInvitee<=5&&
  Number.isInteger(x.maxPerReferrer)&&x.maxPerReferrer>=1&&x.maxPerReferrer<=3&&Number.isFinite(Date.parse(x.deadline))&&
  Number.isInteger(x.ownPendingCoins)&&x.ownPendingCoins>=0&&Number.isInteger(x.ownClaims)&&x.ownClaims>=0;
}
export function useContestReferralPilot(contest: any,viewerKey: string|undefined,nowTick:number) {
 const contestId=typeof contest?.id==='string'&&safeId.test(contest.id)?contest.id:'';
 const publicScheduled=contest?.publicShare===true&&contest?.status==='SCHEDULED'&&nowTick<Date.parse(contest.startTime);
 const eligible=publicScheduled&&!!viewerKey;
 const key=contestId+':'+(viewerKey||'');
 const [state,setState]=useState<State>({key:'',status:{enabled:false}});
 const [fragment,setFragment]=useState<{key:string;token:string}|null>(null);
 const [signedOutInvite,setSignedOutInvite]=useState(false);
 const [consent,setConsent]=useState(false);
 const [issued,setIssued]=useState<{key:string;url:string;deadline:number}|null>(null);
 const [notice,setNotice]=useState('');
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
   setFragment(null);setConsent(false);setSignedOutInvite(false);
   if(!contestId)return;
   const hash=window.location.hash;
   if(hash.startsWith('#ref=')){
     const token=hash.slice(5);
     // A signed-out user may need to sign in and reopen the original link.
     // Leave the valid fragment intact pre-start; never put it in a sign-in
     // callback, query string, persistent storage or authentication request.
     if(publicScheduled&&!viewerKey&&tokenPattern.test(token)){setSignedOutInvite(true);return;}
     if(publicScheduled&&viewerKey&&tokenPattern.test(token))setFragment({key,token});
     window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
   }
 },[key,publicScheduled]);
 useEffect(()=>{setConsent(false);setIssued(null);setNotice('');setBusy(false);},[key]);
 useEffect(()=>{
   if(!eligible||!contestId){setState({key,status:{enabled:false}});return;}
   let active=true;const controller=new AbortController();
   setState({key,status:{enabled:false}});
   fetchApi('/api/v2/contests/'+encodeURIComponent(contestId)+'/referral',{signal:controller.signal,cache:'no-store',requireVerifiedAuth:true})
    .then(x=>{if(active)setState({key,status:openStatus(x)?x:{enabled:false}});})
    .catch(()=>{if(active)setState({key,status:{enabled:false}});});
   return ()=>{active=false;controller.abort();};
 },[key,eligible]);
 const status=eligible&&state.key===key&&state.status.enabled&&nowTick<Date.parse(state.status.deadline)?state.status:null;
 const incoming=status&&fragment?.key===key?fragment.token:null;
 const url=status&&issued?.key===key&&nowTick<issued.deadline?issued.url:null;
 const registrationFields=()=>incoming&&consent&&status&&!status.canGenerate&&Date.now()<Date.parse(status.deadline)?{referralToken:incoming,referralConsent:consentVersion}:{};
 async function generate(){
  if(!status?.canGenerate||busy)return;
  setBusy(true);setNotice('');
  try{
   const x=await fetchApi('/api/v2/contests/'+encodeURIComponent(contestId)+'/referral/link',{method:'POST',requireVerifiedAuth:true});
   const prefix='/contests/'+encodeURIComponent(contestId)+'#ref=';
   if(typeof x?.path!=='string'||!x.path.startsWith(prefix)||!tokenPattern.test(x.path.slice(prefix.length))||!Number.isFinite(Date.parse(x.deadline))||Date.now()>=Date.parse(x.deadline))throw new Error('Unavailable');
   setIssued({key,url:origin+x.path,deadline:Date.parse(x.deadline)});
  }catch{setNotice('Referral link unavailable. Use the ordinary public share link instead.');}
  finally{setBusy(false);}
 }
 async function copy(){
   if(!url)return;
   try{await navigator.clipboard.writeText(url);setNotice('Referral link copied. Choose whom to invite yourself.');}
   catch{setNotice('Select and copy the link below.');}
 }
 return {status,incoming,url,registrationFields,consent,setConsent,generate,copy,busy,notice,signedOutInvite:publicScheduled&&!viewerKey&&signedOutInvite};
}
type Pilot=ReturnType<typeof useContestReferralPilot>;
export function ReferralSignInNotice(){
 const [invited,setInvited]=useState(false);
 useEffect(()=>{const hash=window.location.hash;setInvited(hash.startsWith('#ref=')&&tokenPattern.test(hash.slice(5)));},[]);
 return invited?<p style={note}>If you sign in, reopen your original invitation link to review any optional referral attribution. No attribution is automatic.</p>:null;
}
export function ContestReferralPanel({pilot}:{pilot:Pilot}) {
 if(pilot.signedOutInvite)return <p style={note}>If you sign in, reopen your original invitation link to review any optional referral attribution. No attribution is automatic.</p>;
 const s=pilot.status;if(!s?.canGenerate)return null;
 return <section aria-label="Optional contest referral pilot" style={panel}>
  <strong>Contest referral pilot</strong>
  <p style={note}>{s.coinsPerInvitee} potential coins per qualifying first registration (up to {s.maxPerReferrer}). Pending review, not added to your wallet. Both participants must make genuine internal attempts on two distinct coding problems at least one minute apart and pass administrator review. No reward for clicks. Referral qualification stops before the contest starts.</p>
  <p style={note}>Pending referral coins: {s.ownPendingCoins} · Claims: {s.ownClaims}</p>
  {!pilot.url&&<button type="button" disabled={pilot.busy} onClick={pilot.generate}>Generate optional referral link</button>}
  {pilot.url&&<><input aria-label="Private-to-share referral link" value={pilot.url} readOnly onFocus={e=>e.target.select()} style={{width:'100%',boxSizing:'border-box'}}/><button type="button" onClick={pilot.copy}>Copy referral link</button></>}
  {pilot.notice&&<p role="status">{pilot.notice}</p>}
 </section>;
}
export function ContestReferralConsent({pilot}:{pilot:Pilot}) {
 if(!pilot.status||!pilot.incoming||pilot.status.canGenerate)return null;
 return <section style={panel} aria-label="Referral attribution">
  <label><input type="checkbox" checked={pilot.consent} onChange={e=>pilot.setConsent(e.target.checked)}/> Optionally attribute this registration to the invitation I opened. A qualifying registration can earn its referrer pending coins, subject to review.</label>
  <p style={note}>Declining has no effect on registration. No wallet reward is guaranteed, no contact details are shared and no automatic messages are sent. Both must genuinely attempt two distinct internal coding problems during the contest, at least one minute apart. You can withdraw pending attribution without leaving the contest. The offer expires at contest start.</p>
 </section>;
}
const panel={marginTop:12,padding:12,border:'1px solid var(--border-color)',borderRadius:10,background:'var(--bg-panel-solid)',color:'var(--text-main)'};
const note={fontSize:12,color:'var(--text-muted)',lineHeight:1.5};

// Separate own attribution controls survive cutoff; ordinary public sharing
// remains unchanged, and no new rewards or referral links appear after start.
export function ReferralWithdrawal({contestId,viewerKey,membershipKey}:{contestId?:string;viewerKey?:string;membershipKey?:string}){
 const [state,setState]=useState<{key:string;claim:string|null}|null>(null);
 const [confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const key=(contestId||'')+':'+(viewerKey||'');
 useEffect(()=>{
   setState(null);setConfirm(false);setNotice('');
   if(!contestId||!safeId.test(contestId)||!viewerKey)return;
   let active=true;const controller=new AbortController();
   fetchApi('/api/v2/contests/'+encodeURIComponent(contestId)+'/referral/my-claim',{signal:controller.signal,cache:'no-store',requireVerifiedAuth:true})
     .then(x=>{if(active)setState({key,claim:['PENDING_REVIEW','VOID','SETTLED'].includes(x?.claim?.state)?x.claim.state:null});}).catch(()=>{});
   return ()=>{active=false;controller.abort();};
 },[key,membershipKey]);
 if(!state||state.key!==key||!state.claim)return null;
 async function withdraw(){
   if(!contestId||!confirm||busy||state?.key!==key||state.claim!=='PENDING_REVIEW')return;
   setBusy(true);setNotice('');
   try{
    const r=await fetchApi('/api/v2/contests/'+encodeURIComponent(contestId)+'/referral/withdraw',{method:'POST',body:JSON.stringify({confirm:'withdraw-pending-referral-v1'}),requireVerifiedAuth:true});
    if(r?.withdrawn!==true)throw Error('Not pending');
    setState({key,claim:'VOID'});setConfirm(false);
   }catch{setNotice('Withdrawal not confirmed. Refresh to check the current attribution status.');}
   finally{setBusy(false);}
 }
 return <section aria-label="My optional referral attribution" style={panel}>
   <strong>My optional referral attribution</strong>
   {state.claim==='PENDING_REVIEW'?<>
    <p style={note}>Pending review. You may withdraw this attribution without changing your contest registration.</p>
    <label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)} disabled={busy}/> Withdraw my pending referral attribution</label>{' '}
    <button type="button" onClick={withdraw} disabled={!confirm||busy}>Confirm withdrawal</button>
   </>:<p style={note}>{state.claim==='VOID'?'Attribution closed without credit.':'Reviewed referral reward credited to the referrer. No further attribution changes.'}</p>}
   {notice&&<p role="alert">{notice}</p>}
 </section>;
}
