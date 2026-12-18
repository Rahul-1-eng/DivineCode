import { useId } from 'react';
import styles from './Skyline.module.css';

// The ridgeline stays fixed. Only the sky, lights and river move.
export default function Skyline({ hour, progress=0 }:{hour:number; progress?:number}) {
  const uid = useId().replace(/:/g,'');
  const phase = ((hour+18)%24)/12;
  const x = 160+360*(phase%1);
  const y = 135-87*Math.sin(Math.PI*(phase%1));
  return <svg aria-hidden="true" className={styles.scene} viewBox="0 0 720 300" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id={uid+'sky'} x2="0" y2="1"><stop stopColor="var(--sky)"/><stop offset="1" stopColor="var(--haze)"/></linearGradient>
      <linearGradient id={uid+'lake'} x2="0" y2="1"><stop stopColor="var(--haze)"/><stop offset="1" stopColor="var(--far)"/></linearGradient>
      <path id={uid+'fir'} d="M0 0l-6 15 3-1-7 13 6-2-10 16 12-3v11h4V38l12 3-10-16 6 2-7-13 3 1Z"/>
    </defs>
    <path fill={'url(#'+uid+'sky)'} d="M0 0h720v300H0z"/>
    <g className={styles.stars} fill="#fff8d4">
      {Array.from({length:47},(_,i)=><circle key={i} cx={i*157%718} cy={i*i*29%134} r={i%3===0?1.45:.75}/>)}
    </g>
    <g className={styles.orb} style={{transform:'translate('+x+'px,'+y+'px)'}} fill="var(--sun)">
      <circle r="65" opacity=".08"/><circle r="48" opacity=".18"/><circle r="32"/>
    </g>
    <g fill="#fff" opacity=".32" className={styles.cloud}>
      <path d="M-45 61q42-6 63-5 34-26 65-3 19-3 37 5l78 3ZM312 101q31-4 67-4 26-19 47-4 14-2 36 5l84 3ZM510 39q42-4 68-4 40-25 74-3 18-2 37 4l70 3Z"/>
    </g>
    <path fill="var(--far)" d="M0 171 88 109l32 7 83-70 43 46 11-5 64 51 52-20 56 32 94-82 68 54 44-14 85 59v79H0Z"/>
    <path fill="#fff" opacity=".62" d="m144 96 59-50 43 46-30-16 5 18-24-28-10 19-4-8Zm332 13 47-41 44 36-38-17 3 9-15-12-11 15-1-7Z"/>
    <path fill="var(--mid)" d="M0 120q63-4 135 27l49-19 97 36 39-10 98 34 75-35 31 5 43-27 76 13 77-46v108H0Z"/>
    <path fill={'url(#'+uid+'lake)'} d="M0 192h720v108H0z"/>
    <path fill="var(--near)" d="M0 143q100 18 159 47l72 13-115 10 72 16-188 6Zm720-6q-30 20-59 20l-45 22-62 3-51 26-79 10 77 9 219-3Z"/>
    <g fill="var(--near)">
      {Array.from({length:23},(_,i)=><use key={i} href={'#'+uid+'fir'} transform={'translate('+(i<11?i*13:698-(i-11)*17)+' '+(i<11?112+i*5:104+(i-11)*6)+') scale('+(1.1-i%4*.12)+')'}/>)}
      <path d="M495 198v-38h-9q25-9 42-25l5-26 4 26q15 15 43 25h-10v38ZM510 138v-16h-7l29-20 30 20h-8v16Z"/>
      <path d="M532 105V69h2v36Z"/>
      <path fill="var(--flag)" className={styles.flag} d="M534 70q14-5 31 3l-12 3 6 6q-13-6-25-1Z"/>
      <g fill="#ffe3a6">{[506,521,536,551].map((a,i)=><rect key={a} x={a} y="169" width="7" height="14" opacity={i<=3*progress?1:.18}/>)}<rect x="529" y="125" width="6" height="8"/></g>
    </g>
    <g fill="none" stroke="var(--sun)" strokeLinecap="round" strokeWidth="2.3" className={styles.ripple}>
      <path d="M264 205h41m9 0h61m-32 8h49m-92 7h61m-85 8h40m20 4h81m-123 6h63m-23 9h54m-116 7h55m-19 6h43m-220-42h50m321 17h68m-122 17h42"/>
    </g>
    <g className={styles.birds} fill="none" stroke="var(--near)" strokeWidth="2" strokeLinecap="round">
      <path d="M325 59q7-1 11 5 4-7 12-7m-47 17q6-1 9 4 2-6 8-6m39-26q5-2 8 3 2-5 7-5"/>
    </g>
    <g className={styles.snow} fill="#fff">{Array.from({length:56},(_,i)=><circle key={i} cx={i*89%718} cy={i*i*43%300-50} r="1.9"/>)}</g>
    <g fill="var(--ink)">
      <path d="M0 221q112 21 173 49l201 30H0ZM720 192q-114 68-173 68L388 300h332Z"/>
      {[0,28,70,108,164,595,633,682,710].map((v,i)=><use key={v} href={'#'+uid+'fir'} transform={'translate('+v+' '+(i<5?121+i*25:207-(i-5)*32)+') scale('+(i<5?2.8-i*.36:1.65+(i-5)*.52)+')'}/>)}
    </g>
    <g className={styles.rain} stroke="#cce3f5" strokeWidth="1.1" opacity=".5">
      {Array.from({length:72},(_,i)=><path key={i} d={'M'+(i*127%770)+' '+(i*i*79%400-100)+'l-4 12'}/>)}
    </g>
    <g className={styles.lamps}>
      {Array.from({length:8},(_,i)=><g key={i} transform={'translate('+(231+37*i)+' '+(216+(i%3)*15)+')'}>
        <ellipse fill="#ffb53e" opacity=".15" rx="16" ry="11"/>
        <path d="M-9 0 Q0 14 9 0Z" fill="#ee8031"/>
        <path d="M0 -12 Q-6 0 0 0 Q6 0 0 -12" fill="#fff0a9"/>
        <path d="M-6 10h12m-9 4h6" stroke="#ffd677" opacity=".65"/>
      </g>)}
    </g>
    <g className={styles.color}>{Array.from({length:48},(_,i)=><circle key={i} r={1+i%4} cx={i*111%719} cy={i*i*47%250} fill={['#ff608c','#ffdc33','#4ee7da','#be97ff'][i%4]}/>)}</g>
  </svg>;
}
