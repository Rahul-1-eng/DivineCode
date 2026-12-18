import jwt from 'jsonwebtoken';
import { getSigningSecret } from '../../config/signingSecret';

export type DuelSocketIdentity = {
  id?: string;
  email?: string;
};

export function verifyDuelSocketIdentity(token: unknown): DuelSocketIdentity | null {
  if (token === undefined || token === null || token === '') return null;
  if (typeof token !== 'string' || token.length > 4096) {
    throw new Error('Invalid duel socket authentication token');
  }

  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(
      token,
      getSigningSecret()
    ) as jwt.JwtPayload;
  } catch {
    throw new Error('Duel socket authentication expired or invalid');
  }

  if(claims.purpose || (typeof claims.email==='string' && claims.email.toLowerCase()==='recruiter@divinecode.local'))
    throw new Error('Invalid duel socket authentication token');
  const identity = {
    id: typeof claims.id === 'string' ? claims.id : typeof claims.sub === 'string' ? claims.sub : undefined,
    email: typeof claims.email === 'string' ? claims.email : undefined
  };
  if (!identity.id && !identity.email) {
    throw new Error('Duel socket token has no user identity');
  }
  return identity;
}

export function normalizeDuelDisplayName(value: unknown, fallback: string) {
  if (typeof value !== 'string') return fallback;
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32);
  return normalized || fallback;
}
