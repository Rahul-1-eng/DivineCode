import styles from './ToolArtwork.module.css';

// Original static scenes. No asset requests, scripts, or generated claims/ratings.
export const toolArtwork = {
  '/divineverse': ['#133c43','#294d68','#8eeed6','verse'],
  '/motivation': ['#2c1d45','#5c3c59','#f9c897','story'],
  '/career': ['#1a1944','#342c68','#c7b8ff','compass'],
  '/studio': ['#102c47','#164458','#7ee3f5','studio'],
  '/daily-arena': ['#12362e','#205448','#8deac6','calendar'],
  '/brahmastras': ['#31213f','#56456c','#fac985','target'],
  '/incident-room': ['#33233d','#5b3845','#ffb5a2','incident'],
  '/resume': ['#20314a','#37566b','#b3e3ff','document'],
  '/clubs': ['#202c44','#315364','#9cebd3','clubs'],
  '/training': ['#143247','#25516d','#8bdfed','training'],
  '/project-mentor': ['#222c47','#3e4c73','#b6c7ff','blueprint'],
  '/recruiter': ['#272442','#4a3c65','#e0c5ff','ai-interview'],
  '/contests': ['#302d39','#594646','#f8d28b','trophy'],
  '/interview': ['#252a45','#425776','#b3d6ff','tracks'],
  '/contests/create': ['#35283e','#62435a','#ffca96','mashup'],
  '/duel': ['#312b42','#654857','#ffb7ab','duel'],
  '/practice': ['#13384a','#286170','#84e9e8','workspace'],
  '/recruiter/book': ['#31243f','#514270','#d8c4ff','booking'],
  '/community': ['#193941','#3c5d59','#9ce9c1','tutorials'],
  '/judge': ['#162d3f','#394d69','#a4d8fc','runner']
} as const;
type Scene = typeof toolArtwork[keyof typeof toolArtwork][3];

function Panel({x,y,w,h}:{x:number;y:number;w:number;h:number}) {return <g><rect x={x} y={y} width={w} height={h} rx="5" fill="#07192a" fillOpacity=".65" stroke="currentColor" strokeOpacity=".7"/><path d={'M'+x+' '+(y+10)+'h'+w} opacity=".42"/><circle cx={x+6} cy={y+5} r="1" fill="currentColor" stroke="none"/><circle cx={x+10} cy={y+5} r="1" fill="currentColor" stroke="none" opacity=".45"/></g>}
function Person({x,y}:{x:number;y:number}){return <g transform={'translate('+x+' '+y+')'}><circle r="7" fill="currentColor" fillOpacity=".7"/><path d="M-13 23v-7q0-7 7-7H6q7 0 7 7v7" fill="currentColor" fillOpacity=".15"/><path d="M-8 18h16" opacity=".55"/></g>}
function ArtScene({scene}:{scene:Scene}){
  switch(scene){
    case 'verse':return <g><path d="M30 67 105 24l85 41-75 18Z" fill="#182f41"/><path d="m40 61 65-33 63 30M80 46l77 32" opacity=".55"/><path d="M56 47 82 33l18 9v18L75 73 56 63ZM56 47l19 10 25-15M75 57v16M112 33l24-12 25 13v25l-24 13-25-13ZM112 33l25 13 24-12M137 46v26" fill="currentColor" fillOpacity=".18"/><path d="M62 52v8m7-4v7m54-25v13m8-9v13m13-8v15"/><circle cx="104" cy="67" r="5" fill="#f6ca7d" stroke="none"/><path d="M104 61V47l12 4-12 4" stroke="#f6ca7d"/></g>;
    case 'story':return <g><rect x="47" y="14" width="96" height="61" rx="6" fill="#0f2031"/><path d="M54 63 87 38l20 14 27-37" fill="none" opacity=".67"/><path d="M82 16h42v12h-42" fill="currentColor" fillOpacity=".15" opacity=".55"/><circle cx="93" cy="47" r="14" fill="#243140"/><path d="M89 40l12 7-12 7Z" fill="currentColor" stroke="none"/><path d="M145 58q15-26 33-31M158 60q18-4 27-14M160 60v13"/><path d="M173 27q-10-8-16 1 8 9 16-1ZM178 45q9-2 13-8-12-4-13 8Z" fill="currentColor"/></g>;
    case 'compass':return <g><circle cx="90" cy="44" r="30" fill="#111e36"/><circle cx="90" cy="44" r="23" opacity=".36"/><path d="m104 27-8 22-20 12 8-23 20-11Z" fill="currentColor" fillOpacity=".28"/><path d="m104 27-8 22-12-11Z" fill="currentColor"/><path d="M90 17v5M90 67v6M63 44h5M112 44h5"/><path d="M130 69h43V29h-23v14h-20" strokeDasharray="3 4"/><circle cx="130" cy="69" r="4" fill="currentColor"/><circle cx="173" cy="29" r="5" fill="currentColor"/><path d="M173 18v-7l17 5-17 5" fill="currentColor" fillOpacity=".3"/></g>;
    case 'studio':return <g><Panel x={46} y={12} w={98} h={62}/><rect x="54" y="29" width="42" height="35" rx="3" fill="currentColor" fillOpacity=".13"/><path d="M68 39l12 7-12 7Z" fill="currentColor"/><path d="M109 37h24M109 46h17M109 55h24" opacity=".75"/><path d="M145 43h17v-18h16M162 43v18h16"/><rect x="178" y="18" width="15" height="14" rx="3" fill="currentColor" fillOpacity=".2"/><rect x="178" y="54" width="15" height="14" rx="3" fill="currentColor" fillOpacity=".2"/></g>;
    case 'calendar':return <g><rect x="57" y="15" width="88" height="60" rx="8" fill="#10293a"/><path d="M57 30h88M72 11v12M130 11v12" strokeWidth="2.4"/>{Array.from({length:12},(_,i)=><rect key={i} x={67+(i%4)*18} y={36+Math.floor(i/4)*11} width="12" height="7" rx="2" fill="currentColor" fillOpacity={i===7?'.85':'.2'} opacity={i===7?1:.65}/>) }<circle cx="171" cy="43" r="16" fill="#122e3e"/><path d="m162 43 6 6 10-12" strokeWidth="3"/><path d="M161 70h20" opacity=".45"/></g>;
    case 'target':return <g><circle cx="92" cy="47" r="33" opacity=".35"/><circle cx="92" cy="47" r="24" opacity=".65"/><circle cx="92" cy="47" r="13" fill="currentColor" fillOpacity=".1"/><path d="M92 47 151 15M141 18l10-3-4 10M112 36l-1-9M115 39l9 1" strokeWidth="2.5"/><path d="M46 71h110" opacity=".3"/><circle cx="170" cy="59" r="12" fill="currentColor" fillOpacity=".12"/><path d="M170 53v12M164 59h12"/><path d="M166 20v-7m-4 4h8M45 29v-7m-4 4h8" opacity=".6"/></g>;
    case 'incident':return <g><Panel x={42} y={13} w={92} h={61}/><path d="M50 57h14l8-19 12 25 13-34 10 22h19" strokeWidth="2.2"/><path d="M50 65h76" opacity=".25"/><rect x="147" y="14" width="40" height="41" rx="7" fill="currentColor" fillOpacity=".1"/><path d="m167 23 11 18h-22Z" fill="currentColor" fillOpacity=".25"/><path d="M167 30v5m0 3v1" stroke="#f8fafc" strokeWidth="2"/><path d="M167 55v14h-34M167 69h17" opacity=".6"/></g>;
    case 'document':return <g><path d="M63 9h48l15 15v54H63Z" fill="#132b40"/><path d="M111 9v15h15"/><rect x="72" y="21" width="15" height="15" rx="7.5" fill="currentColor" fillOpacity=".22"/><path d="M93 24h15m-15 6h23M73 44h41M73 51h34M73 58h37M73 65h24" opacity=".7"/><circle cx="137" cy="57" r="18" fill="#15374d"/><path d="m128 57 6 6 11-13" strokeWidth="2.8"/><path d="M158 33h23m-23 8h14M158 49h18" opacity=".54"/></g>;
    case 'clubs':return <g><path d="M73 35 110 22 149 35 110 67ZM73 35l37 32 39-32" strokeDasharray="3 4" opacity=".55"/><circle cx="110" cy="22" r="12" fill="#173449"/><Person x={72} y={38}/><Person x={148} y={38}/><Person x={110} y={20}/><circle cx="110" cy="69" r="9" fill="currentColor" fillOpacity=".2"/><path d="M106 69h8m-4-4v8"/><path d="M46 68h30m72 0h30" opacity=".45"/></g>;
    case 'training':return <g><path d="M48 70h130M53 70V21" opacity=".6"/>{[19,30,44,58].map((h,i)=><rect key={i} x={65+i*24} y={70-h} width="14" height={h} rx="2" fill="currentColor" fillOpacity={.17+i*.13}/>)}<path d="m61 56 35-15 25-8 24-20 25 0" strokeWidth="2.5"/><path d="m163 7 7 6-7 6"/><circle cx="121" cy="33" r="3" fill="currentColor"/><path d="M175 32v28m-4-24 4-4 4 4" opacity=".5"/></g>;
    case 'blueprint':return <g><rect x="44" y="14" width="104" height="60" rx="7" fill="#142b43"/><path d="M55 24h24m-24 7h12" opacity=".7"/><rect x="60" y="40" width="30" height="22" rx="4" fill="currentColor" fillOpacity=".16"/><rect x="111" y="25" width="26" height="18" rx="4" fill="currentColor" fillOpacity=".15"/><rect x="111" y="51" width="26" height="16" rx="4" fill="currentColor" fillOpacity=".1"/><path d="M90 51h10V34h11M100 51v8h11M148 44h18"/><circle cx="177" cy="44" r="14" fill="#233b58"/><path d="M177 37v14m-7-7h14"/></g>;
    case 'ai-interview':return <g><Panel x={50} y={13} w={113} h={61}/><rect x="60" y="29" width="46" height="36" rx="4" fill="currentColor" fillOpacity=".1"/><circle cx="83" cy="40" r="7" fill="currentColor" fillOpacity=".32"/><path d="M72 59v-4q0-6 11-6t11 6v4"/><path d="M117 46h3l4-7 5 14 5-19 6 12h13" strokeWidth="2"/><path d="M118 57h31" opacity=".45"/><circle cx="171" cy="50" r="5" fill="currentColor"/><path d="M171 41v-12m-7 5 7-5 7 5" opacity=".7"/></g>;
    case 'trophy':return <g><path d="M64 69h90M71 69v-16h22v16M99 69V38h24v31M129 69V57h19v12" fill="currentColor" fillOpacity=".12"/><path d="M93 13h36v15a18 11 0 0 1-36 0ZM93 18H82v5q0 11 15 11M129 18h11v5q0 11-15 11M111 39v13m-10 0h20" strokeWidth="2"/><path d="M64 22v12m-6-6h12M158 27v10m-5-5h10" opacity=".65"/></g>;
    case 'tracks':return <g><rect x="47" y="12" width="35" height="24" rx="5" fill="currentColor" fillOpacity=".13"/><path d="M55 20h18m-18 7h14"/><rect x="47" y="52" width="35" height="24" rx="5" fill="currentColor" fillOpacity=".13"/><path d="m56 61 5 4-5 4m10-8h9"/><path d="M82 24h20v20h17M82 64h20V44"/><circle cx="136" cy="44" r="17" fill="#1c3b53"/><path d="m127 44 6 5 10-11" strokeWidth="2"/><path d="M153 44h22" strokeDasharray="4 4"/><circle cx="180" cy="44" r="5" fill="currentColor"/></g>;
    case 'mashup':return <g>{[0,1,2].map(i=><g key={i}><rect x={47+i*5} y={12+i*22} width="38" height="18" rx="4" fill="currentColor" fillOpacity=".1"/><path d={'M'+(55+i*5)+' '+(19+i*22)+'h21m-21 5h13'} opacity=".65"/><path d={'M'+(85+i*5)+' '+(21+i*22)+'h18'} strokeDasharray="3 3"/></g>)}<Panel x={111} y={13} w={65} h={63}/>{[0,1,2].map(i=><g key={i}><rect x="120" y={29+i*14} width="47" height="10" rx="2" fill="currentColor" fillOpacity=".15"/><circle cx="125" cy={34+i*14} r="1.5" fill="currentColor"/><path d={'M131 '+(34+i*14)+'h27'} opacity=".65"/></g>)}<path d="M183 42h13m-6-6v12" strokeWidth="2"/></g>;
    case 'duel':return <g><Panel x={37} y={22} w={68} h={42}/><Panel x={131} y={22} w={68} h={42}/><path d="m48 40 6 5-6 5m13-10h26m-26 9h18M142 40l6 5-6 5m13-10h26m-26 9h17"/><path d="m118 22-9 22h9l-7 22 19-30h-10l6-14Z" fill="currentColor" stroke="none"/><path d="M53 70h38m56 0h38" opacity=".5"/></g>;
    case 'workspace':return <g><Panel x={44} y={12} w={132} h={62}/><path d="M120 22v52M120 52h56" opacity=".55"/><path d="m54 31 6 5-6 5m12-10 24 0m-24 10h15M54 49h42M54 58h27M54 65h35"/><circle cx="148" cy="34" r="6" fill="currentColor" fillOpacity=".4"/><path d="M138 48v-3q0-6 10-6t10 6v3M129 59h36m-36 5h20" opacity=".8"/><path d="M182 21h9m-5-5v10" strokeWidth="2"/></g>;
    case 'booking':return <g><Panel x={43} y={13} w={82} h={60}/><Person x={84} y={38}/><rect x="137" y="21" width="49" height="48" rx="5" fill="#23354b"/><path d="M137 32h49M146 17v9M177 17v9"/><path d="M146 39h5m7 0h5m7 0h5M146 49h5m7 0h5m7 0h5M146 59h5m7 0h5" opacity=".65"/><circle cx="177" cy="59" r="10" fill="#1a3245"/><path d="M177 54v5h4" strokeWidth="2"/></g>;
    case 'tutorials':return <g><path d="M46 24q31-9 56 4 25-13 56-4v43q-31-9-56 4-25-13-56-4Z" fill="#163b47"/><path d="M102 28v43M56 35q20-4 37 3m-37 5q20-4 37 3m-37 5q20-4 37 3M111 38q17-7 37-3m-37 11q17-7 37-3m-37 11q17-7 37-3" opacity=".75"/><rect x="148" y="32" width="37" height="26" rx="5" fill="#183e47"/><path d="m162 39 10 6-10 6Z" fill="currentColor"/><path d="M161 65h13" opacity=".6"/></g>;
    case 'runner':return <g><Panel x={43} y={12} w={119} h={63}/><path d="m53 30 7 6-7 6m13 0h16m-29 9h38M53 60h29" strokeWidth="1.8"/><path d="M105 24v45" opacity=".42"/><path d="m119 30 4 4 7-8m-11 23 4 4 7-8m-11 20 4 4 7-8M137 32h14m-14 19h14m-14 16h14"/><circle cx="180" cy="44" r="13" fill="#22384e"/><path d="m176 37 11 7-11 7Z" fill="currentColor"/></g>;
  }
}
export default function ToolArtwork({href}:{href:string}){
  const art=toolArtwork[href as keyof typeof toolArtwork];
  if(!art)return null;
  const [a,b,accent,scene]=art;
  return <div className={styles.artwork} aria-hidden="true" data-tool-art={href} data-art-scene={scene} style={{background:'linear-gradient(122deg,'+a+','+b+')',color:accent}}>
    <svg viewBox="0 0 220 88" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <g fill="currentColor" opacity=".12" stroke="none">{Array.from({length:36},(_,i)=><circle key={i} cx={8+(i%9)*25} cy={8+Math.floor(i/9)*24} r=".8"/>)}</g>
      <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><ArtScene scene={scene}/></g>
    </svg>
  </div>;
}
