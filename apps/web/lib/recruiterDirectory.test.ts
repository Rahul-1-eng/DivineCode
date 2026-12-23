import { directorySpecialties,findRecruiters } from './recruiterDirectory';
const rows=[
 {id:'1',name:'Asha',title:'Backend engineer',company:'Example One',expertise:['System Design','DSA'],totalInr:500,contactPhone:'secret-1'},
 {id:'2',name:'Émile',title:'ML engineer',company:'Example Two',expertise:['AI','dsa'],totalInr:300,contactPhone:'secret-2'},
 {id:'3',name:'Mira',expertise:['AI'],totalInr:undefined}
];
test('matches combined public fields case insensitively without matching private phone',()=>{expect(findRecruiters(rows,'example backend','','listed').map(x=>x.id)).toEqual(['1']);expect(findRecruiters(rows,'emile','','listed').map(x=>x.id)).toEqual(['2']);expect(findRecruiters(rows,'secret','','listed')).toEqual([]);});
test('specialty deduplicates case and preserves original list',()=>{expect(directorySpecialties(rows)).toEqual(['AI','DSA','System Design']);expect(findRecruiters(rows,'','dsa','fee-low').map(x=>x.id)).toEqual(['2','1']);expect(rows.map(x=>x.id)).toEqual(['1','2','3']);});
test('missing fees last in either sort and unmatched query returns empty',()=>{expect(findRecruiters(rows,'','','fee-high').map(x=>x.id)).toEqual(['1','2','3']);expect(findRecruiters(rows,'','','fee-low').map(x=>x.id)).toEqual(['2','1','3']);expect(findRecruiters(rows,'not-present','','listed')).toEqual([]);});
