const fs=require('fs'),vm=require('vm'),assert=require('assert');let acorn;try{acorn=require('acorn');}catch(e){acorn=require('./package/dist/acorn.js');}
let count=0;function test(n,f){f();console.log('PASS '+n);count++;}
const c={};vm.createContext(c);vm.runInContext(fs.readFileSync('app-script/AdminApp.gs','utf8'),c);
const d={comp:'T',players:[{player_id:'a',name:'Same Name'},{player_id:'b',name:'Same Name'},{player_id:'c',name:'C'}],teams:[1,2,3].map(i=>({team_id:i,team_no:i,team_name:'Team '+i})),roster:[{player_id:'a',team_id:1,line:1},{player_id:'b',team_id:2,line:1},{player_id:'c',team_id:3,line:1}],fixtures:[{fixture_id:'f',round:1,line:1,team1_id:1,team2_id:2,player1_id:'a',player2_id:'b'},{fixture_id:'g',round:2,line:1,team1_id:2,team2_id:3,player1_id:'b',player2_id:'c'}],matches:[{fixture_id:'f',player1_id:'a',player2_id:'b',games_p1:3,games_p2:0,score_line:'3-0'},{fixture_id:'g',player1_id:'a',player2_id:'c',games_p1:3,games_p2:1,score_line:'3-1'}]};
let s=c.buildCompetitionStandings_(d,{}),r=c.reportFromStandings_(s);
test('same-name players are distinct by ID',()=>{assert.equal(s.individuals.find(x=>x.playerId==='a').points,6);assert.equal(s.individuals.find(x=>x.playerId==='b').points,1);});
test('missing substitute flag never grants extra individual points',()=>assert.equal(s.individuals.find(x=>x.playerId==='a').points,6));
test('substitute still contributes full team games and tie bonus',()=>assert.equal(s.teams.find(x=>x.teamNo===2).byRound[2],5));
test('scheduled absent player is AWAY and sub on bye retains BYE',()=>{assert.equal(r.lines[0].rows.find(x=>x.playerId==='a').byRound[1],'BYE');assert.equal(r.lines[0].rows.find(x=>x.playerId==='b').byRound[1],'AWAY');});
const duplicate=JSON.parse(JSON.stringify(d));duplicate.fixtures.push({...d.fixtures[0],fixture_id:'duplicate'});duplicate.matches.push({...d.matches[0],fixture_id:'duplicate'});
test('multiple scheduled appearances fail visibly instead of summing',()=>{const x=c.buildCompetitionStandings_(duplicate,{});assert.equal(c.reportFromStandings_(x).lines[0].rows[0].byRound[0],'CHECK');});
const partial=JSON.parse(JSON.stringify(d));partial.fixtures.push({...d.fixtures[0],fixture_id:'line2',line:2,player1_id:null,player2_id:null});
test('partial ties do not publish a premature team bonus',()=>assert.equal(c.buildCompetitionStandings_(partial,{}).teams.find(t=>t.teamNo===1).byRound[1],undefined));
const scratch=JSON.parse(JSON.stringify(d));Object.assign(scratch.matches[0],{games_p1:0,games_p2:0,score_line:'0-0 (scratched)'});
test('legacy played flag without saved result is CHECK, not a silent gap',()=>{const x=JSON.parse(JSON.stringify(d));x.matches=[];x.fixtures[0].played=true;const report=c.reportFromStandings_(c.buildCompetitionStandings_(x,{}));assert.equal(report.lines[0].rows[0].byRound[0],'CHECK');assert(report.warnings[0].includes('no saved result'));});
test('double scratch marks AWAY and awards team 1.5 each',()=>{const x=c.buildCompetitionStandings_(scratch,{});assert.equal(x.teams.find(t=>t.teamNo===1).byRound[1],1.5);assert.equal(c.reportFromStandings_(x).lines[0].rows[0].byRound[0],'AWAY');});
test('workbook URL parsing rejects arbitrary destinations',()=>{assert.equal(c.outputWorkbookId_('https://docs.google.com/spreadsheets/d/abcdefghijklmnopqrst/edit'),'abcdefghijklmnopqrst');assert.throws(()=>c.outputWorkbookId_('https://evil.example/id'));});
test('admin and scorer browser scripts parse',()=>{for(const f of ['app-script/Admin.html',fs.existsSync('site/index.html')?'site/index.html':'index.html']){const h=fs.readFileSync(f,'utf8');for(const m of h.matchAll(/<script>([\s\S]*?)<\/script>/g))acorn.parse(m[1],{ecmaVersion:2022});}});
c.getOutputConfig_=()=>({workbookId:'test',url:'test',scanRequired:true});c.validateOutputWorkbook_=()=>({});c.findSheet_=()=>({});c.loadCompetitionData_=()=>d;c.getRules_=()=>({});
test('round export blocks absent scan attachments',()=>assert.throws(()=>c.outputRoundPlan_('T',1),/Missing scanned sheets/));
test('round export blocks missing match results',()=>{const saved=d.matches;d.matches=[];assert.throws(()=>c.outputRoundPlan_('T',1),/Missing results/);d.matches=saved;});
test('blank output configuration blocks send with setup instructions',()=>{c.getOutputConfig_=()=>({workbookId:'',message:'Save workbook ID'});assert.throws(()=>c.outputRoundPlan_('T',1),/Save workbook ID/);});
let written;
c.SpreadsheetApp={flush(){}};
test('single native write preserves intervening formulas and verifies cells',()=>{
 const range={getValues:()=>written||[[1,10,2]],getFormulas:()=>[['','=SUM(A1,C1)','']],setValues:v=>{written=v;}};
 const sheet={getRange:()=>range};const req=(col,value)=>({updateCells:{range:{startRowIndex:0,startColumnIndex:col},rows:[{values:[{userEnteredValue:{numberValue:value}}]}]}});
 c.applyOutputCells_(sheet,[req(0,6),req(2,3)]);assert.equal(written[0][1],'=SUM(A1,C1)');assert.equal(written[0][0],6);assert.equal(written[0][2],3);
});
vm.runInContext(fs.readFileSync('app-script/Code.gs','utf8'),c);
c.sbGet_=()=>({ok:true,data:[{fixture_id:'played',games_p1:3,games_p2:1,score_line:'3-1'},{fixture_id:'scratch',games_p1:0,games_p2:0,score_line:'0-0 (scratched)'}]});c.requireSb_=r=>r;
c.CacheService={getScriptCache:()=>({getAll:()=>({'progress:live':JSON.stringify({games:[1,0],points:[7,4],players:['A','B']})})})};
test('fixture status distinguishes live, final, scratch, missing result and unplayed',()=>{const states=c.fixtureStatuses_(['played','scratch','live','missing','new'].map(id=>({fixture_id:id,comp_ref:'T',played:id==='missing'})));assert.equal(states.played.status,'Played');assert.equal(states.scratch.status,'Scratched');assert.equal(states.live.status,'Underway');assert(states.live.result.includes('7–4'));assert.equal(states.missing.status,'Needs review');assert.equal(states.new.status,'Not yet played');});
test('retired scorer ID resolves to canonical identity',()=>{c.sbGet_=(t,q)=>t==='player_aliases'?{ok:true,data:[{player_id:'canonical'}]}:{ok:true,data:[{player_id:q.includes('canonical')?'canonical':'wrong'}]};assert.equal(c.resolveScorerIdentity_('retired','A'),'canonical');});
test('round export does not require scans when competition has scan setting off',()=>{c.getOutputConfig_=()=>({workbookId:'test',url:'test',scanRequired:false});c.validateOutputWorkbook_=()=>({});c.findSheet_=()=>({});c.loadCompetitionData_=()=>d;c.getRules_=()=>({});let msg='';try{c.outputRoundPlan_('T',1);}catch(e){msg=String(e&&e.message||e);}assert(!/Missing scanned sheets/.test(msg),msg);});
vm.runInContext(fs.readFileSync('app-script/PlayerMerge.gs','utf8'),c);
const dupRows=[['P1','Chris Meikle'],['P2','chris  meikle'],['P3','Meikle Chris'],['P4','Matt Sutton'],['P5','Mathew Sutton'],['P6','Jon Smyth'],['P7','John Smith'],['P8','Zed Quark'],['P9','Alan Brown','fam@x.com'],['P10','Brenda Brown','fam@x.com'],['P11','Rob Lee'],['P12','Robert Lee']].map(r=>({player_id:r[0],name:r[1],email:r[2]||'',phone:'',grade:''}));
c.sbGet_=()=>({ok:true,data:dupRows});c.PropertiesService={getScriptProperties:()=>({getProperty:()=>null,setProperty(){},deleteProperty(){}})};
const dg=c.findDuplicatePlayers_().groups,has=(a,b)=>dg.some(g=>g.players.some(p=>p.id===a)&&g.players.some(p=>p.id===b));
test('duplicate finder groups same name, swapped order and case/space variants',()=>{assert(has('P1','P2')&&has('P1','P3'));});
test('duplicate finder catches short/long first names and typos',()=>{assert(has('P4','P5'));assert(has('P6','P7'));assert(has('P11','P12'));});
test('duplicate finder ignores unrelated players and family-shared emails',()=>{assert(!has('P8','P1'));assert(!has('P9','P10'));});
test('duplicate finder suggests the legacy P#### id as the one to keep',()=>{const g=dg.find(g=>g.players.some(p=>p.id==='P2'));assert.equal(g.suggestedKeep,'P1');});
test('merge refuses a duplicate list containing the preferred player',()=>{assert.throws(()=>c.previewPlayerMerge_('P1',['P1']),/cannot also be a duplicate/);assert.throws(()=>c.mergePlayers_('P1',[]),/at least one/);});
test('warm-up setting: default 3 minutes, 0 disables, bad lengths refused',()=>{c.sbGet_=()=>({ok:true,data:[]});assert.equal(c.compWarmupSeconds_('T'),180);c.sbGet_=()=>({ok:true,data:[{warmup_seconds:0}]});assert.equal(c.compWarmupSeconds_('T'),0);c.sbGet_=()=>({ok:true,data:[{warmup_seconds:120}]});assert.equal(c.compWarmupSeconds_('T'),120);assert.throws(()=>c.setCompWarmupSeconds_('T',10),/between 30 seconds/);assert.throws(()=>c.setCompWarmupSeconds_('T',5000),/between 30 seconds/);let saved;c.sbUpdate_=(t,q,b)=>{saved=b;return {ok:true};};c.setCompWarmupSeconds_('T',0);assert.equal(saved.warmup_seconds,0);});
console.log(count+' output checks passed');
{const t=JSON.parse(JSON.stringify(d));
 t.players=[{player_id:'x',name:'X'},{player_id:'y',name:'Y'},{player_id:'z',name:'Z'},{player_id:'w',name:'W'}];
 t.teams=[1,2,3,4].map(i=>({team_id:i,team_no:i,team_name:'Team '+i}));
 t.roster=[{player_id:'x',team_id:1,line:1},{player_id:'y',team_id:2,line:1},{player_id:'z',team_id:3,line:1},{player_id:'w',team_id:4,line:1}];
 t.fixtures=[{fixture_id:'a1',round:1,line:1,team1_id:1,team2_id:2,player1_id:'x',player2_id:'y'},{fixture_id:'a2',round:1,line:1,team1_id:3,team2_id:4,player1_id:'z',player2_id:'w'}];
 t.matches=[{fixture_id:'a1',player1_id:'x',player2_id:'y',games_p1:3,games_p2:0,score_line:'3-0 (11-9, 11-9, 11-9)'},{fixture_id:'a2',player1_id:'z',player2_id:'w',games_p1:3,games_p2:0,score_line:'3-0 (11-1, 11-1, 11-1)'}];
 const st=c.buildCompetitionStandings_(t,{}),by=n=>st.teams.find(x=>x.teamNo===n);
 test('rally points parsed from score line',()=>{assert.equal(by(1).rf,33);assert.equal(by(1).ra,27);assert.equal(by(3).rd,30);});
 test('teams level on points are ranked by rally-point difference',()=>{assert.equal(by(1).points,by(3).points);assert.equal(by(3).rank,1);assert.equal(by(1).rank,2);assert.equal(by(1).tied,false);assert.equal(by(2).rank,3);assert.equal(by(4).rank,4);assert.equal(st.teams[0].teamNo,3);});
 test('walkover has no rally points',()=>assert.deepEqual(Array.from(c.rallyPoints_('0-0 (scratched)')),[0,0]));
}
{const r2=c.reportFromStandings_(c.buildCompetitionStandings_(d,{}));test('comp report teams carry rank and rally difference',()=>{assert.ok(r2.teams.every(t=>typeof t.rank==='number'&&typeof t.rd==='number'));});}
