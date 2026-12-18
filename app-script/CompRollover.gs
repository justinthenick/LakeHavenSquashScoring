// Season rollover engine: rate players from a finishing comp, balance them into teams and lines,
// and generate a round-robin draw. Pure functions (no database calls) so they can be unit tested.
// Admin wrappers live in Security.gs; persistence and launch are in RolloverAdmin.gs.

var RV_LINE_STEP = 3;         // rating gap between adjacent lines; performance (about +/-2.5) can only move players near a line boundary
var RV_MIN_RUBBERS = 6;       // fewer real rubbers than this: hold the player on their previous line (no rating change)
var RV_FULL_RUBBERS = 9;      // 6 to 8 rubbers: may move at most one line, and only on clear evidence
var RV_CLEAR_MOVE = 1.0;      // performance must be this far above/below a line's typical 3.5 to justify a partial-season move
var RV_SHRINK_K = 3;          // a player needs ~3 rubbers before their own average outweighs the comp average

function rvClamp_(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function rvR2_(v){return Math.round(v*100)/100;}

// Individual points are earned against opponents on the SAME line, so averages are only comparable within a line.
// Strength index = line anchor + performance relative to that line's typical 3.5 average.
function rvIndex_(perf,line){return rvR2_((5-(Number(line)||3))*RV_LINE_STEP+(perf-3.5));}

// Performance on the individual-points scale (about 1 to 6). Average points per rubber dominates (75%),
// then win rate (15%) and rally-point difference per rubber (10%); small samples are pulled toward the comp mean.
function rvRatings_(standings){
 // Walkover wins are free points, not real rubbers: leave them out of games played, points and wins.
 var inds=((standings&&standings.individuals)||[]).map(function(p){var wo=p.wo||0;return Object.assign({},p,{played:(p.played||0)-wo,points:(p.points||0)-(p.woPts||0),won:(p.won||0)-wo});});
 var played=inds.filter(function(p){return p.played>0;});
 var mean=played.length?played.reduce(function(a,p){return a+p.points/p.played;},0)/played.length:3.5;
 return inds.map(function(p){
  var n=p.played||0,avg=n?p.points/n:mean,shrunk=(avg*n+mean*RV_SHRINK_K)/(n+RV_SHRINK_K);
  var win=n?p.won/n:0.5,rd=n?rvClamp_((p.rf-p.ra)/n,-10,10):0;
  var perf=0.75*shrunk+0.15*(1+5*win)+0.10*(3.5+0.25*rd);
  var lc=p.lines||{},main=0,best=-1;Object.keys(lc).forEach(function(l){if(lc[l]>best){best=lc[l];main=Number(l);}});
  return {playerId:p.playerId,name:p.player,played:n,avg:rvR2_(avg),winPct:n?Math.round(100*win):null,rallyDiff:n?rvR2_((p.rf-p.ra)/n):null,
   previousLine:main||null,previousTeam:p.team||'',points:p.points,perf:rvR2_(perf),rating:rvIndex_(perf,main),confidence:n>=6?'high':(n>=3?'medium':'low')};
 });
}

// nominees: [{key,playerId,name,rating,perf,previousLine,previousTeam,confidence,isNew,expectedLine}]
// Players with no rating (new, or no rubbers last comp) are placed at their expected line (halves allowed, e.g. 2.5)
// as an average performer there; with no expected line they go to the middle (line 3) and are flagged.
function rvResolveRatings_(nominees,lines){
 nominees.forEach(function(n){
  n.notes=n.notes||[];
  if(typeof n.rating==='number'&&n.rating!==0&&n.ratingSource!=='unrated'&&n.ratingSource!=='line')return;
  var el=Number(n.expectedLine)||0;
  if(el>=1&&el<=5){n.rating=rvIndex_(3.5,el);n.ratingSource='line';n.confidence='low';n.notes.push((n.played>0?'Too few rubbers to rate ('+n.played+'): ':'No rating yet: ')+'placed as an average line '+el+' player (rating '+n.rating+').');}
  else{n.rating=rvIndex_(3.5,3);n.ratingSource='unrated';n.confidence='low';n.notes.push('No rating or expected line: placed mid-field (rating '+n.rating+'). Please set an expected line.');}
 });
 return nominees;
}

// Teams x lines. Players ranked by rating fill line bands in order (line 1 = strongest), then each band is
// spread across teams (snake order) and improved by swapping players within a line until team totals are as even as possible.
function rvBuildTeams_(nominees,cfg,forced){
 var T=Number(cfg.teams),L=Number(cfg.lines);
 if(!(T>=2)||!(L>=1))throw new Error('Choose at least 2 teams and 1 line.');
 forced=forced||{};
 var ps=nominees.slice().sort(function(a,b){return b.rating-a.rating||(a.name<b.name?-1:1);}),slots=T*L,notes=[];
 // surplus players (beyond the slots) are the lowest rated, but a player with a forced line is never dropped
 var placed=ps.slice(),subs=[];
 for(var di=placed.length-1;di>=0&&placed.length>slots;di--){if(!forced[placed[di].key]){subs.unshift(placed[di]);placed.splice(di,1);}}
 if(placed.length>slots){subs=placed.slice(slots).concat(subs);placed=placed.slice(0,slots);}
 if(subs.length)notes.push(subs.length+' player(s) beyond '+slots+' slots were not placed and are listed as substitutes (the lowest rated): '+subs.map(function(p){return p.name;}).join(', ')+'.');
 if(placed.length<slots)notes.push((slots-placed.length)+' slot(s) are empty. Add players or reduce teams/lines.');
 // forced players take a place in their target line first; everyone else fills the remaining places by rating, strongest line first
 var bands=[];for(var l=0;l<L;l++)bands.push([]);
 var free=[];
 placed.forEach(function(p){var f=forced[p.key];if(f){var t0=Math.max(1,Math.min(L,Number(f.line)||1))-1,tl=t0;
   if(bands[tl].length>=T){var best=-1;for(var d=1;d<L&&best<0;d++){if(tl-d>=0&&bands[tl-d].length<T)best=tl-d;else if(tl+d<L&&bands[tl+d].length<T)best=tl+d;}tl=best<0?t0:best;}
   if(bands[tl].length<T)bands[tl].push(p);else free.push(p);}else free.push(p);});
 free.forEach(function(p){for(var l=0;l<L;l++){if(bands[l].length<T){bands[l].push(p);break;}}});
 bands.forEach(function(b){b.sort(function(a,b2){return b2.rating-a.rating||(a.name<b2.name?-1:1);});});
 function snake(){var g=[];for(var t=0;t<T;t++)g.push([]);
  bands.forEach(function(bd,l){bd.forEach(function(p,i){var round=Math.floor(i/T),pos=i%T,team=(round+l)%2===0?pos:T-1-pos;g[team][l]=p;});});return g;}
 function costOf(g){var tot=[],m=0,t;for(t=0;t<T;t++){tot[t]=g[t].reduce(function(a,p){return a+(p?p.rating:0);},0);m+=tot[t];}m/=T;return tot.reduce(function(a,v){return a+(v-m)*(v-m);},0);}
 function descend(g){var improved=true,guard=0;
  while(improved&&guard++<60){improved=false;
   for(var line=0;line<L;line++)for(var a=0;a<T;a++)for(var b=a+1;b<T;b++){
    if(!g[a][line]||!g[b][line])continue;var before=costOf(g),x=g[a][line];g[a][line]=g[b][line];g[b][line]=x;
    if(costOf(g)<before-1e-9)improved=true;else{x=g[a][line];g[a][line]=g[b][line];g[b][line]=x;}}}
  return costOf(g);}
 // deterministic restarts (seeded) so one poor local optimum cannot leave a team much stronger than the rest
 var seed=12345;function rnd(){seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;}
 var grid=snake(),bestCost=descend(grid),restarts=T*L>=12?150:20;
 for(var rs=0;rs<restarts&&bestCost>1e-9;rs++){
  var g=snake();
  for(var ln=0;ln<L;ln++){for(var i2=T-1;i2>0;i2--){var j2=Math.floor(rnd()*(i2+1)),tmp=g[i2][ln];g[i2][ln]=g[j2][ln];g[j2][ln]=tmp;}}
  var c2=descend(g);if(c2<bestCost-1e-9){bestCost=c2;grid=g;}}
 function total(t){return grid[t].reduce(function(a,p){return a+(p?p.rating:0);},0);}
 var teams=[];for(var i=0;i<T;i++){teams.push({no:i+1,name:'Team '+(i+1),slots:grid[i].map(function(p,l){return {line:l+1,key:p?p.key:null};}),total:rvR2_(total(i))});}
 return {teams:teams,subs:subs.map(function(p){return p.key;}),notes:notes};
}

// Plain-English reasons for every placement, with extra detail for players changing line.
function rvJustify_(nominees,result,cfg){
 var byKey={};nominees.forEach(function(n){byKey[n.key]=n;});
 var T=Number(cfg.teams),rank={};nominees.slice().sort(function(a,b){return b.rating-a.rating||(a.name<b.name?-1:1);}).forEach(function(n,i){rank[n.key]=i+1;});
 var out={};
 result.teams.forEach(function(t){t.slots.forEach(function(s){
  var n=s.key&&byKey[s.key];if(!n)return;
  var lo=(s.line-1)*T+1,hi=s.line*T,why=['Rated '+n.rating+', ranked #'+rank[n.key]+' of '+nominees.length+'.'];
  if(n.previousLine&&n.previousLine!==s.line){
   var dir=s.line<n.previousLine?'up':'down';
   why.unshift('Moving '+dir+' from line '+n.previousLine+' to line '+s.line+'.');
   if(!n.forcedMove&&(rank[n.key]===lo||rank[n.key]===hi))why.push('Close to the edge of the band: a small rating change would keep them on line '+n.previousLine+' or move the other way.');
   if(n.previousAvg!=null)why.push('Averaged '+n.previousAvg+' points per rubber on line '+n.previousLine+(n.previousAvg>=4?' (above the typical 3.5 for a line)':(n.previousAvg<=3?' (below the typical 3.5 for a line)':''))+(n.played?' over '+n.played+' rubbers':'')+'.');
  }else if(n.previousLine)why.push('Stays on line '+s.line+'.');
  else why.push('New to the comp: no previous line.');
  (n.notes||[]).forEach(function(x){why.push(x);});
  out[n.key]=why;});});
 return out;
}

// Balance report: team totals and spread, and per-line spread, so the admin sees how even the comp is.
function rvBalance_(nominees,result){
 var byKey={};nominees.forEach(function(n){byKey[n.key]=n;});
 var teams=result.teams.map(function(t){var r=t.slots.map(function(s){return s.key?byKey[s.key].rating:0;});return {no:t.no,name:t.name,total:rvR2_(r.reduce(function(a,b){return a+b;},0)),ratings:r};});
 var tot=teams.map(function(t){return t.total;}),mean=tot.reduce(function(a,b){return a+b;},0)/(tot.length||1);
 var lines=[];if(teams.length){for(var l=0;l<teams[0].ratings.length;l++){var v=teams.map(function(t){return t.ratings[l];});lines.push({line:l+1,min:rvR2_(Math.min.apply(null,v)),max:rvR2_(Math.max.apply(null,v)),spread:rvR2_(Math.max.apply(null,v)-Math.min.apply(null,v))});}}
 return {teams:teams,mean:rvR2_(mean),teamSpread:rvR2_(Math.max.apply(null,tot)-Math.min.apply(null,tot)),worstTeamGapPct:mean?rvR2_(100*Math.max.apply(null,tot.map(function(v){return Math.abs(v-mean);}))/mean):0,lines:lines};
}

// Round robin by the circle method. Odd team counts get a bye each round.
// cycles = how many times every pair meets (1 = single round robin). Home/away flips each cycle.
function rvSchedule_(teamNos,cycles,startDate,opts){
 opts=opts||{};var n=teamNos.length,list=teamNos.slice();if(n<2)throw new Error('Need at least 2 teams.');
 var BYE=null;if(n%2)list.push(BYE);var m=list.length,perCycle=m-1,rounds=[];
 for(var c=0;c<Math.max(1,cycles||1);c++){
  var arr=list.slice();
  for(var r=0;r<perCycle;r++){
   var ties=[],bye=null;
   for(var i=0;i<m/2;i++){var a=arr[i],b=arr[m-1-i];
    if(a===BYE)bye=b;else if(b===BYE)bye=a;
    else{var flip=((r+i)%2===1)!==(c%2===1);ties.push(flip?{team1:b,team2:a}:{team1:a,team2:b});}}
   rounds.push({round:rounds.length+1,ties:ties,bye:bye});
   arr=[arr[0]].concat([arr[m-1]],arr.slice(1,m-1));}
 }
 var skip={};(opts.skipDates||[]).forEach(function(d){skip[d]=true;});
 var d=new Date(startDate+'T00:00:00Z'),step=opts.stepDays||7;
 rounds.forEach(function(rd){while(skip[d.toISOString().slice(0,10)])d=new Date(d.getTime()+step*86400000);rd.date=d.toISOString().slice(0,10);d=new Date(d.getTime()+step*86400000);});
 return rounds;
}
function rvFixtureRows_(comp,rounds,lines){
 var rows=[];rounds.forEach(function(rd){rd.ties.forEach(function(t,ti){for(var l=1;l<=lines;l++)rows.push({fixture_id:comp+'-R'+rd.round+'-L'+l+'-M'+(ti+1),round:rd.round,line:l,scheduled:rd.date,team1No:t.team1,team2No:t.team2});});});
 return rows;
}

// Promotion / relegation rule. Per previous line, the top N performers (by performance against that line) move up one
// line and the bottom N move down one (line 1 winners and the last line's losers stay). Admin overrides per player:
// ruleMove 'up' | 'down' | 'stay'. Attendance rules (admin overrides above still win): under RV_MIN_RUBBERS real rubbers the
// player is held on their previous line; RV_MIN_RUBBERS to RV_FULL_RUBBERS-1 may move one line only on clear evidence;
// only players with RV_FULL_RUBBERS or more rubbers are ranked for the automatic promotion rule.
function rvForcedLines_(nominees,cfg){
 var N=Math.max(0,Math.floor(Number(cfg.promo)||0)),L=Number(cfg.lines),forced={},byLine={};
 nominees.forEach(function(n){
  var pl=Number(n.previousLine)||0,mv=n.ruleMove,pin=Number(n.pinLine)||0;
  if(pin>=1&&pin<=L){forced[n.key]={line:pin,why:pin===pl?'Kept on line '+pl+' by the admin.':(pin<pl?'Moved up from line '+pl+' to line '+pin:'Moved down from line '+pl+' to line '+pin)+' by the admin.'};return;}
  if(mv==='stay'&&pl){forced[n.key]={line:pl,why:'Kept on line '+pl+' by the admin.'};return;}
  if(mv==='up'&&pl){var u=Math.max(1,pl-1);forced[n.key]={line:u,why:u<pl?'Promoted from line '+pl+' to line '+u+' by the admin.':'Nominated for promotion but already on line 1.'};return;}
  if(mv==='down'&&pl){var d=Math.min(L,pl+1);forced[n.key]={line:d,why:d>pl?'Relegated from line '+pl+' to line '+d+' by the admin.':'Nominated for relegation but already on the last line.'};return;}
  var pn=n.played||0;
  if(pl&&pl<=L&&pn<RV_MIN_RUBBERS){forced[n.key]={line:pl,why:'Held on line '+pl+': played only '+pn+(n.possible?' of '+n.possible+' possible':'')+' rubbers (minimum '+RV_MIN_RUBBERS+'), so last season is not enough to move them.'};return;}
  if(pl&&pl<=L&&pn<RV_FULL_RUBBERS){
   var dev=n.perf!=null?n.perf-3.5:0,to=dev>=RV_CLEAR_MOVE?Math.max(1,pl-1):(dev<=-RV_CLEAR_MOVE?Math.min(L,pl+1):pl);
   forced[n.key]={line:to,why:to===pl?'Kept on line '+pl+': only '+pn+(n.possible?' of '+n.possible+' possible':'')+' rubbers (fewer than '+RV_FULL_RUBBERS+'), and the results are not clear enough to move them.':(to<pl?'Promoted':'Relegated')+' one line only, from line '+pl+' to line '+to+': '+pn+(n.possible?' of '+n.possible+' possible':'')+' rubbers, but the results are clear ('+(n.previousAvg!=null?n.previousAvg+' avg':'performance '+rvR2_(n.perf))+').'};return;}
  if(N&&pl&&n.perf!=null&&n.previousAvg!=null)(byLine[pl]=byLine[pl]||[]).push(n);
 });
 Object.keys(byLine).forEach(function(k){
  var l=Number(k),arr=byLine[k].sort(function(a,b){return b.perf-a.perf||(a.name<b.name?-1:1);}),c=Math.min(N,Math.floor(arr.length/2));
  function stat(n){return n.previousAvg+' avg, '+(n.winPct!=null?n.winPct+'% won, ':'')+n.played+' rubbers';}
  arr.slice(0,c).forEach(function(n){if(l>1)forced[n.key]={line:l-1,why:'Promoted from line '+l+' to line '+(l-1)+': one of the top '+c+' performers on line '+l+' last season ('+stat(n)+').'};});
  arr.slice(arr.length-c).forEach(function(n){if(l<L)forced[n.key]={line:l+1,why:'Relegated from line '+l+' to line '+(l+1)+': one of the bottom '+c+' performers on line '+l+' last season ('+stat(n)+').'};});
 });
 return forced;
}
