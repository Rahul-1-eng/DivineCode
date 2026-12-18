/**
 * @file authService.ts
 * @author Rahul Kumar Sahoo
 * @description Authentication and account lifecycle helpers for the DivineCode API.
 */
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '../../prisma/client';
import { getSigningSecret } from '../../config/signingSecret';
import jwt from "jsonwebtoken";
import { sendMail, mailPhoneOtp } from '../email/emailService';

export async function registerUser({ username, email, name, password }: any) {
  if (!username || !email || !password) throw new Error('Username, email and password are required fields.');

  const cleanUsername = String(username).trim();
  const cleanEmail = String(email).trim().toLowerCase();

  if(cleanEmail.endsWith('@guest.invalid') || cleanEmail==='recruiter@divinecode.local')throw new Error('Use your own email address.');
  const existingUser = await prisma.user.findFirst({
    where: { OR: [{ username: cleanUsername }, { email: cleanEmail }] }
  });

  if (existingUser) throw new Error('Username or email handle already registered.');

  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);

  const newUser = await prisma.user.create({
    data: {
      username: cleanUsername,
      email: cleanEmail,
      name: name || cleanUsername,
      passwordHash: hashedPassword
    }
  });

  return { success: true, userId: newUser.id };
}

export async function loginUser({ handle, password }: any) {
  if (!handle || !password) throw new Error('Handle and password are required.');

  const cleanHandle = String(handle).trim();

  const existingUser = await prisma.user.findFirst({
    where: {
      OR: [
        { username: { equals: cleanHandle, mode: 'insensitive' } },
        { email: cleanHandle.toLowerCase() }
      ]
    }
  });

  if (!existingUser || !existingUser.passwordHash || existingUser.email==='recruiter@divinecode.local') throw new Error('Invalid credentials.');

  const isValid = await bcrypt.compare(password, existingUser.passwordHash);
  if (!isValid) throw new Error('Invalid credentials.');

  // Moderation gate: blocked accounts cannot start new sessions.
  if (existingUser.bannedUntil && existingUser.bannedUntil.getTime() > Date.now()) {
    throw new Error(`This account is blocked${existingUser.banReason ? `: ${existingUser.banReason}` : ''}. Restriction lifts on ${existingUser.bannedUntil.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`);
  }

  const signingSecret = getSigningSecret();
  const token = jwt.sign(
  {
    id: existingUser.id,
    email: existingUser.email,
    name: existingUser.name
  },
  signingSecret,
  { expiresIn: "7d" }
);

return {
  id: existingUser.id,
  username: existingUser.username,
  email: existingUser.email,
  name: existingUser.name,
  avatarUrl: existingUser.avatarUrl,
  token
};
}

export async function generatePasswordResetToken(email: string) {
  if (!email) throw new Error('Email is required.');

  const cleanEmail = String(email).trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: cleanEmail } });

  if (!user) return { success: true, message: 'If that account exists, a reset link has been generated.' };

  const resetToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(resetToken).digest('hex');
  const expires = new Date(Date.now() + 3600000);

  await prisma.user.update({
    where: { id: user.id },
    data: { resetPasswordToken: hashedToken, resetPasswordExpires: expires }
  });

  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:3000';
  const resetLink = `${clientOrigin}/reset-password?token=${resetToken}`;

  // The link goes ONLY to the account's inbox. Returning it in the response
  // (the old devLink) let anyone reset anyone's password — never bring it back.
  sendMail(
    user.email,
    'Reset your DivineCode password',
    'Password reset requested 🔑',
    `Someone (hopefully you) asked to reset the password for <strong>${user.email}</strong>. The link below works for 1 hour. If this wasn't you, just ignore this email — your password stays unchanged.`,
    { label: 'Reset My Password', url: resetLink }
  );

  console.log(`🔑 Password reset link emailed to ${user.email}`);

  return { success: true, message: 'If that account exists, a reset link has been emailed to it. Check your inbox and spam folder.' };
}

export async function resetPassword({ token, newPassword }: any) {
  if (!token || !newPassword || newPassword.length < 6) {
    throw new Error('Invalid token or password is too short (min 6 characters).');
  }

  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await prisma.user.findFirst({
    where: {
      resetPasswordToken: hashedToken,
      resetPasswordExpires: { gt: new Date() } 
    }
  });

  if (!user) throw new Error('This reset token is invalid or has expired.');

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(newPassword, salt);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, resetPasswordToken: null, resetPasswordExpires: null }
  });

  return { success: true, message: 'Your password has been reset successfully. You can now log in.' };
}

// ============================================================================
// NEW: OTP ROUTING LOGIC (Mobile uniqueness check + Email delivery)
// ============================================================================

export async function requestTrialOtp({ phone, email }: { phone: string, email: string }) {
  if (!phone || !email) {
    throw new Error('Both mobile number and email are required to claim a trial.');
  }

  // Clean the inputs
  const cleanPhone = String(phone).replace(/\D/g, ''); // Strip out any dashes/spaces
  const cleanEmail = String(email).trim().toLowerCase();

  // 1. UNIQUENESS CHECK (Prevent multiple free trials)
  const existingTrial = await prisma.user.findFirst({
    where: { 
      // Assuming you have a 'phone' field in your Prisma User model
      phone: cleanPhone 
    }
  });

  if (existingTrial) {
    throw new Error('This mobile number has already been used for a free trial.');
  }

  // 2. GENERATE OTP
  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();

  // ⚠️ CRITICAL: You must save this OTP somewhere so you can verify it when the user submits it.
  // Example if using Redis:
  // await redis.set(`otp:${cleanPhone}`, otpCode, 'EX', 600); // Expires in 10 mins

  // 3. SEND OTP VIA EMAIL (Cost-saving measure)
  console.log(`Sending OTP for phone ${cleanPhone} to email ${cleanEmail}...`);
  
  const emailSent = await mailPhoneOtp(cleanEmail, otpCode, cleanPhone);

  if (!emailSent) {
    // If SMTP fails, the frontend will now correctly show an error instead of a fake success.
    throw new Error('Failed to send the verification code. Please check our email servers and try again.');
  }

  return { 
    success: true, 
    message: 'Verification code sent to your email address!' 
  };
}