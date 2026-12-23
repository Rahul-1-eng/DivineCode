import {safeProblemSource,youtubeId,videoSearchQuery,problemHasNativeText,normalizePracticeVideos} from './practiceResources';
test('source links allow official exact hosts, HTTPS only',()=>{expect(safeProblemSource('https://codeforces.com/problemset/problem/2128/A')).toBeTruthy();for(const url of ['http://codeforces.com/problemset/problem/2128/A','https://codeforces.com.evil.example/','javascript:alert(1)','https://attacker@codeforces.com/','https://codeforces.com:8888/'])expect(safeProblemSource(url)).toBeUndefined();});
test('native statement rejects missing or link-only placeholder',()=>{expect(problemHasNativeText('<div><a href="https://codeforces.com">View Problem Here</a></div>')).toBe(false);expect(problemHasNativeText('<p>Given an array of n integers, compute its sum.</p>')).toBe(true);});
test('specific problem identity beats a generic title',()=>{const query=videoSearchQuery('Recycling Center','https://codeforces.com/contest/2128/problem/A','CODEFORCES');expect(query).toContain('Codeforces 2128A Recycling Center');});
test('only validated exact Youtube links and opaque video ids accepted',()=>{expect(youtubeId('https://youtu.be/abcdefghijk')).toBe('abcdefghijk');expect(youtubeId('https://www.youtube.com/watch?v=abcdefghijk')).toBe('abcdefghijk');expect(youtubeId('https://evil.example/youtube.com/watch?v=abcdefghijk')).toBeUndefined();expect(youtubeId('https://www.youtube.com/watch?v=abc%3Cscript%3E')).toBeUndefined();expect(normalizePracticeVideos([{videoId:'abcdefghijk',title:'Lesson'},{videoId:'abcdefghijk',title:'Duplicate'},{videoId:'evil/pathxx',title:'Invalid'}])).toEqual([{videoId:'abcdefghijk',title:'Lesson'}]);});

import { comparePracticeOutput,practiceNoteKey,parsePracticeNotes } from './practiceResources';
test('custom comparisons preserve significant leading whitespace and accept trailing newlines',()=>{expect(comparePracticeOutput('1\r\n','1\n')).toBe(true);expect(comparePracticeOutput(' 1','1')).toBe(false);});
test('practice notes use account-local keys and defensive parsing',()=>{expect(practiceNoteKey('p','authenticated','a')).not.toBe(practiceNoteKey('p','authenticated','b'));expect(practiceNoteKey('p','authenticated',undefined)).toBeNull();expect(parsePracticeNotes('invalid')).toEqual([]);expect(parsePracticeNotes(JSON.stringify([{author:'A',message:'my note',timestamp:'now'}]))).toEqual([{author:'You',message:'my note',timestamp:'now'}]);});

import {videoThumbnail,videoDate} from './practiceResources';
test('thumbnails are safely derived for known video ids, official variants only',()=>{
 const id='abcdefghijk',fallback='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg';
 expect(videoThumbnail(id)).toBe(fallback);
 expect(videoThumbnail('bad/path')).toBeUndefined();
 expect(videoThumbnail(id,'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg?ignore=1')).toBe('https://i.ytimg.com/vi/'+id+'/mqdefault.jpg');
 for(const value of ['https://evil.example/vi/'+id+'/hqdefault.jpg','https://i.ytimg.com/vi/zzzzzzzzzzz/hqdefault.jpg','http://i.ytimg.com/vi/'+id+'/hqdefault.jpg','https://i.ytimg.com/vi/'+id+'/x.svg'])expect(videoThumbnail(id,value)).toBe(fallback);
 expect(videoDate('not a date')).toBeUndefined();
 expect(normalizePracticeVideos([{videoId:id,title:'Tutorial',channelTitle:'Channel',publishedAt:'2026-12-21T00:00:00Z',thumbnailUrl:fallback}])).toEqual([{videoId:id,title:'Tutorial',channelTitle:'Channel',publishedAt:'2026-12-21',thumbnailUrl:fallback}]);
});
