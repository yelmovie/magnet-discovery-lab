import './styles.css';
import './ending.css';
import './adventure.css';
import './tablet.css';
import './quest.css';
import './learning-ux.css';
import './production.css';
import './inquiry.css';
import './polish.css';
import './fit-screen.css';
import './fit-activity.css';
import './fit-report.css';
import './scenic-glass.css';
import './science-guidance.css';
import './certificate.css';
import {mountCertificateWax} from './certificate-wax.js';
import { saveCertificatePng } from './certificate-png';
import { coachMarkup, bindCoach } from './coach';
import { concepts, conceptMarkup, bindConcept } from './concept-video';
import { bindTrialReplay, trialReplayMarkup } from './trial-replay';
import { questHud, questTitle } from './quest-ui';
import { inquiryView, inquiryNext, advanceInquiry, inquirySteps } from './inquiry';
import { promptPending } from './inquiry-prompts';
import { inquiryPhase } from './inquiry-model';
import { missionView, prepareQuickMailbox } from './mission-play';
import { missionReady } from './mission-model';
import { ringFallback } from './ring-fallback';
import { rememberExperiment } from './experiment-scenes';
import { captureRunFrame } from './run-course';
import { missionQuestion, missionGuide, questRewards, abilityStatements } from './mission-content';
import { settingsContent } from './settings-content';
import { expeditionMarkup, mountExpedition, residents, type ExpeditionHandle } from './expedition';
import { bindResidentChat, chatMarkup } from './resident-chat';
import { openGameSettings } from './game-settings';
import { playStory, type FilmId } from './story-video';
import { ensureAudio, syncAudioSettings, playEffect, playNarration, playUnlock, effectRinging, narrationActive, setAudioPaused, setMusicTheme, setMusicDuck, READING_DUCK, normalizedAudioSettings, anySoundOn } from './game-audio';
import { restorationView } from './restoration';
import { bindPlacement } from './manipulation';
import { bindFingerTaps } from './finger-taps.js';
import { trialPicture, readableRecord } from './trial-records';
import { rewardBelt } from './rewards';
import { learningNotesMarkup } from './learning-notes';
import { accessible, completeActivity, coreReady, designResult, emptyActivity, evidenceNames, forceKind, freshSave, progress, ready, record, stageNames, type Activity, type Evidence, type Save } from './domain';
import { resetSave, load, persist, persistenceError, migrationNotice } from './storage';
import { ideaView } from './idea-lab';
import { usesIdeaLab } from './idea-model';
import { icon, mascot } from './art';
import type { View } from './activity-types';
import { bindRewardSound, dropRewardCard, holdRewardCard, ownedRewardCards, queueRewardCard, revealRewardCard, rewardCardDue, rewardCardOrigin, rewardSlotsHtml } from './map-reward-cards';

const app = document.querySelector<HTMLDivElement>('#app')!;
bindFingerTaps(window);
type Page = 'title' | 'city' | 'activity' | 'core' | 'ending' | 'certificate';
let s: Save = freshSave(), page: Page = 'title';
let screen = 1, city: ExpeditionHandle | undefined, cleanup: (() => void) | undefined;
let saveTimer = 0, saving = false, saveMessage = '', modalCleanup: (() => void) | undefined;
let resetting = false, openingActivity = false;
const resetChannel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('push-pull-city:reset') : null;
resetChannel?.addEventListener('message', event => {
  if (event.data !== 'reset' || resetting) return;
  resetting = true;
  clearTimeout(saveTimer);
  saveTimer = 0;
  window.location.reload();
});
type PracticeBackup = Pick<Save,'activities'|'design'|'designs'|'idea'>;
let practiceBackup: PracticeBackup | null = null;
type Route = { page: Page; screen: number };
let adminBackup: { save: Save; route: Route; history: Route[]; practice: PracticeBackup | null } | null = null;
let currentRoute: Route = { page: 'title', screen: 1 };
const backStack: Route[] = [];
let historyDepth: number = history.state?.depth ?? 0;
let stopCompanionVoice = () => {};
const adminOn = () => adminBackup !== null;
const canEnter = (n: number) => accessible(s, n, adminOn());
const canActivate = () => coreReady(s, adminOn());
const esc = (x: unknown) => String(x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function sound(success = false) { ensureAudio(s.settings); playEffect(success ? 'success' : 'click', s.settings); }
bindRewardSound(name => playEffect(`card-${name}`, s.settings));
// The header button is the master switch: on while any of music, effects or voices is on.
const mapSoundOn = () => anySoundOn(s.settings);
function syncMapSoundButton() {
  const control=app.querySelector<HTMLButtonElement>('[data-action="sound"]');
  if(!control)return;
  const enabled=mapSoundOn();
  control.setAttribute('aria-pressed',String(enabled));
  control.innerHTML=icon(enabled?'sound':'mute',27);
}
function notify(text: string) { document.querySelector('.toast')?.remove(); const toast = document.createElement('div'); toast.className = 'toast'; toast.setAttribute('role', 'status'); toast.textContent = text; document.body.append(toast); window.setTimeout(() => toast.remove(), 4200); }
function saveView() {
  const el=document.querySelector('#save-status');if(el){el.textContent=adminOn()?'미리보기 · 원래 기록은 보존돼':saving?'기록 중…':saveMessage||'이 기기에 자동 저장';el.classList.toggle('save-error',Boolean(saveMessage));}
  let warning=document.querySelector<HTMLButtonElement>('.quest-save-warning');
  if(saveMessage&&!adminOn()){if(!warning){warning=document.createElement('button');warning.className='quest-save-warning';warning.setAttribute('role','alert');warning.addEventListener('click',()=>void flush());document.body.append(warning);}warning.textContent='기록을 저장하지 못했어 · 눌러서 다시 저장';warning.title=saveMessage;}else warning?.remove();
}
function saveSnapshot(): Save {
  if (!practiceBackup) return s;
  return { ...s, activities: practiceBackup.activities, design: practiceBackup.design, designs: practiceBackup.designs, idea: practiceBackup.idea, resume: 0 };
}
async function flush() { if (adminOn() || resetting) return; clearTimeout(saveTimer); saveTimer=0; saving = true; saveView(); try { const owner=s, snap = saveSnapshot(); await persist(snap); owner.revision = snap.revision; saveMessage = ''; } catch (e) { saveMessage = e instanceof Error ? e.message : '저장 실패 · 다시 시도'; } finally { saving = false; saveView(); } }
function touch() {
  if (adminOn() || resetting) return; s.updated = new Date().toISOString(); clearTimeout(saveTimer); saveTimer = window.setTimeout(() => void flush(), 500); }
function cleanPage() { stopCompanionVoice(); cleanup?.(); cleanup = undefined; city?.destroy(); city = undefined; modalCleanup?.(); modalCleanup = undefined; document.querySelector('.modal-backdrop')?.remove(); }
function restorePractice() { if (!practiceBackup) return; s.activities = practiceBackup.activities; s.design = practiceBackup.design; s.designs = practiceBackup.designs; s.idea = practiceBackup.idea; practiceBackup = null; }
function go(next: typeof page, remember = true) {
  if (remember && (next !== currentRoute.page || (next === 'activity' && screen !== currentRoute.screen))) { backStack.push({ ...currentRoute }); historyDepth++; history.pushState({ depth: historyDepth }, ''); }
  cleanPage(); document.querySelector('.toast')?.remove(); if (next !== 'activity') restorePractice(); page = next;
  if (next === 'ending') setMusicTheme('final', true);
  currentRoute = { page, screen }; render(); window.scrollTo({ top: 0, behavior: 'instant' });
}
// Back walks up the city: activity and result screens -> map -> title. Leaving the title is the browser's usual back.
const parentPage = (p: typeof page): typeof page | null => p === 'title' ? null : p === 'city' ? 'title' : 'city';
function goBack(fromHistory = false) {
  let previous = backStack.pop();
  // The ending film is something that passed, not a place: back from the certificate skips it.
  if (previous?.page === 'ending' && page !== 'ending') previous = backStack.pop();
  const parent = parentPage(page);
  if (parent === 'city' && (!previous || previous.page === 'title')) {
    // Opened straight from the title (이어 하기) or after a reload: show the map first and keep the title one step further back.
    if (previous) { backStack.push(previous); historyDepth++; history.pushState({ depth: historyDepth }, ''); }
    previous = { page: 'city', screen };
  } else if (!previous) {
    if (parent) previous = { page: parent, screen };
    else { if (fromHistory) history.go(-historyDepth - 1); return; }
  }
  if (previous.page === 'activity' && canEnter(previous.screen)) startActivity(previous.screen, s.evidence.length > Math.floor((previous.screen - 1) / 2), false);
  else go(previous.page === 'activity' ? 'city' : previous.page, false);
}
async function startActivity(n: number, practice = false, remember = true) {
  if (openingActivity || resetting) return;
  if (!canEnter(n)) return notify('앞의 탐구를 마치면 이 활동이 열려.');
  if ((practice || adminOn()) && !practiceBackup) { practiceBackup = { activities: structuredClone(s.activities), design: structuredClone(s.design), designs: structuredClone(s.designs), idea: structuredClone(s.idea) }; const first = Math.floor((n - 1) / 2) * 2 + 1; s.activities[first] = emptyActivity(); s.activities[first + 1] = emptyActivity(); if (first === 9) s.idea = undefined; }
  if(n<=2){n=2;prepareQuickMailbox(s.activities[n] ||= emptyActivity());}
  screen = n; s.activities[n] ||= emptyActivity(); s.resume = practiceBackup ? 0 : n;
  if (n === 2 && !practiceBackup && !adminOn()) {
    // Save the entry checkpoint before showing a bench the learner can refresh.
    openingActivity = true;
    const from = currentRoute;
    app.inert = true;
    city?.pause(true);
    await flush();
    openingActivity = false;
    if (resetting) return;
    app.inert = false;
    if (currentRoute === from) go('activity', remember);
    return;
  }
  go('activity', remember); touch();
}
function button(action: string, label: string, style = 'soft', disabled = false) { return `<button class="btn ${style}" data-action="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`; }
function render() {
  setMusicTheme(page === 'ending' || page === 'certificate' ? 'final' : 'main');
  // Activity and result-reading screens keep the music a little lower than the map (still 8 LU under the voices).
  setMusicDuck('reading', page === 'activity' || page === 'core', READING_DUCK);
  document.body.classList.add('quest-mode');
  document.body.classList.toggle('reduce-motion', !s.settings.motion);
  document.body.classList.toggle('activity-mode', page === 'activity');
  let html = '';
  switch (page) {
    case 'title': html = titlePage(); break;
    case 'city': html = cityPage(); break;
    case 'activity': html = activityPage(); break;
    case 'core': html = corePage(); break;
    case 'ending': html = endingPage(); break;
    case 'certificate': html = certificatePage(); break;
  }
  app.innerHTML = `${questHud({ first: page === 'title', map: page !== 'city', canBack: backStack.length > 0, teacher:adminOn(), sound:page==='city'?mapSoundOn():undefined, rewards:page==='city'?rewardSlotsHtml(s):undefined })}<main id="main-content" class="page page-${page}">${html}</main>`;
  bindCommon();
  if (page === 'city') void bindCity();
  if (page === 'activity') bindActivity();
  if (page === 'core') bindCore();
  if (page === 'ending') bindEnding();
  if (page === 'certificate') {
    mountCertificateWax(document.querySelector<HTMLElement>('.certificate')!,{label:'자석 탐구\n연구원 인증',reduced:!s.settings.motion,onImpact:()=>playEffect('encounter-finish',s.settings)});
    document.querySelectorAll<HTMLButtonElement>('[data-ability]').forEach(b => b.addEventListener('click', () => { const i = Number(b.dataset.ability), out = document.querySelector<HTMLElement>('#certificate-ability')!; s.settings.ability = i; document.querySelectorAll('[data-ability]').forEach(o => o.setAttribute('aria-pressed', String(o === b))); out.querySelector('strong')!.textContent = certificateAbility(i); out.hidden = false; playEffect('success', s.settings); touch(); })); }
  saveView();
}
function titlePage() { return questTitle(s,adminOn()); }
function cityPage() { return expeditionMarkup(s, adminOn()); }
function bindCity() {
  city = mountExpedition(document.querySelector('.quest-city')!, {save:s,admin:adminOn(),onPosition:p=>{if(s.city.x!==p.x||s.city.y!==p.y){s.city=p;touch();}},onEncounterSave:hits=>{const before=ownedRewardCards(s);s.mapEncounters={...s.mapEncounters,...hits};touch();void flush();ownedRewardCards(s).forEach((owned,index)=>{if(owned&&!before[index])earnRewardCard(index);});},encounterHold:()=>rewardCardDue()||farewellOver()||effectRinging('card-complete'),onArrive:showPlace,onResident:showResident});
}
// Cards whose villain may still be saying goodbye: card → when the villain fell and how long its exit pose takes.
const farewells=new Map<number,{at:number;exit:number}>();
const FAREWELL_LIMIT=6500;
const farewellSpoken=({at,exit}:{at:number;exit:number})=>{const waited=performance.now()-at;return waited>=exit&&(!narrationActive()||waited>=FAREWELL_LIMIT);};
/** A goodbye has just ended: the villains and the finale wait from this frame on, before the card's own timer comes round. */
const farewellOver=()=>[...farewells.values()].some(farewellSpoken);
/** The card follows the villain's exit and its goodbye line. An open card pauses the map (below), so the all-villains finale waits until the card is put away and the full-set jingle has rung out. */
function earnRewardCard(index:number) {
  const expedition=city,farewell={at:performance.now(),exit:s.settings.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches?760:520};
  holdRewardCard(index);farewells.set(index,farewell);
  let origin:ReturnType<typeof rewardCardOrigin>,noted=false;
  const open=()=>{
    if(page!=='city'||city!==expedition){farewells.delete(index);return dropRewardCard(index,s);}
    // The card flies in from where the villain stood, even if its goodbye outlasts the exit pose.
    if(!noted){noted=true;origin=rewardCardOrigin(index);}
    // The goodbye line is heard first (it starts 0.3 s after the hit); the card never talks over it.
    if(!farewellSpoken(farewell)){window.setTimeout(open,100);return;}
    // It is the card's turn from here: the villains and the finale wait behind it (encounterHold), also while it waits for a dialog.
    queueRewardCard(index);farewells.delete(index);
    // Settings or a resident opened in the meantime go first.
    if(app.inert||document.querySelector('.modal-backdrop,dialog[open]')){window.setTimeout(open,300);return;}
    void revealRewardCard(index,s,origin);
  };
  window.setTimeout(open,farewell.exit);
}
// The map stands still while a new card or the card album is open.
let cardLayerOpen=false;
new MutationObserver(()=>{
  const open=Boolean(document.querySelector('.rc-layer'));
  if(open===cardLayerOpen)return;
  cardLayerOpen=open;city?.pause(open||Boolean(document.querySelector('.modal-backdrop')));
}).observe(document.body,{childList:true});
function showResident(stage:number, completion?: { reward: string; destination: number; label: string }) {
  const {name}=residents[stage];
  const expedition = city;
  let dispose=()=>{};
  const modal=showModal(chatMarkup(s,stage,completion),`${name} 이야기`,()=>dispose());
  modal.dialog.className='resident-conversation';
  modal.dialog.parentElement!.classList.add('resident-conversation-backdrop');
  modal.dialog.querySelector('[data-action="next-zone"]')?.addEventListener('click',()=>{
    modal.close();
    if(completion&&city===expedition)expedition?.goTo(completion.destination);
  });
  dispose=bindResidentChat(modal.dialog,s,stage,()=>{
    const marker=app.querySelector<HTMLButtonElement>(`[data-resident="${stage}"]`);
    if(marker){
      marker.dataset.greeted='true';
      marker.setAttribute('aria-label',marker.title=`${name} 다시 대화하기`);
      marker.querySelector('.resident-bubble')!.textContent='···';
    }
    playEffect('success',s.settings);touch();
  });
}
function showPlace(index:number) {
  const open=adminOn() || index<=s.evidence.length, done=index<s.evidence.length;
  if(adminOn()){
    if(index===5){s.final.report=true;go(s.final.complete?'certificate':'core');}
    else startActivity(index*2+1);
    return;
  }
  const enterPlace=()=>{
    if(index===5){s.final.report=true;touch();go(s.final.complete?'certificate':'core');}
    else startActivity(index*2+(done||!s.completed.includes(index*2+1)?1:2),done);
  };
  // Walking or tapping in behaves like the guided route: open places start at once, locked ones only say why.
  if(open){enterPlace();return;}
  const place=index===5?'중앙 광장':stageNames[index], last=place.charCodeAt(place.length-1)-0xac00;
  notify(`${place}${last>=0&&last%28?'은':'는'} 앞 구역의 탐구를 마치면 열려.`);
}
let currentView: View;
// Teacher unlock opens every step, so "next" always moves on without writing completion records.
function nextStep(a: Activity) {
  if(screen===2&&a.values.mailboxQuickRepair===true)return {label:'수리 마치기', enabled:missionReady(screen,a,s)&&(adminOn()||!promptPending(screen,a,s))};
  if(screen===8&&a.values.puzzleRevision===2&&inquiryPhase(a)==='experiment'&&a.values.deliveryConceptSeen!==true)return {label:'배달 마치기',enabled:missionReady(screen,a,s)};
  const next = inquiryNext(screen, a, s);
  if (!adminOn()) return next;
  if (inquiryPhase(a) === 'experiment' && !(a.values.inquiryVersion === 2 && screen % 2)) return { label: next.label, enabled: true };
  return { label: screen % 2 ? '다음 탐구로' : screen < 10 ? '다음 구역으로' : '도시로 돌아가기', enabled: true };
}
function activityPage() {
  const model=s;
  const a=model.activities[screen] ||= emptyActivity();
  if(usesIdeaLab(model,screen)){a.values.ideaVersion=1;currentView=ideaView(screen,a,model,adminOn());return currentView.html;}
  const quick=screen===2&&a.values.mailboxQuickRepair===true;
  currentView=quick?missionView(screen,a,model):inquiryView(screen,a,model,adminOn());
  const next=nextStep(a);
  return `<section class="quest-activity${quick?' quick-mailbox':''}${adminOn() ? ' is-preview' : ''}"><header class="mission-head"><span class="stage-label">구역 ${Math.ceil(screen/2)} · ${stageNames[Math.floor((screen-1)/2)]}${forceKind(screen)?` · <b class="force-kind">${forceKind(screen)}</b>`:''}${quick?'':` · 탐구 ${screen%2?1:2}/2`}</span><h1 class="mission-question">${missionQuestion(screen,a)}</h1><div class="mission-head-row">${quick?'':inquirySteps(screen,a)}</div></header><div id="experiment-root" class="screen-${screen}">${currentView.html}</div>${coachMarkup(screen)}<p class="mission-next-action" aria-live="polite" aria-atomic="true"></p><button class="quest-cta mission-cta" data-action="complete" ${next.enabled?'':'disabled'}>${next.label} ${icon('arrow',24)}</button></section>`;
}
function openRecords() {
  const a = s.activities[screen];
  const trials = a.trials || [];
  const replay = trials.length || !a.records.length ? trialReplayMarkup(trials) : '<p class="replay-empty">이 탐구에는 글로 남긴 관찰이 있어.</p>';
  const notes = a.records.length ? `<details class="replay-notes" ${trials.length?'':'open'}><summary>관찰 메모 ${a.records.length}개</summary><ul class="observation-list">${a.records.map(r=>`<li><strong>${esc(r.label)}</strong><span>${esc(readableRecord(r.result))}</span></li>`).join('')}</ul></details>` : '';
  let dispose = () => {};
  const modal = showModal(`<div class="record-drawer-content"><h2>내 실험 다시 보기</h2>${learningNotesMarkup([a])}${replay}${notes}</div>`, '내 실험 다시 보기',()=>dispose());
  dispose = bindTrialReplay(modal.dialog, trials, s.settings.motion);
}
function meta() {
  const a = s.activities[screen]; if (page !== 'activity' || !a || a.values.ideaVersion === 1) return;
  const done = ready(screen, a, s); const next=nextStep(a); const button = document.querySelector<HTMLButtonElement>('[data-action="complete"]'); if (button) { button.disabled = !next.enabled; button.innerHTML=`${next.label} ${icon('arrow',24)}`; }
  const hint = document.querySelector('#completion-hint'); if (hint) hint.textContent = done ? '탐구를 마쳤어! 다음으로 가볼까?' : '직접 실험하고 발견을 기록해보자.';
  const count = document.querySelector('#record-count'); if (count) count.textContent = `${a.records.length}개의 관찰`;
  document.querySelector('.quest-activity')?.dispatchEvent(new Event('coach-update'));
}
function bindActivity() {
  const root = document.querySelector<HTMLElement>('#experiment-root')!;
  if (s.activities[screen].values.ideaVersion === 1) {
    const dispose = currentView.bind({ screen, a: s.activities[screen], s, root, refresh: () => { cleanup?.(); cleanup = undefined; render(); }, touch, meta, notify });
    cleanup = () => dispose?.();
    return;
  }
  bindConceptLinks(document.querySelector('.quest-activity')!);
  const model=s, a=model.activities[screen];
  const saveStudentWork = !practiceBackup && !adminOn();
  const saveMailbox = saveStudentWork && screen === 2 && a.values.mailboxQuickRepair === true;
  const saveKeyDiscovery = saveStudentWork && screen === 4 && a.values.liveKeyRescue === true && inquiryPhase(a) !== 'experiment';
  const redraw = (active: HTMLElement | null) => {
    if (!root.isConnected || resetting) return;
    const scroll = window.scrollY;
    const card = root.querySelector<HTMLElement>('.field-content') || root.querySelector<HTMLElement>('.inquiry-card'), cardTop = card?.scrollTop;
    const phase = root.querySelector<HTMLElement>('[data-phase]')?.dataset.phase;
    const focus = active?.dataset.drag ? `[data-drag="${active.dataset.drag}"]` : active?.dataset.field ? `[data-field="${active.dataset.field}"]` : active?.dataset.inquiryGroup ? `[data-inquiry-group="${active.dataset.inquiryGroup}"][data-value="${active.dataset.value}"]` : active?.dataset.inquiry ? `[data-inquiry="${active.dataset.inquiry}"]` : '';
    cleanup?.(); cleanup = undefined; render();
    const nextRoot = document.querySelector<HTMLElement>('#experiment-root')!;
    if (phase === nextRoot.querySelector<HTMLElement>('[data-phase]')?.dataset.phase) {
      if (focus) (nextRoot.querySelector<HTMLElement>(focus) || (active?.dataset.inquiry==='field-test' ? nextRoot.querySelector<HTMLElement>('[data-inquiry="field-next"]') : null))?.focus({ preventScroll: true });
      const nextCard = nextRoot.querySelector<HTMLElement>('.field-content') || nextRoot.querySelector<HTMLElement>('.inquiry-card');
      if (nextCard && cardTop !== undefined) nextCard.scrollTop = cardTop;
    }
    if (phase === 'explain' && nextRoot.querySelector('[data-phase="complete"]')) {
      document.querySelector<HTMLButtonElement>('[data-action="complete"]')?.focus({ preventScroll:true });
    }
    window.scrollTo({ top: scroll, behavior: 'instant' });
  };
  const refresh = () => {
    if (resetting) return;
    const active = document.activeElement as HTMLElement | null;
    if (!saveMailbox && !saveKeyDiscovery) return redraw(active);
    // A visible step or selected answer should survive an immediate reload.
    root.inert = true;
    void flush().then(() => redraw(active));
  };
  const activityTouch = saveMailbox ? () => {
    touch();
    // Batch a single interaction's changes and save them as soon as it settles.
    queueMicrotask(() => { if (saveTimer && root.isConnected && !root.inert) void flush(); });
  } : touch;
  const viewCleanup = currentView.bind({ screen, a, s:model, root, refresh, touch: activityTouch, meta, notify });
  const placementCleanup = bindPlacement(root);
  const coachCleanup = bindCoach(document.querySelector('.quest-activity')!, screen, a, model);
  // Cards and feedback start below the mission head, whatever its wrapped height.
  const shell = document.querySelector<HTMLElement>('.quest-activity')!, head = shell.querySelector<HTMLElement>('.mission-head')!;
  // Keep optional help useful without stacking several panels over the experiment.
  const helpEvents=new AbortController();
  const closeOtherHelp=(keep:HTMLElement)=>{
    shell.querySelectorAll<HTMLDetailsElement>('.play-question[open]').forEach(panel=>{if(panel!==keep)panel.open=false;});
    const coach=shell.querySelector<HTMLButtonElement>('.coach-toggle');
    if(keep!==coach&&coach?.getAttribute('aria-expanded')==='true')coach.click();
  };
  shell.addEventListener('toggle',event=>{const panel=event.target;if(panel instanceof HTMLDetailsElement&&panel.open&&panel.matches('.play-question'))closeOtherHelp(panel);},{capture:true,signal:helpEvents.signal});
  shell.addEventListener('click',event=>{const coach=(event.target as HTMLElement).closest<HTMLElement>('.coach-toggle');if(coach?.getAttribute('aria-expanded')==='true')closeOtherHelp(coach);},{signal:helpEvents.signal});
  const placeHead = () => shell.style.setProperty('--head-bottom', `${Math.ceil(head.getBoundingClientRect().bottom - shell.getBoundingClientRect().top)}px`);
  const headObserver = new ResizeObserver(placeHead); headObserver.observe(head); placeHead();
  cleanup = () => { viewCleanup?.(); placementCleanup(); coachCleanup(); headObserver.disconnect(); helpEvents.abort(); };
  root.addEventListener('revise', () => startActivity(9));
  root.addEventListener('open-3d', event => open3d((event as CustomEvent<Open3d>).detail));
}
let finishingActivity = false;
async function finishActivity(conceptDone = false) {
  if (finishingActivity) return;
  finishingActivity = true;
  try { await finishActivityOnce(conceptDone); } finally { finishingActivity = false; }
}
async function finishActivityOnce(conceptDone: boolean) {
  const activity=s.activities[screen], idea=activity.values.ideaVersion===1;
  const quick=screen===2&&activity.values.mailboxQuickRepair===true;
  const remember=()=>{
    const root=document.getElementById('experiment-root'),run=!!root?.querySelector('.run-mode');
    const canvas=run?captureRunFrame(activity):root?.querySelector<HTMLCanvasElement>('.mission-board > canvas');
    rememberExperiment(activity,canvas??null,run);
  };
  if(screen===8&&activity.values.puzzleRevision===2&&inquiryPhase(activity)==='experiment'&&activity.values.deliveryConceptSeen!==true){
    if(!missionReady(screen,activity,s))return;
    if(!conceptDone){
      remember();
      touch();
      openConcept(3,false,()=>void finishActivity(true),'발견 정리로 →');
      return;
    }
    activity.values.deliveryConceptSeen=true;
  }
  if(quick){
    if(!ready(screen,activity,s)||!adminOn()&&promptPending(screen,activity,s))return;
    if(!conceptDone){
      remember();
      touch();
      openConcept(0,false,()=>void finishActivity(true));
      return;
    }
    if(adminOn())return startActivity(3);
  }
  if(!quick&&!idea&&inquiryPhase(activity)==='experiment'&&(adminOn()||missionReady(screen,activity,s)))remember();
  if(adminOn()){if(!idea&&advanceInquiry(activity)){cleanup?.();cleanup=undefined;render();return;}sound(true);if(screen<10)return startActivity(screen+1);restorePractice();go('city');return;}
  if(!quick&&!idea&&inquiryPhase(activity)==='experiment'&&missionReady(screen,activity,s)&&advanceInquiry(activity)){
    if(!practiceBackup&&(screen===8||screen===4&&activity.values.liveKeyRescue===true)){
      const bench=document.querySelector<HTMLElement>('#experiment-root')!;
      bench.inert=true;
      await flush();
      if(!bench.isConnected||resetting)return;
    }else touch();
    cleanup?.();cleanup=undefined;render();return;
  }
  if (!ready(screen, s.activities[screen], s)) return;
  sound(true);
  if (practiceBackup) { if (screen % 2) return startActivity(screen + 1); restorePractice(); s.resume = 0; await flush(); go('city'); notify('다시 탐구했어! 처음 발견과 복구 기록은 그대로 보관돼.'); return; }
  const stage = Math.floor((screen - 1) / 2);
  const newResident = screen % 2 === 0 && !s.evidence.some(e => e.stage === stage);
  if (screen === 9 && !idea) { record(s.activities[9],{ key: 'design', label: '최초 설계 초안', result: `${s.design.template === 'box' ? '보관함' : '원격 운반 도구'} · ${s.design.pair === 'iron' ? '철 부품' : '자석 쌍'} · 거리 ${s.design.gap <= 36 ? '가까움' : '멀어짐'} · ${s.design.aligned ? '마주 보게 배치' : '배치 조정 전'}` }); }
  const lampLit = s.completed.includes(screen);
  if (!completeActivity(s, screen)) return;
  await flush();
  if (screen % 2) {
    // The entrance lamp comes on once: its cue follows the completion sound, and the next room's voice waits for it.
    if(!idea&&!lampLit)playUnlock(s.settings,600);
    startActivity(screen+1);if(!idea)notify(`첫 탐구 완료! ${stageNames[stage]} 입구등이 켜졌어.`);return;
  }
  const reveal=()=>{
    go('city');
    if(newResident&&city){
    const expedition=city;
    expedition.welcomeResident(stage);
    if(s.settings.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      // Let the newly repaired facade become visible before the existing resident dialogue opens.
      window.setTimeout(()=>{
        if(page==='city'&&city===expedition&&!app.inert)showReward(stage,true);
      },950);
      return;
    }
  }
    showReward(stage,newResident);
  };
  if(!quick && !(screen===8&&activity.values.deliveryConceptSeen===true)){
    openConcept(stage,false,reveal,'복구 결과 보기');
  }else reveal();
}
function showReward(stage: number,newResident: boolean) {
  playEffect('reward',s.settings);
  const kit = questRewards[stage];
  const nextLabel=stage<4?'다음 구역으로 →':'중앙 광장으로 →';
  if (newResident) {
    const reward = `<div class="resident-stage-reward"><strong>${icon(kit.icon,20)} ${kit.name} 획득</strong><span>도시 복구 ${progress(s)}%</span></div>`;
    showResident(stage, { reward, destination: s.evidence.length, label: nextLabel });
    return;
  }
  const classic=`<div class="reward-celebration">${mascot('mili', 150, 3)}<div class="award-icon">${icon(kit.icon, 38)}</div>${mascot('dangi', 150, 3)}</div><span class="eyebrow">DISCOVERY ${String(stage + 1).padStart(2, '0')}</span><h2>${kit.name} 획득!</h2><p>${kit.change}<br><strong>${kit.use}</strong></p><p class="reward-evidence">${evidenceNames[stage]}도 연구 가방에 보관했어.</p><div class="award-progress">도시 복구 <strong>${progress(s)}%</strong></div><div class="modal-actions">${button('next-zone', nextLabel, 'primary')}${button('modal-close', '도시 둘러보기')}<button class="quest-text-button" data-concept="${stage}">개념 영상 보기 · 선택</button></div>`;
  const modal=showModal(classic,'연구 기록 완성');
  modal.dialog.querySelector('[data-action="next-zone"]')?.addEventListener('click', () => {
    modal.close();
    city?.goTo(s.evidence.length);
  });
  bindConceptLinks(modal.dialog);
}
function evidenceCard(e: Evidence) { return `<article class="evidence-card"><span class="evidence-number">0${e.stage + 1}</span><div><span class="eyebrow">${stageNames[e.stage]}</span><h3>${evidenceNames[e.stage]}</h3>${e.activities.flatMap(a => a.trials || []).slice(-1).map(trialPicture).join('')}${learningNotesMarkup(e.activities)}<button type="button" class="btn concept-link" data-concept="${e.stage}">12초 개념 영상 다시 보기</button><details><summary>전체 실험 기록 ${e.summary.length}개</summary><ul>${e.summary.map(t => `<li>${esc(readableRecord(t))}</li>`).join('')}</ul></details></div><span class="evidence-stamp">발견</span></article>`; }
function evidenceCollection(items: Evidence[], prefix: string) {
  const names=['생활','재료','극','원격','발명'];
  return `<div class="evidence-browser"><div class="evidence-tabs" role="tablist" aria-label="구역별 내 발견">${items.map((e,i)=>`<button type="button" role="tab" id="${prefix}-tab-${i}" aria-controls="${prefix}-panel-${i}" aria-selected="${i===items.length-1}" tabindex="${i===items.length-1?0:-1}" data-evidence="${i}">${e.stage+1} · ${names[e.stage]}</button>`).join('')}</div>${items.map((e,i)=>`<div class="evidence-panel" role="tabpanel" id="${prefix}-panel-${i}" aria-labelledby="${prefix}-tab-${i}" ${i===items.length-1?'':'hidden'}>${evidenceCard(e)}</div>`).join('')}</div>`;
}
function bindEvidenceTabs(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.evidence-browser').forEach(browser=>{
    const tabs=[...browser.querySelectorAll<HTMLButtonElement>('[data-evidence]')],panels=[...browser.querySelectorAll<HTMLElement>('.evidence-panel')];
    const select=(index:number,focus=false)=>{tabs.forEach((tab,i)=>{tab.setAttribute('aria-selected',String(i===index));tab.tabIndex=i===index?0:-1;panels[i].hidden=i!==index;});if(focus)tabs[index].focus();};
    tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>select(i));tab.addEventListener('keydown',event=>{let next=i;if(event.key==='ArrowRight')next=(i+1)%tabs.length;else if(event.key==='ArrowLeft')next=(i-1+tabs.length)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();select(next,true);});});
  });
}
function notebook() {
  const content = s.evidence.length ? evidenceCollection(s.evidence,'bag') : `<div class="empty-notebook">${mascot('dangi', 110)}<h3>아직 연구 기록이 없어.</h3><p>한 구역의 두 활동을 마치면 네 발견이 여기에 차곡차곡 모여.</p></div>`;
  showModal(`<span class="eyebrow">MY RESEARCH KIT</span><h2>우리 도시의 연구 기록</h2><p>${s.evidence.length} / 5개의 발견을 모았어.</p>${rewardBelt(s)}<div class="notebook-list">${content}</div>`, '연구 가방');
  bindConceptLinks(document.querySelector('.modal')!);
  bindEvidenceTabs(document.querySelector('.modal')!);
}
let finalScene: View;
function corePage() {
  finalScene = restorationView(s,adminOn());
  return '<div id="final-root" class="quest-core">' + finalScene.html + '</div>';
}
function bindCore() {
  const root = document.querySelector<HTMLElement>('#final-root')!;
  const dispose = finalScene.bind({ screen: 10, a: emptyActivity(), s, root, touch, meta: () => {}, notify, refresh: () => { cleanup?.(); cleanup = undefined; render(); } });
  root.addEventListener('activate-final', () => { void activate(); });
  cleanup = () => { dispose?.(); };
}
async function activate() { if (!canActivate() || s.final.complete) return; s.final.complete = true; s.final.date ||= new Date().toISOString(); await flush(); sound(true); go('ending'); }
// The ending page is the finale film; its closing card leads to the certificate.
function endingPage() { return '<section class="ending-film" aria-label="도시 축제 영상"></section>'; }
function bindEnding() { cleanup = playStory('final', { effects: normalizedAudioSettings(s.settings).effects, voice: normalizedAudioSettings(s.settings).voice, motion: s.settings.motion, onDone: () => go('certificate') }); }
/** Story film over the current page (intro, or replays from settings). The page pauses underneath. */
function openFilm(id: FilmId, onDone: () => void, replay = false) {
  stopCompanionVoice();
  modalCleanup?.(); document.querySelector('.modal-backdrop')?.remove();
  city?.pause(true); window.dispatchEvent(new CustomEvent('experiment-pause', { detail: true }));
  const release = () => { close(); if (modalCleanup === release) modalCleanup = undefined; city?.pause(false); window.dispatchEvent(new CustomEvent('experiment-pause', { detail: false })); };
  const close = playStory(id, { effects: normalizedAudioSettings(s.settings).effects, voice: normalizedAudioSettings(s.settings).voice, motion: s.settings.motion, replay, onDone: () => { release(); onDone(); } });
  modalCleanup = release;
}
function certificateAbility(index: number): string { return abilityStatements[index]?.replace(/수 있어요\.$/, '수 있음.') ?? ''; }
function certificatePage() {
  const ability = certificateAbility(s.settings.ability ?? -1);
  const sheet = `<div class="certificate"><img class="cert-frame" src="/assets/quest/certificate-frame.webp" alt=""/><div class="certificate-border cert-content">${adminOn() ? '<p class="certificate-preview">관리자 미리보기 · 실제 수료 기록이 아님</p>' : ''}<span class="certificate-overline">밀고 당기는 도시 · 자석 탐험대</span><div class="certificate-medal">${icon('spark', 38)}</div><h2>자석 도시 복구 연구원 인증서</h2><div class="cert-recipient" aria-label="인쇄한 뒤 손으로 적는 받는 사람 빈칸"><div class="cert-ident-row"><span class="cert-blank cert-school" data-cert-blank="school"></span><span>학교</span><span class="cert-blank" data-cert-blank="grade"></span><span>학년</span><span class="cert-blank" data-cert-blank="class"></span><span>반</span><span class="cert-blank" data-cert-blank="number"></span><span>번</span></div><div class="cert-ident-row"><span>이름</span><span class="cert-blank cert-name" data-cert-blank="name"></span></div></div><p>자석의 성질을 직접 관찰하고 실험하여<br><strong>밀고 당기는 도시를 다시 움직이게 하였으므로 이 인증서를 수여함.</strong></p><p class="certificate-ability" id="certificate-ability" ${ability ? '' : 'hidden'}>탐구 성취: <strong>${esc(ability || '')}</strong></p><div class="certificate-achievements">${evidenceNames.map(n => `<span>${icon('check', 17)} ${n.replace(' 기록', '').replace(' 검증서', '')}</span>`).join('')}</div><div class="certificate-bottom">${mascot('mili', 78)}<div class="certificate-date-seal"><div class="cert-stamp"></div><span>${s.final.date ? new Date(s.final.date).toLocaleDateString('ko-KR') : ''}</span></div>${mascot('dangi', 78)}</div><p class="certificate-credit">${esc(settingsContent.copyrightOwner)}</p></div></div>`;
  const actions = `<p class="cert-note">인쇄한 뒤 학교·반·번호·이름을 직접 적어요.</p><div class="certificate-actions">${button('print', `${icon('print', 18)} 인증서 인쇄 / PDF 저장`, 'primary')}${button('cert-png', 'PNG 저장')}${button('city', '닫기')}${button('replay-ending', '엔딩 다시 보기', 'text-button')}</div>`;
  const panel = `<aside class="certificate-panel"><span class="eyebrow">미션 완료</span><h1>우리 도시의 과학 탐험가</h1><fieldset class="ability-picker"><legend>나는 이제 무엇을 할 수 있게 됐을까?</legend><p>가장 자신 있는 한 가지를 골라 인증서에 새겨 봐.</p>${abilityStatements.map((t, i) => `<button type="button" class="ability-option" data-ability="${i}" aria-pressed="${s.settings.ability === i}">${esc(t)}</button>`).join('')}</fieldset></aside>`;
  return `<div class="certificate-stage"><div class="certificate-display">${sheet}${actions}</div>${panel}</div>`;
}
function showModal(content: string, label: string, onClose?: () => void) {
  modalCleanup?.(); document.querySelector('.modal-backdrop')?.remove(); city?.pause(true);
  const previous = document.activeElement as HTMLElement | null, backdrop = document.createElement('div'); backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<section class="modal" role="dialog" aria-modal="true" aria-label="${label}" tabindex="-1"><button class="modal-close icon-button" aria-label="닫기">${icon('close')}</button>${content}</section>`;
  document.body.append(backdrop); const dialog = backdrop.querySelector<HTMLElement>('.modal')!;
  app.inert = true; window.dispatchEvent(new CustomEvent('experiment-pause', { detail: true }));
  let closed = false;
  const close = () => { if(closed)return;closed=true;onClose?.();setAudioPaused(false); backdrop.remove(); app.inert = false; city?.pause(false); window.dispatchEvent(new CustomEvent('experiment-pause', { detail: false })); document.removeEventListener('keydown', trap); if (previous?.isConnected) previous.focus(); modalCleanup = undefined; if (page === 'activity') meta(); };
  const trap = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const nodes = [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, summary, video[controls], [tabindex="0"]')].filter(el=>el.getClientRects().length>0); const first = nodes[0], last = nodes.at(-1); if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { e.preventDefault(); first?.focus(); } } };
  document.addEventListener('keydown', trap); backdrop.querySelectorAll('.modal-close, [data-action="modal-close"]').forEach(b => b.addEventListener('click', close));
  backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); }); dialog.focus(); modalCleanup = close;
  return { dialog, close };
}
function openConcept(stage: number, replay = true, onContinue?: () => void, continueLabel?: string) {
  if(!concepts[stage])return;
  let dispose = () => {};
  const modal = showModal(conceptMarkup(stage,replay,continueLabel),concepts[stage].title,()=>dispose());
  modal.dialog.classList.add('concept-dialog');
  // Silence the screen underneath, then let narration back on: voice-lines.ts reads each concept caption line aloud
  // (el-concept-N-M.mp3), and playNarration stays silent while audio is paused. The narration ducks the music.
  setAudioPaused(true); setAudioPaused(false);
  dispose = bindConcept(modal.dialog,normalizedAudioSettings(s.settings).effects,s.settings.motion,()=>{modal.close();onContinue?.();});
}
type Open3d = { kind: 'rings'; released: boolean; rings: { top: 'N' | 'S'; onPole: boolean }[] };
function open3d(detail: Open3d) {
  const title = '고리자석을 3D로 돌려 보기';
  let dispose = () => {};
  const modal = showModal(`<div class="view3d"><h2>${title}</h2><p class="view3d-guide">끌어서 돌려 봐. 아래에서 올려다보면 마주 보는 면의 극이 보여.</p><div class="view3d-stage" role="img" aria-label="고리자석과 각 면의 극 표시"><p class="view3d-loading">3D 장면을 불러오는 중…</p></div><p class="view3d-note" role="status" aria-live="polite">${detail.released ? '실험대에서 손을 뗀 뒤의 모습이야.' : '아직 손을 떼기 전이야. 실험대에서 손을 떼면 높이가 바뀌어.'}</p></div>`, title, () => dispose());
  modal.dialog.classList.add('view3d-dialog');
  const stage = modal.dialog.querySelector<HTMLElement>('.view3d-stage')!;
  void import('./three-view').then(async m => {
    if (!stage.isConnected) return;
    const lifts = m.ringLifts(detail.rings.filter(r => r.onPole).map(r => r.top), detail.released); let k = 0;
    const release = await m.mountRingView(stage, detail.rings.map(r => ({ ...r, lift: r.onPole ? lifts[k++] : 0 })), s.settings.motion);
    // Closed while loading: free the renderer at once instead of leaving it running detached.
    if (!stage.isConnected) return release();
    dispose = release; stage.querySelector('.view3d-loading')?.remove();
  }).catch(error => {
    if (!stage.isConnected) return;
    const unavailable = error instanceof Error && /WebGL context/i.test(error.message);
    modal.dialog.querySelector<HTMLElement>('.view3d-guide')!.textContent = unavailable
      ? '이 화면에서는 3D를 켤 수 없어. 고리의 윗면과 아랫면을 비교해 봐.'
      : '3D 그림을 불러오지 못했어. 창을 닫고 다시 열어 봐.';
    stage.removeAttribute('role'); stage.removeAttribute('aria-label');
    stage.innerHTML = ringFallback(detail.rings);
    modal.dialog.querySelector<HTMLElement>('.view3d-note')!.textContent = '창을 닫으면 실험대에서 이어서 할 수 있어.';
  });
}
function bindConceptLinks(root: HTMLElement) { root.querySelectorAll<HTMLButtonElement>('[data-concept]').forEach(button=>button.addEventListener('click',()=>openConcept(Number(button.dataset.concept)))); }
function setTeacherPreview(enabled:boolean) {
  if(enabled===adminOn())return;
  cleanPage();
  if(enabled){
    if(saveTimer)void flush();
    const preview=structuredClone(s);
    adminBackup={save:s,route:{...currentRoute},history:backStack.splice(0),practice:practiceBackup};
    s=preview;practiceBackup=null;
    go('city',false);
    document.querySelector<HTMLButtonElement>('[data-map-overview]')?.click();
    notify('탐구 10개와 마지막 복구가 모두 열렸어. 원하는 건물로 가 봐.');
  }else if(adminBackup){
    const student=adminBackup;
    adminBackup=null;s=student.save;practiceBackup=student.practice;
    screen=student.route.screen;backStack.splice(0,backStack.length,...student.history);
    go(student.route.page,false);
    notify('학생용으로 돌아왔어. 원래 진행 기록이 그대로 남아 있어.');
  }
  syncAudioSettings(s.settings);
}
async function restartExploration(startNow: boolean) {
  if (resetting) return;
  resetting = true;
  app.inert = true;
  const preview = adminOn();
  const hadPendingSave = Boolean(saveTimer);
  clearTimeout(saveTimer);
  saveTimer = 0;
  const next = freshSave();
  next.settings = { ...s.settings, nickname: '', ability: undefined };
  next.started = startNow;
  try {
    if (!preview) await resetSave(next);
  } catch {
    resetting = false;
    app.inert = Boolean(document.querySelector('.modal-backdrop'));
    if (hadPendingSave) touch();
    notify('탐험 기록을 초기화하지 못했어. 설정에서 다시 시도해 줘.');
    return;
  }
  cleanPage();
  practiceBackup = null;
  screen = 1;
  backStack.length = 0;
  s = next;
  if (!preview) {
    saveMessage = '';
    resetChannel?.postMessage('reset');
  }
  go('title', false);
  resetting = false;
  app.inert = false;
  if (startNow) openFilm('intro', () => go('city'));
  else notify(preview ? '교사용 진행 기록을 지웠어. 학생 기록은 그대로 남아 있어.' : '탐험 기록을 초기화했어. 새로 시작할 수 있어.');
}
function openSettings() {
  modalCleanup?.();
  modalCleanup=openGameSettings({save:s,admin:adminOn(),onChange:()=>{touch();syncAudioSettings(s.settings);syncMapSoundButton();},
    onPause:paused=>{city?.pause(paused);document.querySelector<HTMLElement>('#experiment-root')?.toggleAttribute('inert',paused);window.dispatchEvent(new CustomEvent('experiment-pause',{detail:paused}));},
    onAdminToggle:setTeacherPreview,
    onStory:()=>openFilm('intro',()=>{},true),onEnding:()=>{if(s.final.complete||adminOn())go('ending');},onCertificate:()=>{if(s.final.complete||adminOn())go('certificate');},onRecords:()=>page==='activity'?openRecords():notebook(),
    onReset:()=>void restartExploration(false)
  });
}
function bindCommon() {
  document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b => b.addEventListener('click', () => { const action = b.dataset.action; if(action!=='sound')sound();
    switch (action) {
      case 'home': void flush(); go('title'); break;
      case 'back': void flush(); if (history.state?.depth) history.back(); else goBack(); break;
      case 'start': if (!s.started) { s.started = true; touch(); openFilm('intro', () => go('city')); } else if (s.resume && accessible(s, s.resume)) startActivity(s.resume); else if (s.final.report && !s.final.complete && s.evidence.length === 5) go('core'); else go('city'); break;
      case 'new': if (adminOn()) { notify('전체 해금을 끈 뒤 새 탐험을 시작해줘.'); break; } showModal(`<h2>새로운 탐험을 시작할까?</h2><p>이 기기에 저장된 실험 기록과 도시 복구 진행이 초기화돼.</p><div class="modal-actions">${button('modal-close', '돌아가기')}<button class="btn danger" id="confirm-new">기록 지우고 새로 시작</button></div>`, '새로 시작 확인'); document.querySelector('#confirm-new')?.addEventListener('click', () => void restartExploration(true)); break;
      case 'city': void flush(); go('city'); break;
      case 'sound': {
        const enabled=!mapSoundOn();
        s.settings.sound=enabled;s.settings.music=enabled;s.settings.effects=enabled;s.settings.voice=enabled;
        syncAudioSettings(s.settings);syncMapSoundButton();touch();
        break;
      }
      case 'settings': openSettings(); break;
      case 'companion': {const parent=b.closest('.quest-companion')!,speech=parent.querySelector<HTMLElement>('.quest-speech')!,open=speech.hidden;speech.hidden=!open;b.setAttribute('aria-expanded',String(open));parent.classList.toggle('is-speaking',open);stopCompanionVoice();if(open)stopCompanionVoice=playNarration(`/audio/voices/mascot-${b.dataset.companionType}-title-lv.mp3`,s.settings);break;}
      case 'retry-save': void flush(); break;
      case 'walk-next': city?.goTo(Math.min(5,s.evidence.length),true); break;
      case 'complete': b.disabled = true; void finishActivity(); break;
      case 'hint': notify(missionGuide(screen,s.activities[screen])); break;
      case 'reset-activity': { const a = s.activities[screen]; a.points = {}; a.values.round = 0; a.values.car = 24; a.values.cargo = 25; a.values.distanceStep = 'free'; a.values['paper-in'] = false; delete a.values.say; cleanPage(); render(); touch(); break; }
      case 'reviewed': if (!adminOn() && s.evidence.length !== 5) break; s.final.report = true; touch(); go('core'); break;
      case 'activate': b.disabled = true; void activate(); break;
      case 'certificate': if (adminOn() || s.final.complete) go('certificate'); break;
      case 'replay-ending': if (adminOn() || s.final.complete) go('ending'); break;
      case 'print': window.print(); break;
      case 'cert-png': { const paper = document.querySelector<HTMLElement>('.certificate'); if (paper) void saveCertificatePng(paper, '자석-도시-복구-연구원-인증서.png').catch(() => notify('PNG를 저장하지 못했어. 다시 눌러 줘.')); break; }
    }
  }));
}
window.addEventListener('popstate', () => {
  const depth: number = history.state?.depth ?? 0;
  // There is no forward stack in the game, so a forward step simply returns to where the learner is.
  if (depth > historyDepth) { history.go(historyDepth - depth); return; }
  if (depth === historyDepth) return;
  // Something open on top (settings, a dialog, the card album) closes first; the learner stays on the same screen.
  if (closeOverlay()) { history.pushState({ depth: historyDepth }, ''); return; }
  for (let extra = historyDepth - depth; extra > 1; extra--) backStack.pop();
  historyDepth = depth; void flush(); goBack(true);
});
function closeOverlay(): boolean {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const top = dialogs[dialogs.length - 1];
  if (top) { if (top.dispatchEvent(new Event('cancel', { cancelable: true }))) top.close(); return true; }
  const album = document.querySelector<HTMLElement>('.rc-layer');
  if (album) { album.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; }
  const close = document.querySelector<HTMLElement>('.modal-backdrop .modal-close');
  if (close) { close.click(); return true; }
  return false;
}
async function boot() { app.innerHTML = '<div class="loading-screen"><span class="loading-magnet">∪</span><p>도시로 가는 길을 준비하고 있어…</p></div>'; s = await load(); saveMessage = persistenceError; if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) s.settings.motion = false; render(); syncAudioSettings(s.settings); if (migrationNotice) notify(migrationNotice); }
document.addEventListener('visibilitychange', () => { if (document.hidden) { if(saveTimer)void flush(); city?.pause(true); } else city?.pause(Boolean(document.querySelector('.modal-backdrop,.rc-layer'))); });
window.addEventListener('pagehide', () => { if(saveTimer)void flush(); });
void boot();
