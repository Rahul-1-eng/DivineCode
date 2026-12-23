jest.mock('axios',()=>({__esModule:true,default:{get:jest.fn()}}));
import axios from 'axios';
import {officialVideoSearch,videoSearchEnabled} from './officialVideoSearch';
const original=process.env.YOUTUBE_DATA_API_KEY;
afterEach(()=>{if(original===undefined)delete process.env.YOUTUBE_DATA_API_KEY;else process.env.YOUTUBE_DATA_API_KEY=original; jest.clearAllMocks();});
test('without dedicated key, no external request is made',async()=>{delete process.env.YOUTUBE_DATA_API_KEY;expect(videoSearchEnabled()).toBe(false);expect(await officialVideoSearch('Graph test')).toEqual([]);expect(axios.get).not.toHaveBeenCalled();});
test('valid key uses only documented embeddable search API',async()=>{process.env.YOUTUBE_DATA_API_KEY='fixture-only';(axios.get as jest.Mock).mockResolvedValue({data:{items:[{id:{videoId:'abcdefghijk'},snippet:{title:'Tutorial'}}]}});expect(await officialVideoSearch('Graph test')).toEqual([{videoId:'abcdefghijk',title:'Tutorial'}]);expect(axios.get).toHaveBeenCalledWith('https://youtube.googleapis.com/youtube/v3/search',expect.objectContaining({params:expect.objectContaining({part:'snippet',type:'video',q:'Graph test',videoEmbeddable:'true'})}));});
