import {useState} from 'react';
import css from './Training.module.css';

const tasks=[
  ['dp','A robot can move one or two tiles at a time. How many different ways can it reach tile 5 from tile 0?',8,'Every path ends in a one-tile or two-tile move. Add the counts from the two previous tiles. The counts from 0 to 5 are 1, 1, 2, 3, 5, 8.'],
  ['graphs','Roads connect A to B, B to C, A to D, D to E and E to C. What is the fewest roads from A to C?',2,'A to B to C uses two roads. Visiting all places one road away before looking farther is breadth-first search.'],
  ['binary search','One of 64 boxes has a prize. Each question tells you which half contains it. How many questions guarantee a single box?',6,'Each question halves the candidates. The remaining counts are 32, 16, 8, 4, 2 and 1.'],
  ['greedy','Jobs run from 1 to 3, 2 to 6, 3 to 4 and 4 to 7. You can start as another ends. How many can you finish at most?',3,'Pick the job that ends earliest, then the next compatible job. The 1–3, 3–4 and 4–7 jobs fit.'],
  ['two pointers','In [1, 2, 3, 4, 5, 6], how many different unordered pairs sum to 7?',3,'Start at opposite ends. After a match move both pointers inward. The pairs are (1,6), (2,5) and (3,4).'],
  ['math','How many whole numbers from 1 to 30 are divisible by 3 or 5?',14,'There are ten multiples of 3 and six of 5. Subtract the two multiples of 15 counted twice.'],
  ['data structures','Push 4, push 9, pop, push 3, pop. Which number is left on the stack?',4,'A stack removes the last item added. First 9 and then 3 are removed.'],
  ['implementation','Start at 0. Repeat “add 3, then double” three times. Where do you finish?',42,'The three rounds finish at 6, 18 and 42. Update the same value in the given order.'],
  ['sortings','What is the median of 10, 7, 2, 1 and 9?',7,'Sort to get 1, 2, 7, 9, 10. The median is the middle value.'],
  ['trees','A connected tree has 12 nodes. How many edges does it contain?',11,'Starting with a single node, each new node attaches by exactly one edge.']
] as const;

export default function PracticeBreak({topic}:{topic:string}){
  const [offset,move]=useState(0);
  const [answer,write]=useState('');
  const [feedback,show]=useState('');
  const start=Math.max(0,tasks.findIndex(t=>t[0]===topic));
  const [name,question,solution,why]=tasks[(start+offset)%tasks.length];
  return <article className={css.row}>
    <small>Offline warm-up · {name==='dp'?'Dynamic programming':name} · Unrated</small>
    <h3>{question}</h3>
    <form className={css.actions} onSubmit={e=>{e.preventDefault();show(Number(answer)===solution?'Correct. '+why:'Try again, or reveal the reasoning.');}}>
      <label>Answer <input aria-label="Warm-up answer" value={answer} onChange={e=>{write(e.target.value);show('');}} type="number" required style={{width:88}}/></label>
      <button className={css.primary}>Check answer</button>
      <button type="button" onClick={()=>show(why)}>Explain</button>
      <button type="button" onClick={()=>{move(i=>i+1);write('');show('');}}>Next warm-up</button>
    </form>
    <p role="status">{feedback}</p>
  </article>;
}
