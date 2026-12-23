// Every public list, mutation response and socket event must use the same allowlist.
// Never include the entire User row in a public problem payload.
export const communityPublicSelect = {
  id: true, slug: true, title: true, tags: true, source: true, platform: true,
  visibility: true, checkerType: true, createdAt: true, authorId: true,
  description: true, imageUrl: true, problemCode: true, rating: true, url: true,
  isCommunity: true, approved: true, videoUrl: true,
  author: { select: { id: true, username: true, name: true, avatarUrl: true } }
} as const;

export function publicCommunityPost(row: Record<string, any>) {
  const { id, slug, title, tags, source, platform, visibility, checkerType, createdAt, authorId,
    description, imageUrl, problemCode, rating, url, isCommunity, approved, videoUrl } = row;
  const a = row.author;
  const author = a ? { id: a.id, username: a.username, name: a.name, avatarUrl: a.avatarUrl } : null;
  return { id, slug, title, tags, source, platform, visibility, checkerType, createdAt, authorId,
    description, imageUrl, problemCode, rating, url, isCommunity, approved, videoUrl, author };
}

export function communityVideoUrl(value: unknown): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Enter a valid video URL.');
  const u = new URL(value.trim());
  if (!['https:', 'http:'].includes(u.protocol) || !u.hostname || u.username || u.password)
    throw new Error('Use a public HTTP or HTTPS video link.');
  return u.href;
}

export function communityText(value: unknown, max: number, label: string, required = false): string {
  if (typeof value !== 'string') throw new Error(label + ' must be text.');
  const text = value.trim();
  if (required && !text) throw new Error(label + ' is required.');
  if (text.length > max) throw new Error(label + ' is too long (max ' + max + ' characters).');
  return text;
}
