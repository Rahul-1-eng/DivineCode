import {randomUUID} from 'node:crypto';
/**
 * @file [...nextauth].ts
 * @author Rahul Kumar Sahoo
 * @description NextAuth configuration for credentials and Google-based sign-in across local and deployed environments.
 */
import type { NextApiRequest, NextApiResponse } from 'next';
import NextAuth from 'next-auth';
import jwt from 'jsonwebtoken';
import GoogleProvider from 'next-auth/providers/google';
import CredentialsProvider from 'next-auth/providers/credentials';
import { getApiBaseUrlForClient } from '../../../lib/api';
import { getSigningSecret } from '../../../lib/signingSecret';

export default async function auth(req: NextApiRequest, res: NextApiResponse) {
  const authOptions: any = {
    providers: [
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID || '',
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || ''
      }),
      CredentialsProvider({
        name: 'Credentials',
        credentials: {
          guest: {label:"Guest",type:"hidden"},
          handle: { label: "Handle", type: "text" },
          password: { label: "Password", type: "password" }
        },
        async authorize(credentials) {
          const guest=credentials?.guest==='true';
          if (!guest && (!credentials?.handle || !credentials?.password)) return null;
          
          const apiBase = getApiBaseUrlForClient(Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host);
          
          try {
            const body=guest?{assertion:jwt.sign({purpose:'guest-start'},getSigningSecret(),{
              algorithm:'HS256',issuer:'divinecode-web',audience:'divinecode-guest',expiresIn:30,jwtid:randomUUID()
            })}:{handle:credentials?.handle,password:credentials?.password};
            const res=await fetch(apiBase+'/api/v2/auth/'+(guest?'guest':'login'),{
              method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
              signal:AbortSignal.timeout(15000)
            });

            const user = await res.json();

            if (res.ok && user && !user.error) {
              return {
                id: user.id,
                name: user.name,
                email: user.email,
                handle: user.username,
                accessToken: user.token 
              }; 
            }
            console.warn("Credentials sign-in rejected by API:", res.status);
            return null;
          } catch (error) {
            console.warn('Credentials service unavailable.');
            return null;
          }
        }
      })
    ],
    secret: getSigningSecret(),
    trustHost: true,
    session: { strategy: 'jwt' },
    callbacks: {
      async signIn({ user, account, profile }) {
        if (account?.provider === 'google') {
          try {
            if (!user.email || profile?.email_verified !== true) {
              console.warn('Google sign-in rejected: verified email required.');
              return false;
            }
            const assertion = jwt.sign({ email: user.email, name: user.name, avatar: user.image, purpose: 'google-sync' }, getSigningSecret(), { expiresIn: '60s', issuer: 'divinecode-web', audience: 'divinecode-google-sync' });
            const apiBase = getApiBaseUrlForClient(Array.isArray(req.headers.host) ? req.headers.host[0] : req.headers.host);
            const res = await fetch(`${apiBase}/api/auth/google`, {
              method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
              headers: { 'Content-Type': 'application/json', 'x-google-assertion': assertion },
              body: JSON.stringify({
                name: user.name,
                email: user.email,
                avatar: user.image,
                googleId: account?.providerAccountId
              })
            });
            const data = await res.json();
            if (!res.ok || !data?.user?.id) {
              console.warn('Google account sync rejected by API:', res.status);
              return false;
            }
            (user as any).id = data.user.id;
            (user as any).handle = data.user.username;
          } catch (error) { console.warn('Google account sync unavailable.'); return false; }
        }
        return true;
      },
      async jwt({ token, user, trigger, session }) {
        if (trigger === "update" && session?.handle) token.handle = session.handle;
        
        if (user) {
          token.sub = (user as any).id; 
          token.handle = (user as any).handle;
          token.accessToken = (user as any).accessToken; 
        }
        return token;
      },
      async session({ session, token }) {
        if (session.user) {
          (session.user as any).id = token.sub;
          (session.user as any).handle = token.handle;
          (session as any).accessToken = token.accessToken; 
        }
        return session;
      }
    },
    pages: { signIn: '/signin', error: '/signin' }
  };

  return NextAuth(req, res, authOptions);
}