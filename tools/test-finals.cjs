const fs=require('fs'),vm=require('vm'),assert=require('assert');
const c={};vm.createContext(c);
vm.runInContext("function rallyPoints_(line){var m=String(line||'').match(/\\(([^)]*)\\)/),a=0,b=0;if(!m)return [0,0];m[1].split(',').forEach(function(g){var x=g.match(/^\\s*(\\d+)\\s*[-\\u2013]\\s*(\\d+)\\s*$/);if(x){a+=Number(x[1]);b+=Number(x[2]);}});return [a,b];}",c);
vm.runInContext(fs.readFileSync('app-script/FinalsAdmin.gs','utf8'),c);
let n=0;function test(name,f){f();console.log('PASS '+name);n++;}
const r7=['Wyoming','Blackwall','Long Jetty','Gosford','Killarney','Erina','Terrigal'].map((t,i)=>({teamNo:i+1,team:t}));
test('7 teams: 1v4, 2v3, 5v6, 7th has the bye',()=>{const s=c.fnSuggestTies_(r7);assert.deepEqual(s.ties.map(t=>[t.team1No,t.team2No]),[[1,4],[2,3],[5,6]]);assert.deepEqual(s.byes.map(b=>b.teamNo),[7]);});
test('6 and 8 teams pair with no bye; 2 teams go straight to a final',()=>{assert.equal(c.fnSuggestTies_(r7.slice(0,6)).byes.length,0);assert.equal(c.fnSuggestTies_(r7.slice(0,6)).ties.length,3);assert.equal(c.fnSuggestTies_(r7.concat({teamNo:8,team:'H'})).ties.length,4);const f=c.fnSuggestTies_(r7.slice(0,2));assert.deepEqual([f.ties[0].team1No,f.ties[0].team2No],[1,2]);});
const nos=[1,2,3,4,5,6,7];
test('validation: dates, teams, self-play, double booking on a date',()=>{
 const ok=[{date:'2027-09-02',team1No:1,team2No:4},{date:'2027-09-02',team1No:2,team2No:3}];assert.equal(c.fnCheckTies_(ok,nos,[]).length,2);
 assert.throws(()=>c.fnCheckTies_([],nos,[]),/at least one/);
 assert.throws(()=>c.fnCheckTies_([{date:'',team1No:1,team2No:2}],nos,[]),/date/);
 assert.throws(()=>c.fnCheckTies_([{date:'2027-09-02',team1No:1,team2No:9}],nos,[]),/two teams/);
 assert.throws(()=>c.fnCheckTies_([{date:'2027-09-02',team1No:1,team2No:1}],nos,[]),/itself/);
 assert.throws(()=>c.fnCheckTies_([{date:'2027-09-02',team1No:1,team2No:2},{date:'2027-09-02',team1No:2,team2No:3}],nos,[]),/already playing/);
 assert.throws(()=>c.fnCheckTies_([{date:'2027-09-02',team1No:5,team2No:6}],nos,[{date:'2027-09-02',team1No:5,team2No:1}]),/already playing/);
 assert.doesNotThrow(()=>c.fnCheckTies_([{date:'2027-09-09',team1No:5,team2No:1}],nos,[{date:'2027-09-02',team1No:5,team2No:1}]));});
test('fixture rows: one round per date, tie numbers per round, 5 lines each, standard ids',()=>{
 const t=c.fnCheckTies_([{date:'2027-09-02',team1No:1,team2No:4,label:'SF1'},{date:'2027-09-02',team1No:2,team2No:3},{date:'2027-09-02',team1No:5,team2No:6}],nos,[]);
 const p=c.fnFixtureRows_('FIN',t,5,[]);assert.equal(p.rows.length,15);assert.ok(p.rows.every(r=>r.round===1));
 assert.deepEqual(p.placed.map(x=>x.tie),[1,2,3]);assert.ok(p.rows.some(r=>r.fixture_id==='FIN-R1-L5-M3'&&r.team1No===5&&r.team2No===6));
 const q=c.fnFixtureRows_('FIN',[{date:'2027-09-09',team1No:1,team2No:2,label:'GF'},{date:'2027-09-02',team1No:7,team2No:4,label:'7v4'}],5,p.placed);
 assert.equal(q.placed[0].round,2);assert.equal(q.placed[1].round,1);assert.equal(q.placed[1].tie,4);assert.ok(q.rows.some(r=>r.fixture_id==='FIN-R1-L1-M4'));assert.ok(q.rows.some(r=>r.fixture_id==='FIN-R2-L1-M1'));});
const fx=[];for(let l=1;l<=5;l++)fx.push({fixture_id:'F-R1-L'+l+'-M1',round:1,team1_id:'A',team2_id:'B'});
const m=(l,g1,g2,sl)=>({fixture_id:'F-R1-L'+l+'-M1',games_p1:g1,games_p2:g2,score_line:sl});
test('tie winner by rubbers; incomplete tie has no winner',()=>{
 let r=c.fnTieResults_(fx,[m(1,3,0,''),m(2,3,1,''),m(3,0,3,'')])[0];assert.equal(r.complete,false);assert.equal(r.winner,null);assert.equal(r.r1,2);
 r=c.fnTieResults_(fx,[m(1,3,0,''),m(2,3,1,''),m(3,0,3,''),m(4,3,2,''),m(5,1,3,'')])[0];assert.equal(r.complete,true);assert.equal(r.winner,1);assert.equal(r.decidedBy,'rubbers');});
test('level on rubbers (walkover) falls to games, then rally points; truly level has no winner',()=>{
 const base=[m(1,3,0,'3-0 (11-5, 11-5, 11-5)'),m(2,0,3,'0-3 (5-11, 5-11, 5-11)')];
 const f2=fx.slice(0,2);let r=c.fnTieResults_(f2,base)[0];assert.equal(r.winner,null);assert.equal(r.level||r.complete,true);
 r=c.fnTieResults_(f2,[m(1,3,1,'3-1 (11-5, 9-11, 11-5, 11-5)'),m(2,1,3,'1-3 (5-11, 11-9, 5-11, 5-11)')])[0];assert.equal(r.r1,1);assert.equal(r.r2,1);assert.equal(r.g1,4);assert.equal(r.g2,4);assert.equal(r.rp1,68);
 assert.equal(r.winner,r.rp1>r.rp2?1:r.rp1<r.rp2?2:null);assert.equal(r.decidedBy,r.winner?'rally points':'');
 r=c.fnTieResults_(f2,[m(1,3,0,'3-0 (11-5, 11-5, 11-5)'),m(2,0,0,'Walkover')])[0];assert.equal(r.winner,1);});
console.log(n+' tests');
{const calls=[];const c2={};vm.createContext(c2);vm.runInContext(fs.readFileSync('app-script/FinalsAdmin.gs','utf8'),c2);
 c2.finalsList_=()=>({finals:[{comp:'F1'}]});
 c2.finalsView_=()=>({ties:[{label:'Semi Final 1',winner:'A'},{label:'Grand Final',winner:'B'}]});
 const r=c2.finalsForReport_('S');assert.equal(r[0].premiers,'B');assert.equal(r[0].ties.length,2);
 c2.finalsView_=()=>({ties:[{label:'Grand Final',winner:''}]});assert.equal(c2.finalsForReport_('S')[0].premiers,'');console.log('PASS report premiers only once the Grand Final has a winner');}
{const c3={};vm.createContext(c3);vm.runInContext(fs.readFileSync('app-script/FinalsAdmin.gs','utf8'),c3);
 const T=(round,tie,label,t1,t2,r1,r2,w,l,extra)=>Object.assign({round,tie,date:'2026-12-09',label,team1:t1,team2:t2,rubbers1:r1,rubbers2:r2,played:5,expected:5,complete:true,winner:w,loser:l,decidedBy:'rubbers'},extra||{});
 const P=(round,tie,label,t1,t2)=>({round,tie,date:'2026-12-16',label,team1:t1,team2:t2,rubbers1:0,rubbers2:0,played:0,expected:5,complete:false,winner:'',loser:'',decidedBy:''});
 const ranks={Wyoming:1,Blackwall:2,'Long Jetty':3,Killarney:4,Gosford:5,Erina:6,'Woy Woy':7};
 const view={premiers:'',ties:[T(1,1,'Semi Final 1 (1st v 4th)','Wyoming','Gosford',3,2,'Wyoming','Gosford'),T(1,2,'Semi Final 2 (2nd v 3rd)','Blackwall','Long Jetty',1,4,'Long Jetty','Blackwall'),T(1,3,'Semi Final 3 (5th v 6th)','Killarney','Erina',4,1,'Killarney','Erina'),P(2,1,'Final','Wyoming','Long Jetty'),P(2,2,'Consolation plate','Erina','Woy Woy')]};
 const svg=c3.fnBracketSvg_(view,ranks,{title:'Finals <2026> & co'});
 test('bracket svg: escaped title, results style with W/L and scores, upcoming ties as Vs boxes with weekday date',()=>{
  assert.ok(svg.startsWith('<svg')&&svg.endsWith('</svg>'));assert.ok(svg.includes('Finals &lt;2026&gt; &amp; co'));
  ['1st WYOMING','5th GOSFORD','4th KILLARNEY','3rd LONG JETTY'].forEach(n=>assert.ok(svg.includes(n),n));
  assert.ok(svg.includes('>W<')&&svg.includes('>L<'));assert.ok(svg.includes('Wed 16/12/26'));assert.ok(svg.includes('>Vs<'));assert.ok(svg.includes('Consolation plate'));
  assert.ok(svg.includes('7th Woy Woy'));assert.ok(!svg.includes('BYE'));assert.ok(!svg.includes('stroke-dasharray'));});
 test('lines: winners and the loser who plays on are joined; teams whose season ends have no line',()=>{
  assert.equal((svg.match(/<path /g)||[]).length,4);});
 test('premiers box beside the Final: empty until won, then the winner; semis never count as the final',()=>{
  assert.ok(svg.includes('PREMIERS'));assert.equal((svg.match(/PREMIERS/g)||[]).length,1);
  const done=JSON.parse(JSON.stringify(view));done.ties[3]=T(2,1,'Final','Wyoming','Long Jetty',3,2,'Wyoming','Long Jetty',{date:'2026-12-16'});done.premiers='Wyoming';
  const s2=c3.fnBracketSvg_(done,ranks,{});assert.ok(s2.includes('Premiers: Wyoming'));assert.ok(/PREMIERS<\/text><rect[^>]*\/><text[^>]*>Wyoming</.test(s2));
  assert.ok(c3.fnIsFinal_('Final')&&c3.fnIsFinal_('Grand Final')&&!c3.fnIsFinal_('Semi Final 1')&&!c3.fnIsFinal_('Consolation plate'));});
 test('ordinals, dates, empty view',()=>{assert.equal(c3.fnOrdinal_(11),'11th');assert.equal(c3.fnOrdinal_(22),'22nd');assert.equal(c3.fnOrdinal_(3),'3rd');assert.equal(c3.fnShortDate_('2026-12-09'),'9 Dec 2026');assert.equal(c3.fnWeekdayDate_('2026-12-16'),'Wed 16/12/26');assert.equal(c3.fnBracketSvg_({ties:[]},{}),'');});}
{const c4={};vm.createContext(c4);vm.runInContext(fs.readFileSync('app-script/FinalsAdmin.gs','utf8'),c4);
 const teams=['Wyoming','Blackwall','Long Jetty','Gosford','Killarney','Erina','Woy Woy'].map((n,i)=>({no:i+1,name:n}));
 const ranks={Wyoming:1,Blackwall:2,'Long Jetty':3,Killarney:4,Gosford:5,Erina:6,'Woy Woy':7};
 const T=(tie,t1,t2,w,l)=>({round:1,tie,date:'2026-12-09',label:'SF'+tie,team1:t1,team2:t2,winner:w,loser:l,complete:!!w});
 const done=[T(1,'Wyoming','Gosford','Wyoming','Gosford'),T(2,'Blackwall','Long Jetty','Long Jetty','Blackwall'),T(3,'Killarney','Erina','Killarney','Erina')];
 test('next ties: Final from the top two winners, plate = loser of the lowest tie v the bye team, a week later',()=>{
  const r=c4.fnNextTies_(done,teams,ranks);assert.equal(r.ties.length,2);
  assert.deepEqual([r.ties[0].team1,r.ties[0].team2,r.ties[0].label,r.ties[0].date],['Wyoming','Long Jetty','Final','2026-12-16']);
  assert.deepEqual([r.ties[1].team1,r.ties[1].team2,r.ties[1].label,r.ties[1].team2No],['Erina','Woy Woy','Consolation plate',7]);});
 test('next ties: waits for unfinished ties and says which; level ties block too',()=>{
  const part=done.slice();part[2]={...part[2],winner:'',loser:'',complete:false};const r=c4.fnNextTies_(part,teams,ranks);assert.equal(r.ties.length,0);assert.ok(/Waiting on SF3/.test(r.notes[0]));
  assert.equal(c4.fnNextTies_([],teams,ranks).ties.length,0);});
 test('next ties: no bye team means no plate; 4 teams gives just the Final',()=>{
  const four=teams.slice(0,4),t=[T(1,'Wyoming','Gosford','Wyoming','Gosford'),T(2,'Blackwall','Long Jetty','Long Jetty','Blackwall')];
  const r=c4.fnNextTies_(t,four,ranks);assert.equal(r.ties.length,1);assert.equal(r.ties[0].label,'Final');});}
