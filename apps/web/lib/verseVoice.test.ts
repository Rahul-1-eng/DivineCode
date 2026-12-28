import {parseVerseCommand} from './verseVoice';
test('campus voice commands are exact, bounded and allowlisted',()=>{
 expect(parseVerseCommand(' Enter Classroom. ')).toEqual({kind:'room',id:'classroom'});
 expect(parseVerseCommand('MOVE  FORWARD')).toEqual({kind:'move',dx:0,dz:-1});
 expect(parseVerseCommand('night mode')).toEqual({kind:'night'});
 for(const s of ['enter classroom and send money','delete account','constructor','__proto__','open website','move forever','a'.repeat(101)])expect(parseVerseCommand(s)).toBeNull();
});

test('seat voice commands are explicit, not toggles',()=>{
 expect(parseVerseCommand('sit down')).toEqual({kind:'sit'});
 expect(parseVerseCommand('stand up')).toEqual({kind:'stand'});
});
