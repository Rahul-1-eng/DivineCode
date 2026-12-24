import {problemDifficultyDisplay} from './problemDifficultyDisplay';
test('labels real, estimated, category and unknown separately',()=>{
 expect(problemDifficultyDisplay({rating:1200}).label).toBe('1200 · Stored rating');
 expect(problemDifficultyDisplay({difficultyEvidence:{state:'estimate',estimate:1400,range:[1300,1500]}}).label).toBe('~1400 · Estimated (1300–1500)');
 expect(problemDifficultyDisplay({difficulty:'Hard'}).label).toBe('Hard · Imported category');
 expect(problemDifficultyDisplay({}).label).toContain('insufficient');
 expect(problemDifficultyDisplay({rating:1700,difficultyEvidence:{state:'hidden'}}).label).toBe('Difficulty hidden');
});
