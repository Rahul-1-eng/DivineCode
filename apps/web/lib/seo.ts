export interface PageMetadata {
  title: string;
  description: string;
  canonical: string;
  image: string;
  indexable: boolean;
}

const PAGE_METADATA: Record<string, { title: string; description: string; indexable?: boolean }> = {
  '/divineverse':{title:'DivineVerse · Interactive learning campus',description:'Explore a fictional university district, solve original knowledge missions and visit real DivineCode practice tools.'},
  '/motivation':{title:'Daily motivation · Small stories, lasting courage',description:'Watch original illustrated motivational films and reflect on one practical step for sustainable coding practice.'},
  '/career':{title:'Career Compass · Private Preparation',description:'Prepare for software, AI and platform engineering interviews using a role-based checklist and private coding evidence.',indexable:false},
  '/studio':{title:'Engineering Studio · Visual System Design and AI',description:'Watch original narrated micro-lessons, explore interactive system design and AI diagrams, and practise recruiter-aligned interview skills.'},
  '/daily-arena':{title:'Free Daily Coding Challenge',description:'Solve a fresh algorithm puzzle every day, from beginner to advanced. Learn the reasoning, build a private streak and challenge friends.'},
  '/brahmastras':{title:'Brahmastras · Interactive algorithms',description:'Practise six coding patterns with guided visual walkthroughs, timed sprints and individual review reminders.'},
  '/status':{title:'Connection check',description:'Check API compatibility and your interview access.',indexable:false},
  '/incident-room':{title:'Incident room',description:'Learn to respond to six fictional security incidents. Every choice affects safety, service and trust.'},
  '/resume':{title:'Résumé review',description:'Check résumé readability, compare job keywords and practise with an internship rubric.'},
  '/clubs':{title:'Coding clubs',description:'Organise private practice challenges for a group.',indexable:false},
  '/project-mentor': { title: 'Project Mentor and Guided Learning', description: 'Plan an original technical project with step-by-step guidance, architecture, practical checkpoints and narrated lessons.' },
  '/': {
    title: 'Competitive Programming, Contests & AI Interviews',
    description: 'Practice data structures and algorithms, join coding contests and duels, and prepare for technical interviews with DivineCode.'
  },
  '/training': {
    title: 'Daily practice and contest review',
    description: 'Build a Codeforces practice set by topic and difficulty, revisit missed problems and train with friends.'
  },
  '/practice': {
    title: 'DSA Practice and Coding Challenges',
    description: 'Practice data structures and algorithms with coding challenges, guided hints, and a browser-based coding workspace.'
  },
  '/practice/demo': {
    title: 'Sample DSA Practice Problem',
    description: 'Explore a read-only sample coding problem and experience the DivineCode practice workspace.'
  },
  '/contests': {
    title: 'Live and Upcoming Coding Contests',
    description: 'Find coding contests, compete with other programmers, and review contest standings on DivineCode.'
  },
  '/contests/create': {
    title: 'Create a Coding Contest',
    description: 'Create and configure a coding contest for your team or community.',
    indexable: false
  },
  '/contests/demo': {
    title: 'Sample Coding Contest',
    description: 'Preview a read-only sample contest, its problems, and an example ranklist on DivineCode.'
  },
  '/duel': {
    title: 'Real-Time Coding Duels',
    description: 'Challenge another programmer or practice against a bot in real-time coding and problem-solving duels.'
  },
  '/interview': {
    title: 'Technical Interview Practice',
    description: 'Prepare for technical interviews with structured programming practice and interview tracks.'
  },
  '/community': {
    title: 'Programming Community and Tutorials',
    description: 'Explore programming tutorials, explanations, and learning resources shared by the DivineCode community.'
  },
  '/live': {
    title: 'DivineLive Coding Streams',
    description: 'Watch and share live coding sessions with the DivineCode community.'
  },
  '/leaderboard': {
    title: 'Competitive Programming Leaderboard',
    description: 'Browse the DivineCode competitive programming leaderboard and compare community ratings.'
  },
  '/recruiter': {
    title: 'AI Mock Interviews and Recruiter Sessions',
    description: 'Prepare for technical interviews with AI mock interviews and explore sessions with human recruiters.'
  },
  '/recruiter/warmup': {
    title: 'Free Interview Warm-up',
    description: 'Rehearse a coding, system design or behavioral answer with a timer and guided follow-up questions.'
  },
  '/recruiter/book': {
    title: 'Book a Recruiter Interview',
    description: 'Explore scheduling and booking options for a DivineCode recruiter interview.',
    indexable: false
  },
  '/recruiter/call': {
    title: 'Live Interview Room',
    description: 'Private live interview room on DivineCode.',
    indexable: false
  },
  '/recruiter/report': {
    title: 'Interview Debrief',
    description: 'Private interview report and feedback on DivineCode.',
    indexable: false
  },
  '/recruiter/session': {
    title: 'AI Interview Session',
    description: 'Private AI interview preparation session on DivineCode.',
    indexable: false
  },
  '/interview/add': {
    title: 'Contribute an Interview Question',
    description: 'Contribute a programming interview question to DivineCode.',
    indexable: false
  },
  '/signin': {
    title: 'Sign in',
    description: 'Sign in to DivineCode to practice, compete in contests, and track your programming progress.',
    indexable: false
  },
  '/profile': {
    title: 'Your Coding Profile',
    description: 'Review your DivineCode profile, coding activity, and contest history.',
    indexable: false
  },
  '/admin': {
    title: 'Platform Administration',
    description: 'DivineCode platform administration.',
    indexable: false
  },
  '/judge': {
    title: 'Online Code Judge',
    description: 'Run code and practice programming problems with the DivineCode online judge.',
    indexable: false
  },
  '/forgot-password': {
    title: 'Reset your password',
    description: 'Request a password reset for your DivineCode account.',
    indexable: false
  },
  '/reset-password': {
    title: 'Create a new password',
    description: 'Set a new password for your DivineCode account.',
    indexable: false
  },
  '/coins': {
    title: 'Coins and Account Balance',
    description: 'Manage your DivineCode account coin balance and purchases.',
    indexable: false
  },
  '/submit': {
    title: 'Submit a Solution',
    description: 'Submit a programming solution for judging on DivineCode.',
    indexable: false
  }
};

const DYNAMIC_PAGE_METADATA: Array<{
  matches: (pathname: string) => boolean;
  title: string;
  description: string;
  indexable?: boolean;
}> = [
  {
    matches: (pathname) => /^\/u\/[^/]+$/.test(pathname),
    title: 'Coder Profile',
    description: 'View a programmer’s public coding activity, contest results, and profile on DivineCode.'
  },
  {
    matches: (pathname) => /^\/contests\/[^/]+\/problems\/[^/]+$/.test(pathname),
    title: 'Contest Problem',
    description: 'Read the problem statement and submit a solution in a DivineCode coding contest.',
    indexable: false
  },
  {
    matches: (pathname) => /^\/contests\/[^/]+\/(edit|final)$/.test(pathname),
    title: 'Contest Management and Results',
    description: 'Private contest configuration and results on DivineCode.',
    indexable: false
  },
  {
    matches: (pathname) => /^\/contests\/[^/]+/.test(pathname),
    title: 'Coding Contest',
    description: 'View contest details, problems, participants, and standings on DivineCode.',
    indexable: false
  },
  {
    matches: (pathname) => /^\/practice\/[^/]+$/.test(pathname),
    title: 'Coding Practice Problem',
    description: 'Practice a data structures and algorithms problem in the DivineCode coding workspace.'
  },
  {
    matches: (pathname) => /^\/live\/[^/]+$/.test(pathname),
    title: 'Live Coding Room',
    description: 'Live coding room on DivineCode.',
    indexable: false
  },
  {
    matches: (pathname) => /^\/recruiter\/(call|report|session)\/[^/]+$/.test(pathname),
    title: 'Private Recruiter Session',
    description: 'Private recruiter session on DivineCode.',
    indexable: false
  }
];

export function getPageMetadata(
  asPath: string,
  siteUrl = 'https://divine-code-web.vercel.app'
): PageMetadata {
  const pathname = `/${asPath.split(/[?#]/, 1)[0].split('/').filter(Boolean).join('/')}`;
  const normalizedPath = pathname === '/' ? pathname : pathname.replace(/\/+$/, '');
  const canonicalPath = normalizedPath.replace(
    /^\/u\/([^/]+)$/i,
    (_match, username: string) => `/u/${username.toLowerCase()}`
  );
  const metadata = PAGE_METADATA[normalizedPath] ||
    DYNAMIC_PAGE_METADATA.find((entry) => entry.matches(normalizedPath)) || {
      title: 'Competitive Programming and Interview Preparation',
      description: 'Practice coding, compete in contests, and prepare for technical interviews with DivineCode.',
      indexable: false
    };
  const origin = siteUrl.replace(/\/+$/, '');
  const canonical = `${origin}${canonicalPath}`;

  return {
    title: `${metadata.title} | DivineCode`,
    description: metadata.description,
    canonical,
    image: `${origin}/logo.png`,
    indexable: metadata.indexable !== false
  };
}
