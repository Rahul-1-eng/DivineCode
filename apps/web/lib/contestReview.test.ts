import {reviewAttempts,adviceFor} from './contestReview';

test('counts personal recoveries once, keeps the latest failed submission per unsolved label',()=>{
  const events=[
    ['A','JUDGE_ERROR'],['B','TIME_LIMIT_EXCEEDED'],['C','COMPILATION_ERROR'],
    ['A','ACCEPTED'],['B','WRONG_ANSWER'],['C','ACCEPTED'],['A','WRONG_ANSWER'],
    ['B','PENDING'],['C','ACCEPTED'],['D','SKIPPED']
  ].map(([label,verdict])=>({label,verdict}));
  expect(reviewAttempts(events)).toEqual({atFirst:1,recovered:1,open:[4]});
  expect(adviceFor('TIME_LIMIT_EXCEEDED').pattern).toBe('window');
  expect(adviceFor('SKIPPED').pattern).toBeUndefined();
});
