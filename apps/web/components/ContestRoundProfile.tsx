import {roundProfile,RoundProblem} from '../lib/contestSelection';
import css from './ContestRoundProfile.module.css';
export default function ContestRoundProfile({problems,duration}:{problems:RoundProblem[];duration:number}){
  const p=roundProfile(problems,duration);
  return <section className={css.panel} aria-label="Round overview">
    <div className={css.row}><strong>Round overview</strong><span>{problems.length} / 26</span></div>
    <div role="img" aria-label={p.bands.map(b=>b.name+': '+b.count).join(', ')} className={css.bar}>{p.bands.map((b,i)=>b.count>0&&<div key={b.name} data-band={i} style={{flex:b.count}}/>)}</div>
    <div className={css.legend}>{p.bands.map((b,i)=><span key={b.name}><i data-band={i}/>{b.name} · {b.count}</span>)}</div>
    {p.minutesPerProblem!==undefined&&<p><strong>{p.minutesPerProblem} min/question</strong> average allocation, not a predicted solving time.</p>}
    {!!p.external&&<p>{p.external} external problem{p.external===1?'':'s'}: submissions are judged on the original platform.</p>}
    {!problems.length&&<p>Add questions to preview the difficulty mix.</p>}
    {problems.length>0&&p.known===0&&<p>No source ratings available. Difficulty is not assumed.</p>}
  </section>;
}
