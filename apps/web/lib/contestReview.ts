type Attempt={label:string;verdict:string};

const practice:Record<string,{message:string;pattern?:string}>={
  WRONG_ANSWER:{message:'Find the smallest input where your answer differs from a hand calculation. Test a single value, repeated values and the two ends of a range.',pattern:'search'},
  TIME_LIMIT_EXCEEDED:{message:'Estimate your loop count for the largest input. If you keep scanning the same values, try updating a running total as you move.',pattern:'window'},
  MEMORY_LIMIT_EXCEEDED:{message:'Multiply the number of stored items by their size. Mark which earlier results the next step actually needs and keep only those.',pattern:'dp'},
  RUNTIME_ERROR:{message:'Trace the first and last index. Check for an empty list, a missing neighbour or division by zero before running again.',pattern:'pairs'},
  COMPILATION_ERROR:{message:'Start with the first compiler message. Fix that line, compile again, then check which messages remain.'},
  PRESENTATION_ERROR:{message:'Compare your output line by line with the example. Remove debugging text and check spacing, case and decimal precision.'},
  ACCEPTED:{message:'Explain why the solution works in two sentences. Then describe one input that would break a simpler approach.'},
  JUDGE_ERROR:{message:'The judge could not evaluate this submission. Check the contest notice or ask the organizer before changing your solution.'},
  SECURITY_VIOLATION:{message:'Check the execution rules and remove any operations that the judge does not allow.'}
};
export function adviceFor(verdict:string){
  return Object.prototype.hasOwnProperty.call(practice,verdict)?practice[verdict]:{message:'No graded result for this attempt. Check the final standings.'};
}

// Only a participant’s own visible, judged attempts count toward this learning summary.
export function reviewAttempts(attempts:Attempt[]){
  const accepted=new Set<string>();
  const retry=new Map<string,number>();
  let atFirst=0,recovered=0;
  attempts.forEach(({label,verdict},index)=>{
    if(!label||accepted.has(label)||!Object.prototype.hasOwnProperty.call(practice,verdict)||
      verdict==='JUDGE_ERROR'||verdict==='SECURITY_VIOLATION')return;
    if(verdict==='ACCEPTED'){
      accepted.add(label);
      if(retry.delete(label))recovered++;
      else atFirst++;
    }else retry.set(label,index);
  });
  return {atFirst,recovered,open:Array.from(retry.values())};
}
