import data from './studioLessons.json';

export type Scene={title:string; active:number[]; from:number; to:number; caption:string; narration:string};
export type Lesson={id:string; title:string; category:string; description:string; nodes:string[]; scenes:Scene[]; question:string; options:string[]; answer:number; explanation:string; source:{label:string;url:string}};
export const lessons:Lesson[]=data;
export function checkLesson(lesson:Lesson,choice:number){return Number.isInteger(choice)&&choice>=0&&choice<lesson.options.length&&choice===lesson.answer;}
export const careerSources=[
  {title:'Microsoft technical interviewing',url:'https://careers.microsoft.com/v2/global/en/hiring-tips/technical-interviewing',summary:'Emphasizes explaining reasoning, coding, testing and design.'},
  {title:'Amazon software development interview topics',url:'https://www.amazon.jobs/content/en-gb/how-we-hire/interview-prep/software-development-topics',summary:'Covers fundamental CS topics, practical coding and system design; confirm the expectations of your role.'},
  {title:'Microsoft student interviewing',url:'https://careers.microsoft.com/v2/global/en/hiring-tips/student-interviewing',summary:'Student interviews may include technical questions, behavioral examples and a portfolio or project.'},
  {title:'World Economic Forum: Future of Jobs 2025',url:'https://www.weforum.org/publications/the-future-of-jobs-report-2025',summary:'Employer survey identifies growing importance of AI, data, cybersecurity and technology literacy, alongside analytical thinking.'}
];
export const careers=[
  {id:'sde',title:'Software engineering intern',skills:['DSA and complexity','Testing edge cases','Clear explanation','One demonstrated project'],evidence:'Show a working problem solution, explain time and space, and walk through your own project decisions.',href:'/training',label:'Build a coding practice set'},
  {id:'backend',title:'Backend & platform engineer',skills:['APIs and data modeling','Caching and queues','Failure recovery','Observability'],evidence:'Show how a request flows, how failures are retried safely, what you measure and how you test.',href:'/project-mentor',label:'Plan a backend project'},
  {id:'ai',title:'AI engineering',skills:['Retrieval and evaluation','Grounding and privacy','Latency and cost budgets','Honest limitations'],evidence:'Show a reproducible evaluation, source verification, failure case and measured comparison, not just a chatbot demo.',href:'/project-mentor',label:'Plan an AI project'},
  {id:'security',title:'Security & reliability',skills:['Threat modeling','Incident reasoning','Access control','Testing and recovery'],evidence:'Document defensive controls, simulate safe incidents, and explain how you would catch and recover from failures.',href:'/incident-room',label:'Practice a defensive incident'}
];
