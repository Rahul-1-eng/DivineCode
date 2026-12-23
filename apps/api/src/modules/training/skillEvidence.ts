/** Private evidence summary. Counts judged attempts, never estimates hiring ability. */
export const EVIDENCE_LIMIT=500;
export const EVIDENCE_DAYS=90;
export const EVIDENCE_VERDICTS=['ACCEPTED','WRONG_ANSWER','COMPILATION_ERROR','RUNTIME_ERROR','TIME_LIMIT_EXCEEDED','MEMORY_LIMIT_EXCEEDED','PRESENTATION_ERROR'] as const;

export type EvidenceRow={
  verdict:string;
  createdAt:Date;
  problem:{id:string;tags:string[];problemTopics:{topic:{name:string}}[]}|null;
};

export function summarizeSkillEvidence(rows:EvidenceRow[],since:Date,now:Date){
  const judged=rows.slice(0,EVIDENCE_LIMIT);
  const problems=new Map<string,{topics:Map<string,string>;accepted:boolean}>();
  let attempts=0,acceptedAttempts=0,lastAccepted:Date|null=null;
  for(const row of judged){
    if(!row.problem||!EVIDENCE_VERDICTS.includes(row.verdict as typeof EVIDENCE_VERDICTS[number]))continue;
    attempts++;
    const accepted=row.verdict==='ACCEPTED';
    if(accepted){
      acceptedAttempts++;
      if(!lastAccepted||row.createdAt>lastAccepted)lastAccepted=row.createdAt;
    }
    let problem=problems.get(row.problem.id);
    if(!problem){
      const names=row.problem.problemTopics.map(p=>p.topic.name);
      const tags=names.length?names:row.problem.tags;
      const topics=new Map<string,string>();
      for(const raw of tags){
        const tag=raw.trim().slice(0,80);
        if(tag)topics.set(tag.toLowerCase(),tag);
        if(topics.size>=12)break;
      }
      problem={topics,accepted:false};
      problems.set(row.problem.id,problem);
    }
    problem.accepted ||= accepted;
  }
  const topicCounts=new Map<string,{topic:string;tried:number;solved:number}>();
  let uniqueSolved=0,untagged=0;
  for(const problem of problems.values()){
    if(problem.accepted)uniqueSolved++;
    if(!problem.topics.size)untagged++;
    for(const [key,label] of problem.topics){
      const item=topicCounts.get(key)||{topic:label,tried:0,solved:0};
      item.tried++;
      if(problem.accepted)item.solved++;
      topicCounts.set(key,item);
    }
  }
  const topics=[...topicCounts.values()].sort((a,b)=>b.tried-a.tried||b.solved-a.solved||a.topic.localeCompare(b.topic));
  const focus=topics.filter(t=>t.tried>=3&&t.solved<t.tried)
    .sort((a,b)=>a.solved/a.tried-b.solved/b.tried||b.tried-a.tried||a.topic.localeCompare(b.topic)).slice(0,3);
  return {
    period:{from:since.toISOString(),to:now.toISOString(),days:EVIDENCE_DAYS},
    source:'DivineCode internal judge' as const,
    attempts,acceptedAttempts,distinctProblems:problems.size,uniqueSolved,untagged,lastAccepted:lastAccepted?.toISOString()||null,
    sampleLimit:EVIDENCE_LIMIT,truncated:rows.length>EVIDENCE_LIMIT,topicCount:topics.length,topics:topics.slice(0,15),focus
  };
}
