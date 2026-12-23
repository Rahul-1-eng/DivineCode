import data from './motivationStories.json';

export interface Story {
  id: string;
  title: string;
  theme: string;
  credit?: string;
  lesson: string;
  action: string;
  scenes: { heading: string; narration: string }[];
}

export const stories: readonly Story[] = data;
const dayMs = 86_400_000;
const istOffset = 19_800_000;
const launchDay = Date.UTC(2026, 11, 24) / dayMs;

// A single published calendar across time zones; no requests or background jobs.
export function storySchedule(now: Date = new Date()) {
  const day = Math.floor((now.getTime() + istOffset) / dayMs) - launchDay;
  const index = Math.min(stories.length - 1, Math.max(0, day));
  return {
    story: stories[index],
    index,
    available: stories.slice(0, index + 1),
    status: day < 0 ? 'premiere' as const : day >= stories.length ? 'latest' as const : 'today' as const,
  };
}

export function releaseDate(index: number) {
  return new Date((launchDay + index) * dayMs).toISOString().slice(0, 10);
}
