const { checkPlanningLayout } = require('./browser-planning-layout');
const { choosePlanningQuickShift } = require('./browser-planning-helpers');
// Actual week controls, synthetic data only. No external service or credentials.
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');
const {chromium, webkit} = require('playwright');
const day='2026-10-20';
const fixture={backupVersion:2,storage:{
 wochenplan_master_v10:{employees:[{id:'a',name:'Test Alpha',roleKey:'TZ20',target:'20:00',manualMonthActualMinutes:{'2026-10':600}},{id:'b',name:'Test Beta',roleKey:'TZ20',target:'20:00'},{id:'c',name:'Test Gamma',roleKey:'GFB',target:'9:30'}]},
 wochenplan_plan_v10:{weekFrom:'2026-10-19',weekTo:'2026-10-25',schedule:{[day]:{a:{type:'shift',code:'F4',start:'09:00',end:'13:00',minutes:240,pause:0},b:{type:'shift',code:'L5',start:'14:00',end:'19:00',minutes:300,pause:0}},'2026-10-23':Object.fromEntries(['a','b','c'].map(id=>[id,{type:'off',status:'off',code:'FR',label:'FR',minutes:0}]))},absences:[],salesByDate:{[day]:500},monthlyPlanBaselines:{}},
 wochenplan_ui_v10:{currentView:'week',teamCollapsed:true}}};
async function main(){
 const root=process.cwd(),server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+(req.url.split('?')[0]==='/'?'/index.html':req.url.split('?')[0]));
  if(!file.startsWith(root+path.sep)||file.includes('/node_modules/')||file.includes('/.git/'))return res.writeHead(403).end();
  fs.readFile(file,(error,body)=>{if(error)return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html');res.end(body)});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port;
 const engine=process.env.BROWSER_ENGINE==='webkit'?webkit:chromium;
 const browser=await engine.launch({executablePath:process.env.BROWSER_EXECUTABLE||undefined,args:engine===chromium?['--no-sandbox']:[]});
 try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:844}});
  await context.route('https://**/*',route=>route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  const ready=()=>page.waitForFunction(()=>window.__APP_BOOT_OK__===true);
  await page.clock.setFixedTime(new Date('2026-10-01T08:00:00Z'));
  await page.goto(url);await ready();
  await page.locator('#btnDataPanel').click();
  await Promise.all([page.waitForEvent('load'),page.locator('#backupFileInput').setInputFiles({name:'synthetic-planning.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))})]);await ready();
  // Old plan dates must not select the startup month or week.
  await page.evaluate(()=>{const plan=JSON.parse(localStorage.getItem('wochenplan_plan_v10'));plan.weekFrom='2026-09-01';plan.weekTo='2026-09-06';localStorage.setItem('wochenplan_plan_v10',JSON.stringify(plan))});
  const storedBeforeStartup=await page.evaluate(()=>localStorage.getItem('wochenplan_plan_v10'));
  await page.clock.setFixedTime(new Date('2026-10-28T08:00:00Z'));
  await page.reload();await ready();
  assert.match(await page.locator('#title').innerText(),/Oktober 2026/);
  assert.match(await page.locator('#weeks button.on').innerText(),/26\.10/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('wochenplan_plan_v10')),storedBeforeStartup);
  await page.locator('#next').click();
  assert.match(await page.locator('#title').innerText(),/November 2026/);
  await page.reload();await ready();
  assert.match(await page.locator('#title').innerText(),/Oktober 2026/);
  assert.match(await page.locator('#weeks button.on').innerText(),/26\.10/);
  await page.clock.setFixedTime(new Date('2026-10-01T08:00:00Z'));
  await page.reload();await ready();
  const week=async()=>{await page.locator('#weeks button').filter({hasText:'19.10'}).click()};await week();
  const cell=(id,date=day)=>page.locator(`.cell[data-eid="${id}"][data-day="${date}"]`);
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('wochenplan_plan_v10')));
  async function toggleTeam() {
    const desktop = page.locator('#btnToggleTeam');
    if (await desktop.isVisible()) await desktop.click();
    else {
      await page.locator('#btnMoreActions').click();
      await page.locator('[data-forward-target="btnToggleTeam"]').click();
    }
  }
  // Change the actual team form while Planning 2 remains mounted.
  await toggleTeam();
  // Am Handy stehen Eintritt und Austritt erst nach dem Aufklappen der Karte.
  const showTeamDates = async () => { const row = page.locator('.teamRow').nth(2); if (!(await row.locator('input[type="month"]').nth(1).isVisible())) await row.locator('.teamDetailsToggle').click(); };
  await showTeamDates();
  const exit = page.locator('.teamRow').nth(2).locator('input[type="month"]').nth(1);
  await exit.fill('2026-09'); await exit.blur();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('wochenplan_master_v10')).employees[2].activeToMonth==='2026-09');
  await page.waitForFunction(()=>document.querySelectorAll('.cell[data-eid="c"]').length===0);
  const history = JSON.stringify((await read()).schedule);
  await page.locator('#prev').click();
  assert.ok(await page.locator('.cell[data-eid="c"]').count()>0, 'Departed person remains visible in historical September');
  await page.locator('#next').click();
  assert.equal(await page.locator('.cell[data-eid="c"]').count(),0);
  await page.reload(); await ready(); await week();
  assert.equal(await page.locator('.cell[data-eid="c"]').count(),0, 'Departure survives reload');
  assert.equal(JSON.stringify((await read()).schedule),history);
  if (await page.locator('#teamSection').evaluate(el=>el.classList.contains('hidden'))) await toggleTeam();
  await showTeamDates();
  await page.locator('.teamRow').nth(2).locator('input[type="month"]').nth(1).fill('');
  await page.locator('.teamRow').nth(2).locator('input[type="month"]').nth(1).blur();
  await page.waitForFunction(()=>document.querySelectorAll('.cell[data-eid="c"]').length>0);
  await toggleTeam();
  // A second block stays separate in the plan, but becomes a pause gap on the MEP sheet.
  await cell('a').click();
  await page.locator('#editorMoreOptions > summary').click();
  await page.locator('#specialWorkEditor > summary').click();
  await page.locator('#specialWorkStart').fill('19:10');
  await page.locator('#specialWorkEnd').fill('21:00');
  await page.locator('#specialWorkNote').fill('Umbau');
  await page.locator('#saveSpecialWork').click();
  await page.locator('#editorOverlay').waitFor({state:'hidden'});
  assert.match(await cell('a').innerText(), /09:00–13:00 \/ 19:10–21:00/);
  assert.match(await cell('a').innerText(), /5:50 h/);
  const mep = () => page.evaluate(date => getMepResolvedDayContent(state.employees.find(e => e.id === 'a'), date), day);
  const expected = {start:'09:00',end:'21:00',pause:'13:00–19:10',sum:'5:50',
    pauseTooltip:'Pause gesamt: 370 Minuten · Lücke 13:00–19:10'};
  assert.deepEqual(await mep(), expected);
  await page.reload();await ready();await week();
  assert.deepEqual(await mep(), expected);
  await cell('a').click();
  await page.locator('#editorMoreOptions > summary').click();
  await page.locator('#specialWorkPause').fill('15');
  await page.locator('#saveSpecialWork').click();
  await page.locator('#editorOverlay').waitFor({state:'hidden'});
  assert.deepEqual(await mep(), {...expected,pause:'6:25 h',sum:'5:35',
    pauseTooltip:'Pause gesamt: 385 Minuten · Lücke 13:00–19:10'});
  await cell('a').click();
  await page.locator('#editorMoreOptions > summary').click();
  await page.locator('#removeSpecialWork').click();
  await page.locator('#editorOverlay').waitFor({state:'hidden'});
  assert.equal((await read()).schedule[day].a.specialWork,undefined);
  assert.equal((await mep()).sum,'4:00');
  const specialOnlyDate = '2026-10-21';
  await cell('a',specialOnlyDate).click();
  await page.locator('#editorMoreOptions > summary').click();
  await page.locator('#specialWorkEditor > summary').click();
  await page.locator('#specialWorkStart').fill('07:00');
  await page.locator('#specialWorkEnd').fill('10:00');
  await page.locator('#saveSpecialWork').click();
  await page.locator('#editorOverlay').waitFor({state:'hidden'});
  assert.match(await cell('a',specialOnlyDate).innerText(), /07:00–10:00/);
  const beforeOverlap = await read();
  await cell('a',specialOnlyDate).click();
  await choosePlanningQuickShift(page,'F4');
  await page.locator('#toast').filter({hasText:'überschneiden'}).waitFor();
  assert.deepEqual(await read(),beforeOverlap);
  await page.locator('#closeEditor').click();
  await cell('a',specialOnlyDate).click();
  await page.locator('#editorMoreOptions > summary').click();
  await page.locator('#removeSpecialWork').click();
  await page.locator('#editorOverlay').waitFor({state:'hidden'});
  assert.equal((await read()).schedule[specialOnlyDate]?.a,undefined);
  const before=await read();
  // A fresh cell starts with choices only. Conditional fields must remain
  // visually hidden even though their CSS normally uses display:flex.
  await cell('a','2026-10-21').click();
  assert.equal(await page.locator('#editType').inputValue(),'');
  assert.equal(await page.locator('#editorMoreOptions').getAttribute('open'),null);
  for(const id of ['editStartField','editWorkField','editCheckoutField','editBranchField','editAbsenceFromField','editAbsenceToField','saveCustom'])
    assert.equal(await page.locator('#'+id).isVisible(),false,id+' hidden before choosing');
  assert.deepEqual(await page.locator('[aria-labelledby="editorStandardLabel"] > button, [aria-labelledby="editorStandardLabel"] > details > summary').allTextContents(),['Früh','Spät','Ganz','Frei']);
  assert.deepEqual(await page.locator('[aria-labelledby="editorSpecialLabel"] > button').allTextContents(),['Flex','Aushilfe','Urlaub','Krank']);
  const fields=['editCheckoutField','editStartField','editWorkField','editComputedEndField','editSixBreakField','editBranchField','editAbsenceFromField','editAbsenceToField'];
  for(const [kind,visible] of [['FLEX',['editStartField','editWorkField','editComputedEndField','editSixBreakField']],['AH',['editStartField','editWorkField','editComputedEndField','editSixBreakField','editBranchField']],['U',['editAbsenceFromField','editAbsenceToField']],['K',['editAbsenceFromField','editAbsenceToField']],['G',['editCheckoutField']]]){
    await choosePlanningQuickShift(page,kind);
    for(const id of fields)assert.equal(await page.locator('#'+id).isVisible(),visible.includes(id),kind+': '+id);
    assert.equal(await page.locator('[data-quick="'+kind+'"]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#saveCustom').isVisible(),true);
    if(kind==='FLEX'||kind==='AH'){assert.equal(await page.locator('#editStart').inputValue(),'09:00');assert.equal(await page.locator('#editComputedEnd').innerText(),'15:00')}
    assert.deepEqual(await read(),before,'Choosing a mode must not persist');
    if(kind==='U'||kind==='K'){await page.locator('#editAbsenceTo').fill('2026-10-24')}
    const draft=await page.locator('#editorOverlay input, #editorOverlay select').evaluateAll(els=>els.map(el=>[el.id,el.value]));
    await choosePlanningQuickShift(page,kind);
    assert.equal(await page.locator('#editType').inputValue(),'');
    for(const id of fields)assert.equal(await page.locator('#'+id).isVisible(),false,kind+': collapsed '+id);
    assert.equal(await page.locator('#saveCustom').isVisible(),false);
    assert.equal(await page.locator('[data-quick="'+kind+'"]').getAttribute('aria-pressed'),'false');
    assert.deepEqual(await read(),before,'Collapsing must not persist');
    await choosePlanningQuickShift(page,kind);
    assert.deepEqual(await page.locator('#editorOverlay input, #editorOverlay select').evaluateAll(els=>els.map(el=>[el.id,el.value])),draft,'Draft retained after reopening '+kind);

  }
  // Edited values survive repeated toggling, and only explicit save writes them.
  await page.locator('#editCheckout').selectOption('19:10');
  await choosePlanningQuickShift(page,'G');await choosePlanningQuickShift(page,'G');
  assert.equal(await page.locator('#editCheckout').inputValue(),'19:10');
  await choosePlanningQuickShift(page,'AH');
  await page.locator('#editStart').selectOption('10:00');
  await page.locator('#editBranch').fill('Kiel');
  await choosePlanningQuickShift(page,'AH');await choosePlanningQuickShift(page,'AH');
  assert.equal(await page.locator('#editStart').inputValue(),'10:00');
  assert.equal(await page.locator('#editBranch').inputValue(),'Kiel');
  await page.locator('#saveCustom').click();
  assert.equal((await read()).schedule['2026-10-21'].a.branch,'Kiel');
  await page.locator('#planningUndo').click();assert.deepEqual(await read(),before);
  await cell('a').click();await choosePlanningQuickShift(page,'F5');
  assert.equal((await read()).schedule[day].a.code,'F5');
  assert.equal(await page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem('wochenplan_save_journal_v1')).previous.wochenplan_plan_v10).schedule['2026-10-20'].a.code),'F4');
  assert.equal(await page.locator('#toast').isVisible(),true);
  // Am Handy liegt die Meldung über der Wochenauswahl; sie darf weder mitscrollen noch das Raster verdecken.
  assert.notEqual(await page.locator('#toast').evaluate(el=>getComputedStyle(el).position),'fixed');
  assert.equal(await page.locator('#planningFeedbackSlot #toast').count(),1);
  const feedbackGeometry=await page.evaluate(()=>({bottom:document.getElementById('toast').getBoundingClientRect().bottom,tableTop:document.querySelector('#planning2View .table').getBoundingClientRect().top}));
  assert.ok(feedbackGeometry.bottom<=feedbackGeometry.tableTop,'Save feedback must not cover the table');
  await page.locator('#toast button').click();assert.deepEqual(await read(),before);
  // The next cell can be opened immediately, while save feedback is active.
  await cell('a').click();await choosePlanningQuickShift(page,'F5');
  await cell('a','2026-10-21').click();
  assert.equal(await page.locator('#editorOverlay').isVisible(),true);
  assert.equal(await page.locator('#toast').isVisible(),false,'Previous success must not cover the next editor');
  await page.locator('#closeEditor').click();
  await page.locator('#planningUndo').click();assert.deepEqual(await read(),before);
  await cell('a','2026-10-21').click();await page.locator('#editorMoreOptions > summary').click();await page.locator('#editFavorites [data-favorite]').first().click();
  assert.ok((await read()).schedule['2026-10-21'].a);await page.locator('#planningUndo').click();
  await cell('a').click();await page.locator('#editorMoreOptions > summary').click();await page.locator('#multiEntry').click();await cell('a','2026-10-21').click();
  assert.ok((await read()).schedule['2026-10-21'].a);await page.locator('#planning2MultiStop').click();await page.locator('#planningUndo').click();
  await cell('a').click();await page.locator('#editorMoreOptions > summary').click();await page.locator('#swapEntry').click();await page.locator('#transferTarget').selectOption('b');await page.locator('#confirmTransfer').click();
  assert.equal((await read()).schedule[day].a.start,'14:00');await page.locator('#planningUndo').click();assert.deepEqual(await read(),before);
  await cell('a').click();await page.locator('#editorMoreOptions > summary').click();await page.locator('#moveEntry').click();await page.locator('#transferTarget').selectOption('c');await page.locator('#confirmTransfer').click();
  assert.equal((await read()).schedule[day].a,undefined);assert.ok((await read()).schedule[day].c);await page.locator('#planningUndo').click();assert.deepEqual(await read(),before);
  await page.locator('#createBaseline').click();assert.ok((await read()).monthlyPlanBaselines['2026-10']);await page.locator('#planningUndo').click();assert.deepEqual(await read(),before);
  await page.locator('#grid [data-hours-person="a"]').click();assert.equal(await page.locator('#hourBreakdownDialog').isVisible(),true);
  // Schichtplan nur dieser Person: Woche (6 Tage) und Monat, mit Text zum Weitergeben.
  assert.equal(await page.locator('#personScheduleWeek').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#personScheduleList li').count(),6);
  assert.match(await page.locator('#personScheduleRange').innerText(),/^Woche \d\d\.\d\d\. bis \d\d\.\d\d\.$/);
  await page.locator('#personScheduleMonth').click();assert.equal(await page.locator('#personScheduleMonth').getAttribute('aria-pressed'),'true');
  assert.ok(await page.locator('#personScheduleList li').count()>=24);assert.match(await page.locator('#personScheduleSummary').innerText(),/Schicht(en)? · \d+:\d\d h/);
  await page.evaluate(()=>{window.__sharedText=null;navigator.share=async data=>{window.__sharedText=data.text}});await page.locator('#personScheduleShare').click();
  await page.waitForFunction(()=>typeof window.__sharedText==='string');assert.match(await page.evaluate(()=>window.__sharedText),/^Schichtplan .+\nMonat \d\d\/\d{4}\n/);
  assert.match(await page.locator('#hourBreakdownValues').innerText(),/10:00/);assert.match(await page.locator('#hourBreakdownExplanation').innerText(),/ersetzt/);await page.locator('#closeHourBreakdown').click();
  // An eligible future gap with a closing team and next-day opener already in place.
  const proposalFixture=structuredClone(fixture), proposalPlan=proposalFixture.storage.wochenplan_plan_v10;
  proposalPlan.schedule[day].b={type:'shift',code:'G',start:'08:55',end:'19:10',minutes:540,pause:70};
  proposalPlan.schedule[day].c={type:'shift',code:'L4',start:'15:00',end:'19:10',minutes:240,pause:10};
  proposalPlan.schedule['2026-10-21']={b:{type:'shift',code:'F4',start:'08:55',end:'12:55',minutes:240,pause:0}};
  await page.locator('#btnDataPanel').click();
  await Promise.all([page.waitForEvent('load'),page.locator('#backupFileInput').setInputFiles({name:'synthetic-proposals.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(proposalFixture))})]);await ready();await week();
  await page.locator('#planningWarnings summary').click();assert.ok(await page.locator('#planningWarningList button').count()>0);
  // Automatische Vorschläge sind abgeschaltet: kein Schalter, keine Vorschlagsknöpfe im Raster.
  assert.equal(await page.locator('#planningSuggestionsToggle').count(),0);
  assert.equal(await page.locator('[data-targeted-day]').count(),0);
  // Tagesbild: Tag antippen zeigt einen Balken pro eingeplanter Person und ändert nichts am Plan.
  const beforeDayTimeline=JSON.stringify(await read());
  await page.locator('[data-day-timeline="'+day+'"]').click();assert.equal(await page.locator('#dayTimelineOverlay').isVisible(),true);
  assert.ok(await page.locator('#dayTimelineBody .dayTimelineBar').count()>0);assert.match(await page.locator('#dayTimelineTitle').innerText(),/Tagesbild · Di 20\.10\./);
  // Früherer Ladenschluss für einen einzelnen Tag: speichern, nach dem Neuzeichnen sichtbar, wieder zurückstellen.
  const storedClosing=()=>page.evaluate(day=>JSON.parse(localStorage.getItem('wochenplan_plan_v10')).dayClosings?.[day]??null,day);
  await page.locator('#dayClosingSelect').selectOption('14:00');await page.waitForFunction(day=>JSON.parse(localStorage.getItem('wochenplan_plan_v10')).dayClosings?.[day]==='14:00',day);
  assert.equal(await page.locator('#dayClosingSelect').inputValue(),'14:00');assert.equal(await page.locator('#dayTimelineOverlay').isVisible(),true);
  await page.locator('#dayClosingSelect').selectOption('');await page.waitForFunction(day=>!JSON.parse(localStorage.getItem('wochenplan_plan_v10')).dayClosings?.[day],day);
  assert.equal(await storedClosing(),null);assert.equal(await page.locator('#dayClosingSelect').inputValue(),'');
  await page.keyboard.press('Escape');assert.equal(await page.locator('#dayTimelineOverlay').isVisible(),false);
  assert.equal(JSON.stringify(await read()),beforeDayTimeline);
  // Woche kopieren: nur Arbeitsschichten, nichts überschreiben, vollständig rücknehmbar.
  const beforeWeekCopy=await read();
  await page.locator('#openWeekCopy').click();assert.equal(await page.locator('#weekCopyOverlay').isVisible(),true);
  assert.equal(await page.locator('#weekCopyTarget').inputValue(),'2026-10-26');assert.match(await page.locator('#weekCopyPreview').innerText(),/kopiert/);
  await page.locator('#confirmWeekCopy').click();assert.equal(await page.locator('#weekCopyOverlay').isVisible(),false);
  const afterWeekCopy=await read();
  for(const [employeeId,entry] of Object.entries(beforeWeekCopy.schedule[day])){if(entry.type!=='shift')continue;assert.equal(afterWeekCopy.schedule['2026-10-27'][employeeId].start,entry.start);assert.equal(afterWeekCopy.schedule['2026-10-27'][employeeId].end,entry.end)}
  assert.deepEqual(afterWeekCopy.schedule[day],beforeWeekCopy.schedule[day],'Die Quellwoche bleibt unverändert');
  assert.match(await page.locator('#toast').innerText(),/nach 26\.10\.–31\.10\. kopiert/);
  await page.locator('#planningUndo').click();assert.deepEqual(await read(),beforeWeekCopy);await week();
  // Ersatz bei Ausfall: Krank auf eine geplante Schicht bietet freie Personen an; Übernehmen trägt dieselbe Schicht ein.
  const storageBeforeCover=await page.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
  const lostShift=(await read()).schedule['2026-10-21'].b;
  await cell('b','2026-10-21').click();await page.locator('#editorOverlay [data-quick="K"]').click();await page.locator('#saveCustom').click();
  assert.equal(await page.locator('#coverOverlay').isVisible(),true);assert.match(await page.locator('#coverTitle').innerText(),/Ersatz für Test Beta/);
  assert.ok((await page.locator('#coverSub').innerText()).startsWith('Mi 21.10. · '+lostShift.start+'–'+lostShift.end));
  assert.match(await page.locator('#coverList .coverRow').first().innerText(),/Test Alpha/,'Teilzeit mit offenen Wochenstunden steht vor GFB');
  assert.equal(await page.locator('#coverList .coverRow').count(),2);
  await page.locator('[data-cover-apply]').first().click();assert.equal(await page.locator('#coverOverlay').isVisible(),false);
  const coveredPlan=await read();
  // Die Speicherregeln dürfen den Beginn anpassen (08:55 nur für den Öffner laut Vortag); das Ende bleibt.
  assert.equal(coveredPlan.schedule['2026-10-21'].a.type,'shift');assert.equal(coveredPlan.schedule['2026-10-21'].a.end,lostShift.end);
  assert.equal(coveredPlan.schedule['2026-10-21'].b,undefined);assert.ok(coveredPlan.absences.some(item=>item.employeeId==='b'&&item.type==='sick'&&item.from==='2026-10-21'));
  assert.match(await page.locator('#toast').innerText(),/Test Alpha übernimmt die Schicht/);
  await page.locator('#planningUndo').click();assert.equal((await read()).schedule['2026-10-21'].a,undefined,'Rückgängig nimmt nur den Ersatz zurück');
  // Ohne Schicht am Tag öffnet sich keine Ersatzsuche.
  await cell('c','2026-10-22').click();await page.locator('#editorOverlay [data-quick="K"]').click();await page.locator('#saveCustom').click();
  assert.equal(await page.locator('#coverOverlay').isVisible(),false);
  await page.evaluate(data=>{localStorage.clear();for(const [key,value] of Object.entries(JSON.parse(data)))localStorage.setItem(key,value)},storageBeforeCover);
  await page.reload();await ready();await week();
  await page.locator('#btnDataPanel').click();await page.locator('[data-data-target="cloudTitle"]').click();
  assert.equal(await page.locator('#cloudTitle').evaluate(el=>document.activeElement===el),true);await page.locator('#btnCloseData').click();
  // Same-browser stale editor: a newer journaled save must not be lost.
  await cell('a').click();await page.evaluate(()=>{state.salesByDate['2026-10-20']=900;saveAppState()});
  await choosePlanningQuickShift(page,'F6');assert.equal((await read()).salesByDate[day],900);assert.equal((await read()).schedule[day].a.code,'F4');
  assert.match(await page.locator('#toast').innerText(),/inzwischen geändert/);await page.locator('#closeEditor').click();
  // Quota failure leaves editor open with no success toast and keeps all bytes.
  const safe=JSON.stringify(await read());await cell('a').click();await page.evaluate(()=>{window.__originalSet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Synthetic quota','QuotaExceededError')}});
  await choosePlanningQuickShift(page,'F5');assert.equal(JSON.stringify(await read()),safe);assert.equal(await page.locator('#editorOverlay').isVisible(),true);
  assert.match(await page.locator('#toast').innerText(),/Gerätespeicher|Speichern/);assert.equal(await page.locator('#editorOverlay #toast').isVisible(),true);assert.equal(await page.locator('#toast').evaluate(el=>getComputedStyle(el).position),'static');await page.evaluate(()=>{Storage.prototype.setItem=window.__originalSet});await page.locator('#closeEditor').click();
  await page.reload();await ready();await week();assert.equal((await read()).salesByDate[day],900);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  await context.close();
  await checkPlanningLayout(browser,url,fixture);
  // Real service worker coverage (the other online smokes intentionally block it).
  const offline=await browser.newContext({serviceWorkers:'allow',viewport:{width:390,height:844}});
  await offline.route('https://**/*',route=>route.abort());
  const offlinePage=await offline.newPage();await offlinePage.clock.setFixedTime(new Date('2026-10-01T08:00:00Z'));offlinePage.on('dialog',dialog=>dialog.accept());offlinePage.on('pageerror',error=>errors.push(error.message));
  await offlinePage.goto(url);await offlinePage.waitForFunction(()=>window.__APP_BOOT_OK__===true);
  await offlinePage.waitForFunction(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.active),null,{timeout:20000});
  // The app reloads itself on the initial controllerchange. Do not start a
  // competing navigation before that reload has settled (especially WebKit).
  await offlinePage.waitForFunction(()=>window.__APP_BOOT_OK__===true&&Boolean(navigator.serviceWorker.controller));
  await offlinePage.waitForLoadState('networkidle');
  await offlinePage.locator('#btnDataPanel').click();
  await Promise.all([offlinePage.waitForEvent('load'),offlinePage.locator('#backupFileInput').setInputFiles({name:'offline-synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))})]);await offlinePage.waitForFunction(()=>window.__APP_BOOT_OK__===true);
  await offline.setOffline(true);await offlinePage.reload();await offlinePage.waitForFunction(()=>window.__APP_BOOT_OK__===true);
  await offlinePage.locator('#weeks button').filter({hasText:'19.10'}).click();await offlinePage.locator('.cell[data-eid="a"][data-day="2026-10-20"]').click();await choosePlanningQuickShift(offlinePage,'F5');
  await offlinePage.reload();await offlinePage.waitForFunction(()=>window.__APP_BOOT_OK__===true);
  assert.equal(await offlinePage.evaluate(()=>state.schedule['2026-10-20'].a.code),'F5');
  assert.deepEqual(errors,[]);await offline.close();
  console.log('Planning controls passed: journal, undo, favorite, multi, swap, move, baseline, hours, warnings, lazy suggestions, navigation, stale editor and quota failure.');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
}
main().catch(error=>{console.error(error);process.exitCode=1});
