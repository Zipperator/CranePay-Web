(function(){
window.CranePayTimeline=function(d,data,h){
const t=d.timeline.times||{},names=['REG','OT','DT','TT'],hours={REG:0,OT:0,DT:0,TT:0},buckets=[],issues=[];
const min=s=>s?Number(s.slice(0,2))*60+Number(s.slice(3)):null;
// For a yard-only shift, the two working checkpoints define the paid day.
// Do not manufacture travel or yard departure/return timestamps.
const start=min(d.timeline.yardOnly?t.work:t.yard);
const end=min(d.timeline.yardOnly?t.workEnd:t.end);
const empty={hours:0,classHours:hours,classifiedHours:0,premiumHours:0,guaranteedHours:0,buckets:[],issues:['Incomplete timeline'],wages:0};
if(start===null||end===null)return empty;
let duration=end-start;if(duration<=0)duration+=1440;if(duration>1440)return empty;
const N=x=>Number(x)||0,wd=new Date(d.date+'T12:00:00').getDay(),holiday=h.isContractHoliday(d.date)||!!d.timeline.holidayPay,special=h.specialDoubleSaturday(d.date);
const interval=(a,b)=>{if(!t[a]||!t[b])return null;let x=min(t[a])-start,y=min(t[b])-start;if(x<0)x+=1440;if(y<0)y+=1440;return y>=x&&y<=duration?[x,y]:null};
const base=d.timeline.base?interval(d.timeline.baseStart,d.timeline.baseEnd):null;
const boom=d.timeline.boom?interval(d.timeline.boomStart,d.timeline.boomEnd):null;
const iron=d.timeline.wwiw?interval(d.timeline.wwiwStart,d.timeline.wwiwEnd):null;
const firstIronMinutes=d.timeline.wwiw&&d.timeline.ironHours!==undefined&&d.timeline.ironHours!==''?Math.round(Number(d.timeline.ironHours)*60):null;
if(d.timeline.base&&!base)issues.push('Base hours incomplete');
if(d.timeline.boom&&!boom)issues.push('Boom hours incomplete');
if(d.timeline.wwiw&&!iron&&firstIronMinutes===null)issues.push('WWIW hours incomplete');
const inRange=(r,i)=>r&&i>=r[0]&&i<r[1];
const boomFeet=N(d.timeline.main)+N(d.timeline.jib);
// Article IV-B: for every $0.75/operator long-boom tier, the oiler gets $0.25.
const crewRole=['operator','oiler','third'].includes(d.timeline.crewRole)?d.timeline.crewRole:'operator';
const boomTiers=boomFeet<80?0:1+Math.max(0,Math.ceil((boomFeet-100-0.00001)/20));
const boomPremium=boomTiers*(crewRole==='operator'?0.75:crewRole==='oiler'?0.25:0);
const groupNumber=Number(String(d.classId||'').split('-').pop());
const lattice=d.timeline.lattice?(crewRole==='operator'?(groupNumber>=6?1:0):crewRole==='oiler'?0.50:0):0;
const baseRate=N(d.baseRate);
if(crewRole==='oiler'&&groupNumber!==1&&groupNumber!==2)issues.push('Oiler pay group should be Group 1 or Group 2 — verify classification');
if(crewRole==='third')issues.push('Third-man classification/rate requires payroll confirmation; no boom or lattice premium is applied');
if(d.timeline.lattice&&crewRole==='operator'&&groupNumber<6)issues.push('Operator lattice premium requires a qualifying Group 6+ crane');

const prior=data.days.filter(x=>x!==d&&x.operatorId===d.operatorId&&x.date<d.date&&h.weekOf(x.date)===h.weekOf(d.date));
let priorREG=0;for(const x of prior){if(!x.timeline){const s=h.effectiveHours(x);priorREG+=N(s.REG)*60}}
const lunchStart=d.timeline.lunch?Math.floor((duration-30)/2):-1;
const second=d.timeline.secondShift||null;
let secondStart=null,secondDuration=0,secondLunch=-1;
const st=second?.times||{};
if(second&&(st.yard||second.start)&&(st.end||second.end)){
 const secondBegin=st.yard||second.start,secondFinish=st.end||second.end;
 const firstEnd=start+duration;
 secondStart=min(secondBegin);while(secondStart<firstEnd)secondStart+=1440;
 let secondEnd=min(secondFinish);while(secondEnd<=secondStart)secondEnd+=1440;
 if(secondStart-start>=1440||secondEnd-secondStart>1440)return {...empty,issues:['Second-shift times invalid']};
 secondDuration=secondEnd-secondStart;
 secondLunch=second.lunch?Math.floor((secondDuration-30)/2):-1;
}
// Overtime before 6 AM does not count toward eight straight-time hours.
const rows=new Map();let count=0,regular=0;
function add(type,rate){let key=type+'|'+rate,entry=rows.get(key);if(!entry){entry={type,rate,hours:0,amount:0};rows.set(key,entry)}entry.hours+=1/60;hours[type]+=1/60}
for(let i=0;i<duration;i++){
if(d.timeline.lunch&&i>=lunchStart&&i<lunchStart+30)continue;
const minute=(start+i)%1440;
let wwiw=inRange(iron,i);
if(firstIronMinutes!==null){let offset=d.timeline.ironStart?min(d.timeline.ironStart)-start:duration-firstIronMinutes;if(offset<0)offset+=1440;wwiw=i>=offset&&i<offset+firstIronMinutes;}
const dtCutoff=wwiw?(wd===6?480:600):720;
let type;
if(holiday)type='TT';
else if(d.timeline.doubleTime||wd===0||special||count>=dtCutoff)type='DT';
else if(wd===6||start+i>=1440||minute<360||minute>=1020||regular>=480||priorREG+regular>=2400)type='OT';
else{type='REG';regular++}
let premium=(inRange(base,i)?10:0)+(inRange(boom,i)?boomPremium:0)+lattice;
let mult={REG:1,OT:1.5,DT:2,TT:3}[type];
add(type,Math.round((baseRate+premium)*mult*1000000)/1000000);count++;
}
// Second call is paid separately: the gap is not worked time. Keep daily
// worked-hour and straight-time counters continuous across both shifts.
if(secondStart!==null){
 for(let i=0;i<secondDuration;i++){
  if(second.lunch&&i>=secondLunch&&i<secondLunch+30)continue;
  const minute=(secondStart+i)%1440;
  const ironMinutes=second.ironHours!==undefined&&second.ironHours!==''?Math.round(Number(second.ironHours)*60):secondDuration;
  let ironOffset=second.ironStart?min(second.ironStart)-secondStart:secondDuration-ironMinutes;if(ironOffset<0)ironOffset+=1440;
  const iron=!!second.ironworkers&&i>=ironOffset&&i<ironOffset+ironMinutes;
  const cutoff=iron?(wd===6?480:600):720;
  let type;
  if(holiday)type='TT';
  else if(second.doubleTime||wd===0||special||count>=cutoff)type='DT';
  else if(wd===6||secondStart+i>=1440||minute<360||minute>=1020||regular>=480||priorREG+regular>=2400)type='OT';
  else {type='REG';regular++}
  const at=k=>{if(!st[k])return null;let n=min(st[k]);while(n<secondStart)n+=1440;return n;};
  const within=(a,b)=>{const x=at(a),y=at(b);return x!==null&&y!==null&&y>=x&&secondStart+i>=x&&secondStart+i<y;};
  const feet=N(second.main)+N(second.jib),tiers=feet<80?0:1+Math.max(0,Math.ceil((feet-100-.00001)/20));
  const secondRole=['operator','oiler','third'].includes(second.crewRole)?second.crewRole:crewRole;
  const secondBoom=tiers*(secondRole==='operator'?.75:secondRole==='oiler'?.25:0);
  const secondLattice=second.lattice?(secondRole==='operator'?(groupNumber>=6?1:0):secondRole==='oiler'?.5:0):0;
  const premium=(second.boom&&within(second.boomStart||'work',second.boomEnd||'workEnd')?secondBoom:0)+(second.base&&within(second.baseStart||'site',second.baseEnd||'breakdown')?10:0)+secondLattice;
  const mult={REG:1,OT:1.5,DT:2,TT:3}[type];
  add(type,Math.round((baseRate+premium)*mult*1000000)/1000000);count++;
 }
}
for(const b of rows.values()){b.hours=Math.round(b.hours*100000)/100000;b.amount=Math.round(b.hours*b.rate*100)/100;buckets.push(b)}
let extraHours=0;
if(d.timeline.lunchClaim&&!d.timeline.lunch){extraHours=.5;buckets.push({type:'DT',hours:.5,rate:baseRate*2,amount:Math.round(baseRate*100)/100});}
if(second?.lunchClaim&&!second.lunch){extraHours+=.5;buckets.push({type:'DT',hours:.5,rate:baseRate*2,amount:Math.round(baseRate*100)/100});}
let guarantee=0;if(holiday&&count>0&&count<480){guarantee=(480-count)/60;buckets.push({type:'TT',rate:baseRate*3,hours:guarantee,amount:Math.round(guarantee*baseRate*3*100)/100})}
if(!d.timeline.boom&&boomFeet>0)issues.push('Boom is turned off');
if(d.calculationPending)issues.push('Completed timecard changed; recheck start and finish times before using payroll total');
const sum=buckets.reduce((s,x)=>s+x.amount,0);
return {hours:count/60,classHours:hours,classifiedHours:count/60+extraHours+guarantee,premiumHours:extraHours,guaranteedHours:guarantee,buckets,issues,wages:Math.round(sum*100)/100};
};
})();