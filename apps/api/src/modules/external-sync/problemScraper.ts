/**
 * Public examples only. Never use another platform's account credentials,
 * cookies, hidden tests, or attempt to defeat blocked external requests.
 */
import axios from 'axios';
import {validateExternalProblemUrl, externalFetchOptions} from '../../utils/externalProblemUrl';
import {safeProblemHtml} from '../../utils/safeProblemHtml';
import * as cheerio from 'cheerio';

export interface ScrapedProblem {
  title: string;
  descriptionHtml: string;
  testcases: {input:string;expectedOutput:string}[];
  platform:'CODEFORCES'|'LEETCODE'|'OTHER';
  originalUrl:string;
  requiresRedirect?:boolean;
  success?:boolean;
}
export function officialLinkProblem(url:string):ScrapedProblem{
  const u=new URL(validateExternalProblemUrl(url)), isCF=u.hostname==='codeforces.com'||u.hostname==='www.codeforces.com',isLC=u.hostname==='leetcode.com'||u.hostname==='www.leetcode.com';
  const slug=u.pathname.match(/^\/problems\/([a-z0-9-]+)\/?$/i)?.[1];
  const cfProblem=u.pathname.match(/^\/(?:problemset\/problem\/(\d+)\/([A-Za-z0-9]+)|contest\/(\d+)\/problem\/([A-Za-z0-9]+))\/?$/);
  const cfTitle=cfProblem?'Codeforces '+(cfProblem[1]||cfProblem[3])+(cfProblem[2]||cfProblem[4]):'Codeforces Problem';
  const title=isLC&&slug?slug.split('-').map(word=>word.charAt(0).toUpperCase()+word.slice(1)).join(' '):isCF?cfTitle:isLC?'LeetCode Problem':'External Problem';
  return {title,descriptionHtml:'',testcases:[],platform:isCF?'CODEFORCES':isLC?'LEETCODE':'OTHER',originalUrl:u.href,success:false,requiresRedirect:true};
}
// Parse explicit, visible sample pairs only; an arbitrary pair of <pre> tags
// is not enough evidence to call content a testcase.
export function parseCodeforcesPublicProblem(html:unknown,url:string):ScrapedProblem{
  const fallback=officialLinkProblem(url);
  if(typeof html!=='string'||!html)return fallback;
  const $=cheerio.load(html), statement=$('.problem-statement').first();
  const title=statement.find('.header .title').first().text().trim();
  if(!statement.length||!title)return fallback;
  // Keep all statement sections, not just the first matching div.
  const raw=statement.children().not('.header,.sample-tests').map((_,el)=>$.html(el)||'').get().join('');
  const descriptionHtml=safeProblemHtml(raw);
  if(!descriptionHtml||!cheerio.load(descriptionHtml)('body').text().trim())return {...fallback,title};
  const sampleText=(element:any)=>{
    const node=$(element), copy=node.clone();
    copy.find('br').replaceWith('\n');
    // Codeforces uses a div per input line in some public examples.
    if(copy.children('div').length) return copy.children('div').map((_,line)=>$(line).text()).get().join('\n').replace(/\r\n/g,'\n').replace(/\n+$/,'');
    return copy.text().replace(/\r\n/g,'\n').replace(/\n+$/,'');
  };
  const testcases:ScrapedProblem['testcases']=[];
  statement.find('.sample-test').each((_,element)=>{
    const ins=$(element).find('.input pre'),outs=$(element).find('.output pre');
    if(ins.length!==outs.length)return;
    ins.each((i,input)=>{
      if(testcases.length>=30)return;
      const output=outs.get(i);if(!output)return;
      const stdin=sampleText(input),expectedOutput=sampleText(output);
      if(stdin.length<=64000&&expectedOutput.length<=64000)testcases.push({input:stdin,expectedOutput});
    });
  });
  return {title,descriptionHtml,testcases,platform:'CODEFORCES',originalUrl:fallback.originalUrl,requiresRedirect:false,success:true};
}
// A public link is not a license to republish a full statement or its tests.
// Only an exact, administrator-reviewed URL with documented reuse permission
// may be imported. No broad host-level permission or logged-in scraping.
export function licensedProblemImportAllowed(url:string){
  let canonical:string;try{canonical=validateExternalProblemUrl(url);}catch{return false;}
  return (process.env.LICENSED_PROBLEM_IMPORT_URLS||'').split(',').some(raw=>{
    if(!raw.trim())return false;
    try{return validateExternalProblemUrl(raw.trim())===canonical;}catch{return false;}
  });
}
export async function scrapeProblemFromUrl(raw:string):Promise<ScrapedProblem>{
  const fallback=officialLinkProblem(raw);
  // LeetCode's terms prohibit automated scraping; and other sites can
  // restrict reuse as well. Use official source links rather than inventing
  // statements or examples from unrelated HTML. No cross-site account access.
  if(fallback.platform!=='CODEFORCES'||!licensedProblemImportAllowed(fallback.originalUrl))return fallback;
  try{
    const {data}=await axios.get(fallback.originalUrl,{...externalFetchOptions,headers:{'User-Agent':'DivineCode public-sample reader'}});
    return parseCodeforcesPublicProblem(data,fallback.originalUrl);
  }catch{return fallback;}
}
