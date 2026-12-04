import jwt from 'jsonwebtoken';
import { normalizeDuelDisplayName, verifyDuelSocketIdentity } from './duelSocketIdentity';

describe('duel socket identity', () => {
  const secret = 'duel-test-secret';
  const originalSecret = process.env.NEXTAUTH_SECRET;

  beforeEach(() => {
    process.env.NEXTAUTH_SECRET = secret;
  });

  afterAll(() => {
    if (originalSecret === undefined) delete process.env.NEXTAUTH_SECRET;
    else process.env.NEXTAUTH_SECRET = originalSecret;
  });

  it('allows guest sockets without assigning an account identity', () => {
    expect(verifyDuelSocketIdentity(undefined)).toBeNull();
  });

  it('accepts a signed identity and ignores untrusted client identity fields', () => {
    const token = jwt.sign({ id: 'user-1', email: 'account@example.com' }, secret);
    expect(verifyDuelSocketIdentity(token)).toEqual({ id: 'user-1', email: 'account@example.com' });
  });

  it('rejects invalid tokens and tokens with no identity', () => {
    expect(() => verifyDuelSocketIdentity('invalid')).toThrow('expired or invalid');
    expect(() => verifyDuelSocketIdentity(jwt.sign({ name: 'Guest' }, secret))).toThrow('no user identity');
  });

  it('bounds display names and strips control characters', () => {
    expect(normalizeDuelDisplayName('  A\u0000lice  ', 'Guest')).toBe('Alice');
    expect(normalizeDuelDisplayName('x'.repeat(50), 'Guest')).toBe('x'.repeat(32));
    expect(normalizeDuelDisplayName(' \n ', 'Guest')).toBe('Guest');
  });
});
