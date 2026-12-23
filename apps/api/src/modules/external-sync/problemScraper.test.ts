import {officialLinkProblem,parseCodeforcesPublicProblem,scrapeProblemFromUrl,licensedProblemImportAllowed} from './problemScraper';
jest.mock('axios',()=>({__esModule:true,default:{get:jest.fn()}}));
import axios from 'axios';
const url='https://codeforces.com/problemset/problem/2128/A';
const previous=process.env.LICENSED_PROBLEM_IMPORT_URLS;
afterEach(()=>{if(previous===undefined)delete process.env.LICENSED_PROBLEM_IMPORT_URLS;else process.env.LICENSED_PROBLEM_IMPORT_URLS=previous;});
test('valid public statement retains sections and paired visible samples',()=>{
  const html='<div class="problem-statement"><div class="header"><div class="title">Problem A</div></div><div><p>Read a value.</p></div><div class="input-specification"><p>Input format.</p></div><div class="sample-tests"><div class="sample-test"><div class="input"><pre><div>3</div><div>1 2 3</div></pre></div><div class="output"><pre>6<br/>7</pre></div><div class="input"><pre></pre></div><div class="output"><pre></pre></div></div></div></div>';
  const p=parseCodeforcesPublicProblem(html,url);
  expect(p.success).toBe(true);expect(p.descriptionHtml).toContain('Input format.');expect(p.testcases).toEqual([{input:'3\n1 2 3',expectedOutput:'6\n7'},{input:'',expectedOutput:''}]);
});
test('blocked document does not turn random HTML into a solved statement',()=>{const p=parseCodeforcesPublicProblem('<h1>Just a moment</h1><pre>not a sample</pre><pre>no</pre>',url);expect(p).toMatchObject({success:false,requiresRedirect:true,testcases:[],descriptionHtml:''});});
test('LeetCode links do not fetch or scrape the source',async()=>{jest.clearAllMocks();const p=await scrapeProblemFromUrl('https://leetcode.com/problems/two-sum/');expect(p).toMatchObject({title:'Two Sum',platform:'LEETCODE',testcases:[],requiresRedirect:true});expect(axios.get).not.toHaveBeenCalled();});
test('network denial stays an honest official source fallback',async()=>{process.env.LICENSED_PROBLEM_IMPORT_URLS=url;(axios.get as jest.Mock).mockRejectedValueOnce(new Error('blocked'));expect(await scrapeProblemFromUrl(url)).toEqual(officialLinkProblem(url));});

test('public source remains link-only unless exact reuse permission is configured',async()=>{delete process.env.LICENSED_PROBLEM_IMPORT_URLS;jest.clearAllMocks();expect(await scrapeProblemFromUrl(url)).toMatchObject({title:'Codeforces 2128A',requiresRedirect:true});expect(axios.get).not.toHaveBeenCalled();process.env.LICENSED_PROBLEM_IMPORT_URLS=url;expect(licensedProblemImportAllowed(url)).toBe(true);expect(licensedProblemImportAllowed(url+'?other=true')).toBe(false);});
