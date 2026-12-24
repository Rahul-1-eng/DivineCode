import {applyExtraction,authoredImageSource,blankQuestion,formatStatement,plainStatement,publishedQuestionCases,questionIssue,readExtractedQuestion} from './questionBuilder';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
test('structured draft escapes author text, preserving comparison operators in plain preview',()=>{
 const description=formatStatement({statement:'Input < 3 && x > y',inputFormat:'n\nvalues',outputFormat:'answer',constraints:'1 <= n'});
 expect(description).toContain('&lt; 3 &amp;&amp;');expect(description).not.toContain('< 3');expect(plainStatement(description)).toContain('Input < 3 && x > y');
});
test('validation requires reviewed complete tests, but allows empty stdin and excludes empty rows',()=>{
 const draft={...blankQuestion(),title:'Test',description:'Return one.',reviewed:true,tests:[{input:'',expectedOutput:'1',isPublic:true}]};
 expect(questionIssue(draft,true)).toBeUndefined();expect(questionIssue({...draft,reviewed:false},true)).toMatch(/Confirm/);
 expect(questionIssue({...draft,tests:[{input:'4',expectedOutput:'',isPublic:true}]},true)).toMatch(/expected output/);
 expect(questionIssue({...draft,imageUrl:png},false)).toMatch(/member account/);
});
test('extraction is a separate validated draft and applying only adds public examples, resets review',()=>{
 const input={title:'Recovered',statement:'Transcribed',inputFormat:'n',outputFormat:'sum',constraints:'n>=1',examples:[{input:'1',output:'2'}],warnings:['Check symbols']};
 const d=readExtractedQuestion(input)!;expect(d).toBeDefined();
 expect(readExtractedQuestion({...input,examples:[{input:'x',output:3}]})).toBeUndefined();
 const current={...blankQuestion(),title:'Manual',reviewed:true,tests:[{input:'secret',expectedOutput:'9',isPublic:false}]};
 const result=applyExtraction(current,d);
 expect(current.title).toBe('Manual');expect(result.title).toBe('Recovered');expect(result.reviewed).toBe(false);
 expect(result.tests).toEqual([{input:'secret',expectedOutput:'9',isPublic:false},{input:'1',expectedOutput:'2',isPublic:true}]);
});
test('only bounded raster data may enter the image display path',()=>{
 expect(authoredImageSource(png)).toBe(png);
 for(const bad of ['https://example.invalid/p.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,YWJjZA==','data:image/png;base64,'+'iVBORw0KGgo'+'A'.repeat(600000)])expect(authoredImageSource(bad)).toBeUndefined();
});

test('explicit empty outputs publish exact empty text, and untouched blank rows disappear',()=>{
 const draft={...blankQuestion(),title:'No output',description:'Read an integer and stop.',reviewed:true,tests:[
  {input:'',expectedOutput:'',isPublic:true},
  {input:'',expectedOutput:'',isPublic:false,emptyOutput:true}
 ]};
 expect(questionIssue(draft,true)).toBeUndefined();
 expect(publishedQuestionCases(draft.tests)).toEqual([{input:'',expectedOutput:'',isPublic:false}]);
 expect(questionIssue({...draft,tests:[{input:'42',expectedOutput:'',isPublic:true}]},true)).toMatch(/expected output/);
});
test('OCR bounds match the server and incomplete extracted examples require review',()=>{
 const good={title:'T',statement:'S'.repeat(12000),inputFormat:'I'.repeat(3000),outputFormat:'O',constraints:'C',examples:[{input:'1',output:''}],warnings:['Review empty output']};
 expect(readExtractedQuestion(good)).toBeDefined();
 for(const bad of [{...good,statement:''},{...good,statement:'X'.repeat(12001)},{...good,inputFormat:'X'.repeat(3001)},{...good,examples:Array(6).fill({input:'1',output:'2'})},{...good,warnings:['X'.repeat(401)]}])expect(readExtractedQuestion(bad)).toBeUndefined();
 const d=applyExtraction(blankQuestion(),readExtractedQuestion(good)!);
 expect(d.tests).toEqual([{input:'1',expectedOutput:'',isPublic:true}]);
 expect(questionIssue({...d,reviewed:true},true)).toMatch(/expected output/);
});

import {appendReviewedCandidateJson} from './questionBuilder';
test('candidate JSON append is strict, preserves existing cases and resets review',()=>{
 const original={...blankQuestion(),reviewed:true,tests:[{input:'first',expectedOutput:'1',isPublic:true}]};
 const candidate={input:'',expectedOutput:'2',isPublic:false};
 const changed=appendReviewedCandidateJson(original,JSON.stringify([candidate]));
 expect(changed.tests).toEqual([...original.tests,candidate]);expect(changed.reviewed).toBe(false);expect(original.reviewed).toBe(true);
 for(const invalid of ['not json','{}','[]',JSON.stringify([{...candidate,isPublic:true}]),JSON.stringify([{...candidate,input:'first'}]),JSON.stringify([candidate,{...candidate,expectedOutput:'3'}]),JSON.stringify([{...candidate,expectedOutput:'x'.repeat(4097)}]),JSON.stringify([{...candidate,extra:true}])])expect(()=>appendReviewedCandidateJson(original,invalid)).toThrow();
 expect(()=>appendReviewedCandidateJson({...original,tests:Array(100).fill(original.tests[0])},JSON.stringify([candidate]))).toThrow(/100 total/);
});
