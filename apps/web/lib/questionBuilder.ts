export const MAX_QUESTION_IMAGE_BYTES=384*1024;
export type QuestionCase={input:string;expectedOutput:string;isPublic:boolean;emptyOutput?:boolean};
export type QuestionDraft={title:string;description:string;timeLimit:number;tests:QuestionCase[];imageUrl:string;reviewed:boolean};
export type StatementSections={statement:string;inputFormat:string;outputFormat:string;constraints:string};
export type ExtractedQuestion=StatementSections&{title:string;examples:{input:string;output:string}[];warnings:string[]};
export const blankCase=():QuestionCase=>({input:'',expectedOutput:'',isPublic:true});
export const blankSections=():StatementSections=>({statement:'',inputFormat:'',outputFormat:'',constraints:''});
export const blankQuestion=():QuestionDraft=>({title:'',description:'',timeLimit:0,tests:[blankCase()],imageUrl:'',reviewed:false});

const escape=(s:string)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
export function formatStatement(s:StatementSections){
 return ([['Problem statement',s.statement],['Input',s.inputFormat],['Output',s.outputFormat],['Constraints',s.constraints]] as const)
   .filter(([,value])=>value.trim()).map(([title,value])=>'<h3>'+title+'</h3><p>'+escape(value.trim()).replace(/\n/g,'<br>')+'</p>').join('\n');
}
export function plainStatement(html:string){
 return html.replace(/<br\s*\/?\s*>|<\/(?:p|div|h[1-6]|li|pre)>/gi,'\n')
 .replace(/<[^>]*>/g,'').replace(/&(?:lt|gt|amp|quot|#39|nbsp);/g,x=>({'&lt;':'<','&gt;':'>','&amp;':'&','&quot;':'"','&#39;':"'",'&nbsp;':' '}[x]||x)).trim();
}
export function authoredImageSource(raw:unknown):string|undefined{
 if(typeof raw!=='string'||raw.length>Math.ceil(MAX_QUESTION_IMAGE_BYTES/3)*4+23)return;
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
 if(!match||match[2].length%4!==0)return;
 // These are only exact raster data URLs. API checks signatures, dimensions and canonical encoding.
 if(match[1]==='png'&&!match[2].startsWith('iVBORw0KGgo'))return;
 if(match[1]==='jpeg'&&!match[2].startsWith('/9j/'))return;
 return raw;
}
export function validQuestionCases(rows:QuestionCase[]){
 return rows.filter(c=>c.emptyOutput===true||c.input.trim()!==''||c.expectedOutput.trim()!=='');
}
export function publishedQuestionCases(rows:QuestionCase[]){return validQuestionCases(rows).map(c=>({input:c.input,expectedOutput:c.emptyOutput?'':c.expectedOutput,isPublic:c.isPublic}));}
export function questionIssue(d:QuestionDraft,member:boolean):string|undefined{
 if(!d.title.trim()||d.title.length>180)return 'Enter a title of 1–180 characters.';
 if(!plainStatement(d.description)||d.description.length>24000)return 'Enter a readable problem statement (up to 24,000 characters).';
 if(!Number.isInteger(d.timeLimit)||d.timeLimit<0||d.timeLimit>86400)return 'Enter whole seconds between 0 and 86,400.';
 if(d.tests.length>100)return 'Use at most 100 test cases.';
 const cases=validQuestionCases(d.tests);
 if(!cases.length||cases.some(c=>(!c.emptyOutput&&!c.expectedOutput.trim())||c.input.length>64000||c.expectedOutput.length>64000))return 'Add at least one reviewed case with an expected output, or explicitly mark intentional empty output. Complete each nonempty case; empty input is allowed.';
 if(d.imageUrl&&(!member||!authoredImageSource(d.imageUrl)))return 'A member account and a valid image are required for image attachments.';
 if(!d.reviewed)return 'Confirm that you have reviewed the problem and expected outputs.';
}
export function readExtractedQuestion(raw:unknown):ExtractedQuestion|undefined{
 if(!raw||typeof raw!=='object')return;
 const r=raw as Record<string,unknown>;
 if(typeof r.title!=='string'||r.title.length>180||typeof r.statement!=='string'||!r.statement.trim())return;
 for(const key of ['statement','inputFormat','outputFormat','constraints'] as const)if(typeof r[key]!=='string'||(r[key] as string).length>(key==='statement'?12000:3000))return;
 if(!Array.isArray(r.examples)||r.examples.length>5||!r.examples.every(e=>e&&typeof e.input==='string'&&e.input.length<=2000&&typeof e.output==='string'&&e.output.length<=2000))return;
 if(!Array.isArray(r.warnings)||r.warnings.length>8||!r.warnings.every(w=>typeof w==='string'&&w.length<=400))return;
 return {title:r.title,statement:r.statement as string,inputFormat:r.inputFormat as string,outputFormat:r.outputFormat as string,constraints:r.constraints as string,examples:r.examples.map(e=>({input:e.input,output:e.output})),warnings:r.warnings as string[]};
}
export function applyExtraction(value:QuestionDraft,draft:ExtractedQuestion):QuestionDraft{
 const tests=[...validQuestionCases(value.tests),...draft.examples.filter(e=>e.input.trim()||e.output.trim()).map(e=>({input:e.input,expectedOutput:e.output,isPublic:true}))].slice(0,100);
 return {...value,title:draft.title.trim()||value.title,description:formatStatement(draft),reviewed:false,tests:tests.length?tests:[blankCase()]};
}

// Imported AI candidates are local editable drafts, not verified/published tests.
export function appendReviewedCandidateJson(value:QuestionDraft,text:string):QuestionDraft{
 if(text.length>300000)throw Error('Paste at most 300,000 characters of candidate JSON.');
 let parsed:unknown;try{parsed=JSON.parse(text);}catch{throw Error('Paste a valid JSON array of reviewed candidate cases.');}
 if(!Array.isArray(parsed)||!parsed.length||parsed.length+value.tests.length>100)throw Error('Add 1–100 cases without exceeding 100 total existing and imported cases.');
 const seen=new Set(validQuestionCases(value.tests).map(row=>row.input));
 const append:QuestionCase[]=[];
 const bounded=(str:unknown):str is string=>typeof str==='string'&&!str.includes('\0')&&new TextEncoder().encode(str).length<=4096;
 for(const row of parsed){
  if(!row||typeof row!=='object'||Object.keys(row).length!==3||!bounded(row.input)||!bounded(row.expectedOutput)||!row.expectedOutput.trim()||row.isPublic!==false)throw Error('Each candidate must contain input, nonempty expectedOutput and isPublic:false, within 4 KB per field.');
  if(seen.has(row.input))throw Error('Duplicate or conflicting input found. Resolve it before importing.');
  seen.add(row.input);append.push({input:row.input,expectedOutput:row.expectedOutput,isPublic:false});
 }
 return {...value,tests:[...value.tests,...append],reviewed:false};
}
