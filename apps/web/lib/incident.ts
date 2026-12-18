// A self-contained tabletop exercise. Nothing here can contact or change a real system.
export type Stats=[number,number,number];
type Choice=[action:string,impact:Stats,next:string,consequence:string];
type Scene=[headline:string,briefing:string,options:Choice[]];
type Case={name:string;company:string;term:string;definition:string;lesson:string;scenes:Record<string,Scene>};
export const cases:Case[]=[
  {name:'The payroll email',company:'Paperboat Books',term:'Phishing',definition:'A message that pretends to be from someone you trust so you will give away information.',
    lesson:'Check urgent requests through a trusted contact. A password change alone may leave an intruder signed in.',
    scenes:{
      start:['Is this really payroll?','Mira entered her work password on a page linked from a salary email. A minute later she gets a sign-in alert from another country. You are the first teammate she calls.',[
        ['Reply to the email and ask if it is genuine.',[-25,0,-10],'mail','The reply goes to the sender of the suspicious email. More people are now receiving copies.'],
        ['Call IT using the staff directory and report the alert.',[10,-5,5],'verify','IT confirms an unfamiliar session. They temporarily lock Mira’s account and save the sign-in records.'],
        ['Shut down everyone’s email for the day.',[5,-30,-10],'outage','The messages stop, but customer support also goes offline. Mira’s stolen session still needs attention.']
      ]],
      mail:['The message spreads','Three coworkers have clicked the same link. One entered a password. How will you limit the damage?',[
        ['Report all affected accounts, end their sessions and warn staff by phone.',[20,-10,10],'verify','IT cuts off active sessions and finds copies of the message. More staff know what to report.'],
        ['Delete only Mira’s copy.',[-40,0,-20],'lost','The other copies and signed-in devices are still active. More people lose account access.']
      ]],
      outage:['Support is going quiet','A manager wants the whole mailbox service back immediately.',[
        ['Bring back unaffected accounts and keep suspicious ones locked.',[10,25,5],'verify','Support resumes while the affected accounts stay isolated.'],
        ['Reopen every account without checking it.',[-25,20,-10],'mail','The suspicious session starts sending mail again.']
      ]],
      verify:['The password has changed','Mira reset her password on the real site. IT sees an unfamiliar setting that forwards every message to a stranger.',[
        ['Leave the setting. A new password should cover it.',[-35,5,-20],'lost','New messages keep leaving the company through the forwarding rule.'],
        ['Save the evidence, remove the rule, end other sessions and turn on a second sign-in check.',[20,10,10],'brief','IT verifies the recovery details and checks affected mailboxes. New sign-ins now require a second proof of identity.']
      ]]
    }},
  {name:'Locked files',company:'Northline Deliveries',term:'Ransomware',definition:'Software that locks files and demands payment. Restoring a safe copy may help you recover.',
    lesson:'Separate affected machines, protect clean backups and test recovery away from the live service.',
    scenes:{
      start:['The parcel labels vanish','The warehouse computer displays a payment demand. Two shared folders have stopped opening. Drivers leave soon.',[
        ['Ask IT to disconnect affected devices and preserve the evidence.',[15,-10,5],'backup','The spread slows. Dispatch can still work from a paper list.'],
        ['Connect the only spare backup drive to the affected computer.',[-35,-15,0],'spare','The backup is now at risk too. You need a copy that stayed separate.'],
        ['Wait for the next shift before making a decision.',[-20,-25,-15],'spare','More folders stop opening and trucks are waiting.']
      ]],
      spare:['One copy may be safe','A technician remembers a separate backup from last night. It has never been connected to this network.',[
        ['Keep it separate. Ask the response team to test a copy in a clean workspace.',[18,5,5],'backup','You still have a path to recovery and a record of the affected devices.'],
        ['Replace the separate backup with today’s files.',[-40,-30,-10],'lost','The last known clean copy is overwritten with locked files.']
      ]],
      backup:['The test restore works','The labels open in a clean workspace, but today’s orders are missing. The original machines still need investigation.',[
        ['Reconnect the original computers now.',[-25,-20,-15],'lost','The restored files lock again. The original cause is still present.'],
        ['Have IT rebuild safely and reconcile today’s orders from paper receipts.',[18,20,10],'brief','The team checks a sample order from start to finish. Drivers can leave with verified labels.']
      ]]
    }},
  {name:'Public by mistake',company:'Sprout Learning',term:'Access permissions',definition:'Rules that decide who can open a document or change it.',
    lesson:'Close public access first. Keep access records, work out who may be affected and involve the privacy lead.',
    scenes:{
      start:['Anyone can open the list','A parent reports that a school registration link shows other families’ phone numbers. You coordinate the school app.',[
        ['Ask parents to stop sharing it and leave the link open.',[-25,0,-20],'spread','Another copy reaches a class group. The original link is still public.'],
        ['Delete the file and the access records.',[-10,-25,-25],'records','The link stops working, but it is harder to establish who saw the file.'],
        ['Restrict the link immediately and preserve access records.',[20,-5,5],'scope','The list is private again. You have records to help the school investigate.']
      ]],
      spread:['Another family calls','A screenshot has appeared in a group chat.',[
        ['Restrict access and send the incident privately to the school’s privacy lead.',[20,-5,15],'scope','The public link is closed. The privacy lead can now assess possible harm.'],
        ['Post a full screenshot to explain what leaked.',[-40,0,-30],'lost','More families see the phone numbers. Explaining an incident must not repeat the disclosure.']
      ]],
      records:['What can still be verified?','The privacy lead asks what happened. There is uncertainty about the audience.',[
        ['Report what is unknown and ask the provider to preserve remaining records.',[5,10,10],'scope','The school can now investigate without assuming that silence means safety.'],
        ['Tell families nobody looked at the list.',[-15,0,-35],'lost','A parent has already seen it. The reassurance is false.']
      ]],
      scope:['Registration must reopen','Families still need their own records. How should the replacement work?',[
        ['Require individual sign-in and verify each family sees only its own entry.',[10,15,15],'brief','The team tests with fictional family accounts. The privacy lead reviews the affected group.'],
        ['Rename the file and use another public link.',[-30,0,-20],'lost','A new name does not change who is allowed to see the file.']
      ]]
    }},
  {name:'The missing laptop',company:'Fieldnote Studio',term:'Encryption',definition:'A way of scrambling stored information so it is difficult to read without the right key.',
    lesson:'Report lost devices quickly. Limit account access, check how data was protected and coordinate any remote action.',
    scenes:{
      start:['Left on the evening train','Sam’s work laptop is gone. It may contain a client design. Sam is embarrassed and wants to wait until tomorrow.',[
        ['Use the company’s lost-device line and ask IT to lock the device.',[15,-5,10],'files','IT sends a lock request and ends work sessions. It records the device ID and last known contact.'],
        ['Wait to see whether lost property calls back.',[-20,0,-10],'alert','An unfamiliar device appears in the studio account.'],
        ['Share the laptop’s login details in a public lost-and-found post.',[-50,-10,-30],'lost','The post exposes a second way into the account.']
      ]],
      alert:['A new sign-in appears','Sam receives an unexpected sign-in approval request.',[
        ['Approve it to see what happens.',[-40,0,-25],'lost','The unknown person now has an approved sign-in.'],
        ['Deny it, report the device and ask IT to end sessions and check account activity.',[20,-8,10],'files','The team locks out the unfamiliar session and checks for changes.']
      ]],
      files:['The laptop is offline','The lock request is still pending. IT confirms disk encryption was enabled.',[
        ['Declare success because the lock request was sent.',[-15,0,-20],'lost','The device has not received the request. Nobody checks which client records were on it.'],
        ['Review local files and access records with IT, and arrange a clean replacement.',[12,14,8],'brief','The team documents what was protected and checks for account activity while Sam returns to work.']
      ]]
    }},
  {name:'The changed invoice',company:'Lantern Kitchens',term:'Impersonation',definition:'Someone pretends to be a person you know to make a request seem trustworthy.',
    lesson:'Use a previously verified contact and a second approver for changed payment details. Report suspicious transfers immediately.',
    scenes:{
      start:['A new bank account','A supplier emails new payment details. The delivery is due today, and the message says payment must happen within ten minutes.',[
        ['Send the payment because the logo looks familiar.',[-20,0,-18],'bank','The real supplier calls about the unpaid invoice. The money may have gone elsewhere.'],
        ['Hold this payment and call the supplier on the number in the original contract.',[15,-5,10],'check','The supplier confirms the details never changed. You avoided a misdirected transfer.'],
        ['Call the new number in the email.',[-15,-5,0],'voice','The person on the phone insists that the change is real. That number came from the same message.']
      ]],
      voice:['Another deadline','The caller pressures you to skip the normal approval process.',[
        ['Call the original supplier contact and involve finance.',[15,-5,8],'check','A trusted contact confirms the invoice change is false.'],
        ['Make the transfer under pressure.',[-20,0,-10],'bank','The actual supplier has received nothing.']
      ]],
      bank:['Time matters','Finance confirms that a transfer has left the account.',[
        ['Wait until the end of the month to reconcile it.',[-25,-15,-35],'lost','The team loses time that might have helped the bank intervene.'],
        ['Call the bank’s official fraud team immediately and preserve messages for finance.',[10,-5,10],'check','The bank opens a case. Recovery is uncertain, but you have limited further exposure.']
      ]],
      check:['Another invoice arrives','The team needs a safe way to process future changes.',[
        ['Require a known-contact callback and a second person’s approval.',[18,15,12],'brief','Finance checks pending requests and flags similar messages. Verified orders continue.'],
        ['Trust future messages that use the right company logo.',[-20,0,-20],'lost','A second false message passes through. A logo does not prove identity.']
      ]]
    }},
  {name:'The checkout outage',company:'Orchard Tickets',term:'Service outage',definition:'A service is too slow or unavailable. The cause could be a fault, a traffic surge or an incident.',
    lesson:'Keep essential functions available, check the cause with the service team and verify payments before reopening.',
    scenes:{
      start:['Checkout stops responding','Ticket sales open and the store slows down. Customers see a spinning payment screen. You do not yet know why.',[
        ['Ask users to press Pay repeatedly.',[-10,-30,-20],'payments','Several customers report duplicate receipts. The extra requests add pressure.'],
        ['Announce that a hacker stole customer data.',[-5,-10,-25],'rumour','The claim spreads before there is any evidence of data loss.'],
        ['Pause new payments, show a status message and alert the on-call team.',[10,-8,15],'payments','People stop retrying. The team can investigate traffic and payment records safely.']
      ]],
      rumour:['The support inbox fills up','Customers ask which data was lost. The team has only confirmed an outage.',[
        ['Correct the claim, publish known facts and pause new payments.',[5,10,18],'payments','Support can now give a consistent answer and review pending transactions.'],
        ['Delete every report and say nothing.',[-20,-20,-35],'lost','Customers keep retrying and support loses useful evidence.']
      ]],
      payments:['Some orders are still pending','The provider has restored capacity. Some customers see a charge but have no ticket yet.',[
        ['Match orders with payment records and reopen in stages while monitoring.',[15,25,12],'brief','The team reconciles pending purchases, tests a small batch and confirms the service is stable.'],
        ['Open all sales and tell everyone to pay again.',[-20,-25,-30],'lost','Duplicate charges continue. A fast website alone does not mean the issue is resolved.']
      ]]
    }}
];

const response:Record<string,Scene>={
  brief:['What do you tell people?','Your team has brought the immediate risk under control. The support desk needs a message for affected people.',[
    ['Promise it can never happen again.',[0,0,-24],'review','You cannot guarantee that. The team has to correct the message and share what it actually verified.'],
    ['Share confirmed facts, next steps and the next update time through the responsible team.',[4,4,15],'review','People know what happened, how to get help and when to expect more information.'],
    ['Post private incident records so everyone can investigate.',[-35,0,-30],'lost','The response creates another privacy incident. Records belong with authorised responders.']
  ]],
  review:['Is it safe to close?','The service looks normal. The incident lead asks for your final recommendation.',[
    ['Check recovery, keep a timeline, assign fixes and schedule a follow-up.',[10,10,8],'won','The team confirms recovery, documents lessons and gives each follow-up an owner.'],
    ['Close the case and delete the records.',[-20,0,-20],'lost','The team cannot verify the recovery or investigate if the problem returns.']
  ]]
};
export type Move={scene:string;action:string;consequence:string;impact:Stats};
export type Run={node:string;stats:Stats;history:Move[]};
export const begin=():Run=>({node:'start',stats:[65,80,65],history:[]});
export const scene=(id:number,node:string):Scene|undefined=>cases[id].scenes[node]||response[node];
export function decide(id:number,run:Run,index:number):Run{
  const current=scene(id,run.node);
  if(!current || !current[2][index])return run;
  const [action,impact,next,consequence]=current[2][index];
  const stats=run.stats.map((n,i)=>Math.min(100,Math.max(0,n+impact[i]))) as Stats;
  const move={scene:current[0],action,impact,consequence};
  const node=stats.some(x=>x===0)||(next==='won'&&stats.some(x=>x<40))?'lost':next;
  return {node,stats,history:[...run.history,move]};
}
