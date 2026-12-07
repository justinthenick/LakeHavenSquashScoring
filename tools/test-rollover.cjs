const fs=require('fs'),vm=require('vm'),assert=require('assert');
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('app-script/CompRollover.gs','utf8'),c);
let n=0;function test(name,f){f();console.log('PASS '+name);n++;}
// 7 teams x 5 lines = 35 players of descending strength
const mk=(i,extra)=>Object.assign({key:'p'+i,playerId:'P'+i,name:'Player '+i,rating:6-i*0.1,previousLine:Math.ceil((i+1)/7)},extra||{});
const noms=[];for(let i=0;i<35;i++)noms.push(mk(i));
const res=c.rvBuildTeams_(noms,{teams:7,lines:5});
test('every player placed exactly once',()=>{const k=res.teams.flatMap(t=>t.slots.map(s=>s.key));assert.equal(new Set(k).size,35);assert.equal(k.length,35);});
test('each line holds the next band of ranks, one per team',()=>{for(let l=0;l<5;l++){const keys=res.teams.map(t=>t.slots[l].key).map(k=>+k.slice(1)).sort((a,b)=>a-b);assert.deepEqual(keys,[...Array(7).keys()].map(i=>i+l*7));}});
test('team totals are closely balanced',()=>{const b=c.rvBalance_(noms,res);assert.ok(b.worstTeamGapPct<2,'gap '+b.worstTeamGapPct);});
test('surplus players become subs, shortfall is flagged',()=>{const r2=c.rvBuildTeams_(noms.concat([mk(40,{rating:1})]),{teams:7,lines:5});assert.equal(r2.subs.length,1);const r3=c.rvBuildTeams_(noms.slice(0,30),{teams:7,lines:5});assert.ok(r3.notes.join(' ').includes('empty'));});
test('justification explains line moves',()=>{const j=c.rvJustify_(noms,res,{teams:7});const mover=noms.find(x=>{const s=res.teams.flatMap(t=>t.slots).find(s=>s.key===x.key);return s.line!==x.previousLine;});if(mover)assert.ok(/Moving (up|down)/.test(j[mover.key][0]));assert.ok(Object.keys(j).length===35);});
test('new player rated by expected line or flagged at median',()=>{const x=c.rvResolveRatings_([mk(0),mk(7),mk(14),{key:'n1',name:'New A',isNew:true,expectedLine:2},{key:'n2',name:'New B',isNew:true}],5);assert.equal(x[3].ratingSource,'line');assert.equal(x[4].ratingSource,'unrated');assert.ok(x[4].notes[0].includes('median'));});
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
console.log(n+' rollover checks passed');
