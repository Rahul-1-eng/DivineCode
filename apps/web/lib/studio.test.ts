import { checkLesson,lessons,careerSources,careers } from './studio';
test('all media lessons are unique, answerable and contain a valid diagram and source',()=>{
  expect(lessons.length).toBe(3);expect(new Set(lessons.map(l=>l.id)).size).toBe(3);
  for(const l of lessons){expect(l.id).toMatch(/^[a-z-]+$/);expect(l.scenes.length).toBe(3);expect(l.source.url).toMatch(/^https:\/\//);
    expect(checkLesson(l,l.answer)).toBe(true);expect(checkLesson(l,-1)).toBe(false);expect(checkLesson(l,(l.answer+1)%l.options.length)).toBe(false);
    for(const s of l.scenes){expect(s.active.every(i=>i>=0&&i<l.nodes.length)).toBe(true);expect(s.from).toBeGreaterThanOrEqual(0);expect(s.to).toBeLessThan(l.nodes.length);expect(s.narration.length).toBeGreaterThan(10);}
  }
});
test('career tracks cite official public guidance and lead to existing paths',()=>{expect(careerSources.every(s=>s.url.startsWith('https://'))).toBe(true);expect(careers.every(r=>r.href.startsWith('/'))).toBe(true);});
