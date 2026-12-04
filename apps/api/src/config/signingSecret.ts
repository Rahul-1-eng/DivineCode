const LOCAL_DEVELOPMENT_SECRET = 'divinecode-local-dev-secret';

export function resolveSigningSecret(configuredSecret: string | undefined, environment: string | undefined): string {
  if (configuredSecret?.trim()) return configuredSecret;
  if (environment === 'production') {
    throw new Error('NEXTAUTH_SECRET is required in production.');
  }
  return LOCAL_DEVELOPMENT_SECRET;
}

export function getSigningSecret(): string {
  return resolveSigningSecret(process.env.NEXTAUTH_SECRET, process.env.NODE_ENV);
}
