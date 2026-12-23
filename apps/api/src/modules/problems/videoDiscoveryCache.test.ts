import {discoverVideos,videoDiscoveryKey} from './videoDiscoveryCache';
test('deduplicates simultaneous discovery and reuses bounded result cache',async()=>{
 const load=jest.fn(async()=>[{videoId:'abcdefghijk',title:'Tutorial'},{videoId:'bad',title:'Bad'}]);
 const [a,b]=await Promise.all([discoverVideos('Graph fixture test',load),discoverVideos('  GRAPH fixture test ',load)]);
 expect(a).toEqual([{videoId:'abcdefghijk',title:'Tutorial'}]);expect(a).toEqual(b);expect(load).toHaveBeenCalledTimes(1);await discoverVideos('graph fixture test',load);expect(load).toHaveBeenCalledTimes(1);
});
test('invalid and oversized query never calls provider',async()=>{const load=jest.fn();expect(videoDiscoveryKey('x'.repeat(241))).toBeNull();expect(await discoverVideos('   ',load)).toEqual([]);expect(load).not.toHaveBeenCalled();});
