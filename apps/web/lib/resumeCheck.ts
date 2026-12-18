// Token boundaries keep Java distinct from JavaScript and SQL distinct from NoSQL.
const skills=['C++','C#','Java','JavaScript','TypeScript','Python','Kotlin','Go','Golang','Rust','SQL','NoSQL','HTML','CSS','React','Next.js','Node.js','Express','Spring Boot','Django','Flask','Angular','Vue','PostgreSQL','MySQL','Redis','MongoDB','GraphQL','REST','gRPC','Git','Linux','Docker','Kubernetes','AWS','Azure','GCP','CI/CD','Kafka','Spark','Terraform','Machine learning','PyTorch','TensorFlow','Data structures','Algorithms','Distributed systems','System design','Testing','Accessibility','Playwright','Jest','Figma','Excel','Tableau','Power BI','Communication','Leadership'];
const aliases:Record<string,string[]>={'Node.js':['nodejs'],'Next.js':['nextjs'],PostgreSQL:['postgres'],React:['reactjs','react.js'],Go:['golang'],'Machine learning':['ML']};
function words(text:string){return ' '+text.toLowerCase().replace(/\.(?![a-z])/g,' ').replace(/[^a-z0-9+#./]+/g,' ')+' ';}
function has(input:string,term:string){return [term,...(aliases[term]||[])].some(t=>input.includes(words(t)));}
export function checkResume(text:string,description:string){
  const content=words(text);
  const job=words(description);
  const requested=skills.filter(s=>s!=='Golang' && has(job,s));
  const found=requested.filter(s=>has(content,s));
  const missing=requested.filter(s=>!has(content,s));
  const checks=[
    {label:'Contact',ok:/\S+@\S+\.\S+/.test(text),hint:'Include a professional email in the main text.'},
    {label:'Readable sections',ok:/\b(experience|projects|education|skills)\b/i.test(text),hint:'Use headings such as Education, Skills and Projects.'},
    {label:'Hands-on work',ok:/\b(built|created|shipped|tested|implemented|designed|developed|reduced|improved|maintained)\b/i.test(text),hint:'Start a project bullet with what you personally built or tested.'},
    {label:'Measured results',ok:/\d[\d,.]*\s*(?:%|x\b|ms\b|users?\b|requests?\b|seconds?\b|tests?\b|hours?\b)/i.test(text),hint:'If you have a verified result, include the number, unit and test conditions.'},
    {label:'Evidence links',ok:/https?:\/\/|github\.com\/|linkedin\.com\/in\//i.test(text),hint:'Add a readable project URL if you have public work to share.'},
  ];
  return {checks,found,missing,requested};
}
