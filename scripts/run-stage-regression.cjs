// 3D delivery course (activity 8): plays both stretches with the keyboard and with the on-screen
// buttons, then checks the records, the bench fallback and resuming after a reload.
// TEST_URL=http://127.0.0.1:4196/ node scripts/run-stage-regression.cjs [output folder]
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.TEST_URL || 'http://127.0.0.1:5173/';
const out = process.argv[2] || 'test-results/run-stage';
const empty = () => ({ values: {}, points: {}, records: [], mask: [], trials: [] });
const seedState = (settings = {}, activities = {}) => ({
  version: 2, revision: 1, started: true, updated: new Date().toISOString(), completed: [1, 2, 3, 4, 5, 6, 7],
  evidence: [0, 1, 2].map(stage => ({ stage, date: new Date().toISOString(), activities: [empty(), empty()], summary: [] })),
  activities, design: { template: 'box', pair: 'iron', pole: 'N', gap: 65, aligned: false, revision: 0 }, designs: {}, resume: 8, city: { x: 233, y: 245 },
  settings: { sound: false, music: false, musicVersion: 1, effects: false, musicVolume: .35, motion: true, nickname: '', autoplay: true, autoplaySpeed: 1, ...settings },
  final: { report: false, latch: 'N', ring: 'N', plate: 80, complete: false, date: '' }, greetedResidents: [0, 1, 2], mapEncounters: {},
});
const passed = [];
const check = name => { passed.push(name); console.log('ok -', name); };

async function open(browser, viewport, settings, activities, options = {}) {
  const context = await browser.newContext({ viewport, ...options }), page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.route('**/src/main.ts*', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + '\nwindow.__lab={get save(){return s},get screen(){return screen},startActivity,go,flush};' });
  });
  await page.goto(base); await page.waitForFunction(() => !!window.__lab);
  await page.evaluate(state => new Promise((resolve, reject) => {
    const request = indexedDB.open('push-pull-city'); request.onerror = reject;
    request.onsuccess = () => { const db = request.result, tx = db.transaction('saves', 'readwrite'); tx.objectStore('saves').put(state, 'main'); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = reject; };
  }), seedState(settings, activities));
  await page.reload(); await page.waitForFunction(() => !!window.__lab);
  await page.locator('[data-action="start"]').click();
  await page.waitForFunction(() => window.__lab.screen === 8 && !!document.querySelector('.mission-board'));
  return { context, page, errors };
}
const activity = page => page.evaluate(() => structuredClone(window.__lab.save.activities[8]));
const at = page => page.evaluate(() => Number(document.querySelector('.mission-board').dataset.runAt));
const car = async page => Number((await activity(page)).values.car ?? 27);
async function until(page, test, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await test()) return; await page.waitForTimeout(60); }
  throw new Error('timeout: ' + label + ' · at ' + await at(page) + ' · car ' + await car(page));
}

/** Controls for one pass: how to hold a direction, jump, flip and lower the magnet. */
const keyboard = page => ({
  name: '키보드',
  hold: direction => page.keyboard.down({ up: 'ArrowUp', down: 'KeyS' }[direction]),
  release: direction => page.keyboard.up({ up: 'ArrowUp', down: 'KeyS' }[direction]),
  jump: () => page.keyboard.press('Space'), flip: () => page.keyboard.press('KeyF'), lower: () => page.keyboard.press('KeyE'),
});
const buttons = page => ({
  name: '화면 버튼',
  hold: direction => page.evaluate(d => { const b = document.querySelector(`[data-run-dir="${d}"]`), r = b.getBoundingClientRect(); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 31, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 })); }, direction),
  release: () => page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 31 }))),
  jump: () => page.evaluate(() => document.querySelector('[data-run="jump"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 32, button: 0 }))),
  flip: () => page.locator('[data-mission="flip"]').click(), lower: () => page.locator('[data-mission="detach"]').click(),
});

async function play(page, control, shots) {
  assert.equal(await page.locator('.mission-world.run-mode').count(), 1, '새 활동 8은 3D 화면으로 열린다');
  assert.equal(await page.locator('[data-drag="controller"]').count(), 0);
  await page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
  await page.locator('[data-mission="crisis-go"]').click();
  assert.equal((await activity(page)).values.view, 'run');
  await page.screenshot({ path: `${out}/${shots}-1-start.png` });
  // Practice lane: jump the step, then the magnet gates. Walking alone stops at the gap.
  await control.hold('up');
  let jumps = 0;
  await until(page, async () => { const s = await at(page); if (s < -12 && ++jumps % 7 === 0) await control.jump(); return s >= -6; }, '틈 앞까지', 60000);
  await page.waitForTimeout(900);
  assert.ok(await at(page) < -5, '자석을 들지 않고 걷기만 하면 틈 앞에서 멈춘다');
  await page.screenshot({ path: `${out}/${shots}-1a-gap.png` });
  await control.lower(); // 「자석 들기」: the iron plate falls across the gap
  await until(page, async () => await at(page) >= -3.5, '다리판 위로', 20000);
  await page.screenshot({ path: `${out}/${shots}-1a-bridge.png` });
  await until(page, async () => await at(page) >= 7.5, '다리판 건너 문 앞까지', 20000);
  await page.waitForTimeout(900);
  assert.ok(await at(page) < 8.5, '다른 극을 대면 자석 문은 닫힌 채로 있다');
  await page.screenshot({ path: `${out}/${shots}-1b-door.png` });
  // The cart sits beyond the magnet's reach (18) from anywhere in front of the door.
  assert.ok(await car(page) === 27, '힘이 닿지 않는 연습 길에서는 수레가 움직이지 않는다');
  await control.flip();
  await until(page, async () => await at(page) >= 8.6, '같은 극으로 문 열고 지나기', 20000);
  await page.screenshot({ path: `${out}/${shots}-1c-open.png` });
  check(`${shots} ${control.name}: 연습 길 — 걷기만 하면 틈에서 멈추고, 자석으로 다리판을 끌어오고 극을 뒤집어 문을 연다`);
  // Stretch 1: get in front of the cart and keep walking. Once the cart is in the flag bay the runner lowers
  // the magnet by herself and the cart coasts to a stop there, with no timing press.
  await until(page, async () => (await activity(page)).values.segment0 === true, '1구간 끌기 — 깃발 칸에서 저절로 내림');
  await control.release('up');
  await page.screenshot({ path: `${out}/${shots}-2-stretch1.png` });
  assert.equal(await page.locator('[data-action="complete"]').isEnabled(), false, '중간역 정차만으로는 끝나지 않는다');
  check(`${shots} ${control.name}: 1구간 — 문을 연 극 그대로 뒤에서 밀어 중간역 칸에 세운다`);
  await page.locator('[data-mission="delivery-next"]').click();
  await page.waitForFunction(() => window.__lab.save.activities[8].values.round === 1);
  await page.waitForSelector('.mission-board[data-run-ready]');
  // Stretch 2: the glass door is closed. Step back behind the cart, flip, push.
  await control.hold('down'); await until(page, async () => await at(page) <= 37, '수레 뒤로 가기'); await control.release('down');
  assert.ok(await at(page) <= 47.6, '2구간에서는 유리문을 넘지 못한다');
  await control.flip();
  await page.waitForFunction(() => window.__lab.save.activities[8].values.controllerPole === 'S');
  await control.hold('up');
  await until(page, async () => (await activity(page)).values.segment1 === true, '2구간 밀기 — 깃발 칸에서 저절로 내림');
  await control.release('up');
  assert.ok(await at(page) <= 47.6, '밀이는 유리문 앞에 멈춘다');
  await page.screenshot({ path: `${out}/${shots}-3-stretch2.png` });
  const a = await activity(page), proof = key => a.trials.find(t => t.key === key && t.outcome === 'success');
  assert.ok(proof('delivery0') && proof('delivery1'), '증거 delivery0·delivery1');
  assert.equal(proof('delivery0').conditions.method, 'push'); assert.equal(proof('delivery1').conditions.method, 'push');
  assert.equal(proof('delivery1').conditions.course, 'glass-room'); assert.equal(proof('delivery1').conditions.manual, true);
  assert.ok(Math.abs(a.values.car - 60) < 3 && a.values.controlled1 > 5 && a.values.cartMethod1 === 'push');
  await page.waitForFunction(() => document.querySelector('[data-action="complete"]')?.disabled === false);
  assert.equal(await page.locator('.run-tip').isHidden(), true, '끝난 구간 화면에 지난 안내가 남지 않는다');
  await page.screenshot({ path: `${out}/${shots}-4-done.png` });
  check(`${shots} ${control.name}: 2구간 — 유리문 앞에서 밀어 보관실 칸에 세우고 기존 기록이 남는다`);
}

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), headless: true });
  try {
    // 1. Keyboard, 1280×800.
    let run = await open(browser, { width: 1280, height: 800 });
    await play(run.page, keyboard(run.page), 'keys-1280');
    // The records survive a reload and the finished course opens again as the 3D view.
    await run.page.evaluate(() => window.__lab.flush()); await run.page.reload(); await run.page.waitForFunction(() => !!window.__lab);
    await run.page.locator('[data-action="start"]').click(); await run.page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
    const kept = await activity(run.page); assert.equal(kept.values.segment0, true); assert.equal(kept.values.segment1, true); assert.equal(kept.values.view, 'run');
    check('새로고침 뒤에도 기록과 3D 화면이 이어진다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();

    // 2. On-screen buttons, 1024×768, with a switch to the bench and back in the middle.
    run = await open(browser, { width: 1024, height: 768 });
    const page = run.page;
    await page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
    for (const selector of ['.run-pad [data-run-dir]', '[data-run="jump"]', '[data-mission="flip"]', '[data-mission="detach"]', '[data-mission="view-bench"]']) {
      for (const box of await page.locator(selector).evaluateAll(list => list.map(el => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.x, y: r.y, label: el.getAttribute('aria-label') || el.textContent }; }))) {
        assert.ok(box.w >= 52 && box.h >= 48, `${selector} ${JSON.stringify(box)}`);
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.w <= 1024 && box.y + box.h <= 768, `${selector} 화면 안 ${JSON.stringify(box)}`);
        assert.ok(box.label, `${selector} 이름`);
      }
    }
    check('1024×768: 조작 버튼이 화면 안에 있고 52px 이상이며 이름이 있다');
    await play(page, buttons(page), 'buttons-1024');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();
    // The other two pairings of screen size and controls.
    for (const [viewport, control, shots] of [[{ width: 1024, height: 768 }, keyboard, 'keys-1024'], [{ width: 1280, height: 800 }, buttons, 'buttons-1280']]) {
      run = await open(browser, viewport);
      await play(run.page, control(run.page), shots);
      assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();
    }

    // 3. The bench stays available: switch in the middle of the first stretch and back.
    run = await open(browser, { width: 1280, height: 800 });
    await run.page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
    await run.page.locator('[data-mission="crisis-go"]').click();
    await run.page.locator('[data-mission="view-bench"]').click();
    await run.page.waitForSelector('[data-drag="controller"]');
    assert.equal(await run.page.locator('.run-mode').count(), 0); assert.equal((await activity(run.page)).values.view, 'bench');
    await run.page.screenshot({ path: `${out}/bench-fallback.png` });
    await run.page.locator('[data-mission="view-run"]').click();
    await run.page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
    check('「2D 화면으로 보기」와 「3D 달리기로 하기」로 오갈 수 있다');
    // The bench still finishes the same delivery by dragging, as before.
    await run.page.locator('[data-mission="view-bench"]').click();
    await run.page.waitForSelector('[data-drag="controller"]');
    const put = (x, y) => run.page.locator('[data-drag="controller"]').evaluate((el, p) => el.dispatchEvent(new CustomEvent('piece-place', { detail: p })), { x, y });
    for (let r = 0; r < 2; r++) {
      const goal = [44, 60][r];
      if (r === 1) await run.page.locator('[data-mission="flip"]').click();
      for (let j = 0; j < 240 && Math.abs(await car(run.page) - goal) >= 1.5; j++) { const now = await car(run.page); await put(r === 1 ? Math.min(47.5, now - 10) : now + Math.sign(goal - now) * 10, 59); await run.page.waitForTimeout(90); }
      await run.page.locator('[data-mission="detach"]').click();
      await run.page.waitForFunction(round => window.__lab.save.activities[8].values['segment' + round] === true, r, { timeout: 5000 });
      if (r === 0) await run.page.locator('[data-mission="delivery-next"]').click();
    }
    const benched = await activity(run.page);
    assert.ok(benched.trials.some(t => t.key === 'delivery0') && benched.trials.some(t => t.key === 'delivery1'));
    await run.page.waitForFunction(() => document.querySelector('[data-action="complete"]')?.disabled === false);
    check('기존 2D 실험대로도 두 구간을 끝까지 배달하고 같은 기록이 남는다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();

    // 4. The gap holds a runner without the magnet (no fall, no jump across), and the gates keep their state across a 2D/3D switch.
    run = await open(browser, { width: 1280, height: 800 }, {}, { 8: { values: { playVersion: 4, mechanicsVersion: 1, paceVersion: 1, puzzleVersion: 1, puzzleRevision: 2, view: 'run', round: 0, crisisSeen: true }, points: { controller: { x: -9, y: 50 } }, records: [], mask: [], trials: [] } });
    await run.page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
    {
      const page = run.page, tip = () => page.evaluate(() => document.querySelector('.run-tip').textContent.replace(/\u00a0/g, ' '));
      let lowest = 0;
      await page.keyboard.down('ArrowUp');
      for (let i = 0; i < 40; i++) { if (i % 5 === 0) await page.keyboard.press('Space'); await page.waitForTimeout(80); lowest = Math.min(lowest, await at(page)); }
      const held = await at(page);
      assert.ok(held < -5 && lowest > -10, `틈 앞에서 멈추고 떨어지지 않는다: ${held}, 가장 뒤 ${lowest}`);
      assert.ok((await tip()).includes('자석 들기'), await tip());
      await page.keyboard.press('KeyE');
      await until(page, async () => await at(page) >= 7.5, '다리판 건너 문 앞까지', 20000);
      await page.waitForTimeout(500); await page.keyboard.up('ArrowUp');
      assert.ok((await tip()).includes('극을 바꿔'), await tip());
      await page.locator('[data-mission="view-bench"]').click(); await page.waitForSelector('[data-drag="controller"]');
      await page.locator('[data-mission="view-run"]').click(); await page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
      await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowUp');
      const back = await at(page);
      assert.ok(back > 0 && back < 8.5, `2D를 다녀와도 다리판은 놓인 채, 문은 닫힌 채다: ${back}`);
      assert.equal((await activity(page)).trials.length, 0); assert.equal(await car(page), 27);
    }
    check('틈은 자석 없이 건널 수 없고(떨어지지도 않음), 2D 화면을 다녀와도 다리판·문 판정이 그대로다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();

    // 4c. Real touch: one finger holds ▲ while a second finger lifts the magnet and flips the pole. A second finger
    // makes no click, so these buttons must answer on pointerdown; a one-finger tap must still change things once.
    run = await open(browser, { width: 1024, height: 768 }, {}, { 8: { values: { playVersion: 4, mechanicsVersion: 1, paceVersion: 1, puzzleVersion: 1, puzzleRevision: 2, view: 'run', round: 0, crisisSeen: true }, points: { controller: { x: -9, y: 50 } }, records: [], mask: [], trials: [] } }, { hasTouch: true });
    {
      const page = run.page, cdp = await run.context.newCDPSession(page), live = new Map();
      const mid = async selector => { const b = await page.locator(selector).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
      const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...live.values()] });
      const down = async (selector, id) => { live.set(id, { ...(await mid(selector)), id }); await send('touchStart'); };
      const up = async id => { live.delete(id); await send(live.size ? 'touchMove' : 'touchEnd'); };
      // Each tap is a new finger: a finger dropped from touchMove is not released in Chrome, so its id cannot press again.
      let finger = 1;
      const press = async selector => { const id = ++finger; await down(selector, id); await page.waitForTimeout(70); await up(id); };
      const pole = async () => (await activity(page)).values.controllerPole ?? 'N';
      await page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
      await down('[data-run-dir="up"]', 1);
      await until(page, async () => await at(page) > -6, '손가락으로 틈 앞까지', 20000); await page.waitForTimeout(600);
      assert.ok(await at(page) < -5, '걷기만 하면 틈 앞에서 멈춘다');
      await press('[data-mission="detach"]');
      await until(page, async () => await at(page) >= 7.5, '▲를 누른 채 「자석 들기」로 다리판 건너기', 20000);
      const before = await pole();
      await press('[data-mission="flip"]');
      await until(page, async () => await at(page) >= 8.6, '▲를 누른 채 「극 뒤집기」로 문 지나기', 20000);
      assert.notEqual(await pole(), before, '두 번째 손가락으로 극이 한 번 바뀐다');
      await up(1);
      const after = await pole(); await press('[data-mission="flip"]'); await page.waitForTimeout(450);
      assert.notEqual(await pole(), after, '한 손가락 탭으로 극이 한 번만 바뀐다(뒤따르는 click으로 되돌아가지 않음)');
      const lifted = () => page.evaluate(() => document.querySelector('.run-magnet').dataset.held);
      const was = await lifted(); await press('[data-mission="detach"]'); await page.waitForTimeout(450);
      assert.notEqual(await lifted(), was, '한 손가락 탭으로 「자석 내리기」가 한 번만 된다');
      const key = await pole(); await page.locator('[data-mission="flip"]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(450);
      assert.notEqual(await pole(), key, '키보드로 단추에 가서 Enter를 누르면 그대로 된다');
    }
    check('1024×768 실제 터치: ▲를 누른 채 다른 손가락으로 「자석 들기」·「극 뒤집기」가 되고, 한 손가락 탭은 한 번만 바뀐다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();

    // 4b. Lowering the magnet early at the flag leaves the trailing cart short: the tip says to lift it and go on,
    // and walking on brings the cart into the bay, where the runner lowers the magnet herself.
    run = await open(browser, { width: 1280, height: 800 }, {}, { 8: { values: { playVersion: 4, mechanicsVersion: 1, paceVersion: 1, puzzleVersion: 1, puzzleRevision: 2, view: 'run', round: 0, crisisSeen: true }, points: { controller: { x: 20, y: 50 } }, records: [], mask: [], trials: [] } });
    {
      const page = run.page, control = keyboard(page), tip = () => page.evaluate(() => { const t = document.querySelector('.run-tip'); return t.hidden ? '' : t.textContent.replace(/\u00a0/g, ' '); });
      await page.waitForSelector('.mission-board[data-run-ready]', { timeout: 20000 });
      const crisis = page.locator('[data-mission="crisis-go"]'); if (await crisis.count()) await crisis.click();
      await control.hold('up'); await until(page, async () => await at(page) >= 44, '깃발까지 걷기'); await control.release('up');
      await control.lower();
      await until(page, async () => (await tip()).includes('모자라'), '모자라 안내', 6000);
      assert.equal(await page.locator('.delivery-state').isVisible(), false, '같은 말을 하는 상태 줄은 숨긴다');
      assert.notEqual((await activity(page)).values.segment0, true);
      await control.lower();
      await control.hold('up'); await until(page, async () => (await activity(page)).values.segment0 === true, '다시 들고 깃발 칸까지', 15000); await control.release('up');
    }
    check('깃발에서 일찍 내리면 「자석 들기」 안내가 나오고, 다시 들고 당기면 깃발 칸에서 1구간이 끝난다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();

    // 5. Reduced motion opens the bench and offers no 3D button.
    run = await open(browser, { width: 1280, height: 800 }, { motion: false });
    await run.page.waitForSelector('[data-drag="controller"]');
    assert.equal(await run.page.locator('.run-mode').count(), 0); assert.equal(await run.page.locator('[data-mission="view-run"]').count(), 0);
    check('움직임 줄이기에서는 기존 실험대로 열린다');
    assert.deepEqual(run.errors, [], 'console errors'); await run.context.close();
    console.log(`\n${passed.length} checks passed`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
