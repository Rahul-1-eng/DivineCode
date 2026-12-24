import {readCaseDrafts,editCaseDraft,reviewedCasePayload} from './contestCaseDraft';
test('rejects legacy mutation result and only copies explicitly reviewed candidates',()=>{
 expect(()=>readCaseDrafts({success:true,generatedCount:1})).toThrow('Draft preview is unavailable.');
 const rows=readCaseDrafts({draftOnly:true,requiresReview:true,testcases:[{input:'',expectedOutput:'1',reviewed:true,isPublic:true,explanation:'sample'}]});
 expect(rows[0].reviewed).toBe(false);expect(reviewedCasePayload(rows)).toEqual([]);
 const reviewed=editCaseDraft(rows[0],{reviewed:true});expect(reviewedCasePayload([reviewed])).toEqual([{input:'',expectedOutput:'1',isPublic:false}]);
 expect(reviewedCasePayload([editCaseDraft(reviewed,{expectedOutput:'2'})])).toEqual([]);
});
