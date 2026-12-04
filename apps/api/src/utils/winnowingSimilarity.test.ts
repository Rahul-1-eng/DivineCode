import { calculateWinnowedSimilarity, tokenizeForSimilarity, winnowCode } from './winnowingSimilarity';

describe('winnowing similarity', () => {
  it('normalizes comments, literals, and variable names into tokens', () => {
    expect(tokenizeForSimilarity('int answer = 42; // ignored')).toEqual([
      'int', 'ID', '=', 'NUM', ';'
    ]);
  });

  it('produces stable fingerprints for renamed and reformatted code', () => {
    const first = 'int solve(int value) { int result = value + 1; return result; }';
    const renamed = 'int solve ( int input ) { int output=input+2; return output; }';
    expect([...winnowCode(first)]).toEqual([...winnowCode(renamed)]);
    expect(calculateWinnowedSimilarity(first, renamed)).toBe(1);
  });

  it('keeps distinct solution shapes below the review threshold', () => {
    const reverse = 'int solve(vector<int> values) { reverse(values.begin(), values.end()); return values[0]; }';
    const total = 'int solve(vector<int> numbers) { int sum = 0; for (int item : numbers) sum += item; return sum; }';
    expect(calculateWinnowedSimilarity(reverse, total)).toBeLessThan(0.85);
  });

  it('returns no similarity for snippets too short to fingerprint', () => {
    expect(calculateWinnowedSimilarity('x=1', 'x=1')).toBe(0);
    expect(calculateWinnowedSimilarity('int main(){return 0;}', 'int main(){return 0;}')).toBe(0);
  });
});
