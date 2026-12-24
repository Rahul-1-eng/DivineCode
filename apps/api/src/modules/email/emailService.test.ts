// Fixture credentials only; Nodemailer is always mocked, no connection.
jest.mock('nodemailer',()=>({__esModule:true,default:{createTransport:jest.fn()}}));
import nodemailer from 'nodemailer';
test('transactional OTP and contest registration remain targeted without broadcast exports',async()=>{
 const previous=process.env;
 process.env={...previous,GMAIL_USER:'fixture@example.invalid',GMAIL_APP_PASSWORD:'fixture-password'};
 const send=jest.fn().mockResolvedValue({});
 (nodemailer.createTransport as jest.Mock).mockReturnValue({sendMail:send});
 try{
  const email=require('./emailService') as typeof import('./emailService');
  expect(await email.mailPhoneOtp('member@example.invalid','123456','1234567890')).toBe(true);
  email.mailContestRegistered('member@example.invalid',{id:'fixture',title:'Round'});
  expect(send).toHaveBeenCalledTimes(2);
  for(const [message] of send.mock.calls){expect(message.to).toBe('member@example.invalid');expect(message.bcc).toBeUndefined();}
  for(const name of ['allUserEmails','sendMailBroadcast','broadcastContestCreated','broadcastLiveStarted','broadcastCommunityUpload'])expect((email as any)[name]).toBeUndefined();
  for(const name of ['sendMail','mailBookingCreated','mailPaymentUnderVerification','mailInterviewStarted','mailCoinsCredited'])expect(typeof (email as any)[name]).toBe('function');
 }finally{process.env=previous;}
});
