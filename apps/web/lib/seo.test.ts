import { getPageMetadata } from './seo';

describe('getPageMetadata', () => {
  it('builds a canonical URL from the clean route path and configured origin', () => {
    const metadata = getPageMetadata(
      '/practice/demo?source=home#examples',
      'https://coding.example/'
    );

    expect(metadata.canonical).toBe('https://coding.example/practice/demo');
    expect(metadata.image).toBe('https://coding.example/logo.png');
    expect(metadata.title).toBe('Sample DSA Practice Problem | DivineCode');
  });

  it('provides metadata and canonical URLs for dynamic public profiles', () => {
    const metadata = getPageMetadata('/u/SomeCoder', 'https://coding.example');

    expect(metadata.canonical).toBe('https://coding.example/u/somecoder');
    expect(metadata.indexable).toBe(true);
    expect(metadata.description).toContain('public coding activity');
  });

  it('keeps private routes out of search indexes', () => {
    expect(getPageMetadata('/admin').indexable).toBe(false);
    expect(getPageMetadata('/contests/contest-1/problems/problem-1').indexable).toBe(false);
    expect(getPageMetadata('/recruiter/session/session-1').indexable).toBe(false);
  });

  it('provides an indexable homepage canonical', () => {
    const metadata = getPageMetadata('/');
    expect(metadata.canonical).toBe('https://divine-code-web.vercel.app/');
    expect(metadata.indexable).toBe(true);
  });
});
