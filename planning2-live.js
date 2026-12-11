'use strict';
(function(){
const planning2Data=Planning2DataAdapter.createPlanning2DataAdapter(localStorage);
function saveProductivePlan(plan,expectedPlan){
  try {
    if(!window.WochenplanPlanning)throw new Error('Speicherung ist noch nicht bereit. Bitte erneut öffnen.');
    window.WochenplanPlanning.save(plan,expectedPlan);
    window.dispatchEvent(new CustomEvent('planning2:plan-saved'));
    return true;
  }catch(error){toast(error.message||'Nicht gespeichert. Bitte erneut versuchen.');return false}
}
function undoPlanning2Change(){
  try{window.WochenplanPlanning.undo();window.dispatchEvent(new CustomEvent('planning2:plan-saved'));render();toast('Änderung zurückgenommen')}
  catch(error){toast(error.message);render()}
}
const demand=[['📦 ✨','Ware · Pflege'],['✨','Pflege'],['🚚','Lieferung'],['📦📦','hoher Warenbedarf'],['🔥 🚚','Umsatz · Lieferung'],['🔥 ✨ 📦','Umsatz · Optik · Ware']];
let d=new Date(); d.setDate(1); let activeWeek=0; let editing=null; let planning2MultiShift=null; let planning2MultiSource="Mehrfach";
const pad=n=>String(n).padStart(2,'0'),iso=x=>x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()),hm=m=>Math.floor(Math.max(0,m)/60)+':'+pad(Math.max(0,m)%60);
function clone(v){return JSON.parse(JSON.stringify(v))}
function getTestPlan(){let p=planning2Data.readPlan();p.schedule=p.schedule||{};p.absences=Array.isArray(p.absences)?p.absences:[];p.monthlyPlanBaselines=typeof normalizeMonthlyPlanBaselines==='function'?normalizeMonthlyPlanBaselines(p.monthlyPlanBaselines):(p.monthlyPlanBaselines||{});return p}
function monday(x){let r=new Date(x),n=r.getDay()||7;r.setDate(r.getDate()-n+1);r.setHours(0,0,0,0);return r}
function weeks(){let first=new Date(d.getFullYear(),d.getMonth(),1),last=new Date(d.getFullYear(),d.getMonth()+1,0),cur=monday(first),out=[];while(cur<=last){let w=[];for(let i=0;i<6;i++){let x=new Date(cur);x.setDate(cur.getDate()+i);w.push(x)}out.push(w);cur.setDate(cur.getDate()+7)}return out}
function mins(v){if(!/^\d{1,2}:\d{2}$/.test(v||''))return 0;let[a,b]=v.split(':').map(Number);return a*60+b}
function entry(plan,eid,day){return plan.schedule?.[iso(day)]?.[eid]||null}
function absence(plan,eid,dayIso){return(plan.absences||[]).find(a=>a?.employeeId===eid&&a.from<=dayIso&&a.to>=dayIso)||null}
function planning2EmployeeActiveInMonth(emp,ym){if(typeof isEmployeeActiveInMonth==='function')return isEmployeeActiveInMonth(emp,ym);return!!emp&&(!emp.activeFromMonth||ym>=emp.activeFromMonth)&&(!emp.activeToMonth||ym<=emp.activeToMonth)}
function active(emp){return planning2EmployeeActiveInMonth(emp,d.getFullYear()+'-'+pad(d.getMonth()+1))}
function resolvePlanDay(plan,employee,day){return resolvePlanning2Iso(plan,employee,iso(day))}
function resolvePlanning2Iso(plan,employee,dayIso){return getResolvedDayEntry({employee,isoDate:dayIso,schedule:plan.schedule,absences:plan.absences,stateKey:plan.stateKey||'schleswig-holstein'})}
function resolvedShiftTimes(resolved){let e=resolved?.sourceEntry;if(resolved?.type!=='shift'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(e?.start||'')||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(e?.end||'')||mins(e.end)<=mins(e.start))return null;return{start:e.start,end:e.end}}
// Früherer Ladenschluss eines einzelnen Tages in Minuten (z. B. 840 für 14:00) oder null für den Normalfall.
function planning2DayCloseMinutes(dayClosings,dayIso){let match=/^(1[0-8]):00$/.exec(String(dayClosings?.[dayIso]||''));return match?Number(match[1])*60:null}
function evaluateResolvedDayCoverage(resolvedEntries,closeMinutes){
  // An Tagen mit früherem Ladenschluss endet die Prüfung zur Schließzeit; der 19:10-Abschluss entfällt.
  let close=Number.isFinite(closeMinutes)&&closeMinutes>540&&closeMinutes<1140?closeMinutes:1140,early=close<1140;
  if((resolvedEntries||[]).length>0&&resolvedEntries.every(entry=>entry?.isHoliday===true))return{ok:true,reason:'✓ Feiertag',kind:'closed',start:null,end:null,gaps:[]};
  let shifts=(resolvedEntries||[]).map(resolvedShiftTimes).filter(Boolean);
  let specialShifts=(resolvedEntries||[]).filter(entry=>entry?.type==='shift')
    .map(entry=>entry.sourceEntry?.specialWork).filter(Boolean);
  let countAt=minute=>shifts.filter(shift=>mins(shift.start)<=minute&&mins(shift.end)>minute).length;
  let countDuringOpening=minute=>countAt(minute)+specialShifts.filter(shift=>mins(shift.start)<=minute&&mins(shift.end)>minute).length;
  let gaps=[];
  if(countAt(535)<1)gaps.push({kind:'opener',start:535,end:540,required:1});
  let boundaries=[540,close];
  [...shifts,...specialShifts].forEach(shift=>{let start=mins(shift.start),end=mins(shift.end);if(start>540&&start<close)boundaries.push(start);if(end>540&&end<close)boundaries.push(end)});
  boundaries=[...new Set(boundaries)].sort((a,b)=>a-b);
  let gapStart=null;
  for(let index=0;index<boundaries.length-1;index++){
    let start=boundaries[index],end=boundaries[index+1];
    if(countDuringOpening(start)<2&&gapStart===null)gapStart=start;
    if(countDuringOpening(start)>=2&&gapStart!==null){if(start-gapStart>60)gaps.push({kind:'understaffing',start:gapStart,end:start,required:2});gapStart=null}
    if(index===boundaries.length-2&&gapStart!==null&&end-gapStart>60)gaps.push({kind:'understaffing',start:gapStart,end,required:2});
  }
  if(!early&&countAt(1145)<2)gaps.push({kind:'closing',start:1140,end:1150,required:2});
  gaps=gaps.reduce((merged,gap)=>{let previous=merged[merged.length-1];if(previous&&previous.end===gap.start&&previous.required===gap.required){previous.end=gap.end;previous.kind='understaffing'}else merged.push({...gap});return merged},[]);
  if(!gaps.length)return{ok:true,reason:early?'✓ Besetzung · bis '+hm(close):'✓ Besetzung',kind:'ok',start:null,end:null,gaps:[],...(early?{closeMinutes:close}:{})};
  let label=gap=>hm(gap.start)+'–'+hm(gap.end);
  let reason='Unterbesetzung · '+gaps.map(label).join(', ');
  return{ok:false,reason,kind:gaps.length===1?gaps[0].kind:'understaffing',start:gaps[0].start,end:gaps[0].end,gaps,...(early?{closeMinutes:close}:{})};
}
function coverage(emps,plan,day,resolvedEntries){let resolved=resolvedEntries||emps.map(employee=>resolvePlanDay(plan,employee,day)),result=evaluateResolvedDayCoverage(resolved,planning2DayCloseMinutes(plan?.dayClosings,iso(day)));return[result.ok,result.reason]}
function planning2ShiftTone(times){if(!times)return'';let opens=times.start==='08:55'||times.start==='09:00',closes=times.end==='19:00'||times.end==='19:10';if(opens&&closes)return'shift--full';if(opens)return'shift--early';if(closes)return'shift--late';return'shift--middle'}
function cell(resolved){let e=resolved.sourceEntry,times=resolvedShiftTimes(resolved);if(resolved.type==='shift'&&e?.specialWork){let block=e.specialWork,regular=times?times.start+'–'+times.end:'';return[escapePlanning2Html([regular,block.start+'–'+block.end].filter(Boolean).join(' / ')),hm(resolved.minutesForMonth)+' h · Sonderzeit','shift']}if(resolved.type==='shift'){let worked=Number.isFinite(resolved.minutesForMonth)?resolved.minutesForMonth:Number(e?.minutes||0);return[times?times.start+'–'+times.end:(e?.start||'')+'–'+(e?.end||''),hm(worked)+' h',['shift',planning2ShiftTone(times)].filter(Boolean).join(' ')]}if(resolved.type==='external-help'){let start=e?.start||'',end=e?.end||'',worked=Number.isFinite(resolved.minutesForMonth)?resolved.minutesForMonth:Number(e?.minutes||0),detail=['AH',e?.branch,worked?hm(worked)+' h':''].filter(Boolean).join(' · ');return[start&&end?start+'–'+end:'AH',detail,'abs']}if(resolved.type==='vacation')return['U','Urlaub','abs'];if(resolved.type==='sick')return['K','Krank','abs'];if(resolved.type==='holiday')return['H',resolved.holidayName||'Feiertag','abs'];if(resolved.type==='off'&&e)return['Frei','AG-Frei','off'];return['—','','']}
function removeAbsenceDay(plan,eid,dayIso){let next=[];(plan.absences||[]).forEach(a=>{if(!a||a.employeeId!==eid||dayIso<a.from||dayIso>a.to){if(a)next.push(a);return}if(a.from===dayIso&&a.to===dayIso)return;if(a.from===dayIso){let x=new Date(dayIso+'T00:00:00');x.setDate(x.getDate()+1);next.push({...a,from:iso(x),id:'abs-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)});return}if(a.to===dayIso){let x=new Date(dayIso+'T00:00:00');x.setDate(x.getDate()-1);next.push({...a,to:iso(x),id:'abs-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)});return}let before=new Date(dayIso+'T00:00:00'),after=new Date(dayIso+'T00:00:00');before.setDate(before.getDate()-1);after.setDate(after.getDate()+1);next.push({...a,to:iso(before),id:'abs-'+Date.now()+'-a'+Math.random().toString(36).slice(2,5)},{...a,from:iso(after),id:'abs-'+Date.now()+'-b'+Math.random().toString(36).slice(2,5)})});plan.absences=next}
function clearDay(plan,eid,dayIso){removeAbsenceDay(plan,eid,dayIso);if(plan.schedule?.[dayIso])delete plan.schedule[dayIso][eid]}
function putEntry(plan,eid,dayIso,entry){
  const specialWork=plan.schedule?.[dayIso]?.[eid]?.specialWork;
  if(specialWork&&entry.type==='shift'&&!entry.specialWork)entry={...entry,specialWork};
  clearDay(plan,eid,dayIso);
  plan.schedule[dayIso]=plan.schedule[dayIso]||{};
  plan.schedule[dayIso][eid]=entry;
}
function applyPlanning2ManualShift(plan,eid,dayIso,entry,{requireEmpty=false,employee=null}={}){let template=createPlanning2ManualShiftTemplate(entry,recalculatePlanning2ShiftTimes);if(!template)return{ok:false,reason:'invalid'};if(requireEmpty){let resolved=employee&&resolvePlanning2Iso(plan,employee,dayIso);if(!resolved||resolved.status!=='empty'||resolved.sourceEntry||resolved.isHoliday||resolved.isSunday)return{ok:false,reason:'occupied'}}putEntry(plan,eid,dayIso,template);return{ok:true,entry:template}}
function setAbsenceRange(plan, eid, from, to, type, previousAbsence = null) {
  const nextAbsences = prepareAbsenceRangeChange(plan.absences || [], {
    employeeId: eid, from, to, type, note: previousAbsence?.note || '', previousAbsence
  });
  // Older saves may mirror vacation into schedule. Remove only the old
  // interval's vacation entries; keep unrelated shifts and other employees.
  if (previousAbsence?.type === 'vacation') {
    for (let cursor = new Date(previousAbsence.from + 'T00:00:00'); iso(cursor) <= previousAbsence.to; cursor.setDate(cursor.getDate() + 1)) {
      const day = plan.schedule?.[iso(cursor)];
      if (isVacationEntry(day?.[eid])) delete day[eid];
    }
  }
  for (let cursor = new Date(from + 'T00:00:00'); iso(cursor) <= to; cursor.setDate(cursor.getDate() + 1)) {
    const day = plan.schedule?.[iso(cursor)];
    if (day) delete day[eid];
  }
  plan.absences = nextAbsences;
}
function makeShift(code,start,end,mode){let pause=getBusinessRequiredBreakMinutes(start,end);return{type:'shift',status:'work',code,shiftKey:code,mode,shiftType:mode,start,end,pause,breakMinutes:pause,minutes:getWorkedMinutesFromRange(start,end,pause),withCheckout:end==='19:10'}}
let planning2LastWorkShift=null;
function planning2CloneWorkShift(entry){return createPlanning2ManualShiftTemplate(entry,recalculatePlanning2ShiftTimes)}
function getPlanning2LastWorkShift(){return typeof getLastMonthWorkShift==='function'?getLastMonthWorkShift():planning2CloneWorkShift(planning2LastWorkShift)}
function rememberPlanning2WorkShift(entry){if(!entry||entry.type!=='shift')return;if(typeof rememberLastMonthWorkShift==='function')rememberLastMonthWorkShift(entry);planning2LastWorkShift=planning2CloneWorkShift(entry)}
function shiftDayIso(dayIso,amount){let x=new Date(dayIso+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+amount);return x.toISOString().slice(0,10)}
function previousRelevantWorkday(dayIso,plan){let candidate=shiftDayIso(dayIso,-1);while(new Date(candidate+'T00:00:00Z').getUTCDay()===0||(typeof isHolidayDate==='function'&&isHolidayDate(plan?.stateKey||'schleswig-holstein',candidate))||(plan?.closedDates||[]).includes(candidate))candidate=shiftDayIso(candidate,-1);return candidate}
function nextRelevantWorkday(dayIso,plan){let candidate=shiftDayIso(dayIso,1);while(new Date(candidate+'T00:00:00Z').getUTCDay()===0||(typeof isHolidayDate==='function'&&isHolidayDate(plan?.stateKey||'schleswig-holstein',candidate))||(plan?.closedDates||[]).includes(candidate))candidate=shiftDayIso(candidate,1);return candidate}
function carryoverRolePriority(employee){let tokens=[employee?.roleKey,employee?.functionKey,employee?.role,employee?.funktion].flatMap(value=>String(value||'').trim().toUpperCase().split(/[^A-Z0-9]+/)).filter(Boolean);return tokens.includes('TL')?2:tokens.includes('SV')||tokens.includes('STV')?1:0}
function planning2ResolvedWorkShift(plan,employee,dayIso){let resolved=getResolvedDayEntry({employee,isoDate:dayIso,schedule:plan.schedule,absences:plan.absences,stateKey:'schleswig-holstein'}),value=resolved?.sourceEntry;return resolved?.type==='shift'&&value?.type==='shift'?value:null}
function rankCarryoverCandidates(emps,plan,closingIso,morningIso,allowedEnds=['19:10']){if(typeof rankPlanning2CarryoverCandidates==='function')return rankPlanning2CarryoverCandidates(emps,(employee,dayIso)=>planning2ResolvedWorkShift(plan,employee,dayIso),closingIso,morningIso,allowedEnds);let eligible=emps.filter(employee=>{let close=planning2ResolvedWorkShift(plan,employee,closingIso),morning=planning2ResolvedWorkShift(plan,employee,morningIso),regularMorning=morning?.start==='09:00'||morning?.start==='08:55';return close&&allowedEnds.includes(close.end)&&regularMorning}),explicitEarly=eligible.filter(employee=>{let morning=planning2ResolvedWorkShift(plan,employee,morningIso);return morning?.start==='08:55'&&morning?.planning2AutoOpener!==true&&(['FO','FLEX'].includes(morning?.code)||morning?.shiftKey==='FO'||morning?.mode==='early'||morning?.shiftType==='early')}),ranked=explicitEarly.length?explicitEarly:eligible,tl=ranked.find(employee=>carryoverRolePriority(employee)===2),sv=ranked.find(employee=>carryoverRolePriority(employee)===1);return tl?[tl]:sv?[sv]:ranked.slice(0,1)}
function updatePlanning2ShiftStart(value,start){let updated={...value,start},pause=getBusinessRequiredBreakMinutes(start,updated.end);updated.pause=pause;updated.breakMinutes=pause;updated.minutes=getWorkedMinutesFromRange(start,updated.end,pause);if(start==='08:55')updated.planning2AutoOpener=true;else delete updated.planning2AutoOpener;return updated}
function applyPlanning2EarlyStartCarryover(plan,emps,morningIso){let closingIso=previousRelevantWorkday(morningIso,plan),selected=rankCarryoverCandidates(emps,plan,closingIso,morningIso)[0];emps.forEach(employee=>{let value=planning2ResolvedWorkShift(plan,employee,morningIso);if(value?.start==='08:55'&&employee.id!==selected?.id)plan.schedule[morningIso][employee.id]=updatePlanning2ShiftStart(value,'09:00')});if(!selected)return null;let selectedValue=planning2ResolvedWorkShift(plan,selected,morningIso);if(selectedValue.start!=='08:55')plan.schedule[morningIso][selected.id]=updatePlanning2ShiftStart(selectedValue,'08:55');return selected.id}
function closingWorkload(plan,employee,dayIso){let mondayDate=new Date(dayIso+'T00:00:00Z'),weekday=mondayDate.getUTCDay()||7,mondayIso=shiftDayIso(dayIso,1-weekday),worked=0;for(let offset=0;offset<6;offset++){let value=planning2ResolvedWorkShift(plan,employee,shiftDayIso(mondayIso,offset));if(value)worked+=Number.isFinite(value.minutes)?value.minutes:getWorkedMinutesFromRange(value.start,value.end,value.pause||0)}return worked-mins(employee.target||'0:00')}
function canPlanning2ExtendClosing(entry){
  return entry?.end==='19:00'&&!(entry.specialWork&&specialWorkOverlapsShift(entry.specialWork,entry.start,'19:10'));
}
function extendClosingShift(value){let updated={...value,end:'19:10',withCheckout:true,planning2AutoCloser:true},pause=getBusinessRequiredBreakMinutes(updated.start,updated.end);updated.pause=pause;updated.breakMinutes=pause;updated.minutes=getWorkedMinutesFromRange(updated.start,updated.end,pause);return updated}
function restoreClosingShift(value){let updated={...value,end:'19:00',withCheckout:false};delete updated.planning2AutoCloser;let pause=getBusinessRequiredBreakMinutes(updated.start,updated.end);updated.pause=pause;updated.breakMinutes=pause;updated.minutes=getWorkedMinutesFromRange(updated.start,updated.end,pause);return updated}
function alignPreviousClosingTeam(plan,emps,morningIso){let closingIso=previousRelevantWorkday(morningIso,plan),day=plan.schedule?.[closingIso];if(!day)return{changedIds:[],warning:''};let selected=rankCarryoverCandidates(emps,plan,closingIso,morningIso,['19:10','19:00'])[0];if(!selected){applyPlanning2EarlyStartCarryover(plan,emps,morningIso);return{changedIds:[],warning:''}}let changed=[];let selectedShift=planning2ResolvedWorkShift(plan,selected,closingIso);if(canPlanning2ExtendClosing(selectedShift)){day[selected.id]=extendClosingShift(selectedShift);changed.push(selected.id)}let closers=emps.filter(employee=>planning2ResolvedWorkShift(plan,employee,closingIso)?.end==='19:10');if(closers.length>2){let removable=closers.filter(employee=>employee.id!==selected.id).sort((a,b)=>{let aAuto=planning2ResolvedWorkShift(plan,a,closingIso)?.planning2AutoCloser===true?0:1,bAuto=planning2ResolvedWorkShift(plan,b,closingIso)?.planning2AutoCloser===true?0:1;return aAuto-bAuto||closingWorkload(plan,b,closingIso)-closingWorkload(plan,a,closingIso)||String(a.id).localeCompare(String(b.id))});let remove=removable[0];if(remove){day[remove.id]=restoreClosingShift(day[remove.id]);changed.push(remove.id)}}plan.schedule[closingIso]=day;applyPlanning2EarlyStartCarryover(plan,emps,morningIso);return{changedIds:changed,warning:''}}
function applyPlanning2ClosingAutofix(plan,emps,dayIso){let scheduledDay=plan.schedule?.[dayIso],day=scheduledDay||{},closers=emps.filter(employee=>planning2ResolvedWorkShift(plan,employee,dayIso)?.end==='19:10'),candidates=emps.filter(employee=>canPlanning2ExtendClosing(planning2ResolvedWorkShift(plan,employee,dayIso))),morningIso=nextRelevantWorkday(dayIso,plan),recheckMorning=()=>{if(scheduledDay)applyPlanning2EarlyStartCarryover(plan,emps,morningIso)};let needed=Math.max(0,2-closers.length);if(!needed){recheckMorning();return{changedIds:[],warning:''}}if(candidates.length<needed){recheckMorning();return{changedIds:[],warning:'19:10: zweite Person fehlt'}}let carryover=rankCarryoverCandidates(emps,plan,dayIso,morningIso,['19:10','19:00'])[0],ordered=[];if(carryover&&candidates.some(employee=>employee.id===carryover.id))ordered.push(carryover);candidates.filter(employee=>!ordered.some(item=>item.id===employee.id)).sort((a,b)=>closingWorkload(plan,a,dayIso)-closingWorkload(plan,b,dayIso)||String(a.id).localeCompare(String(b.id))).forEach(employee=>ordered.push(employee));let selected=ordered.slice(0,needed);selected.forEach(employee=>{day[employee.id]=extendClosingShift(day[employee.id])});if(selected.length){plan.schedule[dayIso]=day;applyPlanning2EarlyStartCarryover(plan,emps,morningIso)}return{changedIds:selected.map(employee=>employee.id),warning:''}}
function applyPlanning2SavedDayAutofixes(plan,emps,dayIso){let result=applyPlanning2ClosingAutofix(plan,emps,dayIso),previous=alignPreviousClosingTeam(plan,emps,dayIso),previousClosing=applyPlanning2ClosingAutofix(plan,emps,previousRelevantWorkday(dayIso,plan));return{changedIds:[...new Set([...result.changedIds,...previous.changedIds,...previousClosing.changedIds])],warning:result.warning||previous.warning||previousClosing.warning}}
function getPlanning2ChangedPlanCells(before,after,directCell){let cells=new Map(),dates=new Set([...Object.keys(before?.schedule||{}),...Object.keys(after?.schedule||{})]),absenceEmployeeIds=new Set();[...(before?.absences||[]),...(after?.absences||[])].forEach(entry=>{if(!entry?.employeeId||!entry.from||!entry.to)return;absenceEmployeeIds.add(entry.employeeId);for(let dayIso=entry.from;dayIso<=entry.to;dayIso=shiftDayIso(dayIso,1))dates.add(dayIso)});dates.forEach(dayIso=>{let employeeIds=new Set([...Object.keys(before?.schedule?.[dayIso]||{}),...Object.keys(after?.schedule?.[dayIso]||{}),...absenceEmployeeIds]);employeeIds.forEach(employeeId=>{let scheduleChanged=JSON.stringify(before?.schedule?.[dayIso]?.[employeeId]||null)!==JSON.stringify(after?.schedule?.[dayIso]?.[employeeId]||null),absenceChanged=(absence(before,employeeId,dayIso)?.type||null)!==(absence(after,employeeId,dayIso)?.type||null);if(scheduleChanged||absenceChanged)cells.set(dayIso+'::'+employeeId,{dayIso,employeeId})})});if(directCell)cells.set(directCell.dayIso+'::'+directCell.employeeId,directCell);return[...cells.values()]}
function persist(plan,message){
  if (editing) {
    const current = plan.schedule?.[editing.dayIso]?.[editing.eid];
    if (current?.specialWork && specialWorkOverlapsShift(current.specialWork,current.start,current.end)) {
      toast('Schicht und Sonderzeit überschneiden sich. Bitte zuerst die Sonderzeit anpassen.');
      return false;
    }
  }
  let beforeSave=editing?.beforePlan||clone(getTestPlan()),changedAt=new Date().toISOString(),master=planning2Data.readMaster(),emps=(master.employees||[]).filter(employee=>planning2EmployeeActiveInMonth(employee,String(editing?.dayIso||'').slice(0,7))),result=editing?.dayIso?applyPlanning2SavedDayAutofixes(plan,emps,editing.dayIso):{changedIds:[],warning:''};
  getPlanning2ChangedPlanCells(beforeSave,plan,editing?.dayIso&&editing?.eid?{dayIso:editing.dayIso,employeeId:editing.eid}:null).forEach(cell=>markMonthlyPlanEntryChanged(cell.dayIso,cell.employeeId,plan,changedAt));
  let suffix=result.warning?' · '+result.warning:result.changedIds.length?' · '+result.changedIds.length+' Schließer automatisch bis 19:10':'';
  if(isPlanning2ProposalEditor())return stagePlanning2Proposal(plan);
  if(editing?.onCommit){let callback=editing.onCommit;closeEditor();return callback(plan)!==false}
  if(!saveProductivePlan(plan,beforeSave))return false;
  let saved=plan.schedule?.[editing?.dayIso]?.[editing?.eid];if(saved?.type==='shift')rememberPlanning2WorkShift(saved);
  render();closeEditor();toast((message||'Gespeichert')+suffix,'Rückgängig',undoPlanning2Change);return true
}
function planning2SharedContext(){
  let shared=window.WochenplanSharedController,status=shared?.status;
  return shared?.active?{userId:status.user?.id,branchId:status.selected,proposalOnly:status.branch?.can_edit!==true}:null
}
function isPlanning2ProposalEditor(){
  return Boolean(editing?.sharedContext&&(editing.sharedContext.proposalOnly||window.WochenplanSharedController?.status.branch?.can_edit!==true))
}
function fillSpecialWorkEditor(entry, dayIso, currentAbsence){
  const details = document.getElementById('specialWorkEditor');
  if (!details) return;
  const block = entry?.specialWork;
  details.hidden = Boolean(currentAbsence) || !isPlanning2RelevantWorkday(dayIso) ||
    Boolean(entry && !['shift','off'].includes(entry.type));
  details.open = Boolean(block);
  document.getElementById('specialWorkStart').value=block?.start||'';
  document.getElementById('specialWorkEnd').value=block?.end||'';
  document.getElementById('specialWorkPause').value=String(block?.pause||0);
  document.getElementById('specialWorkNote').value=block?.note||'';
  document.getElementById('removeSpecialWork').hidden=!block;
  document.getElementById('saveSpecialWork').textContent=isPlanning2ProposalEditor()
    ? 'Sonderzeit als Vorschlag vorbereiten' : 'Sonderzeit speichern';
}

function saveSpecialWork(remove=false){
  if (!editing || document.getElementById('specialWorkEditor').hidden) return;
  const {eid,dayIso,beforePlan,onCommit} = editing;
  const plan=clone(beforePlan);
  const day=plan.schedule[dayIso]||(plan.schedule[dayIso]={});
  const existing=day[eid];
  if (remove) {
    if (!existing?.specialWork) return;
    if (existing.start && existing.end) delete existing.specialWork;
    else delete day[eid];
    if (!Object.keys(day).length) delete plan.schedule[dayIso];
  } else {
    const value=id=>document.getElementById(id).value;
    const block=buildSpecialWorkBlock(value('specialWorkStart'),value('specialWorkEnd'),
      value('specialWorkPause'),value('specialWorkNote'));
    if (!block) {
      toast('Beginn und Ende am selben Tag eingeben. Die Sonderzeit muss vor 09:00 beginnen oder nach 19:10 enden.');
      return;
    }
    if (specialWorkOverlapsShift(block,existing?.start,existing?.end)) {
      toast('Schicht und Sonderzeit dürfen sich nicht überschneiden.');
      return;
    }
    const regular=existing?.type==='shift'&&existing.start?existing:{type:'shift',status:'work'};
    day[eid]=normalizePlanEntry({...regular,specialWork:block});
  }
  markMonthlyPlanEntryChanged(dayIso,eid,plan);
  if (isPlanning2ProposalEditor()) {
    stagePlanning2Proposal(plan);
    const block=day[eid]?.specialWork;
    document.getElementById('editorProposalPreview').textContent=block
      ? `Sonderzeit ${block.start}–${block.end} · ${hm(block.minutes)} h` : 'Sonderzeit entfernen';
    return;
  }
  if (onCommit ? onCommit(plan)===false : !saveProductivePlan(plan,beforePlan)) return;
  closeEditor();
  render();
  toast(remove?'Sonderzeit entfernt':'Sonderzeit gespeichert','Rückgängig',undoPlanning2Change);
}

function configurePlanning2ProposalEditor(){
  let proposal=isPlanning2ProposalEditor();
  document.getElementById('editorProposal').hidden=!proposal;
  document.getElementById('sendEditorProposal').hidden=!proposal;
  document.getElementById('editorProposalReason').value='';
  document.getElementById('editorProposalPreview').textContent='Neue Schicht wählen und als Vorschlag senden.';
  document.getElementById('editorSaveHint').textContent=proposal?'Deine Auswahl wird als Vorschlag vorbereitet. Der gemeinsame Plan ändert sich erst nach Annahme.':'Früh, Spät und Frei werden sofort übernommen. Andere Schichten mit „Speichern“ bestätigen.';
  if(proposal){
    document.getElementById('saveCustom').hidden=true;
    // Transfers and multi-cell entry have separate confirmation flows.
    for(let id of ['moveEntry','swapEntry','copyEntry','multiEntry'])document.getElementById(id).hidden=true;
    document.getElementById('deleteEntry').textContent='Löschung vorschlagen';
  }else{
    document.getElementById('multiEntry').hidden=false;
    document.getElementById('deleteEntry').textContent='Löschen';
  }
}
function stagePlanning2Proposal(plan){
  editing.sharedContext.proposalOnly=true;
  if(document.getElementById('editorProposal').hidden)configurePlanning2ProposalEditor();
  // Shared imports use the host's canonical entry format. Normalize only
  // this edit's changed cells so accepting it cannot create a false draft.
  for(let {dayIso,employeeId} of getPlanning2ChangedPlanCells(editing.beforePlan,plan)){
    let value=plan.schedule?.[dayIso]?.[employeeId];
    if(value)plan.schedule[dayIso][employeeId]=normalizePlanEntry(value);
    if(plan.schedule?.[dayIso]&&!Object.keys(plan.schedule[dayIso]).length)delete plan.schedule[dayIso];
  }
  editing.proposalPlan=clone(plan);
  let selected=plan.schedule?.[editing.dayIso]?.[editing.eid];
  if(selected?.type==='shift'){
    document.getElementById('editType').value=selected.code==='G'?'G':'FLEX';
    let start=document.getElementById('editStart');
    if(![...start.options].some(option=>option.value===selected.start)){
      let option=document.createElement('option');option.value=selected.start;option.textContent=selected.start;start.appendChild(option);
    }
    start.value=selected.start;setEditorWorkMinutes(selected.minutes);
    document.getElementById('editSixBreak').value=selected.minutes===360&&Number(selected.pause??selected.breakMinutes??0)>=REQUIRED_BREAK_BASE_MINUTES?'break':'none';
    document.getElementById('editCheckout').value=selected.end==='19:10'?'19:10':'19:00';
    syncEditorFields(document.getElementById('editType').value);updatePlanning2EditorInfo();
    // Display the staged result, including automatic 08:55/19:10 adjustments.
    document.getElementById('editComputedEnd').textContent=selected.end;
  }
  let master=planning2Data.readMaster(),employees=master.employees||[],before=editing.beforePlan;
  let lines=getPlanning2ChangedPlanCells(before,plan).map(({dayIso,employeeId})=>{
    let person=employees.find(e=>String(e.id)===String(employeeId)),oldValue=planning2TransferResolved(before,employeeId,dayIso),newValue=planning2TransferResolved(plan,employeeId,dayIso);
    return dayIso+' · '+(person?.name||employeeId)+': '+planning2TransferLabel(oldValue)+' → '+planning2TransferLabel(newValue)
  });
  document.getElementById('editorProposalPreview').textContent=lines.length?lines.join(' · '):'Keine Änderung ausgewählt.';
  document.getElementById('sendEditorProposal').hidden=false;
  document.getElementById('saveCustom').hidden=true;
  return true
}
async function sendPlanning2EditorProposal(){
  if(!editing||editing.proposalBusy||!isPlanning2ProposalEditor())return;
  if(!editing.proposalPlan)saveCustom();
  if(!editing?.proposalPlan)return;
  let current=editing,shared=window.WochenplanSharedController;
  let reason=document.getElementById('editorProposalReason').value.trim()||'Schichtvorschlag · '+current.dayIso+' · '+(current.name||'Mitarbeiter');
  current.proposalBusy=true;
  let controls=[...document.querySelectorAll('#editorOverlay button, #editorOverlay input, #editorOverlay select')],disabled=controls.map(el=>el.disabled);
  controls.forEach(el=>el.disabled=true);
  try{
    await shared.proposePlan(current.beforePlan,current.proposalPlan,reason,current.sharedContext);
    current.proposalBusy=false;
    closeEditor();render();toast('Vorschlag gesendet · wartet auf Entscheidung');
    // Once the editor closes, a clean device can follow newer shared stands.
    void shared.refresh();
  }catch(error){toast(error.message||'Vorschlag konnte nicht gesendet werden. Bitte erneut versuchen.')}
  finally{current.proposalBusy=false;controls.forEach((el,index)=>el.disabled=disabled[index])}
}
function editorWorkMinutes(){return Number(document.getElementById('editWorkHours').value)*60+Number(document.getElementById('editWorkMinutes').value)}
function setEditorWorkMinutes(value){let work=normalizeMinutesToQuarterHour(value),hours=document.getElementById('editWorkHours'),minutes=document.getElementById('editWorkMinutes');if(![...hours.options].some(option=>Number(option.value)===Math.floor(work/60))){let option=document.createElement('option');option.value=String(Math.floor(work/60));option.textContent=option.value+' h';hours.appendChild(option)}hours.value=String(Math.floor(work/60));minutes.value=String(work%60)}
function buildEditorDurationEntry(){return buildWorkDurationShiftEntry(document.getElementById('editStart').value,editorWorkMinutes(),{withBreakAtSix:document.getElementById('editSixBreak').value==='break'})}
function updateEditorComputedEnd(){let type=document.getElementById('editType').value,work=editorWorkMinutes(),duration=type==='FLEX'||type==='AH',entry=duration?buildEditorDurationEntry():null;document.getElementById('editSixBreakField').hidden=!duration||work!==360;document.getElementById('editComputedEnd').textContent=entry?entry.end:'—';return entry}
function buildPlanning2EditorEntry(){let type=document.getElementById('editType').value;if(type==='G')return buildFullShiftEntry(document.getElementById('editCheckout').value==='19:10');if(type==='FLEX')return buildEditorDurationEntry();if(type==='AH'){let value=buildEditorDurationEntry();return value?{type:'external-help',status:'external',label:'AH',branch:document.getElementById('editBranch').value.trim(),externalHelp:true,start:value.start,end:value.end,pause:diffMinutesBetweenHHMM(value.start,value.end)-value.minutes,breakMinutes:diffMinutesBetweenHHMM(value.start,value.end)-value.minutes,minutes:value.minutes}:null}return null}
function signedPlanning2Balance(value){return(value>=0?'+':'−')+hm(Math.abs(Math.round(value)))}
function updatePlanning2EditorInfo(){if(!editing)return;let master=planning2Data.readMaster(),employee=(master.employees||[]).find(item=>String(item.id)===String(editing.eid)),current=editing.plan||getTestPlan(),next=clone(current),type=document.getElementById('editType').value;if(type==='U'||type==='K'){let from=document.getElementById('editAbsenceFrom').value,to=document.getElementById('editAbsenceTo').value;if(from&&to&&to>=from){try{setAbsenceRange(next,editing.eid,from,to,type==='U'?'vacation':'sick',editing.previousAbsence)}catch{return}}}else{let proposed=buildPlanning2EditorEntry();if(proposed)putEntry(next,editing.eid,editing.dayIso,proposed)}if(employee){let value=getPlanning2ManualBalancePreview({currentPlan:current,nextPlan:next,employee,isoDate:editing.dayIso,resolve:resolvePlanning2Iso});document.getElementById('editBalance').innerHTML='<span>Woche '+signedPlanning2Balance(value.weekBefore)+' → '+signedPlanning2Balance(value.weekAfter)+'</span><span>Monat '+signedPlanning2Balance(value.monthBefore)+' → '+signedPlanning2Balance(value.monthAfter)+'</span>';let day=new Date(editing.dayIso+'T00:00:00Z'),weekday=day.getUTCDay()||7,mondayDate=new Date(day);mondayDate.setUTCDate(day.getUTCDate()-weekday+1);let week=Array.from({length:6},(_,index)=>{let x=new Date(mondayDate);x.setUTCDate(mondayDate.getUTCDate()+index);return x}),employees=(master.employees||[]).filter(item=>planning2EmployeeActiveInMonth(item,editing.dayIso.slice(0,7))),facts=getPlanning2WeekWarningFacts(current,employees,week,baselineState(current,master.employees)),warning=getPlanning2EditorWarning(facts.warnings,editing.dayIso,editing.eid),warningEl=document.getElementById('editWarning');warningEl.hidden=!warning;warningEl.textContent=warning?'⚠ '+warning:''}}
function planning2ShiftLabel(value){return[value?.code||value?.shiftKey,value?.start&&value?.end?value.start+'–'+value.end:''].filter(Boolean).join(' · ')}
function startPlanning2Multi(entry,source='Mehrfach'){if(!isPlanning2ManualWorkShift(entry)){toast('Nur Arbeitsschichten mehrfach planbar');return false}planning2MultiShift=planning2CloneWorkShift(entry);planning2MultiSource=source;closeEditor();let bar=document.getElementById('planning2MultiBar');bar.hidden=false;document.getElementById('planning2MultiLabel').textContent=source+': '+planning2ShiftLabel(entry);document.getElementById('planning2MultiFeedback').textContent='Freie Zellen antippen';return true}
function stopPlanning2Multi(){planning2MultiShift=null;document.getElementById('planning2MultiBar').hidden=true;document.getElementById('planning2MultiFeedback').textContent=''}
function applyPlanning2MultiCell(eid,dayIso,name,cellElement){let plan=getTestPlan(),master=planning2Data.readMaster(),employee=(master.employees||[]).find(item=>String(item.id)===String(eid)),manualResult=employee&&applyPlanning2ManualShift(plan,eid,dayIso,planning2MultiShift,{requireEmpty:true,employee});if(!manualResult?.ok){document.getElementById('planning2MultiFeedback').textContent='Belegt – nicht überschrieben';toast('Zelle nicht frei');return false}let scroll=cellElement?.closest('.scroll'),left=scroll?.scrollLeft||0,top=scroll?.scrollTop||0;editing={eid,dayIso,name,existing:null,beforePlan:clone(getTestPlan())};if(!persist(plan,'Schicht eingetragen'))return false;requestAnimationFrame(()=>{let current=document.querySelector('.scroll');if(current){current.scrollLeft=left;current.scrollTop=top}document.getElementById('planning2MultiFeedback').textContent='Schicht eingetragen';document.querySelector('.cell[data-eid="'+eid+'"][data-day="'+dayIso+'"]')?.classList.add('multiSet')});return true}
function closePlanning2QuickMenus(){document.querySelectorAll('#editorOverlay .quickMenu').forEach(menu=>{menu.open=false})}
function applyQuick(kind){if(!editing)return;closePlanning2QuickMenus();let plan=editing.plan||getTestPlan(),{eid,dayIso}=editing;if(/^F[3-6]$/.test(kind)){let entry=buildEarlyShiftEntry(kind);if(entry)applyPlanning2ManualShift(plan,eid,dayIso,entry)}else if(/^L[3-6]$/.test(kind)){let entry=buildLateShiftEntryForWorkedMinutes(Number(kind.slice(1))*60,false);if(entry)applyPlanning2ManualShift(plan,eid,dayIso,entry)}else if(kind==='LAST'){let entry=getPlanning2LastWorkShift();if(!entry)return;applyPlanning2ManualShift(plan,eid,dayIso,entry)}else if(kind==='FR')putEntry(plan,eid,dayIso,{type:'off',status:'off',label:'FR',minutes:0});else{editing.proposalPlan=null;document.getElementById('editorProposalPreview').textContent='Neue Schicht wählen und als Vorschlag senden.';let nextKind=document.getElementById('editType').value===kind?'':kind;document.getElementById('editType').value=nextKind;syncEditorFields(nextKind);updatePlanning2EditorInfo();return}persist(plan,kind==='FR'?'Frei eingetragen':kind+' eingetragen')}
function syncEditorFields(kind){document.getElementById('saveCustom').hidden=!kind||isPlanning2ProposalEditor();document.querySelectorAll('#editorOverlay [data-quick]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.quick===kind)));let duration=kind==='FLEX'||kind==='AH',absenceKind=kind==='U'||kind==='K';document.getElementById('editCheckoutField').hidden=kind!=='G';document.getElementById('editStartField').hidden=!duration;document.getElementById('editWorkField').hidden=!duration;document.getElementById('editComputedEndField').hidden=!duration;document.getElementById('editBranchField').hidden=kind!=='AH';document.getElementById('editAbsenceFromField').hidden=!absenceKind;document.getElementById('editAbsenceToField').hidden=!absenceKind;updateEditorComputedEnd()}
function baselineEntryLabel(entry){if(!entry)return 'Kein Eintrag';if(entry.kind==='shift')return entry.start+'–'+entry.end;if(entry.kind==='external-help')return'Aushilfe'+(entry.start&&entry.end?' '+entry.start+'–'+entry.end:'')+(entry.branch?' · '+entry.branch:'');return({off:'Frei',sick:'Krank',vacation:'Urlaub',holiday:entry.label||'Feiertag'})[entry.kind]||entry.kind}
function signedBaselineMinutes(value){return(value>0?'+':'−')+hm(Math.abs(value))+' h'}
function baselineState(plan,employees){Object.defineProperty(plan,'employees',{value:employees||[],configurable:true,writable:true,enumerable:false});return plan}
let editorReturnFocus=null;
function formatPlanning2EditorDay(dayIso){const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dayIso||''));if(!match)return String(dayIso||'');const weekday=['So','Mo','Di','Mi','Do','Fr','Sa'][new Date(Date.UTC(+match[1],+match[2]-1,+match[3])).getUTCDay()];return `${weekday} ${match[3]}.${match[2]}.`;}
function openEditor(eid,dayIso,name,existing,options={}){editorReturnFocus=document.activeElement;clearPlanning2Feedback();closePlanning2QuickMenus();document.getElementById('editorMoreOptions').open=false;let currentPlan=options.plan||getTestPlan(),currentAbsence=absence(currentPlan,eid,dayIso);editing={eid,dayIso,name,existing,plan:options.plan?clone(options.plan):undefined,onCommit:options.onCommit,beforePlan:clone(currentPlan),previousAbsence:currentAbsence?clone(currentAbsence):null,sharedContext:planning2SharedContext()};let currentMaster=planning2Data.readMaster(),baselineResult=comparePlanEntryToMonthlyBaseline(dayIso,eid,baselineState(currentPlan,currentMaster.employees)),baselineDetail=document.getElementById('baselineDetail');if(baselineResult.hasBaseline){let change=baselineResult.change;baselineDetail.hidden=false;baselineDetail.innerHTML='<b>Aktuell</b> '+baselineEntryLabel(change.current)+'<br><b>Basisplan</b> '+baselineEntryLabel(change.baseline)+'<br><b>Änderung</b> '+formatMonthlyPlanChangeDescription(change)}else baselineDetail.hidden=true;document.getElementById('editorTitle').textContent=name||'Mitarbeiter';document.getElementById('editorSub').textContent=formatPlanning2EditorDay(dayIso)+(existing||currentAbsence?' · vorhandener Eintrag':'');let type=currentAbsence?(currentAbsence.type==='sick'?'K':'U'):existing?.type==='external-help'?'AH':existing?.code==='G'?'G':existing?.type==='shift'&&existing.start?'FLEX':'';document.getElementById('editType').value=type;document.getElementById('editCheckout').value=existing?.end==='19:10'?'19:10':'19:00';document.getElementById('editAbsenceFrom').value=currentAbsence?.from||dayIso;document.getElementById('editAbsenceTo').value=currentAbsence?.to||dayIso;let startSelect=document.getElementById('editStart'),existingStart=existing?.start||'09:00';if(existingStart==='08:55'&&![...startSelect.options].some(option=>option.value==='08:55')){let option=document.createElement('option');option.value='08:55';option.textContent='08:55 (automatisch)';startSelect.appendChild(option)}startSelect.value=existingStart;let worked=Number(existing?.minutes);if(!Number.isFinite(worked)&&existing?.start&&existing?.end)worked=getWorkedMinutesFromRange(existing.start,existing.end,Number(existing.pause ?? existing.breakMinutes ?? 0));setEditorWorkMinutes(Number.isFinite(worked)&&worked?worked:360);document.getElementById('editSixBreak').value=worked===360&&Number(existing?.pause ?? existing?.breakMinutes ?? 0)>getBusinessRequiredBreakMinutes(existing?.start||'09:00',addMinutesToHHMM(existing?.start||'09:00',360))?'break':'none';document.getElementById('editBranch').value=existing?.branch||'';document.getElementById('editLastShift').hidden=!getPlanning2LastWorkShift();document.getElementById('copyEntry').hidden=!isPlanning2ManualWorkShift(existing);document.getElementById('moveEntry').hidden=!isPlanning2ManualWorkShift(existing);document.getElementById('swapEntry').hidden=!isPlanning2ManualWorkShift(existing);let favorites=getPlanning2PersonalShiftFavorites(currentPlan.schedule,eid,3),favoritesEl=document.getElementById('editFavorites');favoritesEl.hidden=!favorites.length;favoritesEl.innerHTML=favorites.map((item,index)=>'<button type="button" data-favorite="'+index+'">★ '+escapePlanning2Html(planning2ShiftLabel(item.entry))+'</button>').join('');favoritesEl.onclick=event=>{let button=event.target.closest('[data-favorite]');if(button){let value=favorites[Number(button.dataset.favorite)]?.entry;if(value){applyPlanning2ManualShift(editing.plan||currentPlan,eid,dayIso,value);persist(editing.plan||currentPlan,'Favorit eingetragen')}}};syncEditorFields(type);updatePlanning2EditorInfo();configurePlanning2ProposalEditor();fillSpecialWorkEditor(existing,dayIso,currentAbsence);document.getElementById('editorOverlay').classList.remove('hidden');document.getElementById('editorOverlay').setAttribute('aria-hidden','false');document.getElementById('closeEditor').focus?.({preventScroll:true})}
function closeEditor(){if(editing?.proposalBusy)return;clearPlanning2Feedback();editing=null;document.getElementById('editorOverlay').classList.add('hidden');document.getElementById('editorOverlay').setAttribute('aria-hidden','true');if(editorReturnFocus?.isConnected)editorReturnFocus.focus?.({preventScroll:true})}
function saveCustom(){if(!editing||!document.getElementById('editType').value)return;let plan=editing.plan||getTestPlan(),type=document.getElementById('editType').value;if(type==='U'||type==='K'){let from=document.getElementById('editAbsenceFrom').value,to=document.getElementById('editAbsenceTo').value;if(!from||!to||to<from){alert('Bitte gültigen Von–Bis-Zeitraum wählen.');return}let coverRequest=type==='K'&&!editing.onCommit&&!editing.plan&&!isPlanning2ProposalEditor()?{employeeId:editing.eid,name:editing.name,lost:collectPlanning2LostShifts(plan,editing.eid,from,to)}:null;try{setAbsenceRange(plan,editing.eid,from,to,type==='U'?'vacation':'sick',editing.previousAbsence)}catch(error){toast(error.message);return}if(persist(plan,type==='U'?'Urlaub eingetragen':'Krank eingetragen')&&coverRequest?.lost.length)openPlanning2Cover(coverRequest);return}if(type==='L'){let start=document.getElementById('editStart').value,end=document.getElementById('editCheckout').value,entry=makeShift('L',start,end,'late');if(entry)applyPlanning2ManualShift(plan,editing.eid,editing.dayIso,entry);persist(plan,'Schicht gespeichert');return}if(type==='G'){let entry=buildFullShiftEntry(document.getElementById('editCheckout').value==='19:10');if(entry)applyPlanning2ManualShift(plan,editing.eid,editing.dayIso,entry);persist(plan,'Schicht gespeichert');return}let entry=buildEditorDurationEntry();if(!entry){alert('Start und Arbeitszeit entsprechen nicht den Schichtregeln.');return}if(type==='AH'){let branch=document.getElementById('editBranch').value.trim(),span=diffMinutesBetweenHHMM(entry.start,entry.end);clearDay(plan,editing.eid,editing.dayIso);plan.schedule[editing.dayIso]=plan.schedule[editing.dayIso]||{};plan.schedule[editing.dayIso][editing.eid]={type:'external-help',status:'external',label:'AH',branch,externalHelp:true,start:entry.start,end:entry.end,pause:span-entry.minutes,breakMinutes:span-entry.minutes,minutes:entry.minutes};persist(plan,'AH eingetragen');return}applyPlanning2ManualShift(plan,editing.eid,editing.dayIso,entry);persist(plan,'Schicht gespeichert')}
function deleteCurrent(){if(!editing)return;let plan=(editing?.plan||getTestPlan());clearDay(plan,editing.eid,editing.dayIso);persist(plan,'Eintrag gelöscht')}

let planning2Transfer=null;
function planning2TransferResolved(plan,employeeId,dayIso){let employee=(planning2Data.readMaster().employees||[]).find(item=>String(item.id)===String(employeeId));if(!employee)return{type:'empty'};let resolved=resolvePlanDay(plan,employee,new Date(dayIso+'T00:00:00'));if(resolved?.status==='empty'&&!resolved.sourceEntry)return{type:'empty'};return resolved?.type==='shift'&&resolved.sourceEntry?resolved.sourceEntry:resolved}
function planning2TransferLabel(entry){return entry?.type==='shift'?(entry.start+'–'+entry.end):({vacation:'Urlaub',sick:'Krank',holiday:'Feiertag','external-help':'Aushilfe',off:'Frei',empty:'Frei'})[entry?.type]||'Belegt'}
function refreshPlanning2Transfer(){if(!planning2Transfer)return;let target=document.getElementById('transferTarget').value,result=preparePlanning2ShiftTransfer({...planning2Transfer,targetEmployeeId:target,resolve:planning2TransferResolved}),employee=(planning2Data.readMaster().employees||[]).find(item=>String(item.id)===String(target)),source=planning2TransferResolved(planning2Transfer.plan,planning2Transfer.sourceEmployeeId,planning2Transfer.isoDate),preview=document.getElementById('transferPreview'),button=document.getElementById('confirmTransfer');planning2Transfer.result=result;button.disabled=!result.ok;preview.textContent=result.ok?(planning2Transfer.mode==='swap'?planning2Transfer.sourceName+': '+planning2TransferLabel(source)+' → '+planning2TransferLabel(result.before.target)+' · '+(employee?.name||'Mitarbeiter')+': '+planning2TransferLabel(result.before.target)+' → '+planning2TransferLabel(source):planning2Transfer.sourceName+': '+planning2TransferLabel(source)+' → frei · '+(employee?.name||'Mitarbeiter')+': frei → '+planning2TransferLabel(source)):result.reason==='TARGET_PROTECTED'?'Geschützter Eintrag ('+planning2TransferLabel(planning2TransferResolved(planning2Transfer.plan,target,planning2Transfer.isoDate))+') wird nicht überschrieben.':result.reason==='TARGET_OCCUPIED'?'Ziel ist bereits belegt. Für zwei Arbeitsschichten bitte „Tauschen“ wählen.':'Diese Auswahl ist nicht möglich.'}
function openPlanning2Transfer(mode){if(!editing||!isPlanning2ManualWorkShift(editing.existing))return;let master=planning2Data.readMaster(),plan=editing.plan||getTestPlan(),select=document.getElementById('transferTarget');planning2Transfer={mode,plan,isoDate:editing.dayIso,sourceEmployeeId:editing.eid,sourceName:editing.name};select.innerHTML=(master.employees||[]).filter(employee=>String(employee.id)!==String(editing.eid)&&planning2EmployeeActiveInMonth(employee,editing.dayIso.slice(0,7))).map(employee=>'<option value="'+escapePlanning2Html(employee.id)+'">'+escapePlanning2Html(employee.name||'Mitarbeiter')+'</option>').join('');document.getElementById('transferTitle').textContent=mode==='swap'?'Schichten tauschen':'Schicht verschieben';document.getElementById('transferSub').textContent=editing.dayIso+' · Vorschau vor Bestätigung';closeEditor();document.getElementById('transferOverlay').classList.remove('hidden');document.getElementById('transferOverlay').setAttribute('aria-hidden','false');refreshPlanning2Transfer()}
let planning2Cover=null;
function collectPlanning2LostShifts(plan,employeeId,from,to){
  let lost=[];
  for(let dayIso=from;dayIso<=to&&lost.length<14;dayIso=shiftDayIso(dayIso,1)){let entry=plan.schedule?.[dayIso]?.[employeeId];if(isPlanning2ManualWorkShift(entry)&&entry.start&&entry.end)lost.push({dayIso,entry:clone(entry)})}
  return lost;
}
function getPlanning2CoverPeople(plan,item,absentEmployeeId){
  let employees=(planning2Data.readMaster().employees||[]).filter(employee=>String(employee.id)!==String(absentEmployeeId)&&planning2EmployeeActiveInMonth(employee,item.dayIso.slice(0,7)));
  let weekday=new Date(item.dayIso+'T00:00:00Z').getUTCDay()||7,mondayIso=shiftDayIso(item.dayIso,1-weekday),weekIsos=Array.from({length:6},(_,index)=>shiftDayIso(mondayIso,index));
  return employees.map(employee=>{
    let today=resolvePlanning2Iso(plan,employee,item.dayIso);
    if(!today||today.status!=='empty'||today.sourceEntry||today.isHoliday||today.isSunday)return null;
    let week=weekIsos.map(dayIso=>resolvePlanning2Iso(plan,employee,dayIso)),actual=week.reduce((sum,entry)=>sum+(Number.isFinite(entry?.minutesForMonth)?entry.minutesForMonth:0),0),isGfb=isPlanning2Gfb(employee);
    let remainingMinutes=isGfb?getPlanning2GfbMonthStatus(plan,employee,new Date(item.dayIso+'T00:00:00')).gfbMonthDifferenceMinutes:mins(employee.target||'0:00')-actual;
    let availability=typeof validateShiftAgainstEmployeeAvailability==='function'?validateShiftAgainstEmployeeAvailability(employee,item.dayIso,item.entry.start,item.entry.end):null,violation=(availability?.violations||[]).find(entry=>['BEFORE_AVAILABILITY','AFTER_AVAILABILITY','MAX_SHIFT_DURATION'].includes(entry.code));
    let availabilityNote=!violation?'':violation.code==='BEFORE_AVAILABILITY'?'Laut Verfügbarkeit erst ab '+violation.limit:violation.code==='AFTER_AVAILABILITY'?'Laut Verfügbarkeit nur bis '+violation.limit:'Schicht ist länger als die hinterlegte Höchstdauer';
    return{id:employee.id,name:employee.name,role:employee.roleKey,isGfb,remainingMinutes,freeDaysLeft:week.filter(entry=>entry?.type!=='shift').length,availabilityNote};
  }).filter(Boolean);
}
function renderPlanning2Cover(){
  if(!planning2Cover)return;
  let item=planning2Cover.lost[planning2Cover.index],plan=getTestPlan(),minutes=Number(item.entry.minutes)||0;
  let candidates=Planning2AbsenceCover.buildPlanning2CoverCandidates({people:getPlanning2CoverPeople(plan,item,planning2Cover.employeeId),shiftMinutes:minutes});
  planning2Cover.candidates=candidates;
  document.getElementById('coverTitle').textContent='Ersatz für '+(planning2Cover.name||'Ausfall');
  document.getElementById('coverSub').textContent=formatPlanning2EditorDay(item.dayIso)+' · '+item.entry.start+'–'+item.entry.end+(minutes?' · '+hm(minutes)+' h':'')+(planning2Cover.lost.length>1?' · Tag '+(planning2Cover.index+1)+' von '+planning2Cover.lost.length:'');
  let list=document.getElementById('coverList');list.textContent='';
  if(!candidates.length){let empty=document.createElement('p');empty.className='coverEmpty';empty.textContent='An diesem Tag ist niemand frei. Im Tagesbild siehst du, wer schon da ist und verlängern könnte.';list.appendChild(empty)}
  candidates.forEach((candidate,index)=>{
    let row=document.createElement('div');row.className='coverRow coverRow--'+candidate.status;
    let info=document.createElement('div');info.className='coverInfo';
    let name=document.createElement('b');name.textContent=candidate.name+(candidate.role?' · '+candidate.role:'');info.appendChild(name);
    let text=document.createElement('span');text.textContent=[candidate.text,...candidate.notes].join(' · ');info.appendChild(text);
    row.appendChild(info);
    if(candidate.status!=='blocked'){let button=document.createElement('button');button.type='button';button.dataset.coverApply=String(index);button.textContent='Übernehmen';button.setAttribute('aria-label',candidate.name+' übernimmt die Schicht');row.appendChild(button)}
    list.appendChild(row);
  });
  document.getElementById('coverNext').hidden=planning2Cover.lost.length<2;
  document.getElementById('coverNext').textContent=planning2Cover.index+1<planning2Cover.lost.length?'Nächster Tag':'Fertig';
}
function openPlanning2Cover(request){
  if(!window.Planning2AbsenceCover||!request?.lost?.length)return false;
  planning2Cover={employeeId:request.employeeId,name:request.name,lost:request.lost,index:0,candidates:[]};
  renderPlanning2Cover();
  let overlay=document.getElementById('coverOverlay');overlay.classList.remove('hidden');overlay.setAttribute('aria-hidden','false');document.getElementById('closeCover').focus();
  return true;
}
function closePlanning2Cover(){
  let overlay=document.getElementById('coverOverlay');planning2Cover=null;if(overlay.classList.contains('hidden'))return;
  overlay.classList.add('hidden');overlay.setAttribute('aria-hidden','true');
}
function advancePlanning2Cover(){
  if(!planning2Cover)return;
  if(planning2Cover.index+1<planning2Cover.lost.length){planning2Cover.index+=1;renderPlanning2Cover()}else closePlanning2Cover();
}
function applyPlanning2Cover(index){
  let cover=planning2Cover,candidate=cover?.candidates?.[index];if(!candidate||candidate.status==='blocked')return false;
  let item=cover.lost[cover.index],before=clone(getTestPlan()),plan=clone(before),employee=(planning2Data.readMaster().employees||[]).find(entry=>String(entry.id)===String(candidate.id));
  let applied=employee&&applyPlanning2ManualShift(plan,employee.id,item.dayIso,item.entry,{requireEmpty:true,employee});
  if(!applied?.ok){toast('Der Tag ist inzwischen belegt. Bitte neu wählen.');renderPlanning2Cover();return false}
  // Beim letzten Tag schließt das Fenster vor dem Speichern, damit die Meldung mit „Rückgängig“ über dem Raster erscheint.
  let overlay=document.getElementById('coverOverlay'),isLast=cover.index+1>=cover.lost.length;
  if(isLast){overlay.classList.add('hidden');overlay.setAttribute('aria-hidden','true')}
  editing={eid:employee.id,dayIso:item.dayIso,name:employee.name,existing:null,beforePlan:before};
  if(!persist(plan,employee.name+' übernimmt die Schicht')){editing=null;if(isLast){overlay.classList.remove('hidden');overlay.setAttribute('aria-hidden','false')}return false}
  if(isLast)planning2Cover=null;else{planning2Cover=cover;advancePlanning2Cover()}
  return true;
}
let planning2WeekCopy=null;
function planning2WeekLabel(mondayIso){let saturday=shiftDayIso(mondayIso,5);return mondayIso.slice(8,10)+'.'+mondayIso.slice(5,7)+'.–'+saturday.slice(8,10)+'.'+saturday.slice(5,7)+'.'}
function runPlanning2WeekCopy(plan,sourceMondayIso,targetMondayIso){
  let employees=planning2Data.readMaster().employees||[];
  return Planning2WeekCopy.copyPlanning2WeekShifts({plan,employees,sourceMondayIso,targetMondayIso,shiftDay:shiftDayIso,resolve:resolvePlanning2Iso,isWorkShift:isPlanning2ManualWorkShift,
    isActiveOn:(employee,dayIso)=>planning2EmployeeActiveInMonth(employee,dayIso.slice(0,7)),
    applyShift:(targetPlan,employee,dayIso,entry)=>applyPlanning2ManualShift(targetPlan,employee.id,dayIso,entry,{requireEmpty:true,employee})});
}
function refreshPlanning2WeekCopy(){
  if(!planning2WeekCopy)return;
  let target=document.getElementById('weekCopyTarget').value,preview=runPlanning2WeekCopy(clone(getTestPlan()),planning2WeekCopy.sourceMondayIso,target),skipped=preview.skippedOccupied+preview.skippedInactive;
  planning2WeekCopy.preview=preview;
  let text=preview.sourceShifts===0?'In dieser Woche sind keine Arbeitsschichten eingetragen.':preview.copied===0?'Nichts zu kopieren: In der Zielwoche ist an allen betroffenen Tagen schon etwas eingetragen.':preview.copied+(preview.copied===1?' Schicht wird':' Schichten werden')+' kopiert.'+(skipped?' '+skipped+(skipped===1?' wird':' werden')+' ausgelassen, weil der Tag in der Zielwoche schon belegt, ein Feiertag oder die Person abwesend ist.':'');
  document.getElementById('weekCopyPreview').textContent=text;
  document.getElementById('confirmWeekCopy').disabled=preview.copied===0;
}
function openPlanning2WeekCopy(){
  if(planning2SharedContext()?.proposalOnly){toast('Woche kopieren ist nur mit Bearbeitungsrecht möglich.');return false}
  let week=weeks()[activeWeek];if(!week||!window.Planning2WeekCopy)return false;
  let sourceMondayIso=iso(week[0]),select=document.getElementById('weekCopyTarget');
  planning2WeekCopy={sourceMondayIso,returnFocus:document.activeElement,preview:null};
  select.textContent='';
  for(let index=1;index<=8;index++){let mondayIso=shiftDayIso(sourceMondayIso,index*7),option=document.createElement('option');option.value=mondayIso;option.textContent=planning2WeekLabel(mondayIso)+(index===1?' (nächste Woche)':'');select.appendChild(option)}
  document.getElementById('weekCopySub').textContent='Quelle: '+planning2WeekLabel(sourceMondayIso);
  refreshPlanning2WeekCopy();
  let overlay=document.getElementById('weekCopyOverlay');overlay.classList.remove('hidden');overlay.setAttribute('aria-hidden','false');select.focus();
  return true;
}
function closePlanning2WeekCopy(){
  let overlay=document.getElementById('weekCopyOverlay');if(overlay.classList.contains('hidden'))return;
  overlay.classList.add('hidden');overlay.setAttribute('aria-hidden','true');
  let focus=planning2WeekCopy?.returnFocus;planning2WeekCopy=null;if(focus?.isConnected)focus.focus();
}
function confirmPlanning2WeekCopy(){
  if(!planning2WeekCopy)return false;
  let sourceMondayIso=planning2WeekCopy.sourceMondayIso,targetMondayIso=document.getElementById('weekCopyTarget').value,before=clone(getTestPlan()),plan=clone(before);
  let result=runPlanning2WeekCopy(plan,sourceMondayIso,targetMondayIso);
  if(!result.copied){refreshPlanning2WeekCopy();return false}
  let changedAt=new Date().toISOString();
  result.cells.forEach(cell=>markMonthlyPlanEntryChanged(cell.dayIso,cell.employeeId,plan,changedAt));
  if(!saveProductivePlan(plan,before))return false;
  closePlanning2WeekCopy();
  let targetDate=new Date(targetMondayIso+'T00:00:00');d=new Date(targetDate.getFullYear(),targetDate.getMonth(),1);
  let index=weeks().findIndex(week=>iso(week[0])===targetMondayIso);activeWeek=index<0?0:index;
  render();
  toast(result.copied+(result.copied===1?' Schicht':' Schichten')+' nach '+planning2WeekLabel(targetMondayIso)+' kopiert','Rückgängig',undoPlanning2Change);
  return true;
}
let planning2DayTimelineReturnFocus=null;
function setPlanning2DayClosing(dayIso,time){
  let before=clone(getTestPlan()),plan=clone(before);
  plan.dayClosings={...(plan.dayClosings||{})};
  if(/^1[0-8]:00$/.test(String(time||'')))plan.dayClosings[dayIso]=time;else delete plan.dayClosings[dayIso];
  // Ein leeres Objekt bleibt stehen: Nur so überschreibt das Speichern den bisherigen Wert im App-Zustand. In die Datei kommt es nicht.
  if(!saveProductivePlan(plan,before))return false;
  let focus=planning2DayTimelineReturnFocus;render();openPlanning2DayTimeline(dayIso);planning2DayTimelineReturnFocus=focus;
  toast(time?'Ladenschluss am '+formatPlanning2EditorDay(dayIso)+': '+time+' Uhr':'Ladenschluss am '+formatPlanning2EditorDay(dayIso)+' wieder normal','Rückgängig',undoPlanning2Change);
  return true;
}
function openPlanning2DayTimeline(dayIso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(dayIso||''))||!window.Planning2DayTimeline)return false;
  let master=planning2Data.readMaster(),plan=getTestPlan(),employees=(master.employees||[]).filter(active);
  let resolved=employees.map(employee=>resolvePlanning2Iso(plan,employee,dayIso)),closeMinutes=planning2DayCloseMinutes(plan.dayClosings,dayIso),result=evaluateResolvedDayCoverage(resolved,closeMinutes);
  let people=employees.map((employee,index)=>{let entry=resolved[index],times=resolvedShiftTimes(entry),special=entry?.type==='shift'?entry.sourceEntry?.specialWork:null;return{name:employee.name,role:employee.roleKey,type:entry?.isHoliday===true?'holiday':(entry?.type||'off'),start:times?.start,end:times?.end,special:special?.start&&special?.end?{start:special.start,end:special.end}:null}});
  let model=Planning2DayTimeline.buildPlanning2DayTimelineModel({people,gaps:result.gaps||[],closeMinutes});
  document.getElementById('dayTimelineTitle').textContent='Tagesbild · '+formatPlanning2EditorDay(dayIso);
  document.getElementById('dayTimelineSub').textContent=result.ok?result.reason:'Besetzung prüfen';
  // Feiertage sind ohnehin geschlossen; dort gibt es nichts einzustellen.
  let isHoliday=resolved.length>0&&resolved.every(entry=>entry?.isHoliday===true),closingOptions=['',...[12,13,14,15,16,17,18].map(hour=>hour+':00')];
  document.getElementById('dayTimelineBody').innerHTML=Planning2DayTimeline.renderPlanning2DayTimelineHtml(model,escapePlanning2Html)
    +(isHoliday?'':'<label class="dayClosingField">Ladenschluss an diesem Tag<select id="dayClosingSelect" data-day="'+dayIso+'">'+closingOptions.map(value=>'<option value="'+value+'"'+((plan.dayClosings?.[dayIso]||'')===value?' selected':'')+'>'+(value?value+' Uhr':'normal (19:00 Uhr)')+'</option>').join('')+'</select><small>Für Tage wie Heiligabend oder Silvester. Die Besetzung wird dann nur bis zu dieser Uhrzeit geprüft.</small></label>');
  let closingSelect=document.getElementById('dayClosingSelect');if(closingSelect)closingSelect.onchange=()=>setPlanning2DayClosing(dayIso,closingSelect.value);
  planning2DayTimelineReturnFocus=document.activeElement;
  let overlay=document.getElementById('dayTimelineOverlay');overlay.classList.remove('hidden');overlay.setAttribute('aria-hidden','false');
  document.getElementById('closeDayTimeline').focus();
  return true;
}
function closePlanning2DayTimeline(){
  let overlay=document.getElementById('dayTimelineOverlay');if(overlay.classList.contains('hidden'))return;
  overlay.classList.add('hidden');overlay.setAttribute('aria-hidden','true');
  if(planning2DayTimelineReturnFocus?.isConnected)planning2DayTimelineReturnFocus.focus();
  planning2DayTimelineReturnFocus=null;
}
function closePlanning2Transfer(){planning2Transfer=null;document.getElementById('transferOverlay').classList.add('hidden');document.getElementById('transferOverlay').setAttribute('aria-hidden','true')}
function confirmPlanning2Transfer(){let transfer=planning2Transfer,result=transfer?.result;if(!result?.ok)return;let master=planning2Data.readMaster(),employees=(master.employees||[]).filter(employee=>planning2EmployeeActiveInMonth(employee,transfer.isoDate.slice(0,7)));applyPlanning2SavedDayAutofixes(result.plan,employees,transfer.isoDate);if(!saveProductivePlan(result.plan,transfer.plan))return false;closePlanning2Transfer();render();toast(transfer.mode==='swap'?'Schichten getauscht':'Schicht verschoben','Rückgängig',undoPlanning2Change)}
window.Planning2Editor={open({employeeId,isoDate,name,existing,plan,onCommit}){openEditor(employeeId,isoDate,name,existing,{plan,onCommit})},close:closeEditor};
let toastTimer;
function clearPlanning2Feedback(){
  clearTimeout(toastTimer);
  const el=document.getElementById('toast');
  el.classList.remove('show');
  el.replaceChildren();
  document.getElementById('planningFeedbackSlot').appendChild(el);
}
function toast(message,actionLabel,action){
  clearPlanning2Feedback();
  const el=document.getElementById('toast');
  // Dialog failures belong in the open sheet; successful saves use the
  // reserved row above the table. Neither message floats over controls.
  const sheet=document.querySelector('#weekView .overlay:not(.hidden) .sheet');
  if(sheet)sheet.querySelector('.sheetHead').insertAdjacentElement('afterend',el);
  const text=document.createElement('span');
  text.className='toastMessage';
  text.textContent=message;
  el.appendChild(text);
  if(actionLabel&&action){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=actionLabel;
    button.onclick=action;
    el.appendChild(button);
  }
  el.classList.add('show');
  toastTimer=setTimeout(clearPlanning2Feedback,5000);
}
function isPlanning2Gfb(employee){return String(employee?.roleKey||'').trim().toUpperCase()==='GFB'}
function getPlanning2EmployeeFreeDayStatus(employee,weekDays,resolvedEntries){if(isPlanning2Gfb(employee))return{isApplicable:false,hasRegularFreeDay:true,isoDate:null,weekday:null,reason:'GFB'};let entries=resolvedEntries||[],index=entries.findIndex(entry=>entry?.type==='off');if(index>=0){let day=weekDays?.[index];return{isApplicable:true,hasRegularFreeDay:true,isoDate:day?iso(day):null,weekday:day?.getDay?.()??null,reason:'Regulärer freier Tag'}}let nonWorkTypes=new Set(['vacation','sick','holiday','external-help','absence','training','school','compensatory-leave']),nonWorkDays=entries.filter(entry=>nonWorkTypes.has(entry?.type)).length,mostlyAbsent=entries.length>0&&nonWorkDays>=Math.ceil(entries.length*2/3);if(mostlyAbsent)return{isApplicable:false,hasRegularFreeDay:true,isoDate:null,weekday:null,reason:'Woche überwiegend durch Nicht-Arbeitstage aufgelöst'};return{isApplicable:true,hasRegularFreeDay:false,isoDate:null,weekday:null,reason:'Kein regulärer freier Tag'}}
function getPlanning2WeeklyEmployeeSummary(employee,weekDays,resolvedEntries){let daily=(resolvedEntries||[]).map((entry,index)=>({isoDate:weekDays?.[index]?iso(weekDays[index]):null,minutes:Number.isFinite(entry?.minutesForMonth)?entry.minutesForMonth:0,type:entry?.type||'empty'})),actualMinutes=daily.reduce((sum,day)=>sum+day.minutes,0),isGfb=isPlanning2Gfb(employee),targetMinutes=isGfb?null:mins(employee?.target||'0:00'),differenceMinutes=isGfb?0:actualMinutes-targetMinutes;return{actualMinutes,targetMinutes,differenceMinutes,isOverTarget:!isGfb&&differenceMinutes>0,isUnderTarget:!isGfb&&differenceMinutes<0,isGfb,daily}}
function getPlanning2EmployeeWeekEvaluation(employee,weekDays,resolvedEntries){let summary=getPlanning2WeeklyEmployeeSummary(employee,weekDays,resolvedEntries),freeDay=getPlanning2EmployeeFreeDayStatus(employee,weekDays,resolvedEntries);return{weeklyActualMinutes:summary.actualMinutes,weeklyTargetMinutes:summary.targetMinutes,differenceMinutes:summary.differenceMinutes,isUnderTarget:summary.isUnderTarget,isOverTarget:summary.isOverTarget,hasRegularFreeDay:freeDay.hasRegularFreeDay,isGfb:summary.isGfb,summary,freeDay}}
function getPlanning2BranchDayMinutes(resolvedEntries){return(resolvedEntries||[]).reduce((sum,resolved)=>sum+(resolved?.type==='shift'&&Number.isFinite(resolved.minutesForBranch)?resolved.minutesForBranch:0),0)}
function getPlanning2BranchWeekMinutes(resolvedEntriesByEmployee){return getPlanning2BranchDayMinutes((resolvedEntriesByEmployee||[]).flat())}
function getPlanning2GfbMonthStatus(plan,employee,monthDate){let limit=2580,actual=0;if(isPlanning2Gfb(employee)&&typeof monthDate?.getFullYear==='function'&&!isNaN(monthDate.getTime())){let last=new Date(monthDate.getFullYear(),monthDate.getMonth()+1,0).getDate();for(let n=1;n<=last;n++){let resolved=resolvePlanDay(plan,employee,new Date(monthDate.getFullYear(),monthDate.getMonth(),n));actual+=Number.isFinite(resolved?.minutesForMonth)?resolved.minutesForMonth:0}}let difference=limit-actual;return{gfbMonthActualMinutes:actual,gfbMonthLimitMinutes:limit,gfbMonthDifferenceMinutes:difference,gfbMonthRemainingMinutes:Math.max(0,difference)}}
function buildPlanning2OptimizationContext(employees,weekDays,resolvedEntriesByEmployee,gfbMonthStatusByEmployee,gfbMonthStatusByIsoDate,baselinePlan,referenceDate,dayClosings){let people=(employees||[]).map((employee,index)=>{let resolvedEntries=(resolvedEntriesByEmployee?.[index]||[]).slice(),evaluation=getPlanning2EmployeeWeekEvaluation(employee,weekDays,resolvedEntries),monthStatus=evaluation.isGfb?gfbMonthStatusByEmployee?.[employee.id]||{gfbMonthActualMinutes:0,gfbMonthLimitMinutes:2580,gfbMonthDifferenceMinutes:2580,gfbMonthRemainingMinutes:2580}:{gfbMonthActualMinutes:null,gfbMonthLimitMinutes:null,gfbMonthDifferenceMinutes:null,gfbMonthRemainingMinutes:null},monthStatusesByIsoDate=evaluation.isGfb?Object.fromEntries((weekDays||[]).map(day=>{let dayIso=iso(day);return[dayIso,gfbMonthStatusByIsoDate?.[dayIso]?.[employee.id]||monthStatus]})):{},shifts=resolvedEntries.map((entry,dayIndex)=>{let times=resolvedShiftTimes(entry);return times?{isoDate:weekDays?.[dayIndex]?iso(weekDays[dayIndex]):null,start:times.start,end:times.end}:null}).filter(Boolean);return{employeeId:employee.id,name:employee.name||'',sourceEmployee:employee,planning2FullDayCandidate:employee.planning2FullDayCandidate===true,roleKey:employee.roleKey||'',functionKey:employee.functionKey||employee.function||employee.funktion||'',resolvedEntries,evaluation,...monthStatus,gfbMonthStatusesByIsoDate:monthStatusesByIsoDate,shifts}}),days=(weekDays||[]).map((day,dayIndex)=>{let resolvedEntries=people.map(person=>person.resolvedEntries[dayIndex]),coverage=evaluateResolvedDayCoverage(resolvedEntries,planning2DayCloseMinutes(dayClosings,iso(day)));return{isoDate:iso(day),dayIndex,resolvedEntries:resolvedEntries.slice(),coverage:{...coverage,gaps:coverage.gaps.map(gap=>({...gap}))},understaffingWindows:coverage.gaps.map(gap=>({...gap}))}});let sourcePlan=baselinePlan?.schedule?baselinePlan:null,sourceEmployees=(employees||[]).slice(),carryoverProblems=sourcePlan&&typeof evaluatePlanning2CarryoverRule==='function'?days.map(day=>planning2CarryoverProblem(evaluatePlanning2CarryoverRule({plan:sourcePlan,employees:sourceEmployees,morningIso:day.isoDate,getShift:(employee,dayIso)=>planning2ResolvedWorkShift(sourcePlan,employee,dayIso)}))).filter(Boolean):[];return{employees:people,days,monthlyPlanBaselines:baselinePlan?.monthlyPlanBaselines||null,referenceDate:referenceDate||null,sourcePlan,sourceEmployees,resolveWorkShift:(workingPlan,employee,dayIso)=>planning2ResolvedWorkShift(workingPlan,employee,dayIso),carryoverProblems}}
function escapePlanning2Html(value){return String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]))}
function getPlanning2GfbMonthStatusesByIsoDate(plan,employees,days){let cache=new Map(),gfbEmployees=(employees||[]).filter(isPlanning2Gfb);return Object.fromEntries((days||[]).map(day=>{let monthKey=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0');return[iso(day),Object.fromEntries(gfbEmployees.map(employee=>{let employeeCache=cache.get(employee.id);if(!employeeCache){employeeCache=new Map();cache.set(employee.id,employeeCache)}if(!employeeCache.has(monthKey))employeeCache.set(monthKey,getPlanning2GfbMonthStatus(plan,employee,day));return[employee.id,employeeCache.get(monthKey)]}))]}))}
function recalculatePlanning2ShiftTimes(value,start,end){let updated={...value,start,end},pause=getBusinessRequiredBreakMinutes(start,end);updated.pause=pause;updated.breakMinutes=pause;updated.minutes=getWorkedMinutesFromRange(start,end,pause);updated.withCheckout=end==='19:10';return updated}

// Auf dem Handy ist die Tagesspalte schmal: Dort ersetzt ein Warnzeichen das Wort „Unterbesetzung“.
function planning2DayCheckHtml(reason){let text=String(reason||''),prefix='Unterbesetzung · ';return text.startsWith(prefix)?'<span class="checkLong">'+prefix+'</span><span class="checkShort" aria-hidden="true">⚠ </span>'+escapePlanning2Html(text.slice(prefix.length)):escapePlanning2Html(text)}
function formatPlanning2Difference(minutes){let sign=minutes===0?'±':minutes>0?'+':'−',absolute=Math.abs(minutes);return sign+Math.floor(absolute/60)+':'+pad(absolute%60)}
function planning2EmployeeStatsHtml(employee,summary,gfbStatus){if(summary.isGfb)return'<div class="hours">'+hm(gfbStatus.gfbMonthActualMinutes)+' / '+hm(gfbStatus.gfbMonthLimitMinutes)+'</div><div class="difference'+(gfbStatus.gfbMonthRemainingMinutes<0?' over':'')+'">'+hm(gfbStatus.gfbMonthRemainingMinutes)+' frei</div>';return'<div class="hours">'+hm(summary.actualMinutes)+' / '+hm(summary.targetMinutes)+'</div><div class="difference '+(summary.differenceMinutes>0?'over':summary.differenceMinutes<0?'under':'even')+'">'+formatPlanning2Difference(summary.differenceMinutes)+'</div>'}
function getPlanning2RelevantWarningFacts(context){return[...(context?.days||[]).filter(day=>!day.coverage.ok).map(day=>({kind:'coverage',isoDate:day.isoDate,source:day.coverage})),...(context?.carryoverProblems||[]).map(problem=>({kind:'carryover',isoDate:problem.morningIso,source:problem})),...(context?.employees||[]).filter(person=>person.evaluation.freeDay.isApplicable&&!person.evaluation.freeDay.hasRegularFreeDay).map(person=>({kind:'free-day',employeeId:person.employeeId,source:person.evaluation.freeDay})),...(context?.employees||[]).filter(person=>!person.evaluation.isGfb&&Number.isFinite(person.evaluation.differenceMinutes)&&person.evaluation.differenceMinutes!==0).map(person=>({kind:'hours',employeeId:person.employeeId,source:person.evaluation})),...(context?.employees||[]).filter(person=>person.evaluation.isGfb&&person.gfbMonthDifferenceMinutes<0).map(person=>({kind:'gfb-limit',employeeId:person.employeeId,source:person}))]}
function renderPlanning2Warnings(facts,employees){
  // Stundenabweichungen stehen farbig in der Tabelle; hier bleiben nur Hinweise, die man dort nicht sieht.
  let list=document.getElementById('planningWarningList'),warnings=facts?.listWarnings||[];
  document.getElementById('planningWarnings').hidden=!warnings.length;
  document.getElementById('planningWarningSummary').textContent=warnings.length===1?'1 Hinweis zur Woche':warnings.length+' Hinweise zur Woche';
  list.replaceChildren();
  for(const warning of warnings){
    let person=employees.find(employee=>String(employee.id)===String(warning.employeeId)),label;
    if(warning.kind==='coverage')label=warning.isoDate+' · Besetzung: '+(warning.source.reason||'Lücke prüfen');
    else if(warning.kind==='carryover')label=warning.isoDate+' · Öffner um 08:55 und Schließteam des Vortags prüfen';
    else if(warning.kind==='free-day')label=(person?.name||'Mitarbeiter')+' · regulärer freier Tag fehlt';
    else if(warning.kind==='gfb-limit')label=(person?.name||'Mitarbeiter')+' · Monatskontingent überschritten';
    else label=(person?.name||'Mitarbeiter')+' · Wochenabweichung '+signedPlanning2Balance(warning.source.differenceMinutes);
    let button=document.createElement('button');button.type='button';button.textContent=label;
    button.onclick=()=>{let selector=warning.isoDate?'.cell[data-day="'+warning.isoDate+'"]':null;let cell=selector?document.querySelector(selector):null;
      if(warning.kind==='hours'||warning.kind==='gfb-limit')window.WochenplanHours?.open(warning.employeeId,iso(d).slice(0,7));
      else if(warning.employeeId){let target=[...document.querySelectorAll('.cell[data-eid]')].find(item=>item.dataset.eid===String(warning.employeeId));target?.focus();target?.scrollIntoView({block:'nearest',inline:'nearest'})}
      else{cell?.focus();cell?.scrollIntoView({block:'nearest',inline:'nearest'})}};
    list.append(button);
  }
}
function getPlanning2CellWarningFacts(warnings,isoDate,employeeId){let id=String(employeeId);return(warnings||[]).filter(warning=>{if(warning.isoDate!==isoDate)return false;if(warning.employeeId!==undefined&&String(warning.employeeId)===id)return true;if(warning.kind==='carryover'){let source=warning.source||{};return String(source.expectedEmployeeId)===id||(source.actualEmployeeIds||[]).some(actualId=>String(actualId)===id)}if(warning.kind==='coverage'){let source=warning.source||{};return String(source.employeeId)===id||(source.employeeIds||[]).some(affectedId=>String(affectedId)===id)||(source.gaps||[]).some(gap=>String(gap.employeeId)===id||(gap.employeeIds||[]).some(affectedId=>String(affectedId)===id))}return false})}
function getPlanning2WeekWarningFacts(plan,employees,weekDays,baselinePlan){let resolvedByEmployee=employees.map(employee=>weekDays.map(day=>resolvePlanDay(plan,employee,day))),gfbMonthStatuses=Object.fromEntries(employees.filter(isPlanning2Gfb).map(employee=>[employee.id,getPlanning2GfbMonthStatus(plan,employee,d)])),gfbMonthStatusesByIsoDate=getPlanning2GfbMonthStatusesByIsoDate(plan,employees,weekDays),context=buildPlanning2OptimizationContext(employees,weekDays,resolvedByEmployee,gfbMonthStatuses,gfbMonthStatusesByIsoDate,baselinePlan,new Date(),plan?.dayClosings),warnings=getPlanning2RelevantWarningFacts(context),plannedDays=new Set(context.days.filter(day=>day.resolvedEntries.some(entry=>resolvedShiftTimes(entry))).map(day=>day.isoDate)),listWarnings=warnings.filter(warning=>warning.kind!=='hours'),hasStaffingProblem=warnings.some(warning=>(warning.kind==='coverage'||warning.kind==='carryover')&&plannedDays.has(warning.isoDate));return{context,resolvedByEmployee,gfbMonthStatuses,warnings,listWarnings,hasStaffingProblem,openWarningCount:warnings.length,hasOpenWarnings:warnings.length>0}}
function planning2ChangeTimeLabel(value){if(!value)return'';let changed=new Date(value);if(isNaN(changed))return'';return changed.toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})}
function renderPlanning2BaselineChanges(monthKey,plan,employees){let panel=document.getElementById('baselineChanges'),list=document.getElementById('baselineChangesList'),count=document.getElementById('baselineChangeCount'),comparison=compareMonthlyPlanToBaseline(monthKey,plan);panel.hidden=!comparison.hasBaseline;if(!comparison.hasBaseline)return;let names=new Map((employees||[]).map(employee=>[String(employee.id),employee.name||employee.id])),changes=listMonthlyPlanBaselineChanges(monthKey,plan);count.textContent=changes.length?String(changes.length):'';list.innerHTML=changes.length?changes.map(change=>'<article class="baselineChangeItem"><b>'+new Date(change.isoDate+'T00:00:00').toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})+' · '+escapePlanning2Html(names.get(String(change.employeeId))||change.employeeId)+'</b><span>'+escapePlanning2Html(baselineEntryLabel(change.baseline))+' → '+escapePlanning2Html(baselineEntryLabel(change.current))+'</span><small>'+escapePlanning2Html(formatMonthlyPlanChangeDescription(change))+(change.changedAt?' · Geändert: '+escapePlanning2Html(planning2ChangeTimeLabel(change.changedAt)):'')+'</small></article>').join(''):'<div class="empty">Keine Änderungen seit Festschreibung</div>'}
function publishPlanning2Period(){let ws=weeks(),week=ws[Math.max(0,Math.min(activeWeek,ws.length-1))];if(week)window.dispatchEvent(new CustomEvent('planning2:period-selected',{detail:{month:iso(d).slice(0,7),from:iso(week[0]),to:iso(week[5])}}))}
function render(){publishPlanning2Period();document.getElementById('planningUndo').disabled=!window.WochenplanPlanning?.canUndo();let master=planning2Data.readMaster(),plan=getTestPlan(),baselinePlan=baselineState(plan,master.employees),monthKey=iso(d).slice(0,7),baselineComparison=compareMonthlyPlanToBaseline(monthKey,baselinePlan),baselineBar=document.getElementById('baselineBar');baselineBar.innerHTML=baselineComparison.hasBaseline?'<span><b>Basisplan gespeichert</b> · '+new Date(baselineComparison.createdAt).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'})+(baselineComparison.netWorkMinutes?' · '+signedBaselineMinutes(baselineComparison.netWorkMinutes):'')+'</span>':'<span>Monatsplanung noch nicht festgeschrieben</span><button type="button" id="createBaseline">Monatsplan festschreiben</button>';let emps=(master.employees||[]).filter(active),ws=weeks();renderPlanning2BaselineChanges(monthKey,baselinePlan,master.employees);activeWeek=Math.max(0,Math.min(activeWeek,ws.length-1));let w=ws[activeWeek],weekFacts=ws.map(week=>getPlanning2WeekWarningFacts(plan,emps,week,baselinePlan)),activeFacts=weekFacts[activeWeek];renderPlanning2Warnings(activeFacts,emps);document.getElementById('title').textContent=d.toLocaleDateString('de-DE',{month:'long',year:'numeric'});document.getElementById('weeks').innerHTML=ws.map((x,i)=>'<button class="'+(i===activeWeek?'on ':'')+(weekFacts[i].hasStaffingProblem?'hasProblems':'')+'" data-w="'+i+'" aria-label="'+(weekFacts[i].hasStaffingProblem?'Besetzungslücke · ':'')+pad(x[0].getDate())+'.'+pad(x[0].getMonth()+1)+' bis '+pad(x[5].getDate())+'.'+pad(x[5].getMonth()+1)+'">'+pad(x[0].getDate())+'.'+pad(x[0].getMonth()+1)+'–'+pad(x[5].getDate())+'.'+pad(x[5].getMonth()+1)+'</button>').join('');if(!emps.length){document.getElementById('tz').textContent='—';document.getElementById('branchWeek').textContent='—';document.getElementById('coverage').textContent='—';document.getElementById('grid').innerHTML='<div class="empty"><b>Keine Stammdaten gefunden.</b><br>Pflege Mitarbeiter zuerst in der zentralen Stammdatenverwaltung der normalen App.</div>';return}let resolvedByEmployee=activeFacts.resolvedByEmployee,gfbMonthStatuses=activeFacts.gfbMonthStatuses,optimizationContext=activeFacts.context;let weeklyByEmployee=new Map(optimizationContext.employees.map(person=>[person.employeeId,{resolved:person.resolvedEntries,summary:person.evaluation.summary,free:person.evaluation.freeDay}])),probs=activeFacts.listWarnings.length;document.getElementById('coverage').textContent=probs?probs+' Hinweis(e) prüfen':'✓ komplett';document.getElementById('coverage').className=probs?'bad':'ok';let tzOpen=emps.reduce((sum,e)=>{let summary=weeklyByEmployee.get(e.id).summary;return sum+(summary.isGfb?0:Math.max(0,-summary.differenceMinutes))},0),branchWeek=getPlanning2BranchWeekMinutes(resolvedByEmployee);document.getElementById('tz').textContent=hm(tzOpen);document.getElementById('branchWeek').textContent=hm(branchWeek);let heads=w.map((x,i)=>{let day=optimizationContext.days[i],result=day.coverage,carryoverProblem=optimizationContext.carryoverProblems.find(problem=>problem.morningIso===day.isoDate);return'<div class="day" data-day-timeline="'+iso(x)+'" role="button" tabindex="0" title="Tagesbild öffnen"><b>'+['Mo','Di','Mi','Do','Fr','Sa'][i]+' <span class="date">'+pad(x.getDate())+'.'+pad(x.getMonth()+1)+'</span></b><div class="icons" title="'+demand[i][1]+'">'+demand[i][0]+'</div><div class="check '+(result.ok&&!carryoverProblem?'ok':'bad')+'" title="'+(carryoverProblem?'Vortag: '+carryoverProblem.closingIso+' · Erwarteter Öffner: '+(carryoverProblem.expectedEmployeeId||'keiner')+' · Aktuell: '+(carryoverProblem.actualEmployeeIds.join(', ')||'kein gültiger 08:55-Öffner'):'')+'">'+(carryoverProblem?(carryoverProblem.violations.some(v=>v.code==='MISSING_0855_OPENER')?'⚠ 08:55 fehlt':'⚠ Öffner prüfen'):planning2DayCheckHtml(result.reason))+'</div><div class="dayHours">Tag '+hm(getPlanning2BranchDayMinutes(day.resolvedEntries))+'</div>'+(result.closeMinutes&&!result.ok?'<div class="dayClosing">schließt '+hm(result.closeMinutes)+'</div>':'')+'</div>'}).join('');let rows=emps.map(e=>{let info=weeklyByEmployee.get(e.id),summary=info.summary,cells=w.map((x,dayIndex)=>{let dayIso=iso(x),a=cell(info.resolved[dayIndex]),baselineCell=comparePlanEntryToMonthlyBaseline(dayIso,e.id,baselinePlan),changed=baselineCell.hasBaseline&&baselineCell.change.type!==MONTHLY_PLAN_CHANGE.UNCHANGED,problem=getPlanning2CellWarningFacts(activeFacts.warnings,dayIso,e.id).length>0;return'<button type="button" class="cell '+a[2]+(changed?' changed':'')+(problem?' problem':'')+'" data-eid="'+e.id+'" data-day="'+dayIso+'" data-name="'+encodeURIComponent(e.name||'—')+'"><b>'+a[0]+'</b><small>'+a[1]+'</small>'+(changed?'<span class="changeMark" aria-label="Vom Basisplan geändert">△</span>':'')+'</button>'}).join(''),escapedName=escapePlanning2Html(e.name||'—');return'<div class="row"><div class="person"><div class="personNameRow"><span class="personName" title="'+escapedName+'">'+escapedName+'</span>'+(e.planning2FullDayCandidate===true?'<span class="fullDayBadge" title="Ganztags-Kandidat">GT</span>':'')+'</div><button type="button" class="hoursDetailButton" data-hours-person="'+escapePlanning2Html(e.id)+'" aria-label="Schichtplan und Stundenkonto dieser Person"><span class="role">'+escapePlanning2Html(e.roleKey||'-')+'</span>'+planning2EmployeeStatsHtml(e,summary,gfbMonthStatuses[e.id])+'</button>'+(info.free.hasRegularFreeDay?'':'<div class="warn">⚠ Frei fehlt</div>')+'</div><div class="days">'+cells+'</div></div>'}).join('');document.getElementById('grid').innerHTML='<div class="head"><div class="names"><b style="font-size:10px">Mitarbeiter · Stunden</b></div><div class="days">'+heads+'</div></div>'+(rows||'<div class="empty">Keine Stammdaten in dieser Preview gefunden.</div>')}

document.getElementById('planningUndo').onclick=undoPlanning2Change;
document.getElementById('weeks').onclick=e=>{let b=e.target.closest('[data-w]');if(b){activeWeek=Number(b.dataset.w);render()}};
document.getElementById('baselineBar').onclick=()=>{let button=document.getElementById('createBaseline');if(!button)return;if(!confirm('Monatsplan als Basis speichern?\n\nDieser Stand bleibt als ursprüngliche Monatsplanung erhalten. Der laufende Plan kann danach weiterhin verändert werden.'))return;let plan=getTestPlan(),master=planning2Data.readMaster();let before=clone(plan);if(createMonthlyPlanBaseline(iso(d).slice(0,7),baselineState(plan,master.employees))&&saveProductivePlan(plan,before)){render();toast('Basisplan gespeichert','Rückgängig',undoPlanning2Change)}};
document.getElementById('grid').onclick=e=>{let hours=e.target.closest('[data-hours-person]');if(hours){let openWeek=weeks()[activeWeek];window.WochenplanHours?.open(hours.dataset.hoursPerson,iso(d).slice(0,7),{weekStartIso:openWeek?iso(openWeek[0]):''});return}let dayHead=e.target.closest('[data-day-timeline]');if(dayHead){openPlanning2DayTimeline(dayHead.dataset.dayTimeline);return}let b=e.target.closest('.cell[data-eid]');if(!b)return;if(planning2MultiShift){applyPlanning2MultiCell(b.dataset.eid,b.dataset.day,decodeURIComponent(b.dataset.name||''),b);return}let plan=getTestPlan(),existing=plan.schedule?.[b.dataset.day]?.[b.dataset.eid]||null;openEditor(b.dataset.eid,b.dataset.day,decodeURIComponent(b.dataset.name||''),existing)};
let editStart=document.getElementById('editStart'),editHours=document.getElementById('editWorkHours');if(editStart?.options&&editHours?.options&&!editStart.options.length){getPlanning2AllowedPlanMinutes().filter(value=>value>=9*60&&value<19*60).forEach(value=>{let option=document.createElement('option');option.value=pad(Math.floor(value/60))+':'+pad(value%60);option.textContent=option.value;editStart.appendChild(option)});for(let value=3;value<=12;value+=1){let option=document.createElement('option');option.value=String(value);option.textContent=value+' h';editHours.appendChild(option)}}
document.querySelectorAll('[data-quick]').forEach(b=>b.onclick=()=>applyQuick(b.dataset.quick));
document.getElementById('editType').onchange=e=>{syncEditorFields(e.target.value);updatePlanning2EditorInfo()};
['editStart','editWorkHours','editWorkMinutes','editSixBreak','editCheckout','editAbsenceFrom','editAbsenceTo'].forEach(id=>document.getElementById(id).onchange=()=>{updateEditorComputedEnd();updatePlanning2EditorInfo()});
document.getElementById('closeEditor').onclick=closeEditor;document.getElementById('editorOverlay').onclick=e=>{if(e.target.id==='editorOverlay')closeEditor()};document.getElementById('saveCustom').onclick=saveCustom;
document.getElementById('sendEditorProposal').onclick=sendPlanning2EditorProposal;
document.getElementById('saveSpecialWork')?.addEventListener?.('click',()=>saveSpecialWork());
document.getElementById('removeSpecialWork')?.addEventListener?.('click',()=>saveSpecialWork(true));
document.getElementById('editorOverlay').onchange=event=>{if(editing&&event.target.id!=='editorProposalReason'){editing.proposalPlan=null;document.getElementById('editorProposalPreview').textContent='Neue Schicht wählen und als Vorschlag senden.'}};document.getElementById('deleteEntry').onclick=deleteCurrent;document.getElementById('moveEntry').onclick=()=>openPlanning2Transfer('move');document.getElementById('swapEntry').onclick=()=>openPlanning2Transfer('swap');document.getElementById('transferTarget').onchange=refreshPlanning2Transfer;document.getElementById('closeTransfer').onclick=closePlanning2Transfer;document.getElementById('cancelTransfer').onclick=closePlanning2Transfer;document.getElementById('confirmTransfer').onclick=confirmPlanning2Transfer;document.getElementById('copyEntry').onclick=()=>startPlanning2Multi(editing?.existing,'Kopie');document.getElementById('multiEntry').onclick=()=>startPlanning2Multi(buildPlanning2EditorEntry()||editing?.existing||getPlanning2LastWorkShift());document.getElementById('planning2MultiStop').onclick=stopPlanning2Multi;
document.getElementById('prev').onclick=()=>{d.setMonth(d.getMonth()-1);activeWeek=0;render()};document.getElementById('next').onclick=()=>{d.setMonth(d.getMonth()+1);activeWeek=0;render()};
let mounted=false;
function mountPlanning2(){
  if(mounted){if(typeof state!=='undefined'&&state.activeMonth&&state.activeMonth!==iso(d).slice(0,7)){d=new Date(state.activeMonth+'-01T00:00:00');activeWeek=Math.max(0,weeks().findIndex(week=>week.some(day=>iso(day)===state.weekFrom)))}render();return}
  mounted=true;
  const today=new Date(),currentMonday=iso(monday(today));
  d=new Date(today.getFullYear(),today.getMonth(),1);
  activeWeek=Math.max(0,weeks().findIndex(week=>iso(week[0])===currentMonday));
  render();document.getElementById('planung2RuntimeStatus').hidden=true;
}
planning2Data.watchMasterChanges(window,()=>{if(mounted)render()});
document.addEventListener?.('keydown',event=>{
 if(document.getElementById('editorOverlay').classList.contains('hidden'))return;
 if(event.key==='Escape'){event.preventDefault();closeEditor();return}
 if(event.key!=='Tab')return;
 let items=[...document.getElementById('editorOverlay').querySelectorAll('button:not([disabled]),select:not([disabled]),input:not([disabled]),summary')].filter(node=>node.getClientRects().length);
 let first=items[0],last=items[items.length-1];
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
});
document.getElementById('closeCover').onclick=closePlanning2Cover;
document.getElementById('coverLater').onclick=closePlanning2Cover;
document.getElementById('coverNext').onclick=advancePlanning2Cover;
document.getElementById('coverList').onclick=event=>{let button=event.target.closest('[data-cover-apply]');if(button)applyPlanning2Cover(Number(button.dataset.coverApply))};
document.getElementById('coverOverlay').onclick=event=>{if(event.target.id==='coverOverlay')closePlanning2Cover()};
document.getElementById('coverOverlay').onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();closePlanning2Cover()}};
document.getElementById('openWeekCopy').onclick=openPlanning2WeekCopy;
document.getElementById('closeWeekCopy').onclick=closePlanning2WeekCopy;
document.getElementById('cancelWeekCopy').onclick=closePlanning2WeekCopy;
document.getElementById('confirmWeekCopy').onclick=confirmPlanning2WeekCopy;
document.getElementById('weekCopyTarget').onchange=refreshPlanning2WeekCopy;
document.getElementById('weekCopyOverlay').onclick=event=>{if(event.target.id==='weekCopyOverlay')closePlanning2WeekCopy()};
document.getElementById('weekCopyOverlay').onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();closePlanning2WeekCopy()}};
document.getElementById('closeDayTimeline').onclick=closePlanning2DayTimeline;
document.getElementById('dayTimelineOverlay').onclick=event=>{if(event.target.id==='dayTimelineOverlay')closePlanning2DayTimeline()};
document.getElementById('dayTimelineOverlay').onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();closePlanning2DayTimeline()}};
document.getElementById('grid').onkeydown=event=>{let dayHead=event.target.closest?.('[data-day-timeline]');if(dayHead&&event.target===dayHead&&(event.key==='Enter'||event.key===' ')){event.preventDefault();openPlanning2DayTimeline(dayHead.dataset.dayTimeline)}};
window.Planning2Live={mount:mountPlanning2,render};
})();
