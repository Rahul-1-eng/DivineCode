import {communityPublicSelect,communityVideoUrl,publicCommunityPost,communityText} from './communityPublicPost';
test('public projection excludes private account and internal problem data, including cache rows',()=>{
  const p=publicCommunityPost({id:'p',title:'Tutorial',isCommunity:true,approved:true,visibility:'PUBLIC',boilerplateJson:'private',author:{
    id:'a',username:'coder',name:'Coder',avatarUrl:null,email:'private@example.invalid',
    passwordHash:'mock-secret',resetPasswordToken:'mock-reset',phone:'mock-phone',phoneOtpHash:'mock-otp',coins:99
  }});
  expect(p.author).toEqual({id:'a',username:'coder',name:'Coder',avatarUrl:null});
  expect(JSON.stringify(p)).not.toMatch(/mock-secret|mock-reset|private@example|mock-phone|mock-otp|boilerplateJson|passwordHash|resetPasswordToken/);
  expect(Object.keys(communityPublicSelect.author.select)).toEqual(['id','username','name','avatarUrl']);
});
test('unsafe and credential-bearing URLs rejected, legacy public external links allowed',()=>{
  expect(communityVideoUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('https://youtu.be/dQw4w9WgXcQ');
  expect(communityVideoUrl('https://example.org/video')).toBe('https://example.org/video');
  expect(communityVideoUrl('')).toBeNull();expect(()=>communityVideoUrl('javascript:alert(1)')).toThrow();
  expect(()=>communityVideoUrl('https://name:password@example.org/video')).toThrow();
  expect(()=>communityVideoUrl({})).toThrow();
});
test('community title and description are limited',()=>{
  expect(communityText('  test ',160,'Title',true)).toBe('test');
  expect(()=>communityText('',160,'Title',true)).toThrow();
  expect(()=>communityText('a'.repeat(161),160,'Title',true)).toThrow();
});
