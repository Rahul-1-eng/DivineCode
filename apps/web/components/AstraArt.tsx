import css from './Brahmastras.module.css';

// Layered mountain silhouettes and a compass built around the arrow's axis.
export default function AstraArt(){
  return <svg className={css.art} viewBox="0 0 600 260" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="ridge" x1="0" y1="0" x2=".95" y2=".4">
        <stop stopColor="#35557a"/><stop offset=".55" stopColor="#a46052"/><stop offset="1" stopColor="#f5a958"/>
      </linearGradient>
      <linearGradient id="gold" x1="0" x2="0" y1="0" y2="1">
        <stop stopColor="#fff4b8"/><stop offset=".5" stopColor="#e58c37"/><stop offset="1" stopColor="#ffe7a4"/>
      </linearGradient>
      <radialGradient id="aura">
        <stop stopColor="#ff9c36" stopOpacity=".55"/><stop offset="1" stopColor="#ffbd75" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="358" cy="120" r="193" fill="url(#aura)"/>
    <g transform="translate(358 120)" stroke="#ffd687" fill="none">
      <circle r="89" opacity=".6"/><circle r="95" strokeDasharray="1 5"/>
      <circle r="136" opacity=".34"/><circle r="149" opacity=".28"/>
      <g className={css.orbit}>
        {Array.from({length:24},(_,i)=><g key={i} transform={'rotate('+i*15+')'}>
          <path d="M0 -99L5 -112L0 -130L-5 -112Z" opacity=".43" />
          <path d="M0 -137v10" opacity=".66"/>
          {i%3===0&&<path d="M0 -160L3 -148L0 -140L-3 -148Z" fill="#ffe4a0"/>}
        </g>)}
      </g>
    </g>
    <path fill="url(#ridge)" d="M0 225L125 157L164 181L213 148L290 199L378 170L407 195L478 144L501 159L562 103L600 123V260H0Z"/>
    <path fill="#ffdb90" d="M518 143L562 103L594 120L569 114L563 123L557 118L543 132L541 126Z"/>
    <path fill="#354762" d="M0 231L112 191L158 212L206 182L257 215L292 208L357 231L417 192L458 205L495 176L529 187L600 135V260H0Z"/>
    <path fill="#162c47" d="M0 215L107 191L223 238L317 230L391 252L511 208L570 190L600 161V260H0Z"/>
    <path fill="#0a1c30" d="M0 235L114 218L256 238L358 257L471 235L513 236L600 197V260H0Z"/>
    <g transform="translate(358 120) rotate(-24)">
      <path d="M-32 -116L-113 0L-32 116" fill="none" stroke="#f7d897" strokeWidth="1.5"/>
      <path d="M-36 -118Q-45 -101 -14 -92Q33 -76 32 -21L28 0L32 21Q33 76 -14 92Q-45 101 -36 118Q-46 102 -24 90Q21 66 19 26L15 0L19 -26Q21 -66 -24 -90Q-46 -102 -36 -118Z" fill="url(#gold)" stroke="#ffe3a0" strokeWidth="1.3"/>
      <path d="M-119 0H150" stroke="#fbb855" strokeWidth="6" opacity=".32"/>
      <path d="M-119 0H150" stroke="#fff5bd" strokeWidth="2.6"/>
      <path d="M-106 0l-17 -14h28l20 14 -20 14h-28Z" fill="#fac377"/>
      <path d="M-123 14h28l20 -14h-31Z" fill="#de753b"/>
      <path d="M107 0L95 -12L157 0L95 12Z" fill="#fff1ba"/>
      <path d="M107 0H157L95 12Z" fill="#f4a63e"/>
      <path d="M23 -12L35 0L23 12L11 0Z" fill="#234559" stroke="#ffde91" strokeWidth="3"/>
      <path className={css.glint} d="M157 -19L160 -3L178 0L160 3L157 19L154 3L136 0L154 -3Z" fill="#fff9d6"/>
    </g>
    {[[91,96],[171,36],[229,68],[536,75],[487,151],[579,33],[143,142]].map(([x,y])=>
      <path key={x} d="M0 -5L1 -1L5 0L1 1L0 5L-1 1L-5 0L-1 -1Z" fill="#fff2c3" transform={'translate('+x+' '+y+')'}/>)}
  </svg>;
}
