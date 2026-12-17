/**
 * @file api-token.ts
 * @author Rahul Kumar Sahoo
 * @description Mints a bridge JWT for the Express API from the NextAuth session cookie.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import { getToken } from 'next-auth/jwt';
import jwt from 'jsonwebtoken';
import { getSigningSecret } from '../../../lib/signingSecret';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).end();
  let apiSecret: string;
  try {
    apiSecret = getSigningSecret();
  } catch (error) {
    console.error('NEXTAUTH_SECRET is not configured for production.', error);
    return res.status(500).json({ error: 'Authentication is not configured.' });
  }

  // 1. Get the secure NextAuth JWT from the HttpOnly cookie
  const sessionToken = await getToken({ req, secret: apiSecret });

  if (!sessionToken) {
    return res.status(401).json({ error: 'Unauthorized. No active session.' });
  }

  // 2. Mint a standard JWT for the Express API to verify
  // Make sure NEXTAUTH_SECRET is identical in BOTH Vercel and Render .env files
  const apiBase = req.headers.host ? `http://${req.headers.host}` : undefined;

const apiToken = jwt.sign(
    { 
      id: sessionToken.sub,
      email: sessionToken.email,
      name: sessionToken.name,
      // Add these to match your backend's expected verification payload
      handle: (sessionToken as any).handle
    }, 
    apiSecret, 
    { expiresIn: '15m' }
  );

  return res.status(200).json({ token: apiToken });
}