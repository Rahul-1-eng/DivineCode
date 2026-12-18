import {normalizePhone,phoneKey,hashOtp,verifyOtpHash} from './otpService';

test('Indian mobile formats map to one award identity',()=>{
  const raw=['9876543210','09876543210','+91 98765-43210','919876543210'];
  expect(new Set(raw.map(p=>phoneKey(normalizePhone(p)!))).size).toBe(1);
  for(const p of ['+0019876543210','0000000000','a9876543210',9876543210,'','+9198765432100'])
    expect(normalizePhone(p)).toBeNull();
});
test('codes are bound to both the member and the destination',()=>{
  const hash=hashOtp('123456','member','9876543210');
  expect(verifyOtpHash('123456',hash,'member','9876543210')).toBe(true);
  expect(verifyOtpHash('123456',hash,'other','9876543210')).toBe(false);
  expect(verifyOtpHash('123456',hash,'member','9876543211')).toBe(false);
  expect(verifyOtpHash('12345',hash,'member','9876543210')).toBe(false);
});
