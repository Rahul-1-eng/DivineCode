const features = [
  {title:"DivineVerse",href:"/divineverse",text:"Explore an original 3D learning campus, complete knowledge missions and enter real practice tools."},
  {title:"Daily motivation",href:"/motivation",text:"Original illustrated daily stories, captions, reflection and one focused practice action."},
  {title:"Career Compass",href:"/career",text:"Build a role-based career preparation plan, review private judged evidence, and copy a consent-based summary."},
  {title:"Engineering Studio",href:"/studio",text:"Watch original narrated engineering videos, explore interactive architecture diagrams and prepare for interview skills."},
  {title:"Daily Arena",href:"/daily-arena",text:"Solve a free daily algorithm puzzle, build a private streak and share the same challenge with a friend."},
  {title:'Brahmastras',href:'/brahmastras',text:'Watch algorithms move, ask Krishna for a hint and test yourself in Arjun’s three-question sprint.'},
  {title:'Incident room',href:'/incident-room',text:'Lead a response team or practise solo. Read clues, vote on actions and see what happens next.'},
  {title:'Résumé review',href:'/resume',text:'Check your résumé against a job description and explore the Hiring Agent internship rubric.'},
  { title: 'Coding clubs', href: '/clubs', text: 'Create a private practice group, share challenges and follow community ratings.' },
  { title: 'Daily practice', href:'/training', text:'Pick a topic, revisit missed problems and turn your practice set into a contest.' },
  { title: 'Project Mentor', href: '/project-mentor', text: 'Turn any topic into a guided project with milestones, narrated lessons and practical checks.' },
  { title: 'Live AI Recruiter', href: '/recruiter', text: 'Practice structured interview rounds and review feedback on your performance.' },
  { title: 'Verified Contests', href: '/contests', text: 'Join coding contests, solve curated problems, and follow live standings.' },
  { title: 'Interview Tracks', href: '/interview', text: 'Practice curated multi-format technical interview tracks.' },
  { title: 'Create Mashups', href: '/contests/create', text: 'Build custom contests from coding problems for your team or community.' },
  { title: 'Duel Arena', href: '/duel', text: 'Challenge another coder or practice with a bot in quick problem-solving rounds.' },
  { title: 'AI Avatar Practice', href: '/practice', text: 'Work through coding problems with hints and complexity analysis tools.' },
  { title: 'Real Recruiter Sessions', href: '/recruiter/book', text: 'Explore paid one-to-one mock interview sessions with human recruiters.' },
  { title: 'Community Tutorials', href: '/community', text: 'Explore programming walkthroughs and explanations shared by the community.' },
  { title: 'Execution Judge', href: '/judge', text: 'Run code snippets and check solutions in supported programming languages.' }
];

const flagshipFeatureOrder = ['DivineVerse', 'Daily Arena', 'Engineering Studio', 'Daily practice', 'Verified Contests', 'Duel Arena', 'Live AI Recruiter'];
export const prioritizedFeatures = process.env.NEXT_PUBLIC_HOME_FLAGSHIP_HIERARCHY_ENABLED === 'false'
  ? features
  : [...features].sort((a, b) => {
    const rank = (title: string) => {
      const position = flagshipFeatureOrder.indexOf(title);
      return position < 0 ? flagshipFeatureOrder.length : position;
    };
    return rank(a.title) - rank(b.title);
  });


export const groups:Record<string,string[]>={
  Learn:['/divineverse','/motivation','/studio','/daily-arena','/brahmastras','/training','/practice','/project-mentor','/judge','/incident-room'],
  Compete:['/contests','/contests/create','/duel'],
  Career:['/career','/studio','/recruiter','/resume','/interview','/recruiter/book'],
  Together:['/daily-arena','/clubs','/community','/incident-room','/duel']
};
export const destinations=[...prioritizedFeatures,
  {title:'Free interview warm-up',href:'/recruiter/warmup',text:'Try a timed question with guided follow-ups, without signing in.'},
  {title:'Connection check',href:'/status',text:'API status and account access'},
  {title:'Leaderboard',href:'/leaderboard',text:'Ratings'},
  {title:'My profile',href:'/profile',text:'Settings and activity'}
];
export const searchKey=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
