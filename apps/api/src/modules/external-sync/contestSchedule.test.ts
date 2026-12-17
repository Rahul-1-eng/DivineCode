import axios from 'axios';
import { upcomingContests } from './contestSchedule';
jest.mock('axios');
test('one schedule request serves concurrent visitors and expired rounds disappear from cache',async()=>{
  jest.useFakeTimers();
  try {
    const startTimeSeconds=Math.floor(Date.now()/1000)+60;
    (axios.get as jest.Mock).mockResolvedValue({data:{status:'OK',result:[
      {id:123,phase:'BEFORE',name:'Future round',startTimeSeconds},
      {id:120,phase:'FINISHED',name:'Past round',startTimeSeconds:startTimeSeconds-500}
    ]}});
    const [a,b]=await Promise.all([upcomingContests(),upcomingContests()]);
    expect(a.contests).toHaveLength(1);
    expect(a).toEqual(b);
    jest.advanceTimersByTime(61000);
    expect((await upcomingContests()).contests).toHaveLength(0);
    expect(axios.get).toHaveBeenCalledTimes(1);
    (axios.get as jest.Mock).mockRejectedValue(new Error('offline'));
    jest.advanceTimersByTime(300000);
    expect((await upcomingContests()).stale).toBe(true);
    jest.advanceTimersByTime(3600000);
    expect((await upcomingContests()).success).toBe(false);
  } finally {jest.useRealTimers();}
});
