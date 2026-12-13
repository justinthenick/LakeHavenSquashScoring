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
  v.ties.forEach(function(t){if(t.winner&&fnIsFinal_(t.label))premiers=t.winner;});
  var svg='';try{svg=finalsBracket_(f.comp).svg;}catch(e){}
  return {comp:f.comp,ties:v.ties,premiers:premiers,svg:svg};
 });
}

/**************************************************************************
 * FINALS BRACKET GRAPHIC (self-contained SVG, so it can be shown on screen or downloaded as an image)
 * One column per finals date. Each tie is a two-team box with its label, date and score. A team's box is joined to
 * the next tie it plays in: solid line for the winner, dashed for the loser. A team that had a bye is shown as a
 * single box feeding its first tie. Team boxes carry the season ladder position ("1st Wyoming").
 **************************************************************************/
function fnOrdinal_(n){var m=n%100,s=['th','st','nd','rd'];return n+((m>=11&&m<=13)?'th':(s[n%10]||'th'));}
function fnXml_(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function fnShortDate_(d){var m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return String(d||'');
 return Number(m[3])+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(m[2])-1]+' '+m[1];}
function fnWeekdayDate_(d){var m=String(d||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return String(d||'');
 var wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(Date.UTC(+m[1],+m[2]-1,+m[3])).getUTCDay()];return wd+' '+Number(m[3])+'/'+m[2]+'/'+m[1].slice(2);}
// "Final" / "Grand Final" decide the premiers; "Semi Final 1" does not.
function fnIsFinal_(label){return /^\s*(grand\s+)?final\b/i.test(String(label||''));}
function fnBracketSvg_(view,ranks,opts){
 opts=opts||{};ranks=ranks||{};
 var W=250,VW=215,RH=34,VH=40,GAPX=90,GAPY=36,HEAD=44,TOP=64,PAD=24,LAB=22,VHEAD=46,VMID=28,PW=215,PGAP=40,
  C={box:'#17607f',edge:'#0f3f54',win:'#1f8a4c',lose:'#5b7a8a',text:'#ffffff',line:'#17607f',muted:'#5b6b73',ink:'#111111'};
 var ties=(view.ties||[]).slice().sort(function(a,b){return a.round-b.round||a.tie-b.tie;});
 if(!ties.length)return '';
 var rounds=[];ties.forEach(function(t){if(rounds.indexOf(t.round)<0)rounds.push(t.round);});
 var colOf={};rounds.forEach(function(r,i){colOf[r]=i;});
 function seed(t){return ranks[String(t||'')]||99;}
 var firstCol={},lastBox={},links=[],rowY={},rowL={},rowR={};
 ties.forEach(function(t){[t.team1,t.team2].forEach(function(n){if(firstCol[n]==null)firstCol[n]=colOf[t.round];});});
 var colBoxes=rounds.map(function(){return [];});
 rounds.forEach(function(r,ci){
  var here=ties.filter(function(t){return t.round===r;}).map(function(t){return {kind:'tie',t:t,col:ci,vs:!(t.played>0)};});
  if(ci>0)here.forEach(function(b){[b.t.team1,b.t.team2].forEach(function(n){
   if(firstCol[n]===ci&&!colBoxes[ci-1].some(function(x){return x.kind==='bye'&&x.team===n;}))colBoxes[ci-1].push({kind:'bye',team:n,col:ci-1});});});
  colBoxes[ci]=colBoxes[ci].concat(here);
 });
 colBoxes.forEach(function(list,ci){
  list.forEach(function(b){
   b.h=b.kind==='bye'?RH:(b.vs?VHEAD+VH+VMID+VH:LAB+2*RH);
   var ys=[];
   if(b.kind==='tie'&&ci>0)[b.t.team1,b.t.team2].forEach(function(n){var q=lastBox[n];if(q&&rowY[q.id+'|'+n]!=null)ys.push(rowY[q.id+'|'+n]);});
   b.want=ys.length?ys.reduce(function(x,y){return x+y;},0)/ys.length:null;
   b.seed=b.kind==='tie'?Math.min(seed(b.t.team1),seed(b.t.team2)):seed(b.team);
  });
  list.sort(function(a,b){return (a.want==null?1e9:a.want)-(b.want==null?1e9:b.want)||a.seed-b.seed;});
  var y=TOP+HEAD;
  list.forEach(function(b,i){
   b.id=ci+'.'+i;b.x=PAD+ci*(W+GAPX);
   var top=b.want!=null?Math.max(y,b.want-b.h/2):y;b.y=top;y=top+b.h+GAPY;
   var off=(b.kind==='tie'&&b.vs)?(W-VW)/2:0,wd=(b.kind==='tie'&&b.vs)?VW:W;b.bx=b.x+off;b.bw=wd;
   if(b.kind==='bye'){b.rows=[b.team];rowY[b.id+'|'+b.team]=b.y+RH/2;rowL[b.id+'|'+b.team]=b.bx;rowR[b.id+'|'+b.team]=b.bx+wd;}
   else if(b.vs){b.rows=[b.t.team1,b.t.team2];rowY[b.id+'|'+b.t.team1]=b.y+VHEAD+VH/2;rowY[b.id+'|'+b.t.team2]=b.y+VHEAD+VH+VMID+VH/2;}
   else{b.rows=[b.t.team1,b.t.team2];rowY[b.id+'|'+b.t.team1]=b.y+LAB+RH/2;rowY[b.id+'|'+b.t.team2]=b.y+LAB+RH+RH/2;}
   if(b.kind==='tie')b.rows.forEach(function(n){rowL[b.id+'|'+n]=b.bx;rowR[b.id+'|'+n]=b.bx+wd;});
  });
  list.forEach(function(b){if(b.kind!=='tie')return;
   b.rows.forEach(function(n){var q=lastBox[n];if(q)links.push({from:q,to:b,team:n});});});
  list.forEach(function(b){b.rows.forEach(function(n){lastBox[n]=b;});});
 });
 var H=0,right=0;
 colBoxes.forEach(function(l){l.forEach(function(b){if(b.y+b.h>H)H=b.y+b.h;if(b.bx+b.bw>right)right=b.bx+b.bw;
  if(b.kind==='tie'&&fnIsFinal_(b.t.label)&&right<b.bx+b.bw+PGAP+PW)right=b.bx+b.bw+PGAP+PW;});});
 var WIDTH=right+PAD,HEIGHT=H+PAD,out=[];
 out.push('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+WIDTH+' '+HEIGHT+'" width="'+WIDTH+'" height="'+HEIGHT+'" font-family="Segoe UI, Helvetica, Arial, sans-serif">');
 out.push('<rect width="'+WIDTH+'" height="'+HEIGHT+'" fill="#ffffff"/>');
 out.push('<text x="'+PAD+'" y="34" font-size="24" font-weight="700" fill="'+C.line+'">'+fnXml_(opts.title||'Finals')+'</text>');
 if(view.premiers)out.push('<text x="'+(WIDTH-PAD)+'" y="34" font-size="20" font-weight="700" fill="'+C.win+'" text-anchor="end">Premiers: '+fnXml_(view.premiers)+'</text>');
 // a column heading only where the column shows results (upcoming ties carry their own date)
 rounds.forEach(function(r,ci){var inCol=colBoxes[ci].filter(function(b){return b.kind==='tie'&&!b.vs;});if(!inCol.length)return;
  out.push('<text x="'+(PAD+ci*(W+GAPX))+'" y="'+(TOP+16)+'" font-size="14" font-weight="600" fill="'+C.muted+'">'+fnXml_(fnShortDate_(inCol[0].t.date))+'</text>');});
 links.forEach(function(l){
  var k1=l.from.id+'|'+l.team,k2=l.to.id+'|'+l.team,y1=rowY[k1],y2=rowY[k2],x1=rowR[k1],x2=rowL[k2],mx=x1+(x2-x1)/2;
  out.push('<path d="M'+x1+' '+y1+' H'+mx+' V'+y2+' H'+x2+'" fill="none" stroke="'+C.line+'" stroke-width="2"/>');});
 function row(x,y,label,state,mark,score){
  var fill=state==='win'?C.win:(state==='lose'?C.lose:C.box);if(label.length>24)label=label.slice(0,23)+'…';
  var h=RH-3,ty=y+h/2+5,r='<rect x="'+x+'" y="'+y+'" width="'+W+'" height="'+h+'" rx="9" fill="'+fill+'"/>';
  r+='<text x="'+(x+12)+'" y="'+ty+'" font-size="15" font-weight="'+(state==='win'?'700':'600')+'" fill="'+C.text+'">'+fnXml_(label)+'</text>';
  if(mark)r+='<text x="'+(x+W-64)+'" y="'+ty+'" font-size="15" font-weight="700" fill="'+C.text+'" text-anchor="middle">'+mark+'</text>';
  if(score!==''&&score!=null)r+='<text x="'+(x+W-14)+'" y="'+ty+'" font-size="17" font-weight="700" fill="'+C.text+'" text-anchor="end">'+fnXml_(score)+'</text>';
  return r;}
 function vbox(x,y,w,text){var t=String(text||'');if(t.length>22)t=t.slice(0,21)+'…';
  return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+VH+'" rx="9" fill="'+C.box+'" stroke="'+C.edge+'" stroke-width="1.5"/>'+(t?'<text x="'+(x+w/2)+'" y="'+(y+VH/2+6)+'" font-size="18" fill="'+C.text+'" text-anchor="middle">'+fnXml_(t)+'</text>':'');}
 colBoxes.forEach(function(list){list.forEach(function(b){
  if(b.kind==='bye'){var tx=(ranks[b.team]?fnOrdinal_(ranks[b.team])+' ':'')+b.team;
   out.push('<rect x="'+b.bx+'" y="'+b.y+'" width="'+b.bw+'" height="'+(RH+4)+'" rx="9" fill="'+C.box+'" stroke="'+C.edge+'" stroke-width="1.5"/><text x="'+(b.bx+b.bw/2)+'" y="'+(b.y+(RH+4)/2+6)+'" font-size="17" fill="'+C.text+'" text-anchor="middle">'+fnXml_(tx)+'</text>');return;}
  var t=b.t,ctr=b.bx+b.bw/2;
  if(b.vs){
   out.push('<text x="'+ctr+'" y="'+(b.y+18)+'" font-size="19" fill="'+C.ink+'" text-anchor="middle">'+fnXml_(t.label||'Tie')+'</text>');
   out.push('<text x="'+ctr+'" y="'+(b.y+39)+'" font-size="19" fill="'+C.ink+'" text-anchor="middle">'+fnXml_(fnWeekdayDate_(t.date))+'</text>');
   out.push(vbox(b.bx,b.y+VHEAD,b.bw,t.team1));
   out.push('<text x="'+ctr+'" y="'+(b.y+VHEAD+VH+19)+'" font-size="19" fill="'+C.ink+'" text-anchor="middle">Vs</text>');
   out.push(vbox(b.bx,b.y+VHEAD+VH+VMID,b.bw,t.team2));
  }else{
   var s1=t.rubbers1,s2=t.rubbers2,st1=t.winner?(t.winner===t.team1?'win':'lose'):'',st2=t.winner?(t.winner===t.team2?'win':'lose'):'';
   out.push('<text x="'+b.bx+'" y="'+(b.y+14)+'" font-size="13" font-weight="700" fill="'+C.line+'">'+fnXml_(t.label||'Tie')+'</text>');
   out.push(row(b.bx,b.y+LAB,(ranks[t.team1]?fnOrdinal_(ranks[t.team1])+' ':'')+String(t.team1).toUpperCase(),st1,st1==='win'?'W':(st1==='lose'?'L':''),s1));
   out.push(row(b.bx,b.y+LAB+RH,(ranks[t.team2]?fnOrdinal_(ranks[t.team2])+' ':'')+String(t.team2).toUpperCase(),st2,st2==='win'?'W':(st2==='lose'?'L':''),s2));
   if(t.complete&&!t.winner)out.push('<text x="'+(b.bx+W)+'" y="'+(b.y+14)+'" font-size="12" fill="#b45309" text-anchor="end">level — to be decided</text>');
   else if(t.winner&&t.decidedBy&&t.decidedBy!=='rubbers')out.push('<text x="'+(b.bx+W)+'" y="'+(b.y+14)+'" font-size="12" fill="'+C.muted+'" text-anchor="end">on '+fnXml_(t.decidedBy)+'</text>');
  }
  if(fnIsFinal_(t.label)){ // premiers box to the right of the final, empty until it is won
   var py=b.y+(b.vs?VHEAD+VH+(VMID)/2-VH/2:LAB+RH-VH/2+0),px=b.bx+b.bw+PGAP;
   out.push('<text x="'+(px+PW/2)+'" y="'+(py-8)+'" font-size="13" font-weight="700" fill="'+C.muted+'" text-anchor="middle">PREMIERS</text>');
   out.push(vbox(px,py,PW,t.winner||''));
  }
 });});
 out.push('</svg>');
 return out.join('');
}

// Ladder position of each team in the season comp, by team name.
function fnLadderRanks_(srcComp){
 var r={};try{var s=getStandings_(srcComp);if(s&&s.ok)s.teams.forEach(function(t){r[t.team]=t.rank;});}catch(e){}return r;
}
function finalsBracket_(comp){
 comp=String(comp||'').trim();var v=finalsView_(comp),src='';
 try{var d=sbGet_('comp_drafts','select=source_comp&draft_id=eq.'+encodeURIComponent('finals:'+comp));src=(d.ok&&d.data[0]&&d.data[0].source_comp)||'';}catch(e){}
 var premiers='';v.ties.forEach(function(t){if(t.winner&&fnIsFinal_(t.label))premiers=t.winner;});v.premiers=premiers;
 return {ok:true,comp:comp,svg:fnBracketSvg_(v,src?fnLadderRanks_(src):{},{title:'Finals — '+(src||comp)})};
}

// Suggested next ties from the latest finals round: the two top ties' winners meet in the Final, and the loser of the
// lowest tie plays the team that had the bye in a Consolation plate. ranks: team name -> ladder position (optional).
function fnNextTies_(ties,teams,ranks){
 ranks=ranks||{};var notes=[],byName={};teams.forEach(function(t){byName[t.name]=t.no;});
 if(!ties.length)return {ties:[],notes:['No finals ties yet.']};
 var last=Math.max.apply(null,ties.map(function(t){return t.round;})),cur=ties.filter(function(t){return t.round===last;});
 var open=cur.filter(function(t){return !t.winner;});
 if(open.length)return {ties:[],notes:['Waiting on '+open.map(function(t){return (t.label||t.team1+' v '+t.team2)+(t.complete?' (level)':'');}).join(', ')+' before the next ties can be suggested.']};
 var seed=function(n){return ranks[n]||99;};
 var sorted=cur.slice().sort(function(a,b){return Math.min(seed(a.team1),seed(a.team2))-Math.min(seed(b.team1),seed(b.team2))||a.tie-b.tie;});
 var date=(function(){var m=String(cur[0].date).match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!m)return '';var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]+7));return d.toISOString().slice(0,10);})();
 var out=[];
 if(sorted.length>=2){var a=sorted[0].winner,b=sorted[1].winner;
  out.push({date:date,team1No:byName[a],team2No:byName[b],team1:a,team2:b,label:'Final'});}
 else notes.push('Only one tie was played in the last round, so there is nothing to pair for a Final.');
 if(sorted.length>=3){
  var low=sorted[sorted.length-1],played={};cur.forEach(function(t){played[t.team1]=played[t.team2]=1;});
  var byes=teams.filter(function(t){return !played[t.name];});
  if(byes.length===1)out.push({date:date,team1No:byName[low.loser],team2No:byes[0].no,team1:low.loser,team2:byes[0].name,label:'Consolation plate'});
  else notes.push(byes.length?'More than one team had a bye, so the plate is not suggested; add it yourself.':'Every team played, so there is no bye team to meet the loser of '+(low.label||'the lowest tie')+'.');
 }
 return {ties:out,notes:notes};
}
function finalsSuggestNext_(comp){
 comp=String(comp||'').trim();var v=finalsView_(comp),src='';
 try{var d=sbGet_('comp_drafts','select=source_comp&draft_id=eq.'+encodeURIComponent('finals:'+comp));src=(d.ok&&d.data[0]&&d.data[0].source_comp)||'';}catch(e){}
 var r=fnNextTies_(v.ties,v.teams,src?fnLadderRanks_(src):{});
 return {ok:true,comp:comp,ties:r.ties,notes:r.notes};
}
