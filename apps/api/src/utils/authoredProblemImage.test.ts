import {validateAuthoredProblemImage} from './authoredProblemImage';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
test('valid PNG attachment is accepted in canonical bounded form',()=>{
 expect(validateAuthoredProblemImage(png)).toBe(png);
});
test('rejects links, SVG, malformed/truncated/mime mismatched and oversized data',()=>{
 for(const invalid of ['https://example.org/x.png','data:image/svg+xml;base64,PHN2Zz4=','data:image/png;base64,AAAA','data:image/png;base64,iVBORw0KGgo=','data:image/jpeg;base64,'+png.split(',')[1],png+'\n','data:image/png;base64,'+'A'.repeat(600000)])expect(validateAuthoredProblemImage(invalid)).toBeNull();
});
test('rejects unbounded declared dimensions even for small payload',()=>{
 const data=Buffer.from(png.split(',')[1],'base64');data.writeUInt32BE(99999,16);
 expect(validateAuthoredProblemImage('data:image/png;base64,'+data.toString('base64'))).toBeNull();
 const jpeg=Buffer.from('ffd8ffc00008080001000101ffd9','hex');
 expect(validateAuthoredProblemImage('data:image/jpeg;base64,'+jpeg.toString('base64'))).not.toBeNull();
 jpeg.writeUInt16BE(2000,7);expect(validateAuthoredProblemImage('data:image/jpeg;base64,'+jpeg.toString('base64'))).toBeNull();
});
