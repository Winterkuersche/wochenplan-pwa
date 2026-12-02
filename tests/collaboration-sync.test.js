const test=require('node:test'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {loadScripts}=require('./test-helpers');
const payload=code=>({backupVersion:2,storage:{wochenplan_master_v10:{employees:[{id:'one'}]},wochenplan_plan_v10:{schedule:{'2026-10-19':{one:{code}}},absences:[]},wochenplan_ui_v10:{}}});
function setup(t,{editable=true,crypto=webcrypto,branches=[{id:'b',name:'Test'}],beforeList=null,auto=false}={}) {
 const ctx=loadScripts(['cloud-sync.js','collaboration-proposals.js','collaboration.js','collaboration-panel.js'],{crypto,TextEncoder,Uint8Array,Intl,Date});
 let local=payload('F4'),writes=0,adopted=null,beforeSave=null,offline=false,canApply=true,beforeRead=null,proposed=null,decision=null;
 const record={id:'b',name:'Test',revision:1,payload:payload('F4'),can_edit:editable,can_publish:editable,owner:editable};
 const map=new Map();
 const c=ctx.WochenplanCollaboration.create({projectRef:'test',storage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},
 getSnapshot:()=>local,applySnapshot:v=>adopted=v,delayMs:100000,
 ...(auto?{applyRemoteSnapshot:v=>{adopted=v;local=v;},canAutoApply:()=>canApply}:{}),
 client:{rpc:async(_,args)=>{
  if(offline)throw Error('offline');
  const {p_action:a,p_args:p}=args;
  if(a==='list'){if(beforeList)await beforeList();return{data:structuredClone(branches)};}
  if(a==='read'){if(beforeRead)await beforeRead();return{data:structuredClone(record)};}
  if(a==='save'){
   if(!record.can_edit)return{error:{code:'42501',message:'READ_ONLY'}};
   if(record.revision!==p.expected_revision)return{error:{code:'40001',message:'REVISION_CONFLICT'}};
   writes++;record.revision++;record.payload=p.payload;if(beforeSave)await beforeSave();return{data:{revision:record.revision}};
  }
  if(a==='propose'){proposed=p;return{data:{revision:record.revision}};}
  if(a==='decide_proposal_items'){decision=p;return{data:{revision:record.revision}};}
  if(a==='compare')return{data:{revision:record.revision,changes:[]}};
  throw Error(a);
 }}});
 t.after(()=>c.dispose());
 return{c,record,map,ctx,set:code=>{local=payload(code);},setBranches:value=>branches=value,offline:value=>offline=value,beforeSave:fn=>beforeSave=fn,beforeRead:fn=>beforeRead=fn,canApply:value=>canApply=value,get writes(){return writes;},get adopted(){return adopted;},get proposed(){return proposed;},get decision(){return decision;},get local(){return local;}};
}
test('individual decisions fail closed on an old server and send stable item indices on a capable server',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});
 await assert.rejects(f.c.decideProposalItems('p',[1],'accepted'),/Server-Aktualisierung/);assert.equal(f.decision,null);
 f.record.capabilities={proposal_items:true};await f.c.refresh();
 await f.c.decideProposalItems('p',[1],'accepted');
 assert.equal(f.decision.id,'p');assert.deepEqual(Array.from(f.decision.indices),[1]);
 assert.equal(f.decision.expected_revision,1);assert.equal(f.decision.decision,'accepted');
});
test('an accepted deletion with an empty server day stays synced and allows a later proposal',async t=>{
 const f=setup(t,{editable:false,auto:true});await f.c.setUser({id:'u'});
 f.record.payload.storage.wochenplan_plan_v10.schedule={'2026-10-19':{}};
 f.set('F4');f.local.storage.wochenplan_plan_v10.schedule={};
 await f.c.refresh();assert.equal(f.c.status.mode,'synced');
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);
 after.schedule['2026-10-19']={one:{code:'F5'}};
 await f.c.proposePlan(before,after,'Neue Schicht',{userId:'u',branchId:'b'});
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
 assert.equal(f.c.status.mode,'synced');assert.equal(f.writes,0);
});
test('a direct editor proposal includes only its transaction and preserves older local drafts',async t=>{
 const f=setup(t,{editable:false,auto:true});await f.c.setUser({id:'u'});
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'LOCAL'}};
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);
 after.schedule['2026-10-19'].one.code='F5';
 await f.c.proposePlan(before,after,'Schichtvorschlag',{userId:'u',branchId:'b'});
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-20'],undefined);
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-20'].one.code,'LOCAL');
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F4');
 assert.equal(f.writes,0);
});
test('a direct proposal rebases over unrelated remote work without creating a local draft',async t=>{
 const f=setup(t,{editable:false,auto:true});await f.c.setUser({id:'u'});
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);after.schedule['2026-10-19'].one.code='F5';
 f.record.revision++;f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'REMOTE'}};
 await f.c.proposePlan(before,after,'Schichtvorschlag',{userId:'u',branchId:'b'});
 assert.equal(f.proposed.expected_revision,2);
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-20'].one.code,'REMOTE');
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F4');
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-20'].one.code,'REMOTE');
 assert.equal(f.c.status.mode,'synced');assert.equal(f.writes,0);
});
test('a direct proposal rejects a changed shift, switched account and empty edit',async t=>{
 const f=setup(t,{editable:false});await f.c.setUser({id:'u'});
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);after.schedule['2026-10-19'].one.code='F5';
 await assert.rejects(f.c.proposePlan(before,after,'Test',{userId:'other',branchId:'b'}),/Konto oder die Filiale/);
 await assert.rejects(f.c.proposePlan(before,after,'Test',{userId:'u',branchId:'other'}),/Konto oder die Filiale/);
 await assert.rejects(f.c.proposePlan(before,before,'Test',{userId:'u',branchId:'b'}),/keine Änderungen/);
 f.record.payload=payload('F6');f.record.revision++;
 await assert.rejects(f.c.proposePlan(before,after,'Test',{userId:'u',branchId:'b'}),/vorgeschlagenen Stelle/);
 assert.equal(f.proposed,null);assert.equal(f.writes,0);assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F4');
});
test('failed direct proposal keeps its candidate available and never writes locally',async t=>{
 const f=setup(t,{editable:false});await f.c.setUser({id:'u'});
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);after.schedule['2026-10-19'].one.code='F5';
 f.offline(true);await assert.rejects(f.c.proposePlan(before,after,'Test',{userId:'u',branchId:'b'}),/offline/);
 assert.equal(after.schedule['2026-10-19'].one.code,'F5');assert.equal(f.writes,0);assert.equal(f.proposed,null);
});
test('a confirmed direct proposal remains successful when only its follow-up read fails',async t=>{
 const f=setup(t,{editable:false});await f.c.setUser({id:'u'});
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);after.schedule['2026-10-19'].one.code='F5';
 let reads=0;f.beforeRead(()=>{if(++reads===2)throw Error('offline after confirmed send');});
 await f.c.proposePlan(before,after,'Test',{userId:'u',branchId:'b'});
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
 assert.equal(f.c.status.mode,'offline');assert.equal(f.writes,0);
});
test('switching account during a direct proposal read prevents submission',async t=>{
 const f=setup(t,{editable:false});await f.c.setUser({id:'u'});
 const before=structuredClone(f.local.storage.wochenplan_plan_v10),after=structuredClone(before);after.schedule['2026-10-19'].one.code='F5';
 f.beforeRead(()=>f.c.setUser(null));
 await assert.rejects(f.c.proposePlan(before,after,'Test',{userId:'u',branchId:'b'}),/Konto oder der Planungsbereich/);
 assert.equal(f.proposed,null);assert.equal(f.writes,0);
});
test('a fresh device selects its sole workplace without replacing its local draft',async t=>{
 const f=setup(t);f.set('F6');await f.c.setUser({id:'u'});
 assert.equal(f.c.status.selected,'b');assert.equal(f.c.status.mode,'compare');assert.equal(f.c.personalActive,false);
 assert.equal(f.writes,0);assert.equal(f.adopted,null);
 await assert.rejects(f.c.select(''),/Filiale auswählen/);
 assert.equal(f.c.status.selected,'b');
});
test('the existing single-account plan is available only before a team workplace exists',async t=>{
 const f=setup(t,{branches:[]});await f.c.setUser({id:'u'});assert.equal(f.c.personalActive,true);
 f.setBranches([{id:'b',name:'Test'}]);await f.c.refresh();
 assert.equal(f.c.status.selected,'b');assert.equal(f.c.personalActive,false);assert.equal(f.writes,0);
});
test('a pending or failed membership lookup cannot activate another online plan',async t=>{
 let entered,release;const started=new Promise(r=>entered=r),gate=new Promise(r=>release=r);
 const f=setup(t,{branches:[],beforeList:async()=>{entered();await gate;}});
 const signingIn=f.c.setUser({id:'u'});await started;assert.equal(f.c.personalActive,false);
 release();await signingIn;assert.equal(f.c.personalActive,true);
 f.offline(true);await f.c.refresh();assert.equal(f.c.personalActive,false);assert.equal(f.c.status.mode,'offline');
});
test('multiple existing workplaces require an explicit choice and never a personal fallback',async t=>{
 const f=setup(t,{branches:[{id:'b',name:'Test'},{id:'other',name:'Andere'}]});await f.c.setUser({id:'u'});
 assert.equal(f.c.status.mode,'choose-branch');assert.equal(f.c.status.selected,null);assert.equal(f.c.personalActive,false);
 await f.c.select('b');assert.equal(f.c.status.selected,'b');assert.equal(f.writes,0);
});
test('shared selection never uploads a differing local plan by itself',async t=>{
 const f=setup(t);f.set('F6');await f.c.setUser({id:'u'});await f.c.select('b');assert.equal(f.c.status.mode,'compare');
 await assert.rejects(f.c.save(),/vergleichen/);assert.equal(f.writes,0);assert.equal(f.adopted,null);
});
test('shared saves use revisions and preserve drafts after another device writes',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');await f.c.save();assert.equal(f.writes,1);
 f.record.revision++;f.record.payload=payload('F6');f.set('F3');await assert.rejects(f.c.save(),/neuer Stand/);
 assert.equal(f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F6');assert.equal(f.adopted,null);
});
test('revoked rights reject a pending local save while preserving it as a proposal',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.record.can_edit=false;
 await assert.rejects(f.c.save(),/Vorschläge/);assert.equal(f.writes,0);await f.c.propose('Test');assert.equal(f.c.status.mode,'draft');
});
test('changes made while a shared save is in flight remain pending',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.beforeSave(()=>f.set('F6'));
 await f.c.save();assert.equal(f.c.status.mode,'draft');assert.equal(f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
});
test('Berlin delegation day boundaries include complete days and DST transitions',t=>{
 const f=setup(t),boundary=f.ctx.WochenplanCollaborationPanel.berlinBoundary;
 assert.equal(boundary('2026-03-29'),'2026-03-28T23:00:00.000Z');assert.equal(boundary('2026-03-29',true),'2026-03-29T22:00:00.000Z');
 assert.equal(boundary('2026-10-25'),'2026-10-24T22:00:00.000Z');assert.equal(boundary('2026-10-25',true),'2026-10-25T23:00:00.000Z');
});
test('explicit replacement is pinned to the preview and rejects a changed local draft',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');const preview=await f.c.compare();
 f.set('F6');await assert.rejects(f.c.save('',true,preview),/seit der Vorschau/);assert.equal(f.writes,0);
});
test('a completed shared request cannot attach its result to a signed-out account',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.beforeSave(()=>f.c.setUser(null));
 await assert.rejects(f.c.save(),/Konto oder der Planungsbereich/);assert.equal(f.c.status.user,null);assert.equal(f.c.status.mode,'signed-out');
});
test('switching accounts during fingerprinting cancels the old shared save before its RPC',async t=>{
 let holdNext=false,entered,release;
 const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
 const crypto={subtle:{digest:async(...args)=>{
  if(holdNext){holdNext=false;entered();await gate;}
  return webcrypto.subtle.digest(...args);
 }}};
 const f=setup(t,{crypto});await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');
 holdNext=true;
 const saving=assert.rejects(f.c.save(),/Konto oder der Planungsbereich/);
 await started;await f.c.setUser({id:'other'});await f.c.select('other-branch');
 release();await saving;
 assert.equal(f.writes,0,'the previous account must not write its draft into the newly selected branch');
 assert.equal(f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F4');
 assert.equal(f.c.status.user.id,'other');assert.equal(f.c.status.selected,'other-branch');
});
test('view-only saves do not create repeated shared revisions or audit events',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');await f.c.save();assert.equal(f.writes,0);
});
test('opening a shared refresh preserves a queued automatic save',async t=>{
 const f=setup(t),timers=new Map();let next=0;
 f.ctx.setTimeout=fn=>{timers.set(++next,fn);return next;};f.ctx.clearTimeout=id=>timers.delete(id);
 await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.c.scheduleSave();assert.equal(timers.size,1);
 await f.c.refresh();assert.equal(timers.size,1,'refresh must reschedule the pending write');
 const written=new Promise(resolve=>f.beforeSave(resolve));[...timers.values()][0]();await written;assert.equal(f.writes,1);
});
test('failed shared saves resume after reconnect when their server base is unchanged',async t=>{
 const f=setup(t),timers=new Map();let next=0;
 f.ctx.setTimeout=fn=>{timers.set(++next,fn);return next;};f.ctx.clearTimeout=id=>timers.delete(id);
 await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.offline(true);
 await assert.rejects(f.c.save(),/offline/);assert.equal(f.writes,0);assert.equal(timers.size,0);
 f.offline(false);await f.c.refresh();assert.equal(timers.size,1,'reconnect must retry an unsaved draft');
 const written=new Promise(resolve=>f.beforeSave(resolve));[...timers.values()][0]();await written;
 assert.equal(f.writes,1);assert.equal(f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
});
test('reconnect does not retry a failed shared save over another device revision',async t=>{
 const f=setup(t),timers=new Map();let next=0;
 f.ctx.setTimeout=fn=>{timers.set(++next,fn);return next;};f.ctx.clearTimeout=id=>timers.delete(id);
 await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.offline(true);
 await assert.rejects(f.c.save(),/offline/);f.offline(false);f.record.revision++;f.record.payload=payload('F6');
 await f.c.refresh();assert.equal(f.c.status.mode,'compare');assert.equal(timers.size,0);assert.equal(f.writes,0);
 assert.equal(f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F6');assert.equal(f.adopted,null);
});
test('reconnect keeps a failed shared save as a draft after editing rights expire',async t=>{
 const f=setup(t),timers=new Map();let next=0;
 f.ctx.setTimeout=fn=>{timers.set(++next,fn);return next;};f.ctx.clearTimeout=id=>timers.delete(id);
 await f.c.setUser({id:'u'});await f.c.select('b');f.set('F5');f.offline(true);
 await assert.rejects(f.c.save(),/offline/);f.offline(false);f.record.can_edit=false;
 await f.c.refresh();assert.equal(f.c.status.mode,'draft');assert.equal(timers.size,0);assert.equal(f.writes,0);assert.equal(f.adopted,null);
});

test('clean linked devices follow newer shared plans without a reload or a write',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});
 f.record.revision=2;f.record.payload=payload('F6');await f.c.refresh();
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F6');
 assert.equal(f.c.status.mode,'synced');assert.equal(f.writes,0);
});
test('an open editor defers auto adoption until it is safe',async t=>{
 const f=setup(t,{auto:true});await f.c.setUser({id:'u'});f.canApply(false);
 f.record.revision=2;f.record.payload=payload('F6');await f.c.refresh();assert.equal(f.adopted,null);
 f.canApply(true);await f.c.refresh();assert.equal(f.c.status.mode,'synced');assert.ok(f.adopted);
});
test('unsent local proposals survive newer remote changes and are never uploaded automatically',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});f.set('F5');
 f.record.revision=2;f.record.payload=payload('F6');await f.c.refresh();
 assert.equal(f.adopted,null);assert.equal(f.writes,0);
 await assert.rejects(f.c.propose('Tausch'),/geändert/);assert.equal(f.proposed,null);
});
test('submission separates the proposal and restores the canonical shared plan',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});f.set('F5');
 await f.c.propose('Tausch');
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F4');
 assert.equal(f.c.status.mode,'synced');assert.equal(f.writes,0);
 f.record.revision++;f.record.payload=payload('F6');await f.c.refresh();
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F6');
});
test('a stale proposal rebases only its own changes over unrelated newer work',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});f.set('F5');
 f.record.revision=2;f.record.payload.storage.wochenplan_plan_v10.salesByDate={'2026-10-20':123};await f.c.refresh();
 await f.c.propose('Tausch');assert.equal(f.proposed.expected_revision,2);
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.salesByDate['2026-10-20'],123);
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
});
test('failed submission retains the full unsent draft',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});f.set('F5');f.offline(true);
 await assert.rejects(f.c.propose('Tausch'),/offline/);assert.equal(f.adopted,null);assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
});
test('local edits during a remote read prevent auto adoption',async t=>{
 const f=setup(t,{auto:true});await f.c.setUser({id:'u'});f.record.revision=2;f.record.payload=payload('F6');
 f.beforeRead(()=>f.set('F5'));await f.c.refresh();assert.equal(f.adopted,null);
});
test('typing another change during submission never discards the newer local draft',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});f.set('F5');
 f.beforeRead(()=>{f.beforeRead(null);f.set('F6');});await f.c.propose('Tausch');
 assert.equal(f.proposed.payload.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F5');
 assert.equal(f.local.storage.wochenplan_plan_v10.schedule['2026-10-19'].one.code,'F6');assert.equal(f.adopted,null);
});

test('proposal review attaches timestamps to the matching open shift and isolates old leftovers', t => {
 const {ctx}=setup(t);
 const path=['storage','wochenplan_plan_v10'];
 const stamp={path:[...path,'monthlyPlanBaselines','2026-10','changeTimestamps','2026-10-19::one']};
 const shift={path:[...path,'schedule','2026-10-19','one']};
 const unrelated={path:[...path,'monthlyPlanBaselines','2026-10','changeTimestamps','2026-10-19::two']};
 const baseline={path:[...path,'monthlyPlanBaselines','2026-10','entries']};
 const proposal={status:'pending',changes:[stamp,shift,unrelated,baseline]};
 const review=ctx.WochenplanProposals.reviewItems(proposal);
 assert.deepEqual(Array.from(review.visible,i=>Array.from(i.indices)),[[1,0],[3]]);
 assert.deepEqual(Array.from(review.leftoverIndices),[2]);

 proposal.changes[1]={...shift,decision:'rejected'};
 const legacy=ctx.WochenplanProposals.reviewItems(proposal);
 assert.deepEqual(Array.from(legacy.leftoverIndices),[0,2]);
 assert.equal(legacy.visible[0].status,'rejected');
 assert.deepEqual(Array.from(legacy.visible[0].indices),[1]);
});

// --- Zusammenführen statt Nachfragen -------------------------------------------------
const day=(f,iso)=>f.local.storage.wochenplan_plan_v10.schedule[iso];
const remoteDay=(f,iso)=>f.record.payload.storage.wochenplan_plan_v10.schedule[iso];
function manualTimers(f){const timers=new Map();let next=0;f.ctx.setTimeout=fn=>{timers.set(++next,fn);return next;};f.ctx.clearTimeout=id=>timers.delete(id);return timers;}
async function runSave(f,timers){const written=new Promise(resolve=>f.beforeSave(resolve));[...timers.values()].at(-1)();await written;await new Promise(resolve=>setImmediate(resolve));}

test('a save whose answer got lost does not turn later edits into a conflict',async t=>{
 const f=setup(t),timers=manualTimers(f);await f.c.setUser({id:'u'});await f.c.select('b');
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'A'}};
 // Der Server speichert, aber die Antwort kommt auf dem Handy nie an.
 f.beforeSave(()=>{throw Error('offline');});
 await assert.rejects(f.c.save());assert.equal(f.writes,1);assert.equal(f.record.revision,2);
 f.beforeSave(null);
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-21']={one:{code:'B'}};
 await f.c.refresh();
 assert.equal(f.c.status.mode,'draft','eigene Folgeänderung ist ein Entwurf, kein Konflikt');
 assert.equal(timers.size,1,'der Entwurf wird von selbst gesichert');
 await runSave(f,timers);
 assert.equal(f.writes,2);assert.equal(f.record.revision,3);
 assert.equal(remoteDay(f,'2026-10-20').one.code,'A');assert.equal(remoteDay(f,'2026-10-21').one.code,'B');
 assert.equal(f.adopted,null,'das Gerät musste nichts übernehmen');
});
test('a lost answer without further edits simply becomes synced',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'A'}};
 f.beforeSave(()=>{throw Error('offline');});await assert.rejects(f.c.save());f.beforeSave(null);
 await f.c.refresh();assert.equal(f.c.status.mode,'synced');assert.equal(f.writes,1);
});
test('unrelated changes from another device are merged with the own draft',async t=>{
 const f=setup(t,{auto:true}),timers=manualTimers(f);await f.c.setUser({id:'u'});
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'MINE'}};
 f.record.revision=2;f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-22']={one:{code:'REMOTE'}};
 await f.c.refresh();
 assert.equal(f.c.status.mode,'draft');
 assert.equal(day(f,'2026-10-20').one.code,'MINE');assert.equal(day(f,'2026-10-22').one.code,'REMOTE');
 assert.equal(day(f,'2026-10-19').one.code,'F4');
 await runSave(f,timers);
 assert.equal(f.record.revision,3);
 assert.equal(remoteDay(f,'2026-10-20').one.code,'MINE');assert.equal(remoteDay(f,'2026-10-22').one.code,'REMOTE');
});
test('a merge waits while an input is open and never overwrites it',async t=>{
 const f=setup(t,{auto:true}),timers=manualTimers(f);await f.c.setUser({id:'u'});
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'MINE'}};
 f.record.revision=2;f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-22']={one:{code:'REMOTE'}};
 f.canApply(false);await f.c.refresh();
 assert.equal(f.c.status.mode,'draft');assert.match(f.c.status.message,/sobald deine Eingabe abgeschlossen ist/);
 assert.equal(f.adopted,null);assert.equal(timers.size,0,'ohne neue Grundlage wird nichts hochgeladen');assert.equal(f.writes,0);
 assert.equal(day(f,'2026-10-22'),undefined);
 f.canApply(true);await f.c.refresh();
 assert.equal(day(f,'2026-10-20').one.code,'MINE');assert.equal(day(f,'2026-10-22').one.code,'REMOTE');assert.equal(timers.size,1);
});
test('a clean device with an open input waits for the newer shared plan instead of asking',async t=>{
 const f=setup(t,{auto:true});await f.c.setUser({id:'u'});f.canApply(false);
 f.record.revision=2;f.record.payload=payload('F6');await f.c.refresh();
 assert.equal(f.c.status.mode,'draft');assert.equal(f.adopted,null);
 // Die Eingabe wird gespeichert und betrifft einen anderen Tag: beides bleibt erhalten.
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'MINE'}};
 f.canApply(true);await f.c.refresh();
 assert.equal(day(f,'2026-10-19').one.code,'F6');assert.equal(day(f,'2026-10-20').one.code,'MINE');
 assert.notEqual(f.c.status.mode,'compare');
});
test('different changes to the same shift still ask the user',async t=>{
 const f=setup(t,{auto:true});await f.c.setUser({id:'u'});f.set('F5');
 f.record.revision=2;f.record.payload=payload('F6');await f.c.refresh();
 assert.equal(f.c.status.mode,'compare');assert.equal(f.adopted,null);assert.equal(f.writes,0);
 assert.equal(day(f,'2026-10-19').one.code,'F5');
});
test('without edit rights nothing is merged or uploaded',async t=>{
 const f=setup(t,{auto:true,editable:false});await f.c.setUser({id:'u'});
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'MINE'}};
 f.record.revision=2;f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-22']={one:{code:'REMOTE'}};
 await f.c.refresh();assert.equal(f.c.status.mode,'compare');assert.equal(f.adopted,null);assert.equal(f.writes,0);
});
test('a device that cannot apply a merged plan keeps asking',async t=>{
 const f=setup(t);await f.c.setUser({id:'u'});await f.c.select('b');
 f.local.storage.wochenplan_plan_v10.schedule['2026-10-20']={one:{code:'MINE'}};
 f.record.revision=2;f.record.payload.storage.wochenplan_plan_v10.schedule['2026-10-22']={one:{code:'REMOTE'}};
 await f.c.refresh();assert.equal(f.c.status.mode,'compare');assert.equal(f.writes,0);
});
