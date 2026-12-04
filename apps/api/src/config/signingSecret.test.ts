import { resolveSigningSecret } from './signingSecret';

describe('API signing secret configuration', () => {
  it('uses the configured secret when present', () => {
    expect(resolveSigningSecret('configured-secret', 'production')).toBe('configured-secret');
  });

  it('keeps the local development fallback outside production', () => {
    expect(resolveSigningSecret(undefined, 'development')).toBe('divinecode-local-dev-secret');
  });

  it('fails closed when the production secret is absent or blank', () => {
    expect(() => resolveSigningSecret(undefined, 'production')).toThrow('NEXTAUTH_SECRET is required in production.');
    expect(() => resolveSigningSecret('  ', 'production')).toThrow('NEXTAUTH_SECRET is required in production.');
  });
});
