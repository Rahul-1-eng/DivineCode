import {chatScope,chatMessage,mergeChatMessages} from './contestChat';
test('chat scopes include account, contest, team and approved membership',()=>{
  expect(chatScope('a','c','ta',false)).toBe('');
  expect(chatScope('a','c','ta',true)).not.toBe(chatScope('b','c','ta',true));
  expect(chatScope('a','c','ta',true)).not.toBe(chatScope('a','c','tb',true));
  expect(chatScope('a','c',undefined,true)).not.toBe(chatScope('a','other',undefined,true));
});
test('rejects cross-team and malformed chat envelopes and caps deduplicated history',()=>{
  const message={id:'1',contestId:'c',teamId:'ta',content:'secret',sender:{username:'Alice'}};
  expect(chatMessage(message,'c','tb')).toBeNull();
  expect(chatMessage(message,'other','ta')).toBeNull();
  expect(chatMessage({...message,content:'x'.repeat(2001)},'c','ta')).toBeNull();
  expect(chatMessage(message,'c','ta')).toMatchObject({senderName:'Alice',content:'secret'});
  const values=Array.from({length:110},(_,i)=>({...chatMessage(message,'c','ta')!,id:String(i)}));
  expect(mergeChatMessages(values,[values[109]])).toHaveLength(100);
});
