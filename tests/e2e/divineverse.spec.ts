import {test,expect} from '@playwright/test';
test.use({launchOptions:{args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>Reflect.deleteProperty(Navigator.prototype,'serviceWorker'));
 await page.route('**/api/auth/session',r=>r.fulfill({json:{}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({status:401,json:{}}));
 await page.route('http://localhost:4000/**',r=>r.fulfill({headers,json:{}}));
});
test('2D map, real tool links, quiz feedback, local XP and no duplicate award',async({page})=>{
 let evidenceRequests=0;await page.route('**/api/v2/training/evidence',r=>{evidenceRequests++;return r.fulfill({headers,json:{}})});
 await page.goto('/divineverse');
 await expect(page.getByRole('heading',{name:'Welcome to the learning district.'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Campus landmarks'}).getByRole('article')).toHaveCount(5);
 await page.getByRole('button',{name:'Travel to Algorithm Academy'}).click();
 let mission=page.getByRole('region',{name:'Mentor mission'});
 await expect(mission).toContainText('Algorithm Academy mission');
 await mission.getByLabel('Linear scan').check();
 await mission.getByRole('button',{name:'Check answer'}).click();
 await expect(mission.getByRole('status')).toContainText('Not quite');
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
 await mission.getByLabel('Binary search').check();
 await mission.getByRole('button',{name:'Check answer'}).click();
 await expect(mission.getByRole('status')).toContainText('Mission complete');
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','1');
 await expect(mission.getByRole('link',{name:'Continue to real practice'})).toHaveAttribute('href','/training');
 await mission.getByRole('button',{name:'Check answer'}).click();
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','1');
 await page.reload();await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','1');
 expect(evidenceRequests).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('3D canvas renders, avatar moves using keyboard controls, night and map mode work',async({page})=>{
 await page.goto('/divineverse');
 await page.getByRole('button',{name:'Enter 3D'}).click();
 await expect(page.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 const area=page.getByLabel('Campus movement area');
 await area.focus();
 const coords=area.getByText('VIRTUAL POSITION');
 const before=await coords.textContent();
 await page.keyboard.down('w');
 try{await expect(coords).not.toHaveText(before!,{timeout:8000});}finally{await page.keyboard.up('w');}
 const east=page.getByRole('button',{name:'Move right'});await east.scrollIntoViewIfNeeded();
 const box=await east.boundingBox();expect(box).not.toBeNull();
 const after=await coords.textContent();
 await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);await page.mouse.down();
 try{await expect(coords).not.toHaveText(after!,{timeout:8000});}finally{await page.mouse.up();}
 await page.getByRole('button',{name:'Night mode'}).click();
 await expect(page.getByRole('button',{name:'Day mode'})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'2D map'}).click();
 await expect(page.locator('canvas[aria-label="3D campus scene"]')).toHaveCount(0);
 await expect(area.getByRole('img',{name:'Virtual campus map showing your avatar'})).toBeVisible();
});
test('if WebGL is unavailable 2D missions remain functional',async({page})=>{
 await page.addInitScript(()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type:any,...args:any[]){if(String(type).startsWith('webgl'))return null;return (original as any).call(this,type,...args);};});
 await page.goto('/divineverse');await page.getByRole('button',{name:'Enter 3D'}).click();
 await expect(page.getByRole('region',{name:'Campus explorer'}).getByRole('alert')).toContainText('3D graphics are unavailable');
 await page.getByRole('button',{name:'Travel to Career Centre'}).click();
 await expect(page.getByRole('region',{name:'Mentor mission'})).toContainText('Career Centre mission');
});

test('member judged evidence loads only on request, separate from game XP',async({page})=>{
 await page.route('**/api/auth/session',r=>r.fulfill({json:{user:{id:'member-fixture',email:'member@example.invalid'},expires:'2099-01-01T00:00:00Z'}}));
 await page.route('**/api/auth/api-token',r=>r.fulfill({json:{token:'fixture-member'}}));
 let requests=0;
 await page.route('**/api/v2/training/evidence',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
  requests++;expect(r.request().headers()['authorization']).toBe('Bearer fixture-member');
  return r.fulfill({headers,json:{source:'DivineCode internal judge',period:{days:30,from:'2026-11-27T00:00:00Z',to:'2026-12-27T00:00:00Z'},attempts:9,uniqueSolved:4,distinctProblems:6,sampleLimit:100,truncated:false,focus:[]}});
 });
 await page.goto('/divineverse');
 const evidence=page.getByRole('region',{name:'Actual learning evidence'});
 await expect(evidence.getByRole('button',{name:'Load my judged evidence'})).toBeVisible();
 expect(requests).toBe(0);
 await evidence.getByRole('button',{name:'Load my judged evidence'}).click();
 await expect(evidence).toContainText(/4\s*distinct solved/);
 expect(requests).toBe(1);
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
});

 test('third-person orbit and campus cart are playable, return to map dismounts',async({page})=>{
  await page.goto('/divineverse');await page.getByRole('button',{name:'Enter 3D'}).click();
  const area=page.getByLabel('Campus movement area');
  await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
  await page.getByRole('button',{name:'Drive campus cart'}).click();
  await expect(area.getByText('CAMPUS CART',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Exit campus cart'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Look right'}).click();
  await expect(area.getByText('CAM 45°')).toBeVisible();
  const coords=area.getByText('VIRTUAL POSITION'),before=await coords.textContent();
  await area.focus();await page.keyboard.down('w');
  try{await expect(coords).not.toHaveText(before!,{timeout:8000});}finally{await page.keyboard.up('w');}
  await page.getByRole('button',{name:'Overview camera'}).click();
  await expect(page.getByRole('button',{name:'Third person'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'2D map'}).click();
  await page.getByRole('button',{name:'Enter 3D'}).click();
  await expect(area.getByText('ON FOOT',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Return to plaza'}).click();
  await expect(coords).toContainText('0, 10');
 });

test('free-roam dispatch progresses only by travel and teleport cancels',async({page})=>{
 await page.goto('/divineverse');
 await page.getByRole('button',{name:'Start free-roam tour'}).click();
 const area=page.getByLabel('Campus movement area');
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 const route=page.getByRole('progressbar',{name:'Dispatch checkpoints completed'});
 await expect(route).toHaveAttribute('value','0');
 await area.focus();await page.keyboard.down('s');
 try{await expect(route).toHaveAttribute('value','1',{timeout:8000});}finally{await page.keyboard.up('s');}
 await expect(page.getByText('Checkpoint: Engineering Studio')).toBeVisible();
 await page.getByRole('button',{name:'Travel to Career Centre'}).click();
 await expect(page.getByText('Run ended. Start again whenever you like.')).toBeVisible();
 await expect(route).toHaveCount(0);
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
});

test('walkable classroom, cinema and dance studio have real indoor interactions',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/divineverse');await page.getByRole('button',{name:'Enter 3D'}).click();
 const area=page.getByLabel('Campus movement area');
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 await page.getByRole('button',{name:'Travel to Algorithm Academy'}).click();
 await page.getByRole('button',{name:'Enter algorithm classroom'}).click();
 await expect(area.locator('canvas[aria-label="3D Algorithm classroom"]')).toBeVisible({timeout:20000});
 const indoors=page.getByRole('region',{name:'Indoor activity'}),next=indoors.getByRole('button',{name:'Next board step'});
 await expect(next).toBeDisabled();
 await area.focus();await page.keyboard.down('w');
 try{await expect(next).toBeEnabled({timeout:18000});}finally{await page.keyboard.up('w');}
 await next.click();await expect(indoors).toContainText('Middle index 3');
 await indoors.getByRole('button',{name:'Exit room to campus'}).click();
 await page.getByRole('button',{name:'Travel to Engineering Studio'}).click();
 await page.getByRole('button',{name:'Enter engineering cinema'}).click();
 await expect(area.locator('canvas[aria-label="3D Engineering cinema"]')).toBeVisible({timeout:20000});
 const play=indoors.getByRole('button',{name:'Play lesson'});
 await area.focus();await page.keyboard.down('w');
 try{await expect(play).toBeEnabled({timeout:18000});}finally{await page.keyboard.up('w');}
 await play.click();await expect(indoors.getByRole('button',{name:'Pause lesson'})).toBeVisible();
 await indoors.getByRole('button',{name:'Exit room to campus'}).click();
 await page.getByRole('button',{name:'Enter campus dance studio'}).click();
 await expect(area.locator('canvas[aria-label="3D Campus dance studio"]')).toBeVisible({timeout:20000});
 const dance=indoors.getByRole('button',{name:'Dance',exact:true});await area.focus();await page.keyboard.down('w');
 try{await expect(dance).toBeEnabled({timeout:12000});}finally{await page.keyboard.up('w');}
 await dance.click();await expect(indoors.getByRole('button',{name:'Stop dance'})).toBeVisible();
 await indoors.getByRole('button',{name:'Exit room to campus'}).click();
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
});

test('mobile-friendly direct entry works from default map and every building has a room',async({page})=>{
 test.setTimeout(90000);await page.goto('/divineverse');
 const area=page.getByLabel('Campus movement area');
 const entry=page.getByLabel('Quick building entry');
 for(const name of ['contest training room','interview practice room','career briefing room']){
  await entry.getByRole('button',{name:'Go inside '+name}).click();
  await expect(area.locator('canvas[aria-label="3D '+name.charAt(0).toUpperCase()+name.slice(1)+'"]')).toBeVisible({timeout:20000});
  await expect(page.getByRole('region',{name:'Indoor activity'})).toContainText(new RegExp(name,'i'));
  await page.getByRole('region',{name:'Indoor activity'}).getByRole('button',{name:'Exit room to campus'}).click();
 }
 await expect(entry.getByRole('button')).toHaveCount(6);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('walking toward the golden Academy doorway enters the room without a second click',async({page})=>{
 await page.goto('/divineverse');await page.getByRole('button',{name:'Enter 3D'}).click();
 const area=page.getByLabel('Campus movement area');
 await page.getByRole('button',{name:'Travel to Algorithm Academy'}).click();
 await expect(area.getByRole('button',{name:'Open door: Algorithm classroom'})).toBeVisible();
 await area.focus();await page.keyboard.down('w');
 try{await expect(area.locator('canvas[aria-label="3D Algorithm classroom"]')).toBeVisible({timeout:22000});}finally{await page.keyboard.up('w');}
 await page.getByRole('region',{name:'Indoor activity'}).getByRole('button',{name:'Exit room to campus'}).click();
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 await expect(area.getByText('VIRTUAL POSITION')).toContainText('-26, -14');
});

test('typed campus commands and consent-gated browser speech control the game',async({page})=>{
 await page.addInitScript(()=>{class MockRecognition {
  continuous=false;interimResults=false;lang='';onresult:any;onerror:any;onend:any;
  start(){setTimeout(()=>this.onresult?.({results:[[{transcript:'enter classroom'}]]}),40);}
  abort(){}
 };Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:MockRecognition});});
 await page.goto('/divineverse');
 await page.getByText('Voice & text controls',{exact:true}).click();
 const listen=page.getByRole('button',{name:'Listen for command'});
 await expect(listen).toBeDisabled();
 const cmd=page.getByLabel('Campus command');
 await cmd.fill('night mode');await page.getByRole('button',{name:'Run command'}).click();
 await expect(page.getByRole('button',{name:'Day mode'})).toHaveAttribute('aria-pressed','true');
 await cmd.fill('delete account');await page.getByRole('button',{name:'Run command'}).click();
 await expect(page.getByText('Command not recognized. Use an exact example below.')).toBeVisible();
 await page.getByLabel('Allow browser speech recognition for this session').check();
 await listen.click();
 await expect(page.locator('canvas[aria-label="3D Algorithm classroom"]')).toBeVisible({timeout:20000});
 await expect(cmd).toHaveValue('enter classroom');
 await page.getByRole('region',{name:'Indoor activity'}).getByRole('button',{name:'Exit room to campus'}).click();
});

test('face-to-face interview camera preview is opt-in and stops; spoken transcript requires review',async({page})=>{
 await page.addInitScript(()=>{
  (window as any).__cameraCalls=0;(window as any).__cameraStream=null;
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async(options:any)=>{
   (window as any).__cameraCalls++;if(options.audio!==false)throw Error('Camera must not capture audio');
   const c=document.createElement('canvas');c.width=320;c.height=220;const ctx=c.getContext('2d');ctx?.fillRect(0,0,320,220);const s=c.captureStream(1);(window as any).__cameraStream=s;return s;
  }});
  class MockRecognition{continuous=false;interimResults=false;lang='';onresult:any;onerror:any;onend:any;
   start(){setTimeout(()=>this.onresult?.({results:[[{transcript:'Binary search halves the sorted range at each step.'}]]}),50);}
   abort(){} stop(){setTimeout(()=>this.onend?.(),40);}
  }
  Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:MockRecognition});
 });
 let submitted=0;
 await page.route('http://localhost:4000/api/v2/interview/tracks',r=>r.fulfill({headers,json:[{id:'algo',title:'Algorithms'}]}));
 await page.route('http://localhost:4000/api/v2/interview/questions',r=>r.fulfill({headers,json:[{id:'q1',trackId:'algo',prompt:'Explain binary search',options:['A','B','C','D']}]}));
 await page.route('**/api/v2/interview/questions/q1/mock',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({headers,status:204});
  submitted++;const body=r.request().postDataJSON();expect(body.userResponse).toBe('Binary search halves the sorted range at each step.');expect(Object.keys(body).sort()).toEqual(['code','history','userResponse']);return r.fulfill({headers,json:{evaluation:{feedback:'Good explanation.',technicalScore:80,fluencyScore:75,isPassed:false}}});
 });
 await page.goto('/interview');await page.getByRole('button',{name:/Voice Mock/}).click();
 const room=page.getByRole('region',{name:'Face-to-face mock interview'});await expect(room).toBeVisible();
 expect(await page.evaluate(()=>(window as any).__cameraCalls)).toBe(0);
 await room.getByRole('button',{name:'Enable camera preview'}).click();
 await expect(room.getByRole('button',{name:'Turn camera off'})).toBeVisible();
 expect(await page.evaluate(()=>(window as any).__cameraCalls)).toBe(1);
 await room.getByRole('button',{name:'Turn camera off'}).click();
 expect(await page.evaluate(()=>(window as any).__cameraStream.getTracks().every((t:MediaStreamTrack)=>t.readyState==='ended'))).toBe(true);
 const mic=page.getByRole('button',{name:'Start speaking'});await expect(mic).toBeDisabled();
 await page.getByLabel(/Allow browser microphone recognition/).check();await mic.click();
 await expect(page.getByText('Binary search halves the sorted range at each step.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Stop and review answer'}).click();
 await expect(page.getByLabel(/Type or edit your answer/)).toHaveValue('Binary search halves the sorted range at each step.');
 expect(submitted).toBe(0);
 await page.getByRole('button',{name:'Submit answer to AI'}).click();
 await expect(page.getByText('Good explanation.',{exact:false})).toBeVisible();
 expect(submitted).toBe(1);
 await room.getByRole('button',{name:'Enable camera preview'}).click();
 await expect(room.getByRole('button',{name:'Turn camera off'})).toBeVisible();
 await page.getByRole('button',{name:'MCQ Drill'}).click();
 expect(await page.evaluate(()=>(window as any).__cameraStream.getTracks().every((t:MediaStreamTrack)=>t.readyState==='ended'))).toBe(true);
 expect(submitted).toBe(1);
});

test('campus shuttle boards at a stop, moves the passenger, and disembarks at next stop',async({page})=>{
 test.setTimeout(90000);await page.goto('/divineverse');
 const area=page.getByLabel('Campus movement area'),transit=page.getByRole('region',{name:'Campus shuttle'});
 await transit.getByRole('button',{name:'Travel to south plaza stop'}).click();
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 const board=transit.getByRole('button',{name:'Board shuttle (B)'});
 await expect(board).toBeEnabled({timeout:10000});await board.click();
 await expect(area.getByText('SHUTTLE PASSENGER',{exact:true})).toBeVisible();
 const coords=area.getByText('VIRTUAL POSITION'),start=await coords.textContent();
 const exit=transit.getByRole('button',{name:'Get off at this stop (B)'});
 await expect(exit).toBeDisabled({timeout:20000});
 await expect(coords).not.toHaveText(start!,{timeout:20000});
 await expect(page.getByRole('button',{name:'Move forward'})).toBeDisabled();
 await expect(transit.getByText('Stopped at Engineering Studio',{exact:true})).toBeVisible({timeout:30000});
 await expect(exit).toBeEnabled();await exit.click();
 await expect(area.getByText('ON FOOT',{exact:true})).toBeVisible();
 await expect(coords).toContainText('-26, 14');
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
});

test('cart accelerates and reverses with brakes and speed HUD',async({page})=>{
 test.setTimeout(60000);await page.goto('/divineverse');await page.getByRole('button',{name:'Enter 3D'}).click();
 const area=page.getByLabel('Campus movement area');await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 await page.getByRole('button',{name:'Drive campus cart'}).click();
 const speed=area.getByLabel('Cart speed');await expect(speed).toHaveText('PARKED');
 const coords=area.getByText('VIRTUAL POSITION'),initial=await coords.textContent();
 await area.focus();await page.keyboard.down('w');
 try{await expect(speed).toContainText('DRIVE',{timeout:10000});await expect(coords).not.toHaveText(initial!,{timeout:10000});}finally{await page.keyboard.up('w');}
 await page.getByRole('button',{name:'Brake (Space)'}).click();await expect(speed).toHaveText('PARKED');
 const before=await coords.textContent();
 await area.focus();await page.keyboard.down('s');
 try{await expect(speed).toContainText('REVERSE',{timeout:10000});await expect(coords).not.toHaveText(before!,{timeout:10000});}finally{await page.keyboard.up('s');}
 await page.getByRole('button',{name:'Brake (Space)'}).click();await expect(speed).toHaveText('PARKED');
 await page.getByRole('button',{name:'Exit campus cart'}).click();await expect(area.getByText('ON FOOT',{exact:true})).toBeVisible();
});

test('Skylane carries a passenger from hostel to class with takeoff, altitude and landing',async({page})=>{
 test.setTimeout(120000);await page.goto('/divineverse');
 const air=page.getByRole('region',{name:'Skylane air shuttle'}),area=page.getByLabel('Campus movement area');
 await air.getByRole('button',{name:'Go to hostel pad'}).click();
 await expect(area.locator('canvas[aria-label="3D campus scene"]')).toBeVisible({timeout:20000});
 const board=air.getByRole('button',{name:'Board Skylane (G)'});
 await expect(board).toBeEnabled({timeout:10000});await board.click();
 await expect(area.getByText('SKYLANE PASSENGER',{exact:true})).toBeVisible();
 const exit=air.getByRole('button',{name:'Disembark Skylane (G)'});
 await expect(exit).toBeDisabled({timeout:25000});
 await expect(air.getByText('Flying to Academy Skylane',{exact:true})).toBeVisible({timeout:30000});
 await expect(area.getByText('AIR POSITION')).toContainText('ALT 16',{timeout:10000});
 await expect(page.getByRole('button',{name:'Move forward'})).toBeDisabled();
 await expect(air.getByText('Landed at Academy Skylane',{exact:true})).toBeVisible({timeout:35000});
 await expect(exit).toBeEnabled();await exit.click();
 await expect(area.getByText('ON FOOT',{exact:true})).toBeVisible();
 await expect(area.getByText('VIRTUAL POSITION')).toContainText('-12, -21');
 await expect(page.getByRole('progressbar',{name:'Campus knowledge missions completed'})).toHaveAttribute('value','0');
});

test('walk to a gold seat marker, sit, learn and stand in classroom and cinema',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/divineverse');
 const area=page.getByLabel('Campus movement area'),indoors=page.getByRole('region',{name:'Indoor activity'});
 for(const [name,canvas,action] of [['algorithm classroom','Algorithm classroom','Next board step'],['engineering cinema','Engineering cinema','Play lesson']]){
  await page.getByRole('button',{name:'Go inside '+name}).click();
  await expect(area.locator('canvas[aria-label="3D '+canvas+'"]')).toBeVisible({timeout:20000});
  const sit=indoors.getByRole('button',{name:'Sit down (C)',exact:true});
  await expect(sit).toBeDisabled();
  await area.focus();await page.keyboard.down('d');
  try{await expect(sit).toBeEnabled({timeout:12000});}finally{await page.keyboard.up('d');}
  await sit.click();await expect(area.getByText('SEATED · '+canvas,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Move right'})).toBeDisabled();
  const activity=indoors.getByRole('button',{name:action,exact:true});
  await expect(activity).toBeEnabled();await activity.click();
  await indoors.getByRole('button',{name:'Stand up (C)',exact:true}).click();
  await expect(page.getByRole('button',{name:'Move right'})).toBeEnabled();
  await expect(area.getByText('SEATED · '+canvas,{exact:true})).toHaveCount(0);
  await indoors.getByRole('button',{name:'Exit room to campus'}).click();
 }
});
