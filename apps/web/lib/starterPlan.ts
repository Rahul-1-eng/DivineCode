import type {Plan} from '../pages/project-mentor';

export function starterPlan(topic:string,mode:string,days:number):Plan{
  const name=topic.trim().slice(0,120);
  const lesson=mode==='drona'?'Write the expected result before each step.':mode==='arjun'?'Try each exercise on your own before looking for help.':'Think about who needs this and which decision it helps them make.';
  const step=(i:number,title:string,explanation:string,steps:string[],check:string,exercise:string)=>({
    title:'Day '+Math.ceil(days*i/4)+' · '+title,explanation,steps,check,exercise,videoSearch:(name+' '+title+' beginner tutorial').slice(0,160)
  });
  return {
    title:'Starter workshop · '+name,
    explanation:'Build a small interactive demonstration of “'+name+'”. Teach one idea through an example a friend can try. '+lesson,
    analogy:'Think of a museum exhibit. A visitor moves one control, sees what changes and learns why.',
    outcome:'A working demonstration with an example, a short explanation and a way to reset.',
    prerequisites:['A browser, a text editor and a question you want the demo to answer.'],
    architecture:[
      {name:'Input',responsibility:'Let a visitor choose a sample or enter a value.'},
      {name:'Logic',responsibility:'Transform the input one step at a time. Record each step in a list.'},
      {name:'View',responsibility:'Show the current step, the result and one plain-language explanation.'}
    ],
    milestones:[
      step(1,'Choose a question','Narrow the topic to one thing a user can do.',[
        'Complete this sentence on paper. Someone studying '+name+' wants to find out what happens when they change ____.',
        'Write two example inputs and their expected results. Draw one screen for each.'
      ],'Can a friend predict what the button will do?','Remove every control that does not help answer your question.'),
      step(2,'Build the first example','Use a simple local page and sample data.',[
        'In index.html add a labelled input, a button and an output element. Start with your first example already filled in.',
        'In a script, connect the button to a function that takes the input and returns a list of intermediate results. Use textContent to display them.'
      ],'Check both examples against your notes.','Add a reset button that restores the first example.'),
      step(3,'Explain the steps','Let visitors move at their own pace.',[
        'Put Next and Previous buttons beside the result. Track the step number and prevent moving beyond the ends.',
        'Write a sentence explaining why each result changes. Show progress as text as well as colour.'
      ],'Go forward and back. The same step should always show the same result.','Try using only the keyboard.'),
      step(4,'Test with a friend','Watch where a new user hesitates.',[
        'Try an empty input, a very large input and a valid one. Make the page explain how to fix invalid values.',
        'Write a short README with the goal, how to run the example and its limits. Ask a friend to run it unaided.'
      ],'The visitor can explain the idea in their own words.','Improve the step that confused them most.')
    ],
    pitfalls:['Trying to teach the whole topic at once.','Using private information in examples. Use invented data.']
  };
}
