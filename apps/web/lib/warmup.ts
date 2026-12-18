export type Prompt = {
  question: string;
  checks: [string,string,string];
  example: string;
};

type Exercise = {
  title: string;
  topic: string;
  opening: Prompt;
  probe: Prompt;
  stretch: Prompt;
};

export const exercises: Exercise[] = [
  {
    title: 'Coding', topic: 'The duplicate ticket',
    opening: {
      question: 'A train has 50,000 passengers. How would you find the first ticket number scanned twice as people board?',
      checks: ['Explain what “first” means in scan order','Describe how to remember earlier tickets','Give the time and space costs'],
      example: 'I walk through scans in order and keep a set of ticket numbers. If the next number is in the set, I return it immediately. Otherwise I add it. If I reach the end, there was no repeat. With a hash set that takes O(n) expected time and O(n) space.'
    },
    probe: {
      question: 'The scans arrive as 8, 3, 3, 8. Walk through each scan. Why would sorting the numbers first be risky?',
      checks: ['Track the numbers already seen','Stop at the second 3','Explain how sorting can change the first repeat'],
      example: 'After two scans my set contains 8 and 3. The third scan is 3, so I stop. Sorting happens to give 3 here too, but on 8, 3, 8, 3 it would hide the fact that 8 repeated first.'
    },
    stretch: {
      question: 'Tickets are numbered from 1 to 50,000. The scanner has only 8 KB of spare memory. How would you adapt your solution?',
      checks: ['Map each valid number to one bit','Check the memory calculation','Handle invalid scans separately'],
      example: 'I use 50,000 bits, which is 6,250 bytes. Ticket 1 uses bit 0. I reject values outside the range before indexing, then check the bit and set it if this is the first scan. This keeps the original scan order.'
    }
  },
  {
    title: 'System design', topic: 'The live scoreboard',
    opening: {
      question: 'Ten thousand students open a contest scoreboard at the same time. How would you keep it fast as new solutions arrive?',
      checks: ['Identify what needs to be fresh','Separate scoring from reading the table','Explain what happens after a lost connection'],
      example: 'I would agree on a freshness target first. The judge saves each verdict, then a worker updates a shared ranking. Readers fetch one page at a time. A small update tells them when to refresh. Each page has a version so a reconnecting client can catch up.'
    },
    probe: {
      question: 'A student submits a correct answer. Describe the journey from that one verdict to their friend seeing the updated rank.',
      checks: ['Start from a saved verdict','Update only the affected score','Describe what the friend sees while waiting'],
      example: 'The judge stores a verdict once. A worker updates the student’s entry and publishes a new table version. The friend keeps the previous table with its update time visible while the latest page loads.'
    },
    stretch: {
      question: 'The ranking worker stops for two minutes. How would you protect scores and catch up when it returns?',
      checks: ['Keep a durable source of truth','Make replay safe for duplicates','Tell users when the table is behind'],
      example: 'Verdicts remain in the database. I display the last update time and flag stale standings. When the worker returns it replays from a saved checkpoint, ignoring verdicts already applied. I compare the result with a full recomputation before awarding prizes.'
    }
  },
  {
    title: 'Behavioral', topic: 'A difficult release',
    opening: {
      question: 'Tell me about a time a teammate disagreed with your technical decision. What did you personally do?',
      checks: ['Describe why both options mattered','Name your own action','Give a concrete outcome or lesson'],
      example: 'In our college event app I wanted live updates. A teammate worried about the venue network. I tested both designs on a slow connection and shared the results. We kept a manual refresh option and rehearsed recovery before the event.'
    },
    probe: {
      question: 'Imagine I was that teammate. What would you actually say to invite me into the decision?',
      checks: ['Acknowledge the concern','Propose a small shared test','Agree on a way to choose'],
      example: 'You’re right that a weak connection could leave people looking at old scores. Can we try both versions on the venue Wi-Fi and choose the one that recovers more reliably?'
    },
    stretch: {
      question: 'Suppose the team chose your idea and it failed in production. What would you do in the first hour?',
      checks: ['Protect affected users first','Take responsibility and communicate','Choose an observable recovery signal'],
      example: 'I would tell the team what changed and restore the last working version. I would share a brief update with affected users and check that error rates and successful refreshes returned to normal. Then I would document the failure with the team.'
    }
  }
];
