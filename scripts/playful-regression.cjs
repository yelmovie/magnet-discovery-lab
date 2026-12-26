// Isolated browser contexts only. Navigation hook never supplies completion evidence.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { assembleMailbox } = require('./browser-mailbox.cjs');
const fs = require('node:fs');
const out = process.env.TEST_OUT || 'test-results/playful-20261028';
fs.mkdirSync(out, { recursive: true });
const base = process.env.TEST_URL || 'http://127.0.0.1:5173/';
const results = [];
let browser, page;
const check = name => { results.push({ name, status: 'pass' }); console.log('PASS ' + name); };
const wait = ms => page.waitForTimeout(ms);
const save = () => page.evaluate(() => structuredClone(window.__lab.save));
const action = id => page.locator(`[data-action="${id}"]`).click();
const mission = id => page.locator(`[data-mission="${id}"]`).click();
// Exercise the same placement handler used by keyboard/tap placement. Real pointer checks follow below.
const put = (id,x,y) => page.locator(`[data-drag="${id}"]`).evaluate((el,p)=>el.dispatchEvent(new CustomEvent('piece-place',{detail:p})),{x,y});
async function fresh(viewport) {
  const context = await browser.newContext({ viewport, hasTouch: true });
  page = await context.newPage();
  await page.routeWebSocket('**', socket => socket.close());
  await page.route('**/src/main.ts*', async route => {
    const headers={...route.request().headers()};delete headers['if-none-match'];delete headers['if-modified-since'];
    const response = await route.fetch({headers});
    assert.equal(response.status(),200,'test navigation hook receives a complete source response');
    await route.fulfill({response, body:(await response.text())+'\nwindow.__lab={get save(){return s},get screen(){return screen},startActivity,go,flush};'});
  });
  page.on('pageerror', error => results.push({name:'pageerror', status:'fail', message:error.message}));
  page.on('response', response => { if(response.status()>=400)results.push({name:'HTTP '+response.status(),status:'fail',url:response.url()}); });
  await page.goto(base); await page.waitForFunction(()=>!!window.__lab);
  await action('start'); await page.locator('[data-story="skip"]').click();await page.locator('[data-story="finish"]').click();
  return context;
}
async function reload() {
  await page.evaluate(()=>window.__lab.flush()); await page.reload();
  await page.waitForFunction(()=>!!window.__lab); await action('start');
}
async function seed(state) {
  await page.evaluate(()=>window.__lab.flush());
  await page.evaluate(state=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('push-pull-city');req.onerror=reject;
    req.onsuccess=()=>{const db=req.result,tx=db.transaction('saves','readwrite');tx.objectStore('saves').put(state,'main');tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;};
  }),state);
  await page.reload();await page.waitForFunction(()=>!!window.__lab);await action('start');
}
// Since 2026-11-13 activities 1 and 2 open together as the quick mailbox repair on screen 2.
const quickMailbox = n => n <= 2;
async function begin(n) {
  await page.evaluate(n=>window.__lab.startActivity(n),n);
  await page.waitForFunction(n=>window.__lab.screen===n,quickMailbox(n)?2:n);
  if(quickMailbox(n))await page.locator('.quest-activity.quick-mailbox').waitFor();
  else assert.equal(await page.locator('[data-phase]').getAttribute('data-phase'),'experiment');
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);
}
// The learner assembles the mailbox, lowers the handle and shakes it shut.
async function quickRepair(){
  await assembleMailbox(page);
  const closed=await page.evaluate(async()=>(await import('/src/mailbox.ts')).mailbox.handleClosed);
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false,'assembly alone does not finish the repair');
  await put('lid',closed.x,closed.y);await mission('shake');
  await page.waitForFunction(()=>window.__lab.save.activities[2].values.with0===true);
  await mailboxReason();
}
// Since 2026-12-26 the quick mailbox asks its discovery after the shake; a wrong pick waits for one more shake.
// A save that already finished the mailbox is not asked.
async function mailboxReason(tap=false){
  if(!await page.locator('[data-prompt-choice]').count())return;
  const q=await page.evaluate(async()=>(await import('/src/inquiry-content.ts')).discoveries[0]);
  const hit=sel=>tap?page.locator(sel).tap():page.locator(sel).click();
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false,'the mailbox question comes before the concept video');
  assert.notEqual(await page.locator('[data-prompt-choice]').first().getAttribute('data-prompt-choice'),String(q.answer),'the answer is not the first choice');
  await hit(`[data-prompt-choice="${(q.answer+1)%3}"]`);
  assert.equal(await page.locator('[data-prompt-choice]:not(:disabled)').count(),0,'a wrong reason closes the choices');
  await lockShot('mailbox'+(tap?'-touch':''),'[data-mission="shake"]');
  await hit('[data-mission="shake"]');
  await page.locator(`[data-prompt-choice="${q.answer}"]:not(:disabled)`).waitFor();
  await hit(`[data-prompt-choice="${q.answer}"]`);
  await page.waitForFunction(()=>window.__lab.save.activities[2].values.reflected===true);
}
// Since 2026-11-15 a map villain blocks the road after each district. The learner presses the
// walk button until three hits clear it; the same button then walks into the next building.
// Since 2026-11-18 the third hit shows an achievement card, which stays until it is put away.
async function enterNext(){
  for(let k=0;k<200;k++){
    if(!await page.locator('.quest-city').count())return;
    const card=page.locator('.rc-take.is-ready');
    if(await card.count()){await card.click({force:true}).catch(()=>{});await wait(400);continue;}
    const enter=page.locator('.modal-backdrop [data-action="enter"]');
    if(await enter.count()){await enter.click();continue;}
    const walk=page.locator('[data-action="walk-next"]');
    if(await walk.count()&&await walk.getAttribute('aria-disabled')!=='true')await walk.click().catch(()=>{});
    await wait(400);
  }
  throw new Error('the walk button never reached the next building');
}
// Both required concept dialogs let learners continue before the clip ends.
async function conceptContinue(){
  const next=page.locator('[data-video="continue"]');
  await next.waitFor();
  assert.equal(await next.isEnabled(),true,'continue is enabled as soon as the concept dialog opens');
  assert.equal(await page.locator('.concept-video').evaluate(video=>video.ended),false);
  await next.click();
}
// Since 2026-12-26 a wrong answer closes the choices until one look at the evidence. The look stays on screen.
async function lockShot(name,look){
  const v=page.viewportSize(),box=await page.locator(look).first().boundingBox();
  assert.ok(box&&box.y>=0&&box.y+box.height<=v.height&&box.x>=0&&box.x+box.width<=v.width,`${name}: the look again (${look}) is on screen at ${v.width}x${v.height}: ${JSON.stringify(box)}`);
  assert.equal(await page.locator(look).first().isEnabled(),true,name+': the look again is open');
  await page.screenshot({path:out+`/lock-${name}-${v.width}.png`});
}
async function bounds(n) {
  const v=page.viewportSize();
  for (const selector of ['.mission-board','.mission-cta:visible','.mission-actions']) {
    const el=page.locator(selector);if(!await el.count())continue;
    const box=await el.boundingBox();assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=v.width+1&&box.y+box.height<=v.height+1,`${n} ${selector}: ${JSON.stringify(box)}`);
  }
}
async function experiments(n) {
  // A new delivery opens as the 3D course (scripts/run-stage-regression.cjs). This journey checks the bench it can fall back to.
  if(n===8){await page.locator('[data-mission="view-bench"]').click();await page.locator('[data-drag="controller"]').waitFor();}
  await bounds(n);
  // Puzzle courses open with an emergency card that the learner dismisses once.
  if(n>=3&&n<=8){await page.locator('[data-mission="crisis-go"]').click();assert.equal(await page.locator('.puzzle-crisis').count(),0,'emergency card closes');}
  if(n===2)await quickRepair();
  if(n===3){
    for(const [index,x,y,magnetic] of [[0,36,42,true],[1,52,42,true],[6,66,65,true],[2,66,43,false],[3,36,65,false],[4,52,65,false]]){
      await put('sweep-magnet',x,y);
      if(magnetic)await put('sweep-magnet',86,42);
      else {
        if(index===2){
          await put('material-2',86,44);
          assert.equal((await save()).activities[3].values['sorted-aluminum'],undefined,'shiny aluminum cannot go in the magnetic bin');
          // Since 2026-12-26 the wrong bin takes the test back: the other bin waits for the magnet again.
          await put('material-2',86,70);
          assert.equal((await save()).activities[3].values['sorted-aluminum'],undefined,'the other bin waits for the magnet again');
          await put('sweep-magnet',x,y);
        }
        await put('material-'+index,86,70);
      }
    }
  }
  if(n===4){
    // Since 2026-11-14 a new activity 4 is the live key rescue: bring the magnet to the gap, then pull the key out.
    // Reloading right after the rescue is checked by scripts/release-smoke.cjs.
    // Since 2026-12-25 the magnet stays still until one of the two prediction pictures is picked; either pick goes on.
    await put('distance-magnet',48,55);await wait(400);assert.equal((await save()).activities[4].values.keyAttached,undefined,'the magnet waits for a prediction');
    await page.locator('[data-prompt-choice="touch"]').click();
    await put('distance-magnet',48,55);await page.waitForFunction(()=>window.__lab.save.activities[4].values.keyAttached===true);
    assert.equal(await page.locator('.prediction-tag').textContent(),'예상과 달라','the tag compares the pick with what happened');
    await put('distance-magnet',39,55);await page.waitForFunction(()=>window.__lab.save.activities[4].values.keyRescued===true);
    check('live key rescue pulls the iron key out of the gap');
  }
  if(n===5){
    await put('probe',48,53);await page.waitForFunction(()=>!document.querySelector('#experiment-root').inert);
    await mission('flip');await page.waitForFunction(()=>!document.querySelector('#experiment-root').inert);
    assert.equal((await save()).activities[5].values.test0N,undefined);
    await put('probe',48,53);await page.waitForFunction(()=>!document.querySelector('#experiment-root').inert);
    const bar=(await save()).activities[5].points['unknown-magnet'];
    await put('stickerS',bar.x-5.5,bar.y);await put('stickerN',bar.x+5.5,bar.y);
    // Puzzle course: the restored magnet is the door bolt. The attracting pole leaves the door shut; the like pole opens it.
    const idle=()=>page.waitForFunction(()=>!document.querySelector('#experiment-root').inert);
    await page.waitForFunction(()=>window.__lab.save.activities[5].values.doorReady===true);
    assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false,'labels alone do not open the door');
    await put('probe',48,53);await idle();
    assert.equal((await save()).activities[5].values.puzzleMisses,1,'the attracting pole is a visible miss');
    await mission('flip');await idle();await put('probe',48,53);
    await page.waitForFunction(()=>window.__lab.save.activities[5].values.doorOpen===true);await idle();
    assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);
    await mission('door-next');await page.locator('[data-prompt-choice="other"]').click();await mission('flip');await idle();await put('probe',48,53);await idle();
    assert.equal((await save()).activities[5].values.doorPullOpen,true);
  }
  if(n===6){for(let i=0;i<2;i++)await put('ring'+i,50,71-i*15);await mission('check');await wait(750);assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);
    // Since 2026-12-26 a wrong ring test closes the flip until the rings were turned once in 3D.
    // The ring test settles for about a second before it shows the result.
    await page.waitForFunction(()=>document.querySelectorAll('.ring-flip:disabled').length>0,null,{timeout:5000});
    assert.equal(await page.locator('.ring-flip').nth(1).isDisabled(),true,'a wrong ring test closes the flip');
    await lockShot('rings','[data-mission="view3d"]');await mission('view3d');await page.locator('.view3d-dialog').waitFor();await page.locator('.modal-backdrop .modal-close').first().click();
    await page.locator('.ring-flip:not(:disabled)').first().waitFor();
    await page.locator('.ring-flip').nth(1).click();await mission('check');await wait(750);await mission('next');await page.locator('.ring-flip').nth(1).click();await mission('check');await wait(750);}
  if(n===7){
    await put('cleaner',77,74);await wait(100);assert.match(await page.locator('.mission-feedback').textContent(),/너무 멀어/);
    await put('cleaner',30,48);await wait(160);
    for(const [i,target] of [[0,[37.5,50.5]],[1,[72.4,47]],[2,[55.3,55.2]]]){
      let p=(await save()).activities[7].points.cleaner;
      while(Math.hypot(p.x-target[0],p.y-target[1])>1){p={x:p.x+Math.sign(target[0]-p.x)*Math.min(1,Math.abs(target[0]-p.x)),y:p.y+Math.sign(target[1]-p.y)*Math.min(1,Math.abs(target[1]-p.y))};await put('cleaner',p.x,p.y);await wait(60);}
      for(let k=0;k<30&&!(await save()).activities[7].values['clean'+i];k++){await put('cleaner',target[0]+(k%2?5:-5),target[1]);await wait(360);}
      assert.equal((await save()).activities[7].values['clean'+i],true);
    }
  }
  if(n===8){
    for(let r=0;r<2;r++){
      const goal=[44,60][r];
      if(r===1)await mission('flip');
      for(let j=0;j<240;j++){
        const car=Number((await save()).activities[8].values.car??27);
        if(Math.abs(car-goal)<1.5)break;
        await put('controller',r===1?Math.min(47.5,car-10):car+Math.sign(goal-car)*10,59);await wait(90);
      }
      assert.ok(Math.abs(Number((await save()).activities[8].values.car)-goal)<3,'cart reaches each destination');
      await mission('detach');
      await page.waitForFunction(round=>window.__lab.save.activities[8].values['segment'+round]===true,r,{timeout:4000});
      if(r===0){assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);await mission('delivery-next');}
    }
  }
  await page.waitForFunction(()=>!document.querySelector('#experiment-root').inert);
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),true,'activity '+n+' actual evidence unlocks continuation');
}
async function finish(n) {
  if(n>=2&&n<=8){
    assert.equal(await page.locator('.mission-board > .puzzle-stars').count(),0,'stars stay out of the experiment for activity '+n);
  }
  await action('complete');
  if(n===2||n===8)await conceptContinue();
  if(n%2===1)await page.waitForFunction(n=>window.__lab.screen===n+1,n);
  if(n===2)assert.equal((await save()).completed.includes(1),true,'the quick repair also completes activity 1');
  // The quick mailbox ends with its concept video instead of the paired-discovery question.
  if(n%2===0&&n!==2){
    await page.locator('[data-phase="explain"]').waitFor();
    assert.equal(await page.locator('.quiz-scenes img[src^="data:image/webp;"]').count(),2,'both completed experiments have snapshots');
    assert.ok(await page.locator('.quiz-video').isVisible(),'concept replay is visible with the question');
    const options=page.locator('[data-inquiry-group="reflection"]');
    const q=await page.evaluate(async n=>(await import('/src/inquiry-content.ts')).discoveries[n/2-1],n);
    const answer=q.answer;
    await options.nth((answer+1)%await options.count()).click();
    assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);
    // Since 2026-12-26 a wrong answer closes the choices until the concept replay or the bench is looked at again.
    // Activity 4 saves the pick before it redraws, so wait for the closed choices.
    await page.locator(`[data-inquiry-group="reflection"][data-value="${answer}"]:disabled`).waitFor({timeout:5000});
    assert.equal(await page.locator('[data-inquiry-group="reflection"]:not(:disabled)').count(),0,'a wrong answer closes the choices');
    await lockShot('question-'+n,'.quiz-video');
    await page.locator('.quiz-video').click();await conceptContinue();
    await page.locator(`[data-inquiry-group="reflection"][data-value="${answer}"]:not(:disabled)`).waitFor();
    await page.locator('[data-inquiry-group="reflection"]').nth(answer).click();
    await action('complete');
    assert.equal(await page.locator('.concept-video').count(),0,'no automatic video');
  }
  if(n%2===0){
    const reward=page.locator('.resident-stage-reward');
    assert.match(await reward.innerText(),/획득\s+도시 복구 \d+%/);
    assert.equal(await page.locator('.modal-backdrop :is(.reward-stars, .puzzle-stars)').count(),0);
    await wait(700);
    await page.screenshot({path:out+`/reward-${n/2}.png`});
    assert.equal(await page.locator('.resident-conversation .resident-stage').getAttribute('data-resident-stage'),String(n/2-1));
    await action('next-zone');
    assert.equal(await page.locator('.expedition-building.current').getAttribute('data-place'),String(n/2));
    await enterNext();
  }
  assert.equal((await save()).completed.includes(n),true);check('activity '+n+' complete with real evidence');
}
// The final notebook only opens the next page after the right answer, then restoration can finish.
async function plazaPuzzle(){
  if(await page.locator('#plaza-experiment').count()){
    const move=async(x,y)=>{await put('plaza-magnet',x,y);await page.waitForFunction(()=>!document.querySelector('#plaza-experiment').inert);};
    // Same order as the plaza test in tests/mechanics.test.ts (rebuilt 2026-11-13).
    const idle=()=>page.waitForFunction(()=>!document.querySelector('#plaza-experiment').inert);
    await move(54,55);await move(29,55);await mission('plaza-next');
    // The key slides to the magnet for about a second before it can be pulled out.
    await move(30,55);await move(54,55);await wait(1200);await move(32,55);await mission('plaza-next');
    await move(54,55);await mission('plaza-flip');await idle();await mission('plaza-next');
    await move(80,55);await move(46,40);await mission('plaza-next');
    assert.equal((await save()).final.puzzle.trials.filter(t=>t.outcome==='success').length,4);
    check('four linked plaza mechanisms unlock the notebook');
  }
}
const notebookClaims=()=>page.evaluate(async()=>(await import('/src/final-review.ts')).finalClaims.map(c=>({activity:c.activity,cards:[...c.cards]})));
async function reviewNotebook(start=0){
  for(const [i,claim] of (await notebookClaims()).entries()){
    if(i<start)continue;
    const wrong=claim.cards.find(n=>n!==claim.activity);
    await page.locator(`[data-claim-card="${wrong}"]`).click();
    assert.equal(await page.locator('[data-review-next]').isEnabled(),false,'wrong evidence photo '+i+' cannot continue');
    // Since 2026-12-26 the other photos wait until the picked photo was looked at large; then it is set aside.
    assert.equal(await page.locator(`[data-claim-card="${claim.activity}"]`).isDisabled(),true,'the other photos wait for a closer look');
    if(i===start){
      await lockShot('claim','.final-claim-card.is-look');
      // Keyboard: focus stays on the picked photo, Enter enlarges it and Enter on 「다시 고르기」 closes it.
      await page.keyboard.press('Enter');await page.locator('.final-claim-zoom').waitFor();await page.screenshot({path:out+`/lock-claim-zoom-${page.viewportSize().width}.png`});
      await page.keyboard.press('Enter');
    }else{await page.locator(`[data-claim-card="${wrong}"]`).click();await page.locator('[data-claim-zoom-close]').click();}
    assert.equal(await page.locator(`[data-claim-card="${wrong}"]`).isDisabled(),true,'a wrong photo is set aside after the look');
    await page.locator(`[data-claim-card="${claim.activity}"]`).click();
    await page.locator('[data-review-next]').click();
  }
}
async function workshop() {
  const step = () => page.locator('[data-idea-step]');
  const next = () => page.locator('[data-act="next"]');
  await step().waitFor();
  assert.equal(await next().isEnabled(),false);
  await page.locator('[data-resident-move="1"]').click();
  await page.locator('[data-problem="pins"]').click();
  assert.equal(await page.locator('.idea-example[open]').count(),0);
  await page.locator('[data-resident-example]').click();
  await page.locator('.idea-example[open] img').waitFor();
  await page.waitForFunction(()=>document.querySelector('.idea-example img')?.naturalWidth>0);
  await page.keyboard.press('Escape');
  await page.locator('.idea-example').waitFor({state:'hidden'});
  await page.locator('[data-custom-open]').click();
  await page.locator('[data-custom-back]').click();
  assert.equal((await save()).idea.problem,'pins','opening the custom editor preserves the chosen resident');
  await next().click();
  await page.locator('[data-property="iron"]').click();
  await next().click();
  await page.locator('#idea-name').fill('철 압정 구조대');
  await page.locator('#idea-pitch').fill('막대 끝의 자석이 책장 아래 떨어진 철 압정을 끌어당겨.');
  await page.locator('[data-sticker="0"]').click();
  await page.locator('#idea-canvas').press('ArrowRight');
  await page.locator('#idea-canvas').press('Enter');
  const sticker=(await save()).idea.stickers[0];
  assert.equal(sticker.pole,'N');
  await page.locator('[data-edit="flip"]').click();
  assert.equal((await save()).idea.stickers[0].pole,'S');
  await page.locator('[data-edit="undo"]').click();
  assert.deepEqual((await save()).idea.stickers,[sticker]);
  // Nothing on the sketch screen scrolls here, so a sliding palm must not become a swipe that cancels the drawing finger.
  assert.deepEqual(await page.evaluate(()=>[document.querySelector('.idea-lab').classList.contains('idea-still'),...['.idea-lab','.idea-body','.idea-palette'].map(s=>getComputedStyle(document.querySelector(s)).touchAction)]),[true,'pinch-zoom','pinch-zoom','pinch-zoom'],'the still sketch screen blocks page panning');
  await page.screenshot({path:out+'/activity-9.png'});
  await reload();
  assert.equal(await step().getAttribute('data-idea-step'),'2','continue restores the workshop draft at its actual step');
  assert.equal(await page.locator('#idea-name').inputValue(),'철 압정 구조대');
  assert.deepEqual((await save()).idea.stickers,[sticker]);
  await finish(9);
  await next().click();
  assert.equal(await next().isEnabled(),false,'the invention needs to be hung before completing the workshop');
  await page.locator('[data-act="hang"]').click();
  await page.locator('[data-act="present"]').click();
  await page.locator('.idea-present[open]').waitFor();
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.idea-present').evaluate(el=>el.contains(document.activeElement)||document.activeElement===document.body),true,'presentation never tabs into the underlying game');
  await page.keyboard.press('Escape');
  await page.locator('.idea-present').waitFor({state:'hidden'});
  assert.equal(await page.locator('[data-act="present"]').evaluate(el=>el===document.activeElement),true);
  if(process.env.TEST_CAPTURE_EXPORT==='1'){
    // The macOS write sandbox blocks Chrome's OS download staging. Capture the app's Blob before that step.
    await page.evaluate(()=>{
      const original=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){
        if(this.download&&this.href.startsWith('blob:')){
          window.__exportCapture=fetch(this.href).then(r=>r.arrayBuffer()).then(b=>Array.from(new Uint8Array(b)));
          window.__exportName=this.download;
        }else original.call(this);
      };
    });
    await page.locator('[data-act="export"]').click();
    await page.waitForFunction(()=>!!window.__exportCapture);
    const bytes=Buffer.from(await page.evaluate(()=>window.__exportCapture));
    assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.ok(bytes.length>1000);
    assert.match(await page.evaluate(()=>window.__exportName),/\.png$/);
    fs.writeFileSync(out+'/invention-card.png',bytes);
  }else{
    const download=page.waitForEvent('download');
    await page.locator('[data-act="export"]').click();
    const card=await download;
    assert.equal(card.suggestedFilename().endsWith('.png'),true);
    await card.saveAs(out+'/invention-card.png');
  }
  await next().click();
  await page.locator('[data-act="buddy"]').click();
  assert.equal((await save()).idea.feedback.length,2);
  await page.screenshot({path:out+'/activity-10.png'});
  await action('complete');
  await page.locator('[data-action="next-zone"]').waitFor();
  assert.equal((await save()).evidence.length,5);
  assert.equal((await save()).completed.includes(10),true);
  check('activities 9 and 10: resident, draft reload, presentation, PNG and workshop completion');
  assert.equal(await page.locator('.resident-conversation .resident-stage').getAttribute('data-resident-stage'),'4');
  await action('next-zone');
  assert.equal(await page.locator('.expedition-building.current').getAttribute('data-place'),'5');
  await enterNext();
}
async function student(viewport={width:1024,height:768}) {
  const context=await fresh(viewport);
  const began=Date.now();
  // The building marks the current destination; the arrow lives on the walk button (since 2026-11-13).
  assert.equal(await page.locator('[data-place="0"].current').count(),1);
  assert.ok(await page.locator('[data-action="walk-next"] .expedition-destination-arrow').isVisible());
  // The walk button now walks to the building and enters it (since 2026-11-15).
  await action('walk-next');
  for(let n=2;n<=8;n++){await page.waitForFunction(n=>window.__lab.screen===n,n);await experiments(n);await page.screenshot({path:out+`/activity-${n}.png`});await finish(n);if(n%2===0){await reload();assert.equal((await save()).evidence.length,n/2,'district '+n/2+' survives reconnecting');}}
  await workshop();
  await plazaPuzzle();
  await page.locator(`[data-claim-card="${(await notebookClaims())[0].activity}"]`).click();
  await page.locator('[data-review-next]').click();
  await reload();
  assert.equal(await page.locator('[data-review-page="1"]').getAttribute('aria-current'),'step','continue restores the current notebook page');
  await page.locator('.final-bookmarks [data-review-page="0"]').click();
  await page.locator('[data-review-next]').click();
  await reviewNotebook(1);
  assert.match(await page.locator('.final-review-summary').textContent(),/철로 된 물체/);
  assert.equal(await page.locator('.final-review-summary li').count(),3,'three wrong claims answered with the learner\'s own photos');await page.screenshot({path:out+'/final-summary.png'});
  await page.locator('[data-restoration="finish"]').click();
  await page.waitForFunction(()=>window.__lab.save.final.complete);
  await page.locator('[data-story="skip"]').click();await page.locator('[data-story="finish"]').click();await page.screenshot({path:out+'/certificate.png'});await reload();assert.equal((await save()).final.complete,true);
  check('five districts, final notebook reload, festival and certificate ('+Math.round((Date.now()-began)/1000)+'s scripted)');
  const original=await save();fs.writeFileSync(out+'/student.json',JSON.stringify(original,null,2));
  await context.close();return original;
}
async function touchMatrix(){
  for(const viewport of [{width:1280,height:800},{width:1024,height:768},{width:768,height:1024},{width:915,height:412},{width:830,height:515},{width:375,height:812}]){
    const context=await fresh(viewport);await begin(1);await bounds(2);await assembleMailbox(page);
    const piece=page.locator('[data-drag="lid"]'),board=page.locator('.mission-board');
    // At 375px the magnet's enlarged touch target covers 60% of the board height; 72% is still a closed lid.
    await piece.tap();const b=await board.boundingBox();await board.tap({position:{x:b.width*.5,y:b.height*.72}});
    await page.locator('[data-mission="shake"]').tap();
    await page.waitForFunction(()=>window.__lab.save.activities[2].values.with0===true);
    await mailboxReason(true);
    assert.equal(await page.locator('[data-action="complete"]').isEnabled(),true,'real tap-to-place closes the assembled lid and the shake keeps it shut');
    await page.screenshot({path:out+`/touch-${viewport.width}.png`});check(`${viewport.width}x${viewport.height} real touch placement and layout`);await context.close();
  }
}
async function teacherUnlock(){
  const context=await fresh({width:1024,height:768});
  const tools=async()=>{
    await action('settings');
    await page.getByText('교사용 가이드',{exact:true}).click();
    await page.getByText('교사용 도구',{exact:true}).click();
  };
  await begin(1);
  assert.deepEqual(await page.locator('.quest-hud-left [data-action]').evaluateAll(l=>l.map(b=>b.dataset.action)),['home','back','city'],'activity HUD: home, back, map');
  await action('home');
  const student=await save();
  await tools();await page.locator('[data-settings-action="admin"]').click();
  await page.locator('.quest-city').waitFor();
  assert.equal(await page.locator('.quest-hud [data-action="city"]').count(),0,'the map itself has no map button');
  assert.equal(await page.locator('.expedition-building.locked').count(),0);
  assert.equal(await page.locator('.expedition-building.available').count(),6);
  assert.equal(await page.locator('.modal-backdrop').count(),0,'unlock opens the whole map without a stage picker');
  // The unlocked map has no guided next-destination button (since 2026-11-15); the label lives on the settings button.
  assert.equal(await page.locator('.expedition-next').count(),0,'unlocked map shows every building without a guided route');
  await action('home');await action('city');
  await page.locator('[data-map-overview]').click();
  await page.locator('[data-place="3"]').click();
  await page.locator('#experiment-root.screen-7').waitFor({timeout:25000});
  await action('complete');
  await page.locator('#experiment-root.screen-8').waitFor();
  // Since 2026-11-13 the delivery needs a real cart run before its concept video, even when unlocked.
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false,'unlocked delivery still waits for a real cart run');
  await action('city');await page.locator('.quest-city').waitFor();
  await page.locator('[data-map-overview]').click();
  await page.locator('[data-place="4"]').click();
  await page.locator('#experiment-root.screen-9').waitFor({timeout:25000});
  await tools();await page.locator('[data-settings-action="admin"]').click();
  await page.locator('.quest-title').waitFor();
  await action('start');await page.locator('#experiment-root.screen-2').waitFor();
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(),false);
  assert.deepEqual((await save()).completed,student.completed);
  assert.deepEqual((await save()).activities,student.activities);
  check('teacher unlock opens unplayed activities and restores the original student route and progress');
  await context.close();
}
async function alternateAndReplay(original){
  const context=await fresh({width:1280,height:800});await seed(original);
  const evidence=JSON.stringify((await save()).evidence);
  await page.evaluate(()=>window.__lab.startActivity(1,true));await page.locator('.quest-activity.quick-mailbox').waitFor();await experiments(2);
  await action('complete');await conceptContinue();await page.locator('.quest-city').waitFor();
  assert.equal(JSON.stringify((await save()).evidence),evidence);check('re-exploration keeps original evidence');
  const firstIdea=structuredClone((await save()).idea);
  await page.evaluate(()=>window.__lab.startActivity(9,true));
  await page.locator('[data-custom-open]').click();
  await page.locator('#idea-custom').fill('연습에서만 만든 발명');
  await page.locator('[data-choose-custom]').click();
  assert.equal((await save()).idea.custom,'연습에서만 만든 발명');
  await reload();
  assert.deepEqual((await save()).idea,firstIdea,'practice draft is never saved over the original invention');
  await page.evaluate(()=>window.__lab.startActivity(9,true));
  await page.locator('[data-custom-open]').click();
  await page.locator('#idea-custom').fill('두 번째 연습 발명');
  await page.locator('[data-choose-custom]').click();
  await action('home');
  assert.deepEqual((await save()).idea,firstIdea,'leaving practice restores the first invention card');
  assert.equal(JSON.stringify((await save()).evidence),evidence);
  check('workshop re-exploration preserves the original invention and five district records');await context.close();
}
(async()=>{try{
  browser=await chromium.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),headless:true,args:['--mute-audio']});
  await teacherUnlock();const original=await student();await student({width:1280,height:800});await touchMatrix();await alternateAndReplay(original);assert.equal(results.some(r=>r.status==='fail'),false);
}catch(error){console.error(error);results.push({name:'regression',status:'fail',message:error.stack});if(page&&!page.isClosed())await page.screenshot({path:out+'/failure.png'}).catch(()=>{});process.exitCode=1;
}finally{fs.writeFileSync(out+'/results.json',JSON.stringify(results,null,2));await browser?.close();}})();
