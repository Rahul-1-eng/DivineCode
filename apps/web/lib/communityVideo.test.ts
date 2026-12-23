import {videoSource,filterTutorials,updateTutorialFeed,recentVideoSearch,normalizeTutorial} from './communityVideo';
test('opt-in player only generates privacy-enhanced exact host links',()=>{
  expect(videoSource('https://www.youtube.com/watch?v=abcdefghijk')).toEqual({link:'https://www.youtube.com/watch?v=abcdefghijk',embed:'https://www.youtube-nocookie.com/embed/abcdefghijk',provider:'YouTube'});
  expect(videoSource('https://vimeo.com/123456')?.embed).toContain('player.vimeo.com/video/123456');
  expect(videoSource('https://evil.example/youtube.com/watch?v=abcdefghijk')?.embed).toBeUndefined();
  for(const x of ['javascript:alert(1)','data:text/html,x','https://user:pass@example.com/'])expect(videoSource(x)).toBeNull();
});
test('filters and sorts only available public feed content',()=>{
  const rows=[{id:'a',title:'Graph BFS',createdAt:'2026-12-01',videoUrl:'https://youtu.be/abcdefghijk'},{id:'b',title:'Cache queue',createdAt:'2026-12-23'}];
  expect(filterTutorials(rows,'','',false).map(r=>r.id)).toEqual(['b','a']);
  expect(filterTutorials(rows,'bfs','graphs',true).map(r=>r.id)).toEqual(['a']);
  expect(filterTutorials(rows,'','system',true)).toEqual([]);
  expect(rows.map(r=>r.id)).toEqual(['a','b']);
});
test('live feed updates deduplicate and cap at 50, search link is encoded',()=>{
  const rows=Array.from({length:50},(_,i)=>({id:String(i),title:'Tutorial '+i,createdAt:'2026-12-01'}));
  const next=updateTutorialFeed(rows,{id:'new',title:'Newest',createdAt:'2026-12-23'});
  expect(next).toHaveLength(50);expect(next[0].id).toBe('new');
  expect(updateTutorialFeed(next,{id:'new',title:'Updated',createdAt:'2026-12-23'}).filter(x=>x.id==='new')).toHaveLength(1);
  expect(recentVideoSearch('binary & search','arrays')).toContain('binary%20%26%20search');
});

test('legacy responses discard every private author field before entering UI state',()=>{const p=normalizeTutorial({id:'p',title:'Tutorial',approved:true,visibility:'PUBLIC',author:{id:'a',username:'Coder',email:'private@example.invalid',passwordHash:'mock-hash'}});expect(p?.author).toEqual({id:'a',username:'Coder',name:undefined});expect(JSON.stringify(p)).not.toContain('private@example');expect(normalizeTutorial({id:'p',title:'Private',visibility:'PRIVATE'})).toBeNull();});
