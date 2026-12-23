import { releaseDate, stories, storySchedule } from './motivation';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

describe('daily story calendar', () => {
  it('opens the first film before the launch, and changes at midnight IST', () => {
    expect(storySchedule(new Date('2026-12-23T18:29:59Z')).status).toBe('premiere');
    expect(storySchedule(new Date('2026-12-23T18:30:00Z')).story.id).toBe('grain-box');
    const next = storySchedule(new Date('2026-12-24T18:30:00Z'));
    expect(next.story.id).toBe('seed');
    expect(next.available.map(s=>s.id)).toEqual(['grain-box','seed']);
  });
  it('never labels a completed collection as a new daily film or wraps to an old story', () => {
    const final = storySchedule(new Date('2026-12-30T18:30:00Z'));
    expect(final.story.id).toBe('travellers');
    expect(final.status).toBe('latest');
    expect(final.available).toHaveLength(7);
  });
  it('credits the mother and has a distinct date, original transcript and media for each unique story', () => {
    expect(stories[0].credit).toContain('mother');
    expect(new Set(stories.map(s=>s.id)).size).toBe(stories.length);
    expect(releaseDate(0)).toBe('2026-12-24');
    expect(releaseDate(6)).toBe('2026-12-30');
    const dir = resolve(__dirname,'../public/motivation');
    for (const s of stories) {
      expect(s.scenes).toHaveLength(4);
      expect(s.action.length).toBeGreaterThan(30);
      for (const ext of ['mp4','jpg','vtt','comic.jpg']) expect(existsSync(resolve(dir,s.id+'.'+ext))).toBe(true);
      const captions=readFileSync(resolve(dir,s.id+'.vtt'),'utf8');
      expect(captions.startsWith('WEBVTT')).toBe(true);
      for (const scene of s.scenes) expect(captions).toContain(scene.narration);
    }
  });
});
