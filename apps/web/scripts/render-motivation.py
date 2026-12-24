"""Original vector-style microfilms; FFmpeg with libflite + Pillow. No external assets."""
import json, math, random, subprocess as sp, tempfile, wave
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root=Path(__file__).resolve().parents[1]
stories=json.loads((root/'lib/motivationStories.json').read_text())
out=root/'public/motivation'
out.mkdir(parents=True,exist_ok=True)
W,H,FPS=960,540,15
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
SERIF='/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
def ft(n,b=False):return ImageFont.truetype(BOLD if b else FONT,n)
headline=ImageFont.truetype(SERIF,36)
bg='#091824'; panel='#122e3a'; sky='#1f3e45'; mint='#92dfbb'; gold='#e9b772'; milk='#f0e8d7'; muted='#9eb1b4'; line='#47676d'; ink='#14242d'
def ellipse(d,x,y,rx,ry,fill,outline=None,w=1):
    d.ellipse((x-rx,y-ry,x+rx,y+ry),fill=fill,outline=outline,width=w)
def path(d,pts,fill,width=3):
    d.line(pts,fill=fill,width=width,joint='curve')
def rat(d,x,y,scale=1,look=False):
    def e(a,b,c,dd,f,o=None,w=1): ellipse(d,x+a*scale,y+b*scale,c*scale,dd*scale,f,o,w)
    path(d,[(x-38*scale,y+9*scale),(x-64*scale,y+14*scale),(x-83*scale,y+5*scale),(x-90*scale,y-5*scale)],'#b98c88',5)
    e(-15,0,42,24,'#9aaeb0');e(22,-17,24,23,'#b2c6c6')
    e(12,-38,9,12,'#c9a7a1');e(34,-36,8,11,'#c9a7a1')
    e(39,-16,4,4,ink);e(48,-7,4,3,'#edafac');e(-25,20,12,5,'#bfc7bb');e(17,20,10,4,'#bfc7bb')
    for j in (-1,0,1):path(d,[(x+46*scale,y-7*scale),(x+60*scale,y+(-8+5*j)*scale)],muted,1)
def person(d,x,y,coat=gold,phase=0):
    ellipse(d,x,y-42,13,13,milk)
    d.rounded_rectangle((x-15,y-28,x+15,y+10),8,fill=coat)
    path(d,[(x-7,y+9),(x-13+phase*5,y+37)],milk,7)
    path(d,[(x+7,y+9),(x+13-phase*5,y+37)],milk,7)
def icon_scene(d,visual,s,p):
    x=480;y=264+int(5*math.sin(p*math.pi))
    d.ellipse((x-124,y-124,x+124,y+124),fill='#1e4148',outline=line,width=2)
    d.ellipse((x-102,y-102,x+102,y+102),outline='#325761',width=2)
    if visual=='book':
        for side in [-1,1]:
            coords=[(x,y-55),(x+side*110,y-67),(x+side*110,y+58),(x,y+70)]
            d.polygon(coords,fill=milk,outline=gold,width=3)
            for i in range(4):path(d,[(x+side*15,y-34+i*22),(x+side*90,y-46+i*22)],line,3)
        path(d,[(x,y-55),(x,y+70)],gold,4)
    elif visual=='puzzle':
        for i in range(3):
            xx=x-83+i*62;yy=y-28+(1-p)*25*(i==2)
            d.rounded_rectangle((xx,yy,xx+63,yy+70),9,fill=[gold,mint,'#9cbdbf'][i])
            ellipse(d,xx+63,yy+34,12,12,[gold,mint,'#9cbdbf'][i])
    elif visual=='clock':
        ellipse(d,x,y,83,83,milk,gold,5)
        for i in range(12):
            a=i*math.pi/6;path(d,[(x+66*math.sin(a),y+66*math.cos(a)),(x+74*math.sin(a),y+74*math.cos(a))],ink,3)
        path(d,[(x,y),(x+5,y-45)],ink,7)
        a=(s+p)*math.pi/2
        path(d,[(x,y),(x+60*math.sin(a),y-60*math.cos(a))], '#a16b39',5)
    elif visual=='gear':
        for i in range(8):
            a=i*math.pi/4+p*.3;xx=x+78*math.cos(a);yy=y+78*math.sin(a);ellipse(d,xx,yy,20,20,gold)
        ellipse(d,x,y,77,77,gold)
        ellipse(d,x,y,36,36,panel)
    elif visual=='key':
        d.ellipse((x-100,y-49,x-3,y+49),outline=gold,width=18)
        path(d,[(x-3,y),(x+105,y),(x+105,y+29),(x+75,y+29),(x+75,y+48)],gold,17)
    elif visual=='door':
        d.rounded_rectangle((x-67,y-102,x+67,y+104),7,fill='#9a7852',outline=gold,width=6)
        d.rectangle((x-49,y-85,x+49,y+84),outline='#674d3b',width=3)
        ellipse(d,x+43,y+10,8,8,milk)
        if s>=2:d.polygon([(x-65,y-102),(x+5,y-73),(x+5,y+80),(x-65,y+104)],fill='#d8a46b')
    elif visual=='mountain':
        d.polygon([(x-123,y+80),(x-15,y-104),(x+58,y+22),(x+98,y-43),(x+140,y+80)],fill='#597d7a')
        d.polygon([(x-15,y-104),(x-45,y-54),(x+7,y-54)],fill=milk)
        path(d,[(x-92,y+64),(x-49,y+40),(x-33,y-10),(x-15,y-42)],gold,4)
        person(d,x-82+42*s/3,y+22-14*s,mint)
    elif visual=='seed':
        d.rectangle((x-130,y+35,x+130,y+102),fill='#78563d')
        ellipse(d,x,y+47,13,8,gold)
        path(d,[(x,y+47),(x,y+73),(x-21,y+90)],milk,5)
        h=44+s*14
        path(d,[(x,y+35),(x,y+35-h)],mint,8)
        ellipse(d,x-22,y+31-h,28,13,mint);ellipse(d,x+25,y+19-h,30,13,'#75ba94')
    elif visual=='lantern':
        d.polygon([(x,y-40),(x-95,y+100),(x+95,y+100)],fill='#806945')
        d.rounded_rectangle((x-45,y-75,x+45,y+50),12,fill=gold,outline=milk,width=5)
        ellipse(d,x,y-10,17,29,'#fff2c9')
        d.arc((x-25,y-103,x+25,y-59),180,360,fill=milk,width=5)
        path(d,[(x-50,y+54),(x+50,y+54)],milk,6)
    elif visual=='compass':
        ellipse(d,x,y,83,83,milk,gold,5)
        a=.8*(1-p);tip=(x+65*math.sin(a),y-65*math.cos(a))
        d.polygon([tip,(x-12,y+8),(x,y+64),(x+12,y+8)],fill='#3e827d')
        d.text((x,y-80),'N',font=ft(18,True),fill=ink,anchor='ma')
    else:
        d.arc((x-120,y-15,x+120,y+135),180,360,fill=gold,width=8)
        for i in range(4):
            xx=x-96+i*65;ellipse(d,xx,y+37-int(9*math.sin(i)),20,11,milk)
        person(d,x-100+55*s+16*p,y-15,mint)
def scene(d,story,s,t):
    p=(1-math.cos(math.pi*t))/2
    k=story['id']
    # Illustration field with soft perspective, no dependence on real photographs.
    d.rounded_rectangle((52,105,908,423),radius=20,fill=panel)
    d.ellipse((700,120,817,237),fill='#254a4e')
    for i in range(3): path(d,[(72,390+i*7),(889,390+i*7)],'#223e46',1)
    if story['scenes'][s].get('visual'):
        icon_scene(d,story['scenes'][s]['visual'],s,p)
    elif k=='grain-box':
        x1,x2,top,bottom=280,700,145,395
        d.polygon([(x1-36,top),(x2-36,top),(x2+22,top+25),(x1+22,top+25)],fill='#d2a267')
        d.rectangle((x1,top+25,x2,bottom),fill='#704d3a')
        d.rectangle((x1+16,top+25,x2-16,bottom-13),fill='#2b3136')
        levels=[207,240,380,380]; gy=levels[s]+(20*p if s==1 else 0)
        if s<2:
            d.rectangle((x1+20,gy,x2-20,bottom-16),fill='#a77b50')
            rr=random.Random(40)
            for i in range(220):
                xx=rr.randint(x1+23,x2-25); yy=rr.randint(int(gy)+3,bottom-19)
                ellipse(d,xx,yy,7,3,gold if i%3 else '#d59b58')
        if s==0: rat(d,405+100*p,gy-22,1.06)
        elif s==1:rat(d,510,gy-23,1.04)
        else:
            rat(d,490,bottom-43-26*math.sin(math.pi*p)*(s==2),1.08)
            if s==3:
                path(d,[(660,365),(660,177)],mint,6)
                for y in range(184,365,28):path(d,[(634,y),(660,y)],mint,5)
                d.text((724,248),'KEEP A WAY\nTO GROW',font=ft(20,True),fill=mint)
        path(d,[(280,170),(280,394),(700,394),(700,170)],'#c79a68',7)
        path(d,[(280,170),(700,170)],gold,5)
        if s>0:
            path(d,[(250,gy),(271,gy)],milk,2);d.text((110,gy-13),'Grain level',font=ft(17),fill=milk)
    elif k=='seed':
        d.rectangle((72,275,888,395),fill='#795443')
        path(d,[(72,275),(888,275)],gold,4)
        for i in range(12):
            ellipse(d,110+i*62,300+(i%3)*27,11,5,'#966747')
        ellipse(d,480,292,13,7,gold)
        if s>=1:
            q=0.65+0.35*p if s==1 else 1
            path(d,[(480,292),(480,302+58*q),(455,325+53*q)],milk,5)
            path(d,[(480,315),(512,347)],milk,4)
        if s>=2:
            h=(80+25*p) if s==2 else 121
            path(d,[(480,280),(474,280-h)],mint,9)
            ellipse(d,510,245-h/2,43,16,mint);ellipse(d,438,257-h/2,38,15,'#5fbd91')
            if s==3:ellipse(d,474,151,21,21,gold)
    elif k=='potter':
        d.rectangle((91,365,879,388),fill='#6a5142')
        for i in range(s*2+1):
            x=155+i*100; y=340
            height=40 if s==0 else 38+8*i
            if x>850:break
            d.polygon([(x-32,y-height),(x-25,y),(x+25,y),(x+32,y-height)],fill=gold if i==s*2 else '#9d6e52')
            ellipse(d,x,y-height,32,9,'#533e36',gold,3)
        ellipse(d,705,365,72,12,line)
        if s<3:
            d.polygon([(665,324),(675,360),(735,360),(744,324)],fill='#db986b')
            ellipse(d,705,324,39,9,'#5d4437',milk,2)
            ellipse(d,657+10*p,325,13,24,milk)
    elif k=='river':
        d.rectangle((72,155,888,389),fill='#254e5e')
        for i in range(6):path(d,[(80,185+i*34),(258,185+i*34),(420,175+i*34),(884,185+i*34)],'#3d6873',3)
        d.polygon([(72,155),(190,155),(231,390),(72,390)],fill='#847d51')
        d.polygon([(794,155),(888,155),(888,390),(747,390)],fill='#847d51')
        pts=[(267,303),(365,260),(475,299),(585,260),(695,300)]
        for i,(x,y) in enumerate(pts):
            if s==0 and i>0:continue
            ellipse(d,x,y,42,19,'#94a5a0' if s>0 else muted)
        coords=[(155,300),(267,264),(475,258),(800,282)]
        x,y=coords[s];person(d,x+(30*p if s>0 else 0),y,gold)
    elif k=='lantern':
        d.polygon([(110,395),(350,162),(609,162),(846,395)],fill='#26343e')
        x=[200,335,490,670][s]+24*p
        for i in range(5): path(d,[(70,200+i*38),(890,200+i*38)],'#43616a',2)
        if s>0:
            d.polygon([(x+20,260),(x+150,320),(x+180,380),(x+5,380)],fill='#8b7148')
            ellipse(d,x+27,267,20,26,gold)
            d.rounded_rectangle((x+14,250,x+40,281),5,outline=milk,width=3)
        person(d,x,330,mint)
    elif k=='compass':
        ellipse(d,480,269,122,122,'#213e47',gold,5)
        ellipse(d,480,269,103,103,'#142e38',line,2)
        for i in range(12):
            a=i*math.pi/6;path(d,[(480+90*math.sin(a),269+90*math.cos(a)),(480+100*math.sin(a),269+100*math.cos(a))],muted,2)
        for x,y,txt in [(472,153,'N'),(472,365,'S'),(365,257,'W'),(580,257,'E')]: d.text((x,y),txt,font=ft(20,True),fill=milk)
        a=[.9,.35,.13,0][s]+.15*(1-p)
        tip=(480+78*math.sin(a),269-78*math.cos(a))
        tail=(480-60*math.sin(a),269+60*math.cos(a))
        d.polygon([tip,(480-10*math.cos(a),269-10*math.sin(a)),tail,(480+10*math.cos(a),269+10*math.sin(a))],fill=mint)
        ellipse(d,480,269,7,7,gold)
    else:
        d.polygon([(72,390),(240,243),(660,243),(888,390)],fill='#3b4c43')
        d.rounded_rectangle((438,305,650,321),5,fill=gold)
        for xx in [452,625]:path(d,[(xx,320),(xx,359)],milk,7)
        if s==1:
            person(d,475,288,mint); person(d,700,320,gold)
        else:
            x=[220,450,650,700][s]+30*p
            person(d,x,320,mint);person(d,x+100,320,gold)
    # Progress dots show the arc, not attention-grabbing effects.
    for i in range(4): ellipse(d,432+i*30,445,4,4,mint if i==s else line)
def frame(story,s,t):
    im=Image.new('RGB',(W,H),bg);d=ImageDraw.Draw(im)
    d.text((52,26),'DIVINECODE  /  DAILY STORY',font=ft(16,True),fill=mint)
    d.text((52,53),story['title'],font=headline,fill=milk)
    d.text((900,33),f'0{s+1} / 04',font=ft(16,True),fill=muted,anchor='ra')
    scene(d,story,s,t)
    d.text((480,474),story['scenes'][s]['heading'],font=ft(29,True),fill=milk,anchor='ma')
    if s==3 and story.get('credit'):d.text((480,517),story['credit'],font=ft(14),fill=muted,anchor='ma')
    return im
def comic(story):
    sheet=Image.new("RGB",(W,H),bg)
    for i in range(4):
        panel=frame(story,i,.55).resize((W//2,H//2),Image.Resampling.LANCZOS)
        sheet.paste(panel,((i%2)*W//2,(i//2)*H//2))
    sheet.save(out/(story["id"]+".comic.jpg"),quality=84)

def call(args):sp.run(args,check=True,stdout=sp.DEVNULL,stderr=sp.PIPE)
def timestamp(sec):
    ms=round(sec*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
    return f'{h:02}:{m:02}:{s:02}.{ms:03}'
def render(story):
    with tempfile.TemporaryDirectory() as tmp:
        t=Path(tmp);segments=[];vtt=['WEBVTT',''];elapsed=0
        for i,s in enumerate(story['scenes']):
            txt=t/f'{i}.txt';txt.write_text(s['narration'])
            wav=t/f'{i}.wav'
            call(['ffmpeg','-y','-v','error','-f','lavfi','-i',f'flite=textfile={txt}:voice=slt','-ar','22050',str(wav)])
            with wave.open(str(wav)) as w:seconds=w.getnframes()/w.getframerate()
            n=math.ceil((seconds+.75)*FPS);length=n/FPS
            segment=t/f'{i}.mp4'
            proc=sp.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',str(wav),'-af','apad','-t',str(length),'-c:v','libx264','-crf','28','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-b:a','48k','-movflags','+faststart',str(segment)],stdin=sp.PIPE,stderr=sp.PIPE)
            for j in range(n):
                proc.stdin.write(frame(story,i,j/max(1,n-1)).tobytes())
            proc.stdin.close();err=proc.stderr.read();proc.wait()
            if proc.returncode:raise RuntimeError(err.decode())
            segments.append(f"file '{segment}'")
            vtt.extend([f'{timestamp(elapsed)} --> {timestamp(elapsed+seconds)}',s['narration'],'']);elapsed+=length
        concat=t/'concat.txt';concat.write_text('\n'.join(segments))
        call(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',str(concat),'-c','copy','-movflags','+faststart',str(out/(story['id']+'.mp4'))])
        frame(story,0,0).save(out/(story['id']+'.jpg'),quality=83)
        comic(story)
        (out/(story['id']+'.vtt')).write_text('\n'.join(vtt)+'\n')
        print(story['id'],round(elapsed,1),flush=True)
if __name__=='__main__':
    import sys
    for story in stories:
        if len(sys.argv)==1 or story['id'] in sys.argv[1:]:render(story)
