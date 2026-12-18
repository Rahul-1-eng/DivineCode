import css from './Incident.module.css';

// A small isometric network. Routes and the centre beacon reflect the current decision.
export default function DispatchMap({state}:{state:'ready'|'safe'|'warning'|'lost'}){
  const signal=state==='lost'?'#ff7272':state==='safe'?'#65f8c1':state==='warning'?'#ffb455':'#75d7ff';
  return <svg viewBox="0 0 460 294" aria-hidden="true" className={css.map}>
    <defs>
      <pattern id="grid" width="60" height="30" patternUnits="userSpaceOnUse"><path d="M0 0L60 30M60 0L0 30" fill="none" stroke="#8ac6e8" strokeWidth=".6" opacity=".17"/></pattern>
      <radialGradient id="pool"><stop stopColor="#205377"/><stop offset="1" stopColor="#0c1b30"/></radialGradient>
      <linearGradient id="roof" x2="1" y2="1"><stop stopColor="#bde5fa"/><stop offset="1" stopColor="#5987ae"/></linearGradient>
      <g id="slab" strokeLinejoin="round" strokeWidth="1.3">
        <path d="M-62 0L0 -31L62 0V10L0 41L-62 10Z" fill="#0a182b" stroke="#41688d"/>
        <path d="M-62 0L0 -31L62 0L0 31Z" fill="#213f5f" stroke="#5285a7"/>
        <path d="M-46 0L0 -23L46 0L0 23Z" fill="#142943" stroke="#365e80"/>
        <path d="M0 31v10" stroke="#467492"/>
      </g>
      <g id="server">
        <path d="M-32 0V-17L0 -33L32 -17V0L0 16Z" fill="#274d72" stroke="#0b1c36"/>
        <path d="M0 16V-1L32 -17V0Z" fill="#132c4b"/>
        <path d="M-32 -17L0 -33L32 -17L0 -1Z" fill="url(#roof)" stroke="#a6d8ef"/>
        <path d="M-25 -7L-8 1.5M8 3L23 -4.5" stroke="#648fab" strokeWidth="3"/>
        <path d="M24 -5l4 -2" stroke={signal} strokeWidth="3"/>
      </g>
      <g id="stack"><use href="#server"/><use href="#server" y="-20"/><use href="#server" y="-40"/></g>
      <g id="terminal">
        <path d="M-26 -3L-26 -42L22 -18V18L-26 -3Z" fill="#0d203b" stroke="#b0d9ed" strokeWidth="3"/>
        <path d="M-19 -31L-9 -26M-19 -23L12 -8M-19 -15L-4 -8" stroke={signal} strokeWidth="3"/>
        <path d="M-26 -3L22 18L3 28L-44 6Z" fill="#83abcb" stroke="#b3d5ea"/>
        <path d="M-25 3L9 18M-32 7L2 22" stroke="#345c80" strokeWidth="3"/>
      </g>
    </defs>
    <rect width="460" height="294" fill="url(#pool)"/><rect width="460" height="294" fill="url(#grid)"/>
    <g fill="none" stroke="#426485" strokeWidth="2">
      <path d="M-4 198L88 152L230 81L372 152L464 106M88 152L230 223L372 152L460 196M230 223V295"/>
      <path d="M-4 198L88 152L230 81L372 152L464 106M88 152L230 223L372 152L460 196M230 223V295" stroke={signal} strokeDasharray="6 10" className={css.flow}/>
    </g>
    <g transform="translate(230 91) scale(.83)"><use href="#slab"/><use href="#stack"/></g>
    <g transform="translate(88 152)"><use href="#slab"/><use href="#terminal" y="-7"/></g>
    <g transform="translate(372 152)"><use href="#slab"/><use href="#server"/><use href="#server" y="-19"/></g>
    <g transform="translate(230 223)">
      <use href="#slab" transform="scale(1.24)"/>
      <ellipse rx="48" ry="23" fill={signal} fillOpacity=".06" stroke={signal} className={css.pulse}/>
      <ellipse rx="34" ry="16" fill={signal} fillOpacity=".14" stroke={signal}/>
      <g className={css.beacon}>
        <path d="M0 -111Q18 -97 44 -94V-60Q44 -25 0 -6Q-44 -25 -44 -60V-94Q-17 -97 0 -111Z" stroke={signal} strokeWidth="3" fill="#10283e"/>
        <path d="M0 -103Q14 -92 36 -88V-60Q36 -33 0 -15Z" fill={signal} opacity=".14"/>
        {state==='safe'?<path d="M-18 -59L-5 -45L21 -74" stroke={signal} strokeWidth="8" fill="none" strokeLinecap="round"/>:
        <path d="M0 -79V-56M0 -42V-41" stroke={signal} strokeWidth="9" strokeLinecap="round"/>}
      </g>
    </g>
    <g fill="#96b6ce" fontFamily="monospace" fontSize="11" textAnchor="middle" letterSpacing="1.5"><text x="88" y="218">STAFF</text><text x="372" y="218">SERVICE</text></g>
  </svg>;
}
