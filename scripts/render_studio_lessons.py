"""Render original, captioned DivineCode lessons with local Pillow/FFmpeg.
No remote media, API credentials or paid synthesis are used.
"""
import json, math, pathlib, subprocess, tempfile, wave
from PIL import Image, ImageDraw, ImageFont

ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/'apps/web/public/studio'
LESSONS=json.loads((ROOT/'apps/web/lib/studioLessons.json').read_text())
OUT.mkdir(exist_ok=True, parents=True)
W,H,FPS=640,360,18
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(size,bold=False):return ImageFont.truetype(BOLD if bold else FONT,size)
def wrap(draw,text,f,max_w):
    lines=[];line=''
    for word in text.split():
        candidate=(line+' '+word).strip()
        if line and draw.textlength(candidate,font=f)>max_w:lines.append(line);line=word
        else:line=candidate
    if line:lines.append(line)
    return lines
def centered(draw,label,x,y,f,color):
    bb=draw.textbbox((0,0),label,font=f)
    draw.text((x-(bb[2]-bb[0])/2,y-(bb[3]-bb[1])/2-bb[1]),label,font=f,fill=color)
def frame(lesson,idx,t):
    scene=lesson['scenes'][idx]; n=len(lesson['nodes'])
    im=Image.new('RGB',(W,H),'#101828');d=ImageDraw.Draw(im)
    d.rounded_rectangle((16,16,624,344),radius=19,fill='#151f30',outline='#34435a',width=1)
    d.rectangle((36,17,604,20),fill='#22d3ee')
    d.text((36,31),'DIVINECODE / ENGINEERING IN MOTION',font=font(12,True),fill='#4fe2f1')
    d.text((36,57),lesson['title'],font=font(30,True),fill='#f3f7ff')
    d.text((36,98),scene['title'],font=font(17,True),fill='#fbbf77')
    if lesson['id']=='cache-aside':
        coords=[(105,174),(270,174),(510,140),(510,201)]
        nodew,nodeh=108,44;edges=[(0,1),(1,2),(1,3)]
    else:
        coords=[(int(96+i*(448/(n-1))),175) for i in range(n)]
        nodew,nodeh=105,72;edges=[(j,j+1) for j in range(n-1)]
    def edge(a,b):
        x1,y1=coords[a];x2,y2=coords[b]
        return (x1+(nodew//2 if x2>x1 else -nodew//2),y1),(x2-(nodew//2 if x2>x1 else -nodew//2),y2)
    for a,b in edges:
        start,end=edge(a,b);d.line((*start,*end),fill='#5c718c',width=2)
        d.polygon([end,(end[0]-7,end[1]-5),(end[0]-7,end[1]+5)],fill='#5c718c')
    for j,(x,y) in enumerate(coords):
        on=j in scene['active']
        d.rounded_rectangle((x-nodew//2,y-nodeh//2,x+nodew//2,y+nodeh//2),radius=10,fill='#172f3d' if on else '#1c273c',outline='#4fe2f1' if on else '#3d4b64',width=2 if on else 1)
        centered(d,lesson['nodes'][j],x,y,font(14,True),'#e7f9ff' if on else '#b7c1d5')
    a,b=scene['from'],scene['to'];f=(t*.43)%1
    start,end=edge(a,b);pos=(start[0]+(end[0]-start[0])*f,start[1]+(end[1]-start[1])*f)
    d.ellipse((pos[0]-5,pos[1]-5,pos[0]+5,pos[1]+5),fill='#fbbf77')
    d.rounded_rectangle((36,231,604,302),radius=10,fill='#0f1726',outline='#34435a')
    for j,line in enumerate(wrap(d,scene['caption'],font(17),532)):
        d.text((50,241+j*23),line,font=font(17),fill='#dae7fb')
    d.text((36,317),f'STEP {idx+1} / {len(lesson["scenes"])}',font=font(12,True),fill='#98a9c3')
    for j in range(len(lesson['scenes'])):
        d.rounded_rectangle((492+j*38,320,522+j*38,326),radius=3,fill='#4fe2f1' if j<=idx else '#34435a')
    return im
def stamp(seconds):
    ms=round(seconds*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
    return f'{h:02}:{m:02}:{s:02}.{ms:03}'
def render(lesson):
    with tempfile.TemporaryDirectory() as folder:
        tmp=pathlib.Path(folder);parts=[];lengths=[];sample_rate=24000
        for i,scene in enumerate(lesson['scenes']):
            text=tmp/f'{i}.txt';text.write_text(scene['narration'])
            wav=tmp/f'{i}.wav'
            subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',f'flite=textfile={text}:voice=slt','-ar',str(sample_rate),'-ac','1','-c:a','pcm_s16le',str(wav)],check=True)
            with wave.open(str(wav),'rb') as f:raw=f.readframes(f.getnframes())
            count=math.ceil((len(raw)/2/sample_rate+.45)*FPS);lengths.append(count)
            target=round(count/FPS*sample_rate)*2;parts.append(raw.ljust(target,b'\0'))
        audio=tmp/'whole.wav'
        with wave.open(str(audio),'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(sample_rate);w.writeframes(b''.join(parts))
        target=OUT/(lesson['id']+'.mp4')
        proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-i',str(audio),'-c:v','libx264','-preset','fast','-crf','30','-pix_fmt','yuv420p','-c:a','aac','-b:a','40k','-movflags','+faststart','-shortest',str(target)],stdin=subprocess.PIPE)
        for i,num in enumerate(lengths):
            for j in range(num):proc.stdin.write(frame(lesson,i,j/FPS).tobytes())
        proc.stdin.close()
        if proc.wait():raise RuntimeError(f'video render failed for {lesson["id"]}')
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(target),'-vn','-codec:a','libmp3lame','-b:a','24k',str(OUT/(lesson['id']+'.mp3'))],check=True)
        frame(lesson,0,0).save(OUT/(lesson['id']+'.jpg'),quality=78,optimize=True)
        elapsed=0;vtt=['WEBVTT','']
        for i,num in enumerate(lengths):
            end=elapsed+num/FPS
            vtt.extend([f'{stamp(elapsed)} --> {stamp(end)}',lesson['scenes'][i]['narration'],''])
            elapsed=end
        (OUT/(lesson['id']+'.vtt')).write_text('\n'.join(vtt))
        print(lesson['id'],round(elapsed,2),'s',target.stat().st_size,'bytes',flush=True)
if __name__=='__main__':
    for lesson in LESSONS:render(lesson)
