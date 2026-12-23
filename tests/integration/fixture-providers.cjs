// Explicit local preload for the disposable integration API only. Never import from the app.
const local=s=>['127.0.0.1','localhost'].includes(new URL(s).hostname);
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||process.env.NODE_ENV==='production'||
  !local(process.env.DATABASE_URL)||!local(process.env.REDIS_URL)||process.env.PORT!=='4000')
  throw Error('A local test API and disposable stores are required');
require('../../apps/api/dist/config/env');
if(process.env.DIVINECODE_TEST_DATABASE!=='disposable'||process.env.NODE_ENV==='production'||!local(process.env.DATABASE_URL)||!local(process.env.REDIS_URL)||process.env.PORT!=='4000')throw Error('Unsafe local overrides');
const sms=require('../../apps/api/dist/modules/sms/otpService');
const ai=require('../../apps/api/dist/modules/ai/aiService');
const promo=require('../../apps/api/dist/modules/payments/promoService');
const mail=require('../../apps/api/dist/modules/email/emailService');
sms.smsEnabled=()=>true;
sms.generateOtp=()=>'684521';
sms.deliverOtp=async()=>{};
mail.mailCoinsCredited=mail.mailInterviewStarted=mail.mailInterviewConcluded=async()=>{};
promo.todayLuckyDeal=()=>({level:'NONE',label:'Disposable provider fixture',aiSessionPercentOff:0,coinPackPercentOff:0});
ai.generateRoundOpening=async profile=>{
  if(profile.goal==='Provider outage')throw new ai.RecruiterAiUnavailableError('fixture offline');
  return {problemStatement:'How would you keep a running total of consecutive orders?',speech:'Explain how you would start solving this question.'};
};
ai.processRecruiterTurn=async()=>({technicalScore:81,fluencyScore:80,speech:'That answers the question. We can move on.',concludeRound:true,roundPassed:true});
// Synthetic résumé fixture; only the guarded disposable API process reaches this.
const gemini=require('../../apps/api/dist/modules/ai/geminiKeys');
const {role}=require('../../apps/api/dist/modules/resume/hiringAgent.json');
gemini.geminiConfigured=()=>true;
gemini.geminiGenerateContent=async(_model,body)=>{
  if(!body?.generationConfig?.responseJsonSchema) throw Error('Expected structured résumé response request');
  const result={
    scores:Object.fromEntries(role.categories.map(c=>[c.key,{score:0,max:c.max,evidence:'Synthetic evidence only'}])),
    bonus_points:{items:Object.fromEntries(role.bonus_rules.map(b=>[b.key,{points:0,evidence:'Not evidenced',...(b.tiers?{rank:null}:{})}]))},
    deductions:{total:0,reasons:'None'}, key_strengths:['Clear sections'],areas_for_improvement:['Add verified metrics']
  };
  return {candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(result)}]}}]};
};
