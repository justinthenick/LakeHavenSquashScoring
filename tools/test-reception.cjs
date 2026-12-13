const fs=require('fs'),vm=require('vm'),assert=require('assert');
let n=0;function test(name,f){f();console.log('PASS '+name);n++;}
function env(){
 const db={arr:{},subs:{},added:[],noms:[]};
 const fx=[];
 const mk=(id,line,t1,t2,p1,p2,extra)=>Object.assign({id,line,team1:t1,team2:t2,player1Id:p1[0],player1:p1[1],player2Id:p2[0],player2:p2[1],scheduled:'2026-12-16',court:3,status:'',comp:'C'},extra||{});
 fx.push(mk('C-R1-L1-M1',1,'Wyoming','Long Jetty',['A','Ann Ames'],['B','Bob Bell']));
 fx.push(mk('C-R1-L2-M1',2,'Wyoming','Long Jetty',['C','Cat Cole'],['D','Dan Doe']));
 fx.push(mk('C-R1-L3-M1',3,'Wyoming','Long Jetty',['E','Eve Egg'],['F','Fay Fox'],{status:'Played'}));
 fx.push(mk('C-R1-L1-M2',1,'Erina','Woy Woy',['G','Gus Gray'],['H','Hal Hay'],{scheduled:'2026-12-23'}));
 const c={uniq_:a=>[...new Set(a)],bumpFxGen_(){},
  readFixtures_:()=>fx,
  getArrivalStatusForFixtures_:()=>({ok:true,data:Object.keys(db.arr).map(k=>({fixture_id:k.split(':')[0],player_id:k.split(':')[1],arrived_at:'t'}))}),
  getSubNominationsForFixtures_:()=>({ok:true,data:Object.keys(db.subs).map(k=>({fixture_id:k.split(':')[0],original_player_id:k.split(':')[1],sub_player_id:db.subs[k].id,sub_name:db.subs[k].name}))}),
  sbGet_:()=>({ok:true,data:[]}),
  sbUpsert_:(t,row)=>{db.noms.push(row);db.subs[row.fixture_id+':'+row.original_player_id]={id:row.sub_player_id,name:'SubName'};return {ok:true};},
  markPlayerArrived_:(f,p)=>{db.arr[f+':'+p]=1;return {ok:true};},
  clearArrival_:(f,p)=>{delete db.arr[f+':'+p];return {ok:true};},
  resolveOrAddPlayer_:name=>{db.added.push(name);return {ok:true,playerId:'NEW1',name,added:true};}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('app-script/Reception.gs','utf8'),c);return {c,db};
}
test('board: only tonight’s unplayed rubbers; one tile per player; open slots for walk-ins',()=>{
 const {c}=env();const b=c.receptionBoard_('2026-12-16');
 assert.deepEqual(b.players.map(p=>p.name),['Ann Ames','Bob Bell','Cat Cole','Dan Doe']);
 assert.equal(b.counts.players,4);assert.equal(b.counts.arrived,0);assert.equal(b.open.length,4);assert.deepEqual(b.teams,['Long Jetty','Wyoming']);
 assert.equal(b.players[0].slots[0].vs,'Long Jetty');assert.equal(b.players[0].slots[0].court,3);});
test('check in marks arrival for every rubber that player has tonight; undo clears it',()=>{
 const {c,db}=env();let r=c.receptionCheckIn_('2026-12-16','A',false);assert.equal(r.name,'Ann Ames');assert.ok(db.arr['C-R1-L1-M1:A']);
 let b=c.receptionBoard_('2026-12-16');assert.equal(b.counts.arrived,1);assert.equal(b.open.length,3);
 c.receptionCheckIn_('2026-12-16','A',true);assert.ok(!db.arr['C-R1-L1-M1:A']);
 assert.throws(()=>c.receptionCheckIn_('2026-12-16','ZZ',false),/not on tonight/);
 assert.throws(()=>c.receptionBoard_('16/12/2026'),/Invalid date/);});
test('walk-in subs for a player who has not arrived: nomination + arrival, then the slot is closed',()=>{
 const {c,db}=env();const r=c.receptionSub_('2026-12-16',{playerId:'S1'},'C-R1-L2-M1','C');
 assert.equal(r.slot.replacing,'Cat Cole');assert.equal(db.noms[0].nominated_by,'Reception kiosk');assert.ok(db.arr['C-R1-L2-M1:S1']);
 const b=c.receptionBoard_('2026-12-16');assert.ok(b.players.some(p=>p.id==='S1'&&p.isSub&&p.arrived));assert.ok(!b.players.some(p=>p.id==='C'));assert.ok(!b.open.some(o=>o.originalId==='C'));
 assert.throws(()=>c.receptionSub_('2026-12-16',{playerId:'S2'},'C-R1-L2-M1','C'),/already been named/);});
test('walk-in rules: arrived originals, players already listed, bad names and new players',()=>{
 const {c,db}=env();c.receptionCheckIn_('2026-12-16','D',false);
 assert.throws(()=>c.receptionSub_('2026-12-16',{playerId:'S1'},'C-R9-L1-M1','B'),/no longer available/);
 assert.throws(()=>c.receptionSub_('2026-12-16',{playerId:'S1'},'C-R1-L2-M1','D'),/already arrived/);
 assert.throws(()=>c.receptionSub_('2026-12-16',{playerId:'A'},'C-R1-L2-M1','C'),/already on tonight/);
 assert.throws(()=>c.receptionSub_('2026-12-16',{newName:'Cher'},'C-R1-L2-M1','C'),/first and last name/);
 const r=c.receptionSub_('2026-12-16',{newName:'  Sam   Newbie '},'C-R1-L2-M1','C');assert.equal(db.added[0],'Sam Newbie');assert.equal(r.created,true);assert.equal(r.playerId,'NEW1');});
test('queue: same rule as the scorer - played first, then ready pairs in the order they became ready',()=>{
 const {c}=env();const F=(id,st,p1,p2)=>({id,scheduled:'2026-12-16',status:st,team1:'W',team2:'L',player1Id:p1,player2Id:p2});
 const fx=[F('f1','','A','B'),F('f2','','C','D'),F('f3','Played','E','F'),F('f4','','G','H')];
 const arr={'f1:A':'2026-12-16T18:00:00Z','f1:B':'2026-12-16T18:20:00Z','f2:C':'2026-12-16T18:05:00Z','f2:D':'2026-12-16T18:06:00Z','f3:E':'2026-12-16T17:00:00Z','f3:F':'2026-12-16T17:01:00Z','f4:G':'2026-12-16T18:30:00Z'};
 let q=c.rcQueue_(fx,arr,{},'2026-12-16');
 assert.equal(q.f3,1);assert.equal(q.f2,2);assert.equal(q.f1,3);assert.ok(!q.f4);
 q=c.rcQueue_(fx,Object.assign({},arr,{'f4:H':'2026-12-16T18:25:00Z'}),{},'2026-12-16');assert.equal(q.f4,4);
 q=c.rcQueue_(fx,arr,{'f4:G':{id:'S'}},'2026-12-16');assert.ok(!q.f4);});
console.log(n+' reception tests');
