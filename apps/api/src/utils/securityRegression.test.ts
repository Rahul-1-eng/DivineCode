import { validateExternalProblemUrl } from './externalProblemUrl';
import { safeProblemHtml } from './safeProblemHtml';
import { publicTestcases } from './publicProblemData';

describe('external problem imports', () => {
  test('accepts a supported HTTPS host', () => {
    expect(validateExternalProblemUrl('https://codeforces.com/problemset/problem/1/A#x')).toBe('https://codeforces.com/problemset/problem/1/A');
  });
  test.each(['http://codeforces.com/a', 'https://127.0.0.1/', 'https://169.254.169.254/', 'https://codeforces.com.evil.test/', 'https://codeforces.com@evil.test/', 'https://codeforces.com:8443/'])('rejects %s', value => {
    expect(() => validateExternalProblemUrl(value)).toThrow();
  });
});

describe('problem statement HTML', () => {
  test('allows formatting and removes executable content and unsafe links', () => {
    const html = safeProblemHtml('<p onclick="alert(1)">Hello <b>world</b><script>alert(1)</script><a href="javascript:alert(1)">bad</a><img src=x onerror=alert(1)></p>');
    expect(html).toContain('<b>world</b>');
    expect(html).not.toMatch(/onclick|script|javascript:|onerror|<img/);
  });
  test('does not reinterpret escaped markup as HTML', () => {
    expect(safeProblemHtml('<unknown>&lt;img src=x onerror=alert(1)&gt;</unknown>')).not.toContain('<img');
  });
});

describe('public testcase visibility', () => {
  test('filters hidden and unmarked test cases and strips internal fields', () => {
    const cases = [{ input: '1', expectedOutput: '2', isPublic: true, id: 'internal' }, { input: 'secret', expectedOutput: 'secret', type: 'HIDDEN' }, { input: 'unknown' }];
    expect(publicTestcases(JSON.stringify(cases))).toEqual([{ input: '1', expectedOutput: '2', isPublic: true, type: 'SAMPLE' }]);
  });
  test('malformed input fails closed', () => {
    expect(publicTestcases('{broken')).toEqual([]);
  });
});
