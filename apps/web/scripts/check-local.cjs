// Check a local checkout without logging in, creating accounts, or calling a provider.
const production=process.argv.includes('--production');
const api=production?(process.env.CHECK_API_ORIGIN||'https://divinecode-xbfb.onrender.com'):'http://127.0.0.1:4000';
const web=production?(process.env.CHECK_WEB_ORIGIN||'https://divine-code-web.vercel.app'):'http://localhost:3000';
if(production && [web,api].some(v=>new URL(v).origin!==v||!v.startsWith('https://')))throw Error('Use HTTPS origins without paths.');
console.log('Checking '+web+' → '+api);
const checks=[
  ['API release',api+'/api/v2/release',200,'GET'],
  ['Interview access',api+'/api/v2/recruiter/entitlement',401,'GET'],
  ['PDF extraction',api+'/api/v2/resume/extract',401,'POST'],
  ['Web sign-in providers',web+'/api/auth/providers',200,'GET'],
  ['Database, Redis and queue',api+'/health',200,'GET'],
  ['Daily puzzle grading',api+'/api/v2/mcqs/check',400,'POST'],
  ['Interview practice grading',api+'/api/v2/interview/questions/local-check/check',400,'POST'],
  ['Private home summary',api+'/api/v2/profile/me?view=home',401,'GET'],
  ['Daily practice route',api+'/api/v2/training/plan',400,'POST'],
  ['Project Mentor route',api+'/api/v2/ai/project/plan',401,'POST'],
  ['Private results route',api+'/api/v2/training/results/local-check',401,'GET'],
  ['Résumé review route',api+'/api/v2/resume/review',401,'POST'],
  ['Guest sign-in route',api+'/api/v2/auth/guest',401,'POST'],
  ['Browser access',api+'/api/v2/training/plan',200,'OPTIONS']
];
(async()=>{
  for(const [label,url,expected,method] of checks){
    try{
      const response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(production?60000:15000),
        headers:{Origin:web,'Content-Type':'application/json'},body:method==='POST'?'{}':undefined});
      if(response.status!==expected)throw Error('HTTP '+response.status+(response.status===404?' — check the API branch and restart it':''));
      if(url.startsWith(api) && response.headers.get('access-control-allow-origin')!==web)throw Error('Check the configured browser origin');
      if(method!=='OPTIONS'){
        const data=await response.json();
        if(url.endsWith('/release')){
          if(data.app!=='DivineCode'||!(data.contract>=7))throw Error('Incompatible API release');
          console.log('API build '+(data.revision||'local'));
        }
        if(url.endsWith('/health') && data.status!=='ok')throw Error('Check database and Redis');
        if(url.endsWith('/providers')&&!data.credentials)throw Error('Credentials provider unavailable');
      }
      console.log('PASS  '+label);
    }catch(err){
      process.exitCode=1;
      console.error('FAIL  '+label+' — '+err.message+' ('+url+')');
    }
  }
  console.log('These checks expect validation errors for empty forms and sign-in requirements for private pages.');
})();
