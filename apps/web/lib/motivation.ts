import data from './motivationStories.json';

export interface Story {
  id: string;
  title: string;
  theme: string;
  credit?: string;
  releaseDate?: string;
  motif?: string;
  comicOnly?: boolean;
  source?: string;
  lesson: string;
  action: string;
  scenes: { heading: string; narration: string; visual?: string }[];
}

export const stories: readonly Story[] = data;
const dayMs = 86_400_000;
const istOffset = 19_800_000;
const launchDay = Date.UTC(2026, 11, 24) / dayMs;

// A single published calendar across time zones; no requests or background jobs.
export function releaseDate(index: number) {
  return stories[index]?.releaseDate ?? new Date((launchDay + index) * dayMs).toISOString().slice(0, 10);
}

export function storySchedule(now: Date = new Date()) {
  const today = new Date(now.getTime() + istOffset).toISOString().slice(0, 10);
  const available = stories.filter((_, index) => releaseDate(index) <= today);
  const index = Math.max(0, available.length - 1);
  return {
    story: stories[index],
    index,
    available: available.length ? available : stories.slice(0, 1),
    status: available.length === 0 ? 'premiere' as const : releaseDate(index) === today ? 'today' as const : 'latest' as const,
  };
}
