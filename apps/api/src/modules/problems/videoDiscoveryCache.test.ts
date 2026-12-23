import {discoverVideos,videoDiscoveryKey} from './videoDiscoveryCache';
test('deduplicates simultaneous discovery and reuses bounded result cache',async()=>{
 const load=jest.fn(async()=>[{videoId:'abcdefghijk',title:'Tutorial'},{videoId:'bad',title:'Bad'}]);
 const [a,b]=await Promise.all([discoverVideos('Graph fixture test',load),discoverVideos('  GRAPH fixture test ',load)]);
 expect(a).toEqual([{videoId:'abcdefghijk',title:'Tutorial'}]);expect(a).toEqual(b);expect(load).toHaveBeenCalledTimes(1);await discoverVideos('graph fixture test',load);expect(load).toHaveBeenCalledTimes(1);
});
test('invalid and oversized query never calls provider',async()=>{const load=jest.fn();expect(videoDiscoveryKey('x'.repeat(241))).toBeNull();expect(await discoverVideos('   ',load)).toEqual([]);expect(load).not.toHaveBeenCalled();});

test('recent and relevance have separate caches; only safe preview and metadata survive',async()=>{
 const valid='https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',load=jest.fn(async()=>[{videoId:'abcdefghijk',title:'Lesson',thumbnailUrl:valid,channelTitle:'Channel',publishedAt:'2026-12-21T00:00:00Z'},{videoId:'zzzzzzzzzzz',title:'other',thumbnailUrl:'https://evil.example/unsafe',publishedAt:'bad'}]);
 const a=await discoverVideos('fixture metadata',load,'recent');
 expect(a).toEqual([{videoId:'abcdefghijk',title:'Lesson',thumbnailUrl:valid,channelTitle:'Channel',publishedAt:'2026-12-21T00:00:00.000Z'},{videoId:'zzzzzzzzzzz',title:'other'}]);
 await discoverVideos('fixture metadata',load,'relevance');await discoverVideos('fixture metadata',load,'recent');
 expect(load).toHaveBeenCalledTimes(2);
});
