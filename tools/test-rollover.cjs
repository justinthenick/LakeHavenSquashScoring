const fs=require('fs'),vm=require('vm'),assert=require('assert');
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('app-script/CompRollover.gs','utf8'),c);vm.runInContext(fs.readFileSync('app-script/RolloverAdmin.gs','utf8'),c);
let n=0;function test(name,f){f();console.log('PASS '+name);n++;}
// 7 teams x 5 lines = 35 players of descending strength
const mk=(i,extra)=>Object.assign({key:'p'+i,playerId:'P'+i,name:'Player '+i,rating:20-i*0.4,previousLine:Math.ceil((i+1)/7)},extra||{});
const noms=[];for(let i=0;i<35;i++)noms.push(mk(i));
const res=c.rvBuildTeams_(noms,{teams:7,lines:5});
test('every player placed exactly once',()=>{const k=res.teams.flatMap(t=>t.slots.map(s=>s.key));assert.equal(new Set(k).size,35);assert.equal(k.length,35);});
test('each line holds the next band of ranks, one per team',()=>{for(let l=0;l<5;l++){const keys=res.teams.map(t=>t.slots[l].key).map(k=>+k.slice(1)).sort((a,b)=>a-b);assert.deepEqual(keys,[...Array(7).keys()].map(i=>i+l*7));}});
test('team totals are closely balanced',()=>{const b=c.rvBalance_(noms,res);assert.ok(b.worstTeamGapPct<2,'gap '+b.worstTeamGapPct);});
test('surplus players become subs, shortfall is flagged',()=>{const r2=c.rvBuildTeams_(noms.concat([mk(40,{rating:1})]),{teams:7,lines:5});assert.equal(r2.subs.length,1);const r3=c.rvBuildTeams_(noms.slice(0,30),{teams:7,lines:5});assert.ok(r3.notes.join(' ').includes('empty'));});
test('justification explains line moves',()=>{const j=c.rvJustify_(noms,res,{teams:7});const mover=noms.find(x=>{const s=res.teams.flatMap(t=>t.slots).find(s=>s.key===x.key);return s.line!==x.previousLine;});if(mover)assert.ok(/Moving (up|down)/.test(j[mover.key][0]));assert.ok(Object.keys(j).length===35);});
test('new player rated by expected line or flagged mid-field',()=>{const x=c.rvResolveRatings_([{key:'n1',name:'New A',isNew:true,expectedLine:2},{key:'n2',name:'New B',isNew:true},{key:'n3',name:'New C',isNew:true,expectedLine:2.5}],5);assert.equal(x[0].ratingSource,'line');assert.equal(x[0].rating,c.rvIndex_(3.5,2));assert.equal(x[1].ratingSource,'unrated');assert.ok(x[1].notes[0].includes('expected line'));assert.ok(x[2].rating<x[0].rating&&x[2].rating>c.rvIndex_(3.5,3));});
test('line anchoring: a line-5 star does not leapfrog a line-1 regular',()=>{const r=c.rvRatings_({individuals:[{playerId:'a',player:'A',points:60,played:10,won:9,rf:0,ra:0,lines:{5:10}},{playerId:'b',player:'B',points:35,played:10,won:5,rf:0,ra:0,lines:{1:10}},{playerId:'c',player:'C',points:30,played:10,won:3,rf:0,ra:0,lines:{3:10}}]});assert.ok(r[1].rating>r[0].rating,'line1 regular should outrank line5 star');assert.ok(r[0].perf>r[1].perf);});
test('ratings: average dominates, small samples shrink to the mean',()=>{const r=c.rvRatings_({individuals:[{playerId:'a',player:'A',points:60,played:10,won:9,rf:0,ra:0,lines:{1:10}},{playerId:'b',player:'B',points:30,played:10,won:3,rf:0,ra:0,lines:{3:10}},{playerId:'c',player:'C',points:6,played:1,won:1,rf:0,ra:0,lines:{5:1}}]});assert.ok(r[0].rating>r[1].rating);assert.equal(r[0].previousLine,1);assert.equal(r[2].confidence,'low');assert.ok(r[2].avg===6&&r[2].rating<r[0].rating);});
for(const [teams,cycles] of [[7,1],[8,1],[7,2],[6,2]]){
 const nos=[...Array(teams).keys()].map(i=>i+1),rd=c.rvSchedule_(nos,cycles,'2027-02-03');
 test(`round robin ${teams} teams x${cycles}: rounds, meetings and byes`,()=>{
  const per=teams%2?teams:teams-1;assert.equal(rd.length,per*cycles);
  const meet={};rd.forEach(r=>{const seen=new Set();r.ties.forEach(t=>{[t.team1,t.team2].forEach(x=>{assert.ok(!seen.has(x));seen.add(x);});const k=[t.team1,t.team2].sort().join('-');meet[k]=(meet[k]||0)+1;});
   assert.equal(seen.size+(r.bye?1:0),teams);if(teams%2)assert.ok(r.bye);else assert.equal(r.bye,null);});
  assert.equal(Object.keys(meet).length,teams*(teams-1)/2);Object.values(meet).forEach(v=>assert.equal(v,cycles));
  if(teams%2){const byes={};rd.forEach(r=>byes[r.bye]=(byes[r.bye]||0)+1);Object.values(byes).forEach(v=>assert.equal(v,cycles));}
 });
}
test('weekly dates, skip dates respected',()=>{const rd=c.rvSchedule_([1,2,3,4],1,'2027-02-03',{skipDates:['2027-02-10']});assert.equal(rd[0].date,'2027-02-03');assert.equal(rd[1].date,'2027-02-17');assert.equal(rd[2].date,'2027-02-24');});
test('fixture rows use the existing id format',()=>{const rows=c.rvFixtureRows_('NEW1',c.rvSchedule_([1,2,3,4],1,'2027-02-03'),5);assert.equal(rows.length,3*2*5);assert.ok(rows.some(r=>r.fixture_id==='NEW1-R1-L5-M2'));});
{
 const nominees=[];for(let i=0;i<28;i++)nominees.push({playerId:'P'+i,name:'Player '+i,previousLine:Math.ceil((i+1)/7),rating:c.rvIndex_(3.5+((i%7)-3)*0.2,Math.ceil((i+1)/7)),perf:3.5,played:8,previousAvg:3.5,returning:true});
 nominees.push({name:'Newbie One',email:'n@x.com',phone:'0400',expectedLine:2,returning:true},{name:'Newbie Two',returning:true},{playerId:'P99',name:'Non Returner',returning:false,rating:5});
 const cfg={sourceComp:'OLD',newComp:'NEW2027',name:'New season',startDate:'2027-02-03',teams:6,lines:5,cycles:2,rules:{pointsToWin:15,winByTwo:true,bestOf:5,scanRequired:false,warmupSeconds:180},nominees};
 const d=c.rolloverGenerate_(cfg);
 test('rollover generate: non-returners excluded, new players included and flagged',()=>{assert.ok(!d.nominees.some(x=>x.playerId==='P99'));const nb=d.nominees.find(x=>x.name==='Newbie Two');assert.equal(nb.ratingSource,'unrated');assert.ok(d.warnings.some(w=>w.includes('Newbie Two')));assert.equal(d.nominees.find(x=>x.name==='Newbie One').ratingSource,'line');});
 test('rollover generate: 30 players, 6 teams x 5 lines fills every slot, 10 rounds x2 cycles',()=>{assert.equal(d.emptySlots,0);assert.equal(d.subs.length,0);assert.equal(d.rounds.length,10);});
 test('rollover generate: justifications cover every placed player',()=>{assert.equal(Object.keys(d.justify).length,30);});
 test('manual swap is re-evaluated and double placement rejected',()=>{const e=JSON.parse(JSON.stringify(d)),a=e.teams[0].slots[0].key,b=e.teams[1].slots[0].key;e.teams[0].slots[0].key=b;e.teams[1].slots[0].key=a;const r=c.rolloverEvaluate_(e);assert.ok(r.balance.teamSpread>=0);const bad=JSON.parse(JSON.stringify(d));bad.teams[0].slots[0].key=bad.teams[1].slots[0].key;assert.throws(()=>c.rolloverEvaluate_(bad),/two places/);});
 test('launch plan: comp row, teams, fixtures, roster and subs',()=>{const x=c.rvLaunchPlan_(d,{points_per_game:11,win_by_two:false,best_of:5,scan_required:true,output_workbook_id:'W1'});
  assert.equal(x.compRow.points_per_game,15);assert.equal(x.compRow.win_by_two,true);assert.equal(x.compRow.scan_required,false);assert.equal(x.compRow.output_workbook_id,'W1');assert.deepEqual(Array.from(x.droppedRules),['warmup_seconds']);
  assert.equal(x.teams.length,6);assert.equal(x.fixtures.length,10*3*5);assert.equal(x.roster.length,30);assert.equal(x.filled,30);
  assert.ok(x.roster.some(r=>r.player==='Newbie One'&&r.playerId===''&&r.email==='n@x.com'));assert.throws(()=>c.rvLaunchPlan_(Object.assign({},d,{cfg:Object.assign({},d.cfg,{newComp:'x y'})}),null),/code/);});
}
{
 const T=7,mkp=(i,line,perf)=>({key:'q'+i,playerId:'Q'+i,name:'Q '+i,previousLine:line,perf,rating:c.rvIndex_(perf,line),played:10,previousAvg:perf,winPct:50});
 const ps=[];for(let l=1;l<=5;l++)for(let j=0;j<T;j++)ps.push(mkp((l-1)*T+j,l,5.5-j*0.5));       // within a line: j=0 best ... j=6 worst
 const forced=c.rvForcedLines_(ps,{promo:1,lines:5}),r=c.rvBuildTeams_(ps,{teams:T,lines:5},forced);
 const lineOf={};r.teams.forEach(t=>t.slots.forEach(s=>lineOf[s.key]=s.line));
 test('promotion rule: best of each line moves up, worst moves down, ends stay',()=>{
  assert.equal(lineOf['q'+(2*T+0)],2);assert.equal(lineOf['q'+(2*T+6)],4);   // line 3 best -> 2, worst -> 4
  assert.equal(lineOf['q0'],1);assert.equal(lineOf['q'+(4*T+6)],5);          // line 1 best stays, line 5 worst stays
  assert.equal(lineOf['q'+(T+0)],1);assert.equal(lineOf['q'+(3*T+6)],5);});
 test('promotion rule: every line still has one player per team',()=>{for(let l=1;l<=5;l++)assert.equal(r.teams.filter(t=>t.slots[l-1].key).length,T);assert.equal(Object.keys(lineOf).length,35);});
 test('promotion rule: teams still balanced',()=>{assert.ok(c.rvBalance_(ps,r).worstTeamGapPct<3,'gap '+c.rvBalance_(ps,r).worstTeamGapPct);});
 test('promotion rule off: nobody is forced; admin overrides work',()=>{assert.equal(Object.keys(c.rvForcedLines_(ps,{promo:0,lines:5})).length,0);
  const o=ps.map(p=>Object.assign({},p));o[10].ruleMove='up';o[11].ruleMove='stay';const f=c.rvForcedLines_(o,{promo:0,lines:5});assert.equal(f[o[10].key].line,o[10].previousLine-1);assert.equal(f[o[11].key].line,o[11].previousLine);});
 test('promotion rule: new line-1 promotion and last-line relegation are ignored',()=>{const f=c.rvForcedLines_(ps,{promo:2,lines:5});assert.ok(!f['q0']&&!f['q1']);assert.ok(!f['q'+(4*T+6)]);assert.equal(f['q'+(T)].line,1);});
}
{
 const mk2=(i,l,perf,extra)=>Object.assign({key:'z'+i,name:'Z'+i,previousLine:l,perf,rating:c.rvIndex_(perf,l),played:10,previousAvg:perf},extra||{});
 const ps=[mk2(0,2,4,{pinLine:'1'}),mk2(1,2,3,{pinLine:'2'}),mk2(2,3,3,{pinLine:'5'}),mk2(3,3,3)];
 const f=c.rvForcedLines_(ps,{promo:0,lines:5});
 test('expected-line pin forces that line (up, same, down), unpinned players are free',()=>{assert.equal(f.z0.line,1);assert.match(f.z0.why,/up from line 2/);assert.equal(f.z1.line,2);assert.equal(f.z2.line,5);assert.match(f.z2.why,/down from line 3/);assert.ok(!f.z3);});
}
{
 const mk=(i,line,perf,played,x)=>Object.assign({key:'a'+i,name:'A'+i,previousLine:line,perf,rating:c.rvIndex_(perf,line),played,previousAvg:perf,possible:12},x||{});
 test('attendance: under 6 rubbers is held on the previous line, whatever the results',()=>{const f=c.rvForcedLines_([mk(0,2,5.5,4),mk(1,3,1.5,0)],{promo:2,lines:5});assert.equal(f.a0.line,2);assert.match(f.a0.why,/Held on line 2: played only 4 of 12 possible/);assert.equal(f.a1.line,3);});
 test('attendance: 6 to 8 rubbers move one line only on clear evidence',()=>{const f=c.rvForcedLines_([mk(0,3,4.8,7),mk(1,3,2.2,8),mk(2,3,3.8,6),mk(3,1,5.5,6),mk(4,5,1.0,6)],{promo:0,lines:5});
  assert.equal(f.a0.line,2);assert.equal(f.a1.line,4);assert.equal(f.a2.line,3);assert.match(f.a2.why,/not clear enough/);assert.equal(f.a3.line,1);assert.equal(f.a4.line,5);});
 test('attendance: 9+ rubbers are left to the normal rating and promotion rule; admin pins still win',()=>{const f=c.rvForcedLines_([mk(0,3,5,9),mk(1,3,1.0,4,{pinLine:'2'})],{promo:0,lines:5});assert.ok(!f.a0);assert.equal(f.a1.line,2);});
 test('ratings: walkover wins are not real rubbers; absent players have no played rubbers',()=>{
  const r=c.rvRatings_({individuals:[{playerId:'a',player:'A',points:30,played:6,won:6,rf:0,ra:0,lines:{2:6},wo:3,woPts:18},{playerId:'b',player:'B',points:20,played:6,won:3,rf:0,ra:0,lines:{2:6}}]});
  assert.equal(r[0].played,3);assert.equal(r[0].avg,4);assert.equal(r[0].winPct,100);assert.equal(r[1].played,6);});
}
console.log(n+' rollover checks passed');
