import {remoteContestCover} from './contestCover';
import {coverDataSource,MAX_CONTEST_COVER_BYTES} from './localRaster';
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
test('cover requests use only trusted own API IDs and validated revision; draft owner is private',()=>{
 const metadata={id:'test/id',hasCustomCover:true,coverRevision:'rev-1'};
 expect(remoteContestCover({...metadata,status:'RUNNING'})).toEqual({path:'/api/v2/contests/test%2Fid/cover?rev=rev-1',private:false});
 expect(remoteContestCover({...metadata,status:'DRAFT'})).toBeUndefined();
 expect(remoteContestCover({...metadata,status:'DRAFT',canManage:true})?.private).toBe(true);
 expect(remoteContestCover({...metadata,hasCustomCover:false,status:'RUNNING'})).toBeUndefined();
 expect(remoteContestCover({...metadata,coverRevision:'https://x',status:'RUNNING'})).toBeUndefined();
});
test('local cover preview accepts only bounded canonical raster shape, not arbitrary URLs',()=>{
 expect(coverDataSource(png)).toBe(png);
 expect(MAX_CONTEST_COVER_BYTES).toBe(128*1024);
 expect(coverDataSource('https://example.invalid/art.png')).toBeUndefined();
 expect(coverDataSource('data:image/svg+xml;base64,PHN2Zz4=')).toBeUndefined();
 expect(coverDataSource('data:image/png;base64,'+'iVBORw0KGgo'+'A'.repeat(200000))).toBeUndefined();
});
