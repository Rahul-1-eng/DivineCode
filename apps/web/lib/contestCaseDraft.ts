export type CaseDraft={ input:string;expectedOutput:string;explanation:string;reviewed:boolean };
export function readCaseDrafts(response:any):CaseDraft[] {
 if(response?.draftOnly!==true||response?.requiresReview!==true||!Array.isArray(response.testcases))throw new Error('Draft preview is unavailable.');
 return response.testcases.slice(0,20).filter((v:any)=>typeof v?.input==='string'&&typeof v.expectedOutput==='string').map((v:any)=>({input:v.input,expectedOutput:v.expectedOutput,explanation:typeof v.explanation==='string'?v.explanation:'',reviewed:false}));
}
export function editCaseDraft(row:CaseDraft,patch:Partial<CaseDraft>):CaseDraft {
 return {...row,...patch,...(('input' in patch||'expectedOutput' in patch)?{reviewed:false}:{})};
}
export function reviewedCasePayload(rows:CaseDraft[]) {
 return rows.filter(row=>row.reviewed&&row.expectedOutput.trim()).map(({input,expectedOutput})=>({input,expectedOutput,isPublic:false}));
}
