import {useEffect,useState} from 'react';
import {fetchApi} from '../lib/api';
const base='/api/v2/contests/';
const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
export const PILOT_APPROVAL='approve-referral-pilot-5-3-100-v1';
const SETTLEMENT_APPROVAL='approve-reviewed-referral-credits-v1';
export function useReferralAdminCapability(viewerKey?:string){
 const [state,setState]=useState<{key:string;enabled:boolean;settlementEnabled:boolean}|null>(null);
 useEffect(()=>{
   setState(null);if(!viewerKey)return;
   let active=true;const controller=new AbortController();
   fetchApi(base+'referral/admin/capabilities',{signal:controller.signal,cache:'no-store',requireVerifiedAuth:true})
    .then(x=>{if(active)setState({key:viewerKey,enabled:x?.enabled===true,settlementEnabled:x?.settlementEnabled===true});}).catch(()=>{});
   return ()=>{active=false;controller.abort();};
 },[viewerKey]);
 return state&&state.key===viewerKey&&state.enabled?state:null;
}
type Candidate={claimId:string;eligible:boolean;reason:string;coins:number;inviteeAttempts:number;referrerAttempts:number};
type Receipt={paidCoins:number;paidClaims:number;voidClaims:number;approvedAt:string};
type Plan={settled:false;contestId:string;digest:string;candidates:Candidate[];potentialCoins:number;settlementEnabled:boolean}|{settled:true;receipt:Receipt};
function validPlan(x:any):x is Plan{
 return x?.settled===true?Number.isInteger(x?.receipt?.paidCoins)&&x.receipt.paidCoins>=0&&x.receipt.paidCoins<=100:
    x?.settled===false&&idPattern.test(x.contestId)&&typeof x.digest==='string'&&/^[a-f0-9]{64}$/.test(x.digest)&&Array.isArray(x.candidates)&&x.candidates.length<=20&&x.candidates.every((r:any)=>idPattern.test(r?.claimId)&&r.coins===5&&typeof r.eligible==='boolean'&&typeof r.reason==='string'&&Number.isInteger(r.inviteeAttempts)&&Number.isInteger(r.referrerAttempts));
}
const explanations:Record<string,string>={eligible:'Eligible for manual review',campaign_or_cutoff_changed:'Original campaign schedule or approval changed',identity_or_verification_changed:'Verification or identity changed',membership_changed:'Original membership changed',insufficient_unambiguous_attendance:'Insufficient unambiguous internal coding attempts'};
export default function ReferralAdminReview({viewerKey}:{viewerKey?:string}){
 const cap=useReferralAdminCapability(viewerKey);
 const [id,setId]=useState(''),[plan,setPlan]=useState<Plan|null>(null),[selected,setSelected]=useState<string[]>([]),[confirm,setConfirm]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{setPlan(null);setSelected([]);setConfirm(false);setNotice('');},[viewerKey,id]);
 if(!cap)return null;
 async function preview(){
   if(!idPattern.test(id)||busy)return;
   setBusy(true);setPlan(null);setSelected([]);setConfirm(false);setNotice('');
   try{const p=await fetchApi(base+encodeURIComponent(id)+'/referral/admin/review',{cache:'no-store',requireVerifiedAuth:true});if(!validPlan(p))throw Error('Invalid plan');setPlan(p);}
   catch{setNotice('Review unavailable. Confirm this is an ended pilot contest and refresh.');}
   finally{setBusy(false);}
 }
 async function settle(){
   if(!cap?.settlementEnabled||!plan||plan.settled!==false||!confirm||busy||plan.contestId!==id)return;
   setBusy(true);setNotice('');setConfirm(false);
   try{const p=await fetchApi(base+encodeURIComponent(id)+'/referral/admin/settle',{method:'POST',body:JSON.stringify({approval:SETTLEMENT_APPROVAL,digest:plan.digest,selectedClaimIds:selected}),requireVerifiedAuth:true});if(!validPlan(p)||!p.settled)throw Error('Unconfirmed');setPlan(p);setSelected([]);}
   catch{setPlan(null);setSelected([]);setNotice('Settlement not confirmed. Open read-only review again to check the receipt before retrying.');}
   finally{setBusy(false);}
 }
 const count=plan&&plan.settled===false?plan.candidates.length:0;
 return <section aria-label="Referral campaign administration" style={{padding:20,border:'1px solid var(--border-color,#334155)',background:'var(--bg-panel-solid,#101827)',borderRadius:14,margin:'0 0 24px'}}>
  <h2 style={{marginTop:0}}>Referral campaign review</h2>
  <p>Verified-admin approval controls. First registration before start, verified solo members, 5 coins per eligible invite, at most 3 per referrer and 100 total. No cash-out or automatic payment.</p>
  <label>Ended pilot contest ID <input value={id} onChange={e=>setId(e.target.value.trim())} disabled={busy}/></label>{' '}
  <button type="button" disabled={!idPattern.test(id)||busy} onClick={preview}>Load read-only review</button>
  {plan?.settled===true&&<p role="status">Approved receipt: {plan.receipt.paidCoins} coins, {plan.receipt.paidClaims} credited claims, {plan.receipt.voidClaims} voided claims.</p>}
  {plan&&plan.settled===false&&<>
   <p>Each verified member needs genuine internal coding attempts on two distinct problems, with different source code, at least one minute apart. A failed execution provider does not reduce eligibility when a valid attempt was recorded. Review ambiguous or suspicious evidence without approving it.</p>
   <ul style={{paddingLeft:16}}>{plan.candidates.map(r=><li key={r.claimId} style={{margin:'10px 0',overflowWrap:'anywhere'}}>
      <label><input type="checkbox" checked={selected.includes(r.claimId)} disabled={!r.eligible||!cap.settlementEnabled||busy} onChange={e=>{setConfirm(false);setSelected(prev=>e.target.checked?[...prev,r.claimId]:prev.filter(x=>x!==r.claimId));}}/> Claim {r.claimId}: {explanations[r.reason]||'Not eligible'} · Invitee {r.inviteeAttempts}/2 · Referrer {r.referrerAttempts}/2</label>
    </li>)}</ul>
   <p><strong>{selected.length*5} coins</strong> to selected claims; {count-selected.length} pending claims will be voided if you approve this campaign. No reversal or payout to an unselected claim.</p>
   {cap.settlementEnabled&&plan.settlementEnabled?<><label><input type="checkbox" checked={confirm} disabled={busy} onChange={e=>setConfirm(e.target.checked)}/> I reviewed this bounded campaign, verified genuine participation and approve the selected wallet credits and voiding the unselected claims.</label><br/><button type="button" disabled={!confirm||busy} onClick={settle}>Approve campaign settlement</button></>:<p>Wallet movement is disabled. This review cannot pay any coins.</p>}
  </>}
  {notice&&<p role="alert">{notice}</p>}
 </section>;
}
