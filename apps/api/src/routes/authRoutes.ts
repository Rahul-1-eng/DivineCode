import jwt from 'jsonwebtoken';
import {getSigningSecret} from '../config/signingSecret';
import {prisma} from '../prisma/client';
/**
 * @file authRoutes.ts
 * @author Rahul Kumar Sahoo
 * @description Route handlers for the platform API.
 */

import { Router, Request, Response } from 'express';
import { registerUser, loginUser, generatePasswordResetToken, resetPassword } from '../modules/auth/authService';

export const authRouter = Router();

// Only the sign-in server can issue this single-use request. Each guest gets
// a distinct identity with no reusable password or initial coin balance.
authRouter.post('/guest',async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  const secret=getSigningSecret();
  let claims:jwt.JwtPayload;
  try{
    claims=jwt.verify(req.body?.assertion,secret,{algorithms:['HS256'],issuer:'divinecode-web',audience:'divinecode-guest'}) as jwt.JwtPayload;
    if(claims.purpose!=='guest-start'||!claims.jti||!/^[a-f0-9-]{36}$/.test(claims.jti))throw Error();
  }catch{return res.status(401).json({error:'Invalid guest session request.'});}
  try{
    const user=await prisma.user.create({
      data:{username:'guest_'+claims.jti.replace(/-/g,'').slice(0,14),name:'Guest',email:claims.jti+'@guest.invalid',coins:0},
      select:{id:true,email:true,name:true,username:true}
    });
    const token=jwt.sign({id:user.id,email:user.email,name:user.name},secret,{expiresIn:'1h'});
    return res.status(201).json({...user,token});
  }catch{return res.status(503).json({error:'Could not start this guest session. Try again.'});}
});

authRouter.post('/register', async (req: Request, res: Response) => {
  try {
    const result = await registerUser(req.body);
    res.status(201).json(result);
  } catch (error: any) {
    // Gracefully send the error back to the Next.js frontend as JSON
    res.status(400).json({ error: error.message || 'Registration failed.' });
  }
});

authRouter.post('/login', async (req: Request, res: Response) => {
  try {
    const result = await loginUser(req.body);
    res.status(200).json(result);
  } catch (error: any) {
    res.status(401).json({ error: error.message || 'Invalid credentials.' });
  }
});

authRouter.post('/forgot-password', async (req, res) => {
  try {
    const result = await generatePasswordResetToken(req.body.email);
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to process request.' });
  }
});

authRouter.post('/reset-password', async (req, res) => {
  try {
    const result = await resetPassword(req.body);
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Password reset failed.' });
  }
});