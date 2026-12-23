jest.mock('../../prisma/client',()=>({prisma:{submission:{findFirst:jest.fn()}}}));
import {prisma} from '../../prisma/client';
import {loadSubmissionReceipt} from './submissionReceipt';
const find=prisma.submission.findFirst as jest.Mock;
beforeEach(()=>find.mockReset());
test('receipt query requires authenticated identity and bounded identifier',async()=>{
 for(const id of ['', 'x'.repeat(129)])expect(await loadSubmissionReceipt('owner',id)).toBeNull();
 expect(await loadSubmissionReceipt(undefined,'sub')).toBeNull();expect(find).not.toHaveBeenCalled();
});
test('restricts result to owner and selects only safe receipt fields',async()=>{
 const x={id:'sub',status:'FINISHED',verdict:'ACCEPTED',contestId:'c',contestProblemId:'p',createdAt:new Date(),judgedAt:new Date()};
 find.mockResolvedValueOnce(x).mockResolvedValueOnce(null);
 expect(await loadSubmissionReceipt('owner','sub')).toEqual(x);
 expect(find).toHaveBeenLastCalledWith({where:{id:'sub',userId:'owner'},select:{id:true,status:true,verdict:true,contestId:true,contestProblemId:true,createdAt:true,judgedAt:true}});
 expect(await loadSubmissionReceipt('outsider','sub')).toBeNull();expect(find).toHaveBeenLastCalledWith(expect.objectContaining({where:{id:'sub',userId:'outsider'}}));
});
