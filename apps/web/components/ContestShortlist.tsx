import type {CatalogProblem} from './ProblemCatalog';
import {contestLink,LIMIT} from '../lib/contestSelection';
import css from './ContestShortlist.module.css';
export default function ContestShortlist({problems,onRemove,onClear}:{problems:CatalogProblem[];onRemove:(id:string)=>void;onClear:()=>void}){
  return <section className={css.box} aria-label="Contest shortlist">
    <div className={css.header}><div><small>BUILD YOUR ROUND</small><h2>Contest shortlist</h2><p>Pick questions while practicing. Keep collecting across filters or pages, then review your selection in Contest Builder.</p></div>
      <strong className={css.count} aria-live="polite">{problems.length} / {LIMIT}</strong></div>
    {problems.length>0?<><ol className={css.list}>{problems.map(p=><li key={p.id}><span><strong>{p.id} · {p.title}</strong><small>{p.rating? p.rating+" rating":"Rating checked at import"}</small></span><button type="button" aria-label={'Remove '+p.id} onClick={()=>onRemove(p.id)}>Remove</button></li>)}</ol>
      <div className={css.actions}><a href={contestLink(problems.map(p=>p.id))}>Build contest from selected →</a><button type="button" onClick={onClear}>Clear selection</button></div>
      <p>Only public Codeforces problem IDs are passed to the builder. Nothing is created or submitted yet.</p></>:
      <p>Nothing selected yet. Add a question below to start.</p>}
  </section>;
}
