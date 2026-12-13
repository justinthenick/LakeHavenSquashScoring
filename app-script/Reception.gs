/**************************************************************************
 * RECEPTION CHECK-IN (kiosk)
 * A dedicated screen left at reception: players find their name and mark themselves arrived, using the same
 * player_arrivals records as the scorer's arrival buttons. A player who is not rostered tonight can add themselves
 * as a substitute for a named, not-yet-arrived player; that creates the usual sub nomination plus their arrival.
 * Reached with the club device token (like the scorer), so there is no extra sign-in for staff.
 **************************************************************************/

// One entry per rubber still to be played on `date`: who is meant to play, who is really playing (a nominated sub),
// and whether that person has arrived. Pure: no I/O.
function rcSlots_(fixtures,arrivals,subs,date,includePlayed){
 var out=[];
 (fixtures||[]).forEach(function(f){
  if(f.scheduled!==date)return;
  if(!includePlayed&&(f.status==='Played'||f.status==='Scratched'))return;
  [1,2].forEach(function(side){
   var orig=f['player'+side+'Id'];if(!orig)return;
   var other=side===1?2:1,sub=subs[f.id+':'+orig],eff=sub?sub.id:orig;
   out.push({fixtureId:f.id,line:Number(f.line)||0,team:f['team'+side]||'',vs:f['team'+other]||'',court:f.court||null,
    originalId:orig,originalName:f['player'+side]||'',playerId:eff,name:sub?(sub.name||'Substitute'):(f['player'+side]||''),isSub:!!sub,
    arrived:!!arrivals[f.id+':'+eff],hasSub:!!sub,originalArrived:!!arrivals[f.id+':'+orig]});
  });
 });
 return out;
}
// Queue position per fixture, same rule as the scorer: within one team pairing, played fixtures take the lowest numbers
// (ordered by when their players were ready), then fixtures whose two players have both arrived, in the order they
// became ready. A fixture is ready at the later of its two arrivals. Fixtures not yet ready get no number. Pure.
function rcQueue_(fixtures,arrivals,subs,date){
 var groups={};
 (fixtures||[]).forEach(function(f){
  if(f.scheduled!==date||f.status==='Scratched'||!f.team1||!f.team2)return;
  var at=[1,2].map(function(side){var o=f['player'+side+'Id'];if(!o)return null;var sb=subs[f.id+':'+o];return arrivals[f.id+':'+(sb?sb.id:o)]||null;});
  var ready=!!(at[0]&&at[1]),key=ready?(new Date(at[0])>new Date(at[1])?at[0]:at[1]):'';
  (groups[[f.team1,f.team2].sort().join('||')]||(groups[[f.team1,f.team2].sort().join('||')]=[])).push({id:f.id,played:f.status==='Played',ready:ready,key:key,sched:f.scheduled});
 });
 var out={};
 Object.keys(groups).forEach(function(k){
  var played=groups[k].filter(function(x){return x.played;}),rdy=groups[k].filter(function(x){return !x.played&&x.ready;});
  function cmp(a,b){return new Date(a.key||a.sched)-new Date(b.key||b.sched);}
  played.sort(cmp);rdy.sort(cmp);
  var n=0;played.forEach(function(x){out[x.id]=++n;});rdy.forEach(function(x){out[x.id]=++n;});
 });
 return out;
}
// What the screen needs: tonight's players (one tile each) and the slots a walk-in could take.
function rcBoard_(slots,queue){queue=queue||{};
 var by={};
 slots.forEach(function(s){var p=by[s.playerId]||(by[s.playerId]={id:s.playerId,name:s.name,team:s.team,isSub:s.isSub,slots:[],arrived:true});
  p.slots.push({fixtureId:s.fixtureId,queue:queue[s.fixtureId]||0,line:s.line,vs:s.vs,court:s.court,arrived:s.arrived});if(!s.arrived)p.arrived=false;});
 var players=Object.keys(by).map(function(k){return by[k];}).sort(function(a,b){return a.name.localeCompare(b.name);});
 var open=slots.filter(function(s){return !s.hasSub&&!s.originalArrived;}).map(function(s){return {fixtureId:s.fixtureId,line:s.line,team:s.team,vs:s.vs,court:s.court,originalId:s.originalId,originalName:s.originalName};})
  .sort(function(a,b){return a.team.localeCompare(b.team)||a.line-b.line;});
 var teams=[];open.forEach(function(o){if(teams.indexOf(o.team)<0)teams.push(o.team);});
 return {players:players,open:open,teams:teams,counts:{players:players.length,arrived:players.filter(function(p){return p.arrived;}).length}};
}
function rcCheckDate_(date){date=String(date||'').split('T')[0];if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Invalid date');return date;}

function rcLoad_(date){
 date=rcCheckDate_(date);
 var fx=readFixtures_(date).filter(function(f){return f.scheduled===date;}),ids=fx.map(function(f){return f.id;}),arrivals={},subs={};
 if(ids.length){
  var a=getArrivalStatusForFixtures_(ids,date);if(!a.ok)throw new Error(a.error);a.data.forEach(function(r){arrivals[r.fixture_id+':'+r.player_id]=r.arrived_at;});
  var s=getSubNominationsForFixtures_(ids);if(!s.ok)throw new Error(s.error);
  var missing=[];s.data.forEach(function(r){if(!r.sub_name)missing.push(r.sub_player_id);});
  var nm={};if(missing.length){var pr=sbGet_('players','select=player_id,name&player_id=in.('+uniq_(missing).join(',')+')');if(pr.ok)pr.data.forEach(function(p){nm[p.player_id]=p.name;});}
  s.data.forEach(function(r){subs[r.fixture_id+':'+r.original_player_id]={id:r.sub_player_id,name:r.sub_name||nm[r.sub_player_id]||''};});
 }
 return {fx:fx,arrivals:arrivals,subs:subs,date:date};
}
function receptionBoard_(date,inc){
 var d=rcLoad_(date),b=rcBoard_(rcSlots_(d.fx,d.arrivals,d.subs,d.date,inc),rcQueue_(d.fx,d.arrivals,d.subs,d.date));b.ok=true;b.date=d.date;return b;
}
function receptionCheckIn_(date,playerId,undo,inc){
 var d=rcLoad_(date),mine=rcSlots_(d.fx,d.arrivals,d.subs,d.date,inc).filter(function(s){return s.playerId===String(playerId||'');});
 if(!mine.length)throw new Error('That player is not on tonight’s list.');
 mine.forEach(function(s){
  var r=undo?clearArrival_(s.fixtureId,s.playerId,d.date):markPlayerArrived_(s.fixtureId,s.playerId,d.date);
  if(r&&r.ok===false)throw new Error(r.error||'Could not update arrival.');
 });
 return {ok:true,name:mine[0].name,fixtures:mine.map(function(s){return s.fixtureId;}),slots:mine.map(function(s){return {line:s.line,team:s.team,vs:s.vs,court:s.court};})};
}
// A player not on tonight's list takes the place of one who has not arrived. `who` is {playerId} or {newName}.
function receptionSub_(date,who,fixtureId,originalId,inc){
 var d=rcLoad_(date),slots=rcSlots_(d.fx,d.arrivals,d.subs,d.date,inc);
 var slot=slots.filter(function(s){return s.fixtureId===String(fixtureId||'')&&s.originalId===String(originalId||'');})[0];
 if(!slot)throw new Error('That match is no longer available. Please start again.');
 if(slot.hasSub)throw new Error('Someone has already been named as the substitute for '+slot.originalName+'.');
 if(slot.originalArrived)throw new Error(slot.originalName+' has already arrived.');
 var pid=String((who&&who.playerId)||''),created=false,name='';
 if(!pid){
  var nm=String((who&&who.newName)||'').replace(/\s+/g,' ').trim();
  if(nm.length<5||nm.indexOf(' ')<0||nm.length>80)throw new Error('Please enter your first and last name.');
  var r=resolveOrAddPlayer_(nm);if(!r||r.ok===false)throw new Error((r&&r.error)||'Could not add you. Please see the front desk.');
  pid=r.playerId;name=r.name;created=!!r.added;bumpFxGen_();
 }
 if(slots.some(function(s){return s.playerId===pid;}))throw new Error('You are already on tonight’s list. Use Check in instead.');
 if(pid===slot.originalId)throw new Error('Use Check in to mark yourself arrived.');
 var n=sbUpsert_('fixture_sub_nominations',{fixture_id:slot.fixtureId,original_player_id:slot.originalId,sub_player_id:pid,nominated_by:'Reception kiosk'},'fixture_id,original_player_id');
 if(n&&n.ok===false)throw new Error(n.error||'Could not save the substitute.');
 var a=markPlayerArrived_(slot.fixtureId,pid,d.date);if(a&&a.ok===false)throw new Error(a.error||'Could not mark you arrived.');
 bumpFxGen_();
 return {ok:true,playerId:pid,name:name,created:created,slot:{line:slot.line,team:slot.team,vs:slot.vs,court:slot.court,replacing:slot.originalName}};
}
