import jwt from 'jsonwebtoken';
import { Socket } from 'socket.io';
import { prisma } from '../../prisma/client';
import { getSigningSecret } from '../../config/signingSecret';

export async function socketAccount(socket: Socket) {
  try {
    const token = socket.handshake.auth?.token;
    if (typeof token !== 'string') return null;
    const claims = jwt.verify(token, getSigningSecret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (claims.purpose || typeof claims.email !== 'string' || claims.email.toLowerCase()==='recruiter@divinecode.local') return null;
    const account = await prisma.user.findUnique({ where: { email: claims.email.toLowerCase() }, select: { id: true, email: true, username: true, name: true, bannedUntil: true } });
    if (!account || (claims.id && claims.id!==account.id) || (account.bannedUntil && account.bannedUntil > new Date())) return null;
    return account;
  } catch { return null; }
}
