jest.mock('axios',()=>({__esModule:true,default:{get:jest.fn()}}));
import axios from 'axios';
import {officialVideoSearch,videoSearchEnabled} from './officialVideoSearch';
const original=process.env.YOUTUBE_DATA_API_KEY;
afterEach(()=>{if(original===undefined)delete process.env.YOUTUBE_DATA_API_KEY;else process.env.YOUTUBE_DATA_API_KEY=original; jest.clearAllMocks();});
test('without dedicated key, no external request is made',async()=>{delete process.env.YOUTUBE_DATA_API_KEY;expect(videoSearchEnabled()).toBe(false);expect(await officialVideoSearch('Graph test')).toEqual([]);expect(axios.get).not.toHaveBeenCalled();});
test('valid key uses only documented embeddable search API',async()=>{process.env.YOUTUBE_DATA_API_KEY='fixture-only';(axios.get as jest.Mock).mockResolvedValue({data:{items:[{id:{videoId:'abcdefghijk'},snippet:{title:'Tutorial'}}]}});expect(await officialVideoSearch('Graph test')).toEqual([{videoId:'abcdefghijk',title:'Tutorial'}]);expect(axios.get).toHaveBeenCalledWith('https://youtube.googleapis.com/youtube/v3/search',expect.objectContaining({params:expect.objectContaining({part:'snippet',type:'video',q:'Graph test',videoEmbeddable:'true'})}));});

test('recent discovery uses date order and retains official metadata',async()=>{
 process.env.YOUTUBE_DATA_API_KEY='fixture-only';
 const thumbnailUrl='https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg';
 (axios.get as jest.Mock).mockResolvedValue({data:{items:[{id:{videoId:'abcdefghijk'},snippet:{title:'New lesson',thumbnails:{high:{url:thumbnailUrl}},channelTitle:'Channel',publishedAt:'2026-12-21T00:00:00Z'}}]}});
 expect(await officialVideoSearch('Recent DSA','recent')).toEqual([{videoId:'abcdefghijk',title:'New lesson',thumbnailUrl,channelTitle:'Channel',publishedAt:'2026-12-21T00:00:00Z'}]);
 expect(axios.get).toHaveBeenCalledWith('https://youtube.googleapis.com/youtube/v3/search',expect.objectContaining({params:expect.objectContaining({order:'date'})}));
});
