// Check a local checkout without logging in, creating accounts, or calling a provider.
const api='http://127.0.0.1:4000';
const web='http://localhost:3000';
const checks=[
  ['Web sign-in providers',web+'/api/auth/providers',200,'GET'],
  ['Database, Redis and queue',api+'/health',200,'GET'],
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
      const response=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(15000),
        headers:{Origin:web,'Content-Type':'application/json'},body:method==='POST'?'{}':undefined});
      if(response.status!==expected)throw Error('HTTP '+response.status+(response.status===404?' — check the API branch and restart it':''));
      if(url.startsWith(api) && response.headers.get('access-control-allow-origin')!==web)throw Error('Check the configured browser origin');
      if(method!=='OPTIONS'){
        const data=await response.json();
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
