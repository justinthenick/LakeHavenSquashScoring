/**************************************************************************
 * FINALS
 * A finals series is its own comp ("finals comp") cloned from the season comp: same teams, roster, subs and
 * scoring rules. Its fixtures are only the ties the admin nominates (team v team on a date), each with the usual
 * 5 line rubbers. Because it is a separate comp, finals never touch the season ladder, Rally +/- or the ratings
 * used for next season's draft. Scorer, Court Watch, courts, arrivals and subs all work as they do for any comp.
 * Labels ("Semi Final 1") are kept in comp_drafts under id 'finals:<CODE>' (status 'finals').
 **************************************************************************/

// Suggested first-week pairings from a ranked list: 1v4, 2v3, then 5v6, 7v8 ... An unpaired team has the bye.
function fnSuggestTies_(ranked){
 var n=ranked.length,out=[],bye=[];
 if(n<2)return {ties:[],byes:ranked.slice()};
 var used={};
 function add(a,b,label){out.push({team1No:ranked[a].teamNo,team2No:ranked[b].teamNo,team1:ranked[a].team,team2:ranked[b].team,label:label});used[a]=used[b]=1;}
 if(n>=4){add(0,3,'Semi Final 1 (1st v 4th)');add(1,2,'Semi Final 2 (2nd v 3rd)');}
 else if(n===3){add(1,2,'Semi Final (2nd v 3rd)');}
 else add(0,1,'Final (1st v 2nd)');
 for(var i=4;i+1<n;i+=2)add(i,i+1,(i+1)+'th v '+(i+2)+'th');
 for(var j=0;j<n;j++)if(!used[j])bye.push(ranked[j]);
 return {ties:out,byes:bye};
}

// Validate ties against the teams that exist and any ties already on the same date.
function fnCheckTies_(ties,teamNos,existing){
 if(!Array.isArray(ties)||!ties.length)throw new Error('Add at least one finals tie.');
 var has={};teamNos.forEach(function(n){has[n]=1;});
 var busy={};(existing||[]).forEach(function(e){(busy[e.date]=busy[e.date]||{})[e.team1No]=1;busy[e.date][e.team2No]=1;});
 return ties.map(function(t,i){
  var d=String(t.date||''),a=Number(t.team1No),b=Number(t.team2No),w='Tie '+(i+1);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))throw new Error(w+': choose a date.');
  if(!has[a]||!has[b])throw new Error(w+': choose two teams from the comp.');
  if(a===b)throw new Error(w+': a team cannot play itself.');
  busy[d]=busy[d]||{};
  if(busy[d][a]||busy[d][b])throw new Error(w+': a team is already playing on '+d+'.');
  busy[d][a]=busy[d][b]=1;
  return {date:d,team1No:a,team2No:b,label:String(t.label||'').trim().slice(0,60)};
 });
}

// Fixture rows for new ties. A date reuses its round; new dates get the next round numbers in date order.
// existing: [{round,date,tie}] one entry per tie already in the comp.
function fnFixtureRows_(comp,ties,lines,existing){
 existing=existing||[];
 var roundOf={},maxRound=0,maxTie={};
 existing.forEach(function(e){roundOf[e.date]=e.round;if(e.round>maxRound)maxRound=e.round;if(!(maxTie[e.round]>=e.tie))maxTie[e.round]=e.tie;});
 var dates=[];ties.forEach(function(t){if(roundOf[t.date]==null&&dates.indexOf(t.date)<0)dates.push(t.date);});
 dates.sort().forEach(function(d){roundOf[d]=++maxRound;});
 var rows=[],placed=[];
 ties.forEach(function(t){
  var r=roundOf[t.date],m=(maxTie[r]||0)+1;maxTie[r]=m;
  for(var l=1;l<=lines;l++)rows.push({fixture_id:comp+'-R'+r+'-L'+l+'-M'+m,round:r,line:l,scheduled:t.date,team1No:t.team1No,team2No:t.team2No});
  placed.push({round:r,tie:m,date:t.date,team1No:t.team1No,team2No:t.team2No,label:t.label||''});
 });
 return {rows:rows,placed:placed};
}

// Result of each tie from its fixtures and saved rubbers. Winner = more rubbers; level on rubbers goes to rally points.
// fixtures: [{fixture_id,round,team1_id,team2_id}], matches: [{fixture_id,games_p1,games_p2,score_line}]
function fnTieResults_(fixtures,matches){
 var res={};matches.forEach(function(m){res[m.fixture_id]=m;});
 var ties={};
 fixtures.forEach(function(f){
  var mm=String(f.fixture_id).match(/-M(\d+)$/),key=f.round+':'+(mm?mm[1]:'1');
  var t=ties[key]||(ties[key]={round:Number(f.round),tie:Number(mm?mm[1]:1),team1_id:f.team1_id,team2_id:f.team2_id,expected:0,done:0,r1:0,r2:0,g1:0,g2:0,rp1:0,rp2:0});
  t.expected++;var m=res[f.fixture_id];if(!m)return;t.done++;
  var g1=Number(m.games_p1)||0,g2=Number(m.games_p2)||0,walk=/walkover|scratched/i.test(m.score_line||'');
  if(walk&&!g1&&!g2)return;
  t.g1+=g1;t.g2+=g2;if(g1>g2)t.r1++;if(g2>g1)t.r2++;
  var rp=rallyPoints_(m.score_line);t.rp1+=rp[0];t.rp2+=rp[1];
 });
 return Object.keys(ties).map(function(k){
  var t=ties[k];t.complete=t.expected>0&&t.done===t.expected;t.winner=null;t.decidedBy='';
  if(t.complete){
   if(t.r1!==t.r2){t.winner=t.r1>t.r2?1:2;t.decidedBy='rubbers';}
   else if(t.g1!==t.g2){t.winner=t.g1>t.g2?1:2;t.decidedBy='games';}
   else if(t.rp1!==t.rp2){t.winner=t.rp1>t.rp2?1:2;t.decidedBy='rally points';}
  }
  return t;
 }).sort(function(a,b){return a.round-b.round||a.tie-b.tie;});
}

function fnLabels_(code){
 var r=sbGet_('comp_drafts','select=data&draft_id=eq.'+encodeURIComponent('finals:'+code));
 var d=r.ok&&r.data[0]&&r.data[0].data;return (d&&d.ties)||[];
}
function fnSaveLabels_(code,source,ties){
 try{sbUpsert_('comp_drafts',[{draft_id:'finals:'+code,title:'Finals '+code,source_comp:source,new_comp:code,status:'finals',data:{ties:ties},updated_at:new Date().toISOString()}],'draft_id');}catch(e){}
}

// Ranked teams of the season comp (for the suggested pairings).
function finalsSuggest_(srcComp){
 srcComp=String(srcComp||'').trim();if(!srcComp)throw new Error('Choose the season comp.');
 var s=getStandings_(srcComp);if(!s.ok)throw new Error(s.error||'Could not read the standings.');
 var ranked=s.teams.slice().sort(function(a,b){return a.rank-b.rank||a.teamNo-b.teamNo;}).map(function(t){return {teamNo:t.teamNo,team:t.team,rank:t.rank,points:t.points,tied:!!t.tied};});
 var sug=fnSuggestTies_(ranked);
 return {ok:true,comp:srcComp,ranked:ranked,ties:sug.ties,byes:sug.byes};
}

function finalsList_(srcComp){
 var q='select=draft_id,source_comp,new_comp,updated_at&status=eq.finals&order=updated_at.desc';
 if(srcComp)q+='&source_comp=eq.'+encodeURIComponent(String(srcComp));
 var r=sbGet_('comp_drafts',q);
 if(!r.ok)return {ok:true,finals:[],error:'Finals list not available (run database/comp_drafts.sql): '+r.error};
 return {ok:true,finals:r.data.map(function(d){return {comp:d.new_comp,source:d.source_comp,updated:d.updated_at};})};
}

function fnExistingTies_(comp){
 var fx=requireSb_(sbGet_('fixtures','select=fixture_id,round,scheduled,team1_id,team2_id&comp_ref=eq.'+encodeURIComponent(comp))).data;
 var tm=requireSb_(sbGet_('teams','select=team_id,team_no,team_name&comp_ref=eq.'+encodeURIComponent(comp))).data,no={};tm.forEach(function(t){no[t.team_id]=t.team_no;});
 var seen={},out=[];
 fx.forEach(function(f){var mm=String(f.fixture_id).match(/-M(\d+)$/),k=f.round+':'+(mm?mm[1]:1);if(seen[k])return;seen[k]=1;
  out.push({round:Number(f.round),tie:Number(mm?mm[1]:1),date:String(f.scheduled||'').slice(0,10),team1No:no[f.team1_id],team2No:no[f.team2_id]});});
 return {ties:out,teams:tm,fixtures:fx};
}
// 'scheduled' is stored at local midnight; read it back as the local calendar date.
function fnLocalDate_(iso){try{return Utilities.formatDate(new Date(iso),'Australia/Sydney','yyyy-MM-dd');}catch(e){return String(iso||'').slice(0,10);}}

function fnWriteFixtures_(comp,rows,idByNo){
 var fx=rows.map(function(f){return {fixture_id:f.fixture_id,comp_ref:comp,round:f.round,line:f.line,scheduled:f.scheduled,team1_id:idByNo[f.team1No],team2_id:idByNo[f.team2No],player1_id:null,player2_id:null,played:false};});
 for(var i=0;i<fx.length;i+=200)requireSb_(sbUpsert_('fixtures',fx.slice(i,i+200)));
 return fx.length;
}

function finalsCreate_(cfg){
 var lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('Another admin change is in progress. Try again in a moment.');
 var comp='',created=false;
 try{
  var src=String(cfg.sourceComp||'').trim();comp=String(cfg.newComp||'').trim();
  if(!src)throw new Error('Choose the season comp.');
  if(!/^[A-Za-z0-9_-]{3,30}$/.test(comp))throw new Error('Finals comp code must be 3-30 letters, numbers, - or _.');
  var srcRow=requireSb_(sbGet_('comps','select=*&comp_ref=eq.'+encodeURIComponent(src))).data[0];if(!srcRow)throw new Error('Season comp not found.');
  if(requireSb_(sbGet_('comps','select=comp_ref&comp_ref=eq.'+encodeURIComponent(comp))).data.length)throw new Error('Comp "'+comp+'" already exists. Choose a different code.');
  var ros=getRoster_(src);if(!ros.ok)throw new Error(ros.error);
  var lines=1;ros.rows.forEach(function(r){if(r.teamNo!=='Sub'&&Number(r.line)>lines)lines=Number(r.line);});lines=Math.min(5,lines);
  var ties=fnCheckTies_(cfg.ties,ros.teams.map(function(t){return t.no;}),[]);
  var rules=cfg.rules||{},row={comp_ref:comp,comp_name:String(cfg.name||comp),active:true};
  Object.keys(RV_RULE_KEYS_).forEach(function(rk){var col=RV_RULE_KEYS_[rk];if(!(col in srcRow))return;var v=rules[rk]!=null?rules[rk]:{pointsToWin:srcRow.points_per_game,winByTwo:srcRow.win_by_two,bestOf:srcRow.best_of,scanRequired:srcRow.scan_required,warmupSeconds:srcRow.warmup_seconds}[rk];
   if(v==null)return;row[col]=rk==='warmupSeconds'||rk==='pointsToWin'||rk==='bestOf'?Number(v):!!v;});
  if(srcRow.venue_id)row.venue_id=srcRow.venue_id;
  requireSb_(sbUpsert_('comps',[row]));created=true;
  requireSb_(sbUpsert_('teams',ros.teams.map(function(t){return {comp_ref:comp,team_no:t.no,team_name:t.name};}),'comp_ref,team_no'));
  var idByNo={};requireSb_(sbGet_('teams','select=team_id,team_no&comp_ref=eq.'+encodeURIComponent(comp))).data.forEach(function(t){idByNo[t.team_no]=t.team_id;});
  var plan=fnFixtureRows_(comp,ties,lines,[]);
  var n=fnWriteFixtures_(comp,plan.rows,idByNo);
  var saved=saveRoster_(comp,ros.rows);
  if(!saved.ok)throw new Error('Roster could not be copied: '+saved.error);
  var courts=0,venueId=String(cfg.venueId||srcRow.venue_id||'').trim();
  if(venueId){try{var dist=autoDistributeCourts_(comp,venueId);courts=(dist&&dist.allocated)||0;}catch(e){}}
  fnSaveLabels_(comp,src,plan.placed);
  console.info('Finals comp created: '+comp+' from '+src);
  return {ok:true,comp:comp,ties:plan.placed.length,fixtures:n,courts:courts};
 }catch(e){
  if(created&&comp){try{['fixtures','roster','roster_substitutes','teams','comps'].forEach(function(t){sbDelete_(t,'comp_ref=eq.'+encodeURIComponent(comp));});}catch(x){}}
  throw e;
 }finally{lock.releaseLock();}
}

// Add more ties to an existing finals comp (e.g. the grand final once the semis are played).
function finalsAddTies_(comp,ties,venueId){
 var lock=LockService.getScriptLock();if(!lock.tryLock(10000))throw new Error('Another admin change is in progress. Try again in a moment.');
 try{
  comp=String(comp||'').trim();
  var ex=fnExistingTies_(comp);if(!ex.teams.length)throw new Error('Finals comp not found.');
  var exTies=ex.ties.map(function(e){e.date=fnLocalDate_(e.date);return e;});
  var clean=fnCheckTies_(ties,ex.teams.map(function(t){return t.team_no;}),exTies);
  var lines=1;ex.fixtures.forEach(function(f){var m=String(f.fixture_id).match(/-L(\d+)-/);if(m&&Number(m[1])>lines)lines=Number(m[1]);});
  var plan=fnFixtureRows_(comp,clean,lines,exTies);
  var idByNo={};ex.teams.forEach(function(t){idByNo[t.team_no]=t.team_id;});
  var n=fnWriteFixtures_(comp,plan.rows,idByNo);
  var ros=getRoster_(comp);if(ros.ok&&ros.rows.length){var s=saveRoster_(comp,ros.rows);if(!s.ok)throw new Error('Fixtures added but players could not be assigned: '+s.error);}
  var src='';try{var d=sbGet_('comp_drafts','select=source_comp&draft_id=eq.'+encodeURIComponent('finals:'+comp));src=(d.ok&&d.data[0]&&d.data[0].source_comp)||'';}catch(e){}
  fnSaveLabels_(comp,src,fnLabels_(comp).concat(plan.placed));
  var venue=String(venueId||'').trim();if(venue){try{autoDistributeCourts_(comp,venue);}catch(e){}}
  return {ok:true,comp:comp,ties:plan.placed.length,fixtures:n};
 }finally{lock.releaseLock();}
}

// The finals comp as the admin sees it: each tie with its label, date, teams, rubbers so far and winner.
function finalsView_(comp){
 comp=String(comp||'').trim();
 var ex=fnExistingTies_(comp);if(!ex.teams.length)throw new Error('Finals comp not found.');
 var name={};ex.teams.forEach(function(t){name[t.team_id]=t.team_name;});
 var ids=ex.fixtures.map(function(f){return f.fixture_id;}),matches=[];
 if(ids.length)matches=requireSb_(sbGet_('match_log','select=fixture_id,games_p1,games_p2,score_line&comp_ref=eq.'+encodeURIComponent(comp))).data;
 var results=fnTieResults_(ex.fixtures,matches),labels=fnLabels_(comp),lab={};
 labels.forEach(function(l){lab[l.round+':'+l.tie]=l.label;});
 var dateOf={};ex.ties.forEach(function(t){dateOf[t.round+':'+t.tie]=fnLocalDate_(t.date);});
 var ties=results.map(function(t){var k=t.round+':'+t.tie;
  return {round:t.round,tie:t.tie,date:dateOf[k]||'',label:lab[k]||'',team1:name[t.team1_id],team2:name[t.team2_id],rubbers1:t.r1,rubbers2:t.r2,games1:t.g1,games2:t.g2,rally1:t.rp1,rally2:t.rp2,
   played:t.done,expected:t.expected,complete:t.complete,winner:t.winner?name[t.winner===1?t.team1_id:t.team2_id]:'',loser:t.winner?name[t.winner===1?t.team2_id:t.team1_id]:'',decidedBy:t.decidedBy,
   level:t.complete&&!t.winner};});
 return {ok:true,comp:comp,ties:ties,teams:ex.teams.map(function(t){return {no:t.team_no,name:t.team_name};}).sort(function(a,b){return a.no-b.no;})};
}

// Finals series for the season comp's report: ties in date order with results, plus the premiers once a Grand Final is won.
function finalsForReport_(srcComp){
 var list=finalsList_(srcComp).finals||[];
 return list.map(function(f){
  var v=finalsView_(f.comp),premiers='';
  v.ties.forEach(function(t){if(t.winner&&/grand\s*final/i.test(t.label))premiers=t.winner;});
  return {comp:f.comp,ties:v.ties,premiers:premiers};
 });
}
