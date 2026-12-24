import {useEffect,useState} from 'react';
import {useSession} from 'next-auth/react';
import {fetchApi,getApiBaseUrlForClient} from '../lib/api';
import Link from 'next/link';
import Head from 'next/head';

type Check={label:string;value:string;ok?:boolean;ms?:number;pending?:boolean};
const required=['training','project','resume','results','interview','incident','practice-grading','home-summary'];
export default function Connection(){
  const {status,data:session}=useSession();
  const [checks,set]=useState<Check[]>([]);
  const [retry,again]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    const timer=setTimeout(()=>controller.abort(),20000);
    async function inspect(){
      let origin:string;
      try{origin=getApiBaseUrlForClient();}
      catch{set([{label:'API address',ok:false,value:'Check NEXT_PUBLIC_API_BASE_URL. Use a valid HTTP or HTTPS origin.'}]);return;}
      const rows:Check[]=[{label:'Browser target',value:origin}];
      if(!process.env.NEXT_PUBLIC_API_BASE_URL && origin===location.origin)
        rows.push({label:'API configuration',value:'Using this website’s origin. A separate API needs NEXT_PUBLIC_API_BASE_URL at build time.'});
      const labels=['API release','Service health','Interview access'];
      set([...rows,...labels.map(label=>({label,value:'Checking…',pending:true}))]);
      const publish=(result:Check)=>{
        if(active)set(list=>list.map(row=>row.label===result.label?result:row));
      };
      const check=async(path:string,label:string,validate:(data:any)=>Check,auth=false)=>{
        const start=performance.now();
        try{
          const data=await fetchApi(path,{requireAuth:auth,signal:controller.signal,cache:'no-store',redirect:'error'});
          publish({...validate(data),ms:Math.round(performance.now()-start)});
        }catch(e:any){
          const value=e.status===404?'HTTP 404 · Route missing. Check the API address and deployed branch.':
            e.status===401?'The API rejected this sign-in. Sign in again. If it persists, check the shared signing secret.':
            e.status===503?'HTTP 503 · Service unavailable. Check the API and its dependencies.':
            controller.signal.aborted?'No reply in 20 seconds. The service may be waking up.':e.message+' Check the allowed browser origin.';
          publish({label,value,ok:false});
        }
      };
      await Promise.all([
        check('/api/v2/release','API release',data=>{
          const ok=data?.app==='DivineCode'&&Number.isInteger(data.contract)&&data.contract>=7&&Array.isArray(data.features)&&required.every(k=>data.features.includes(k));
          const web=process.env.NEXT_PUBLIC_WEB_REVISION;
          const mismatch=web&&typeof data.revision==='string'&&web.slice(0,8).toLowerCase()!==data.revision.slice(0,8).toLowerCase();
          const value=ok?'Compatible · '+(data.revision||'revision unavailable')+
            (mismatch?' · Different build revisions; the required API contract is supported.':''):
            'API contract mismatch. This website requires contract 7 and all listed features. Check the API deployment.';
          return {label:'API release',ok,value};
        }),
        check('/health','Service health',data=>({label:'Service health',ok:data.status==='ok',value:data.status==='ok'?'Database, Redis and queue responded. Execution provider / official judge not tested.':'Check API dependencies. Execution provider / official judge not tested.'})),
        status==='authenticated'?check('/api/v2/recruiter/entitlement','Interview access',data=>{
          const label='Interview access';
          if(!data?.success)return {label,ok:false,value:'Unexpected response.'};
          if(data.guest)return {label,value:'Guest account. Try the free warm-up or sign in as a member.'};
          if(data.isAdmin||data.phoneVerified)return {label,ok:true,value:'Account recognised. Pricing and offers are available.'};
          if(data.otpChannel!=='SMS')return {label,ok:false,value:'Account recognised. SMS is unavailable for starter coins and free offers. You can still warm up.'};
          return {label,ok:true,value:'Account recognised. SMS is configured. Verify your phone during setup for eligible offers.'};
        },true):publish({label:'Interview access',value:status==='loading'?'Checking sign-in; public diagnostics do not require it.':'Sign in to check your account.'})
      ]);
      clearTimeout(timer);
    }
    void inspect();
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  },[retry,status,session?.user?.email]);
  return <main>
    <Head><title>Connection check · DivineCode</title></Head>
    <Link href="/">DivineCode</Link>
    <h1>Connection check</h1>
    <p>Website build {process.env.NEXT_PUBLIC_WEB_REVISION||'local or unknown'} · No coins, messages or AI calls are used.</p>
    <section aria-live="polite">{!checks.length?'Checking the API…':checks.map(c=>
      <article key={c.label}><strong>{c.label}{c.ms!==undefined&&<small>{c.ms} ms</small>}</strong><span>{c.ok===false?'Check · ':c.ok?'✓ ':''}{c.value}</span></article>)}</section>
    <button disabled={!checks.length||checks.some(c=>c.pending)} onClick={()=>{set([]);again(n=>n+1)}}>Check again</button>
    <p>Timings include the network trip from this browser. This checks connectivity and release support. Different website/API build revisions are normal when the supported contract matches. Database, Redis and queue health does not verify code execution providers or official judges. AI providers, SMS delivery and judging jobs require separate tests.</p>
    <Link href="/recruiter/warmup">Free interview warm-up</Link> · <Link href="/training">Daily practice</Link> · <Link href="/recruiter">Mock interview</Link> · <Link href="/incident-room">Incident room</Link>
    <style jsx>{`
      main{max-width:720px;margin:auto;padding:80px 22px;line-height:1.6;color:var(--text-main)}
      article{display:grid;grid-template-columns:minmax(135px,1fr) 3fr;gap:14px;border-bottom:1px solid var(--border-color);padding:20px 0;overflow-wrap:anywhere}
      section{padding:8px 24px;border-radius:18px;background:var(--bg-panel-solid)}
      small{display:block;font-weight:500;color:var(--text-muted);font-variant-numeric:tabular-nums}
      article:last-child{border:0}p{color:var(--text-muted)}
      button{cursor:pointer;margin-top:20px;padding:13px 22px;border-radius:12px;background:var(--text-main);color:var(--bg-main);font-weight:bold;border:0}
      main :global(a){color:var(--accent-primary)}
      @media(max-width:520px){article{grid-template-columns:1fr;gap:4px}}
    `}</style>
  </main>;
}
