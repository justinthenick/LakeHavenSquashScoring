// Season rollover: admin-facing steps (load the finishing comp, generate/evaluate/save a draft, launch).
// Browser-callable wrappers are in Security.gs and admin-guarded. The maths is in CompRollover.gs.

var RV_RULE_KEYS_ = {pointsToWin:'points_per_game',winByTwo:'win_by_two',bestOf:'best_of',scanRequired:'scan_required',warmupSeconds:'warmup_seconds'};

function rolloverLoadSource_(comp){
 comp=String(comp||'').trim();if(!comp)throw new Error('Choose the finishing comp.');
 var data=loadCompetitionData_(comp),s=buildCompetitionStandings_(data,getRules_(comp)),ratings=rvRatings_(s),rb={};
 ratings.forEach(function(r){rb[r.playerId]=r;});
 var subs=requireSb_(sbGet_('roster_substitutes','select=player_id,line&comp_ref=eq.'+encodeURIComponent(comp))).data;
 var ids={},cand={};
 (s.currentRoster||[]).forEach(function(r){ids[r.playerId]=1;cand[r.playerId]={previousLine:r.line,previousTeam:r.teamName,role:'roster'};});
 subs.forEach(function(r){if(!cand[r.player_id]){ids[r.player_id]=1;cand[r.player_id]={previousLine:Number(r.line)||null,previousTeam:'',role:'sub'};}});
 ratings.forEach(function(r){if(!cand[r.playerId]){ids[r.playerId]=1;cand[r.playerId]={previousLine:r.previousLine,previousTeam:r.previousTeam,role:'played'};}});
 var keys=Object.keys(ids),contacts={};
 if(keys.length)requireSb_(sbGet_('players','select=player_id,name,email,phone&player_id=in.('+keys.join(',')+')')).data.forEach(function(p){contacts[p.player_id]=p;});
 var list=keys.filter(function(id){return contacts[id];}).map(function(id){
  var c=cand[id],r=rb[id],k=contacts[id],line=c.previousLine||(r&&r.previousLine)||null;
  var o={key:id,playerId:id,name:k.name,email:k.email||'',phone:k.phone||'',previousLine:line,previousTeam:c.previousTeam||'',role:c.role,returning:true,
   points:r?r.points:null,played:r?r.played:0,possible:(s.possible&&s.possible[id])||0,avg:r&&r.played?r.avg:null,winPct:r?r.winPct:null,rallyDiff:r?r.rallyDiff:null,confidence:r?r.confidence:'low'};
  if(r&&r.played>=RV_MIN_RUBBERS&&line){o.perf=r.perf;o.rating=rvIndex_(r.perf,line);o.previousAvg=r.avg;}
  else if(r&&r.played&&line){o.perf=r.perf;o.previousAvg=r.avg;o.expectedLine=line;o.ratingSource='unrated';}
  else{o.expectedLine=line||'';o.ratingSource='unrated';}
  return o;});
 // finishing position within last season's line, on ladder points (ties share a position)
 var grp={};list.forEach(function(p){if(p.previousLine&&p.played>0&&p.points!=null)(grp[p.previousLine]=grp[p.previousLine]||[]).push(p);});
 Object.keys(grp).forEach(function(l){grp[l].forEach(function(p){p.finish=1+grp[l].filter(function(x){return x.points>p.points;}).length;p.lineSize=grp[l].length;});});
 list.sort(function(a,b){return (a.previousLine||9)-(b.previousLine||9)||(a.finish||99)-(b.finish||99)||(b.rating||0)-(a.rating||0)||(a.name<b.name?-1:1);});
 var comps=sbGet_('comps','select=*&comp_ref=eq.'+encodeURIComponent(comp)),row=(comps.ok&&comps.data[0])||{};
 var rules={pointsToWin:row.points_per_game||15,winByTwo:!!row.win_by_two,bestOf:row.best_of||5,scanRequired:row.scan_required!==false,warmupSeconds:row.warmup_seconds==null?180:row.warmup_seconds};
 var lines=0;list.forEach(function(p){if(p.previousLine>lines)lines=p.previousLine;});
 return {ok:true,comp:comp,sourceTeams:data.teams.length,sourceLines:lines,sourceRounds:(s.rounds||[]).length,candidates:list,minRubbers:RV_MIN_RUBBERS,rules:rules,hasWorkbook:!!row.output_workbook_id,warnings:s.warnings||[]};
}

function rvCheckConfig_(cfg){
 var T=Number(cfg.teams),L=Number(cfg.lines),C=Number(cfg.cycles||1);
 if(!(T>=2&&T<=24))throw new Error('Teams must be between 2 and 24.');
 if(!(L>=1&&L<=5))throw new Error('Lines must be between 1 and 5 (the roster supports lines 1 to 5).');
 if(!(C>=1&&C<=4))throw new Error('Times each team plays each other must be 1 to 4.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(cfg.startDate||'')))throw new Error('Choose a start date.');
 return {teams:T,lines:L,cycles:C};
}

function rolloverGenerate_(cfg){
 var k=rvCheckConfig_(cfg),noms=[],seen={};
 (cfg.nominees||[]).forEach(function(n,i){
  if(n.returning===false)return;
  var name=String(n.name||'').trim();if(!name)return;
  var key=n.playerId?String(n.playerId):'new'+(i+1);if(seen[key])return;seen[key]=1;
  noms.push({key:key,playerId:n.playerId||'',name:name,email:String(n.email||'').trim(),phone:String(n.phone||'').trim(),isNew:!n.playerId,
   rating:typeof n.rating==='number'?n.rating:undefined,perf:n.perf,previousLine:n.previousLine||null,previousTeam:n.previousTeam||'',previousAvg:n.previousAvg==null?null:n.previousAvg,
   played:n.played||0,possible:n.possible||0,winPct:n.winPct==null?null:n.winPct,rallyDiff:n.rallyDiff==null?null:n.rallyDiff,confidence:n.confidence||'low',expectedLine:n.expectedLine,ratingSource:n.ratingSource,ruleMove:n.ruleMove||'',pinLine:n.pinLine||'',notes:[]});
 });
 if(noms.length<k.teams)throw new Error('Only '+noms.length+' players are nominated for '+k.teams+' teams.');
 rvResolveRatings_(noms,k.lines);
 var forced=rvForcedLines_(noms,{promo:cfg.promo,lines:k.lines});
 noms.forEach(function(n){if(forced[n.key]){n.forcedMove=true;n.notes.push(forced[n.key].why);}});
 var res=rvBuildTeams_(noms,k,forced);
 var rounds=rvSchedule_(res.teams.map(function(t){return t.no;}),k.cycles,cfg.startDate,{skipDates:cfg.skipDates||[]});
 return rvDraftView_({cfg:cfg,nominees:noms,teams:res.teams,subs:res.subs,notes:res.notes,rounds:rounds});
}
// Recompute balance, reasons and warnings for a draft (also after manual edits).
function rvDraftView_(d){
 var k=rvCheckConfig_(d.cfg),byKey={},used={},warnings=(d.notes||[]).filter(function(n){return !/^Team .* empty/.test(n);});
 d.nominees.forEach(function(n){byKey[n.key]=n;});
 var placed={};d.teams.forEach(function(t){t.slots.forEach(function(s){if(!s.key)return;if(!byKey[s.key])throw new Error('Unknown player in draft.');if(used[s.key])throw new Error(byKey[s.key].name+' is in two places in the draft.');used[s.key]=1;placed[s.key]=1;});});
 (d.subs||[]).forEach(function(key){if(used[key])throw new Error(byKey[key].name+' is both on a team and a substitute.');used[key]=1;});
 var empty=0;d.teams.forEach(function(t){t.slots.forEach(function(s){if(!s.key)empty++;});});
 d.nominees.forEach(function(n){if(!used[n.key]){d.subs=(d.subs||[]).concat([n.key]);used[n.key]=1;}});
 d.balance=rvBalance_(d.nominees,d);d.justify=rvJustify_(d.nominees,d,{teams:k.teams});d.emptySlots=empty;
 d.warnings=(empty?[empty+' slot(s) are empty.']:[]).concat(warnings.filter(function(w){return w.indexOf('slot(s) are empty')<0;}));
 d.nominees.forEach(function(n){if(n.ratingSource==='unrated')d.warnings.push(n.name+' has no rating or expected line.');});
 d.ok=true;return d;
}
function rolloverEvaluate_(draft){
 if(!draft||!draft.cfg||!draft.teams)throw new Error('No draft supplied.');
 draft.rounds=rvSchedule_(draft.teams.map(function(t){return t.no;}),rvCheckConfig_(draft.cfg).cycles,draft.cfg.startDate,{skipDates:draft.cfg.skipDates||[]});
 return rvDraftView_(draft);
}

function rolloverSaveDraft_(draft,draftId){
 if(!draft||!draft.cfg)throw new Error('No draft supplied.');
 var id=String(draftId||'').trim()||('D'+Utilities.formatDate(new Date(),'GMT','yyyyMMddHHmmss'));
 var r=sbUpsert_('comp_drafts',[{draft_id:id,title:String(draft.cfg.name||draft.cfg.newComp||id),source_comp:draft.cfg.sourceComp||null,new_comp:draft.cfg.newComp||null,status:'draft',data:draft,updated_at:new Date().toISOString()}],'draft_id');
 if(!r.ok)throw new Error('Could not save the draft: '+r.error+'. Has database/comp_drafts.sql been run?');
 return {ok:true,draftId:id};
}
function rolloverListDrafts_(){
 var r=sbGet_('comp_drafts','select=draft_id,title,source_comp,new_comp,status,updated_at&status=eq.draft&order=updated_at.desc');
 if(!r.ok)return {ok:true,drafts:[],error:'Drafts table not available (run database/comp_drafts.sql): '+r.error};
 return {ok:true,drafts:r.data};
}
function rolloverLoadDraft_(draftId){
 var r=requireSb_(sbGet_('comp_drafts','select=draft_id,data&draft_id=eq.'+encodeURIComponent(String(draftId||'')))).data;
 if(!r.length)throw new Error('Draft not found.');
 return {ok:true,draftId:r[0].draft_id,draft:r[0].data};
}
function rolloverDeleteDraft_(draftId){var r=sbDelete_('comp_drafts','draft_id=eq.'+encodeURIComponent(String(draftId||'')));if(!r.ok)throw new Error(r.error);return {ok:true};}

// Everything launch will create, as plain data (also used by the tests).
function rvLaunchPlan_(draft,srcRow){
 var k=rvCheckConfig_(draft.cfg),comp=String(draft.cfg.newComp||'').trim();
 if(!/^[A-Za-z0-9_-]{3,30}$/.test(comp))throw new Error('New comp code must be 3-30 letters, numbers, - or _.');
 var byKey={};draft.nominees.forEach(function(n){byKey[n.key]=n;});
 var rules=draft.cfg.rules||{},row={comp_ref:comp,comp_name:String(draft.cfg.name||comp),active:true},dropped=[];
 Object.keys(RV_RULE_KEYS_).forEach(function(rk){var col=RV_RULE_KEYS_[rk];if(rules[rk]==null)return;
  if(srcRow&&!(col in srcRow)){dropped.push(col);return;}
  row[col]=rk==='warmupSeconds'||rk==='pointsToWin'||rk==='bestOf'?Number(rules[rk]):!!rules[rk];});
 if(srcRow&&srcRow.output_workbook_id&&draft.cfg.copyWorkbook!==false)row.output_workbook_id=srcRow.output_workbook_id;
 var roster=[],filled=0;
 draft.teams.forEach(function(t){t.slots.forEach(function(s){var n=s.key&&byKey[s.key];if(!n)return;filled++;roster.push({teamNo:t.no,teamName:t.name||('Team '+t.no),line:s.line,player:n.name,playerId:n.playerId||'',email:n.email||'',phone:n.phone||''});});});
 (draft.subs||[]).forEach(function(key){var n=byKey[key];if(!n)return;roster.push({teamNo:'Sub',teamName:'',line:Math.max(1,Math.min(5,Math.round(Number(n.previousLine||n.expectedLine)||k.lines))),player:n.name,playerId:n.playerId||'',email:n.email||'',phone:n.phone||''});});
 var teams=draft.teams.map(function(t){return {comp_ref:comp,team_no:t.no,team_name:t.name||('Team '+t.no)};});
 var rounds=rvSchedule_(draft.teams.map(function(t){return t.no;}),k.cycles,draft.cfg.startDate,{skipDates:draft.cfg.skipDates||[]});
 return {comp:comp,compRow:row,teams:teams,fixtures:rvFixtureRows_(comp,rounds,k.lines),roster:roster,filled:filled,slots:k.teams*k.lines,rounds:rounds.length,droppedRules:dropped};
}

function rolloverLaunch_(draft,options){
 options=options||{};
 var lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('Another admin change is in progress. Try again in a moment.');
 var comp='',created=false;
 try{
  rolloverEvaluate_(draft);
  var srcRes=sbGet_('comps','select=*&comp_ref=eq.'+encodeURIComponent(String(draft.cfg.sourceComp||''))),src=(srcRes.ok&&srcRes.data[0])||null;
  var plan=rvLaunchPlan_(draft,src);comp=plan.comp;
  var dup=requireSb_(sbGet_('comps','select=comp_ref&comp_ref=eq.'+encodeURIComponent(comp))).data;
  if(dup.length)throw new Error('Comp "'+comp+'" already exists. Choose a different code.');
  if(plan.filled<plan.slots&&!options.allowEmpty)throw new Error((plan.slots-plan.filled)+' slot(s) are still empty. Fill them or confirm launching with empty slots.');
  if(plan.roster.some(function(r){return !String(r.player).trim();}))throw new Error('A roster entry has no name.');
  requireSb_(sbUpsert_('comps',[plan.compRow]));created=true;
  requireSb_(sbUpsert_('teams',plan.teams,'comp_ref,team_no'));
  var idByNo={};requireSb_(sbGet_('teams','select=team_id,team_no&comp_ref=eq.'+encodeURIComponent(comp))).data.forEach(function(t){idByNo[t.team_no]=t.team_id;});
  var fx=plan.fixtures.map(function(f){return {fixture_id:f.fixture_id,comp_ref:comp,round:f.round,line:f.line,scheduled:f.scheduled,team1_id:idByNo[f.team1No],team2_id:idByNo[f.team2No],player1_id:null,player2_id:null,played:false};});
  for(var i=0;i<fx.length;i+=200)requireSb_(sbUpsert_('fixtures',fx.slice(i,i+200)));
  var saved=saveRoster_(comp,plan.roster);
  if(!saved.ok)throw new Error('Roster could not be saved: '+saved.error+(saved.conflicts&&saved.conflicts.length?'\n'+saved.conflicts.join('\n'):''));
  var courts=0,venueId=String(options.venueId||'').trim();
  if(venueId){var dist=autoDistributeCourts_(comp,venueId);courts=(dist&&dist.allocated)||0;}
  if(draft.draftId)try{sbUpdate_('comp_drafts','draft_id=eq.'+encodeURIComponent(draft.draftId),{status:'launched'});}catch(e){}
  console.info('Season rollover launched: '+comp+' from '+draft.cfg.sourceComp);
  return {ok:true,comp:comp,teams:plan.teams.length,fixtures:fx.length,rounds:plan.rounds,players:plan.roster.length,contactsAdded:saved.contactsAdded||0,courts:courts,droppedRules:plan.droppedRules};
 }catch(e){
  if(created&&comp){try{sbDelete_('fixtures','comp_ref=eq.'+encodeURIComponent(comp));sbDelete_('roster','comp_ref=eq.'+encodeURIComponent(comp));sbDelete_('roster_substitutes','comp_ref=eq.'+encodeURIComponent(comp));sbDelete_('teams','comp_ref=eq.'+encodeURIComponent(comp));sbDelete_('comps','comp_ref=eq.'+encodeURIComponent(comp));}catch(x){}}
  throw e;
 }finally{lock.releaseLock();}
}

// Scoring rules for an existing comp (rollover brings them across; this changes them later).
function getCompRules_(comp){
 var r=requireSb_(sbGet_('comps','select=*&comp_ref=eq.'+encodeURIComponent(String(comp||'')))).data;if(!r.length)throw new Error('Comp not found.');var row=r[0];
 return {ok:true,comp:comp,rules:{pointsToWin:row.points_per_game||15,winByTwo:!!row.win_by_two,bestOf:row.best_of||5,scanRequired:row.scan_required!==false,warmupSeconds:row.warmup_seconds==null?180:row.warmup_seconds}};
}
function saveCompRules_(comp,rules){
 var cur=requireSb_(sbGet_('comps','select=*&comp_ref=eq.'+encodeURIComponent(String(comp||'')))).data;if(!cur.length)throw new Error('Comp not found.');
 var p=Number(rules.pointsToWin),b=Number(rules.bestOf),w=Number(rules.warmupSeconds);
 if(!(p>=5&&p<=31))throw new Error('Points to win must be 5 to 31.');
 if([1,3,5,7].indexOf(b)<0)throw new Error('Best of must be 1, 3, 5 or 7.');
 if(!(w===0||(w>=30&&w<=900)))throw new Error('Warm-up must be off or 30 seconds to 15 minutes.');
 var patch={points_per_game:p,win_by_two:!!rules.winByTwo,best_of:b};
 if('scan_required' in cur[0])patch.scan_required=!!rules.scanRequired;if('warmup_seconds' in cur[0])patch.warmup_seconds=w;
 var r=sbUpdate_('comps','comp_ref=eq.'+encodeURIComponent(comp),patch);if(!r.ok)throw new Error(r.error);
 return {ok:true};
}
