import { emptyActivity, finalRepairPassed, type Save } from './domain';
import { initializeFinal, plazaPuzzleView } from './final-mission';
import { currentInventionTrial } from './trial-records';
import { icon, mascot } from './art';
import { experimentFigure, experimentScenes } from './experiment-scenes';
import { ideaCard } from './idea-content';
import { finalClaims, finalQuestions, initializeReview, reviewPassed, reviewQuestion, type FinalReview } from './final-review';
import { playEffect } from './game-audio';
import './final-notebook.css';
import { emphasizeScience } from './science-guidance';
import type { View } from './activity-types';
import { createChoiceLock, type ChoiceLock } from './choice-lock';

/** Install the same design already tested by the learner without repeating its use test. */
export function installRestoration(s:Save):void {
  const r=initializeFinal(s), verified=s.activities[10];
  r.installed=true;r.revision=s.design.revision;r.template=s.design.template;r.operated=false;r.attempt=emptyActivity();
  if(r.mode==='basic'&&r.repair==='invention'&&s.completed.includes(10)&&verified?.values.paceVersion===1&&currentInventionTrial(verified,s.design.template,s.design.revision)){
    // Preserve the original physical trial, including input path and design revision.
    r.attempt=structuredClone(verified);
    r.operated=finalRepairPassed(s);
    if(r.operated&&!r.segments.includes('invention'))r.segments.push('invention');
  }
}

// The record kept when each zone was finished, not the bench the learner may be replaying now.
function keptRecords(s:Save):Save {
  const activities={...s.activities};
  for(const e of s.evidence)e.activities.forEach((activity,index)=>{if(index<2)activities[e.stage*2+1+index]=activity;});
  return {...s,activities};
}
function recordPhotos(s:Save,stage:number) {
  if(stage===4&&s.idea&&s.activities[10]?.values.ideaVersion===1)return ideaCard(s.idea);
  return experimentScenes(stage*2+1,keptRecords(s));
}

// A wrong photo closes the other photos until the picked one has been looked at large. Kept for this visit only, never saved.
type ClaimLook={lock:ChoiceLock;picked:number;aside:number[];zoom:boolean};
const claimLooks=new WeakMap<FinalReview,ClaimLook[]>();
function claimLook(review:FinalReview,index:number):ClaimLook{
  let all=claimLooks.get(review);if(!all)claimLooks.set(review,all=[]);
  return all[index]??={lock:createChoiceLock({pick:['card'],look:['zoom']}),picked:-1,aside:[],zoom:false};
}

// The narrow note card must not split '다른 / 극은' across lines.
const keepPolesTogether=(html:string)=>html.replace(/(같은|다른) 극/g,'$1&nbsp;극');
/** The goblin says something wrong; the learner answers with one of their own experiment photos. A wrong photo only says where to look. */
function claimsView(s:Save,review:FinalReview,preview:boolean):View {
  const claims=review.claims!,firstPending=claims.findIndex(c=>c!==1),total=finalClaims.length;
  if(!preview&&review.page>(firstPending<0?total:firstPending))review.page=firstPending;
  const summary=review.page>=total,index=Math.min(review.page,total-1),claim=finalClaims[index],solved=claims[index]===1,done=reviewPassed(review);
  const count=claims.filter(c=>c===1).length,records=keptRecords(s),look=claimLook(review,index),locked=!solved&&look.lock.locked;
  const card=(n:number)=>{
    const picked=locked&&n===look.picked,aside=!solved&&look.aside.includes(n);
    const state=solved&&n===claim.activity?' is-correct':picked?' is-look':aside?' is-retry':'';
    const badge=picked?`<b class="final-claim-look">${icon('expand',18)}크게 보기</b>`:'';
    return `<button type="button" data-claim-card="${n}" class="final-answer final-claim-card${state}" ${solved||(locked||aside)&&!picked?'disabled':''}>${experimentFigure(n,records,true)}${badge}</button>`;
  };
  const cards=look.zoom&&!solved?`<div class="final-claim-zoom">${experimentFigure(look.picked,records)}<button type="button" class="btn primary" data-claim-zoom-close>다시 고르기</button></div>`
    :`<div class="final-answer-options final-claim-cards" role="group" aria-labelledby="claim-action">${claim.cards.map(card).join('')}</div>`;
  const title=summary?'나의 자석 탐험 수첩':solved?'도깨비의 말을 바로잡았어!':'도깨비의 틀린 말을 바로잡아 줘!';
  const hint=locked?'고른 사진을 한 번 더 눌러 크게 봐.'
    :look.zoom?'이 사진에서 무엇을 알아봤는지 떠올려 봐.'
    :look.aside.length?claim.clue:'';
  const prompt=solved||hint
    ?`<div id="claim-action" class="final-answer-feedback" role="status" data-result="${solved?'correct':'retry'}"><span>${emphasizeScience(solved?claim.why:hint)}</span></div>`
    :'<h2 id="claim-action">이 말이 틀린 걸 보여 주는 실험을 골라 봐.</h2>';
  const tabs=finalClaims.map((item,i)=>`<button type="button" class="final-bookmark" data-review-page="${i}" aria-current="${!summary&&review.page===i?'step':'false'}" ${!preview&&firstPending>=0&&i>firstPending?'disabled':''}><span aria-hidden="true">${claims[i]===1?'✓':i+1}</span>${item.tab}</button>`).join('');
  const sheet=summary?`
    <div class="final-review-summary"><h1 tabindex="-1" data-review-heading>${done?'도깨비의 말을 모두 바로잡았어!':'교사용 미리보기'}</h1>
    <ul>${finalClaims.map((item,i)=>`<li><img src="/assets/quest/resident-${Math.floor((item.activity-1)/2)+1}.webp" alt=""><div><b>${item.tab}</b><p>${emphasizeScience(item.discovery)}</p></div><span aria-label="${claims[i]===1?'내 기록으로 바로잡음':'아직 고르지 않음'}">${claims[i]===1?'✓':'·'}</span></li>`).join('')}</ul>
    <footer><button type="button" class="btn" data-review-page="0">수첩 다시 보기</button><button type="button" class="btn primary" data-restoration="finish" ${!done&&!preview?'disabled':''}>${preview?'축제 미리보기':'도시 축제 열기'} ${icon('spark',22)}</button></footer></div>`:`
    <div class="final-review-pages final-claim-pages">
      <div class="final-experiment-note final-claim-goblin">
        <div class="final-claim-bubble" data-corrected="${solved}">
          <b id="claim-label">${icon(solved?'check':'close',26)}${solved?'바로잡은 말':'틀린 말'}</b>
          <h1 id="final-question-title" class="final-claim-say" tabindex="-1" data-review-heading aria-labelledby="claim-label final-question-title" aria-describedby="claim-action">${solved?keepPolesTogether(emphasizeScience(claim.discovery)):claim.say}</h1>
        </div>
        <div class="final-goblin" aria-hidden="true"></div>
      </div>
      <section class="final-question" aria-labelledby="claim-action">
        ${prompt}${cards}
        <footer>
          <button type="button" class="btn" data-review-page="${Math.max(0,index-1)}" ${index===0?'disabled':''}>이전 문제</button>
          <button type="button" class="btn primary" data-review-next ${!solved&&!preview?'disabled':''}>${index===total-1?'수첩 완성하기':'다음 문제'} ${icon('arrow',20)}</button>
        </footer>
      </section>
    </div>`;
  return {
    html:`<section class="final-review final-claims" aria-label="나의 자석 탐험 수첩"><div class="final-notebook"><div class="final-clipboard-clip" aria-hidden="true"></div>
      <header class="final-notebook-heading"><strong>${title}</strong><b aria-label="${total}개 중 ${count}개 완료">${count} / ${total}</b></header>
      <nav class="final-bookmarks" aria-label="도깨비의 말 바로잡기">${tabs}</nav>${sheet}
      <div class="final-note-host" aria-hidden="true">${mascot('mili',142,2)}</div></div></section>`,
    bind(c){
      const events=new AbortController(),signal=events.signal;
      const refresh=(focus?:string)=>{c.touch();c.refresh();if(focus&&typeof document!=='undefined')document.querySelector<HTMLElement>(`#final-root ${focus}`)?.focus({preventScroll:true});};
      c.root.querySelectorAll<HTMLButtonElement>('[data-claim-card]').forEach(button=>button.addEventListener('click',()=>{
        if(summary||claims[index]===1||button.disabled)return;
        const n=Number(button.dataset.claimCard);
        if(locked&&n===look.picked){if(look.lock.press('zoom')==='open'){look.zoom=true;refresh('[data-claim-zoom-close]');}return;}
        if(n!==claim.activity){
          // Not saved and no penalty: the photo is set aside, and the others wait until it has been looked at large.
          if(look.lock.press('card',{missed:true})!=='lock')return;
          look.picked=n;look.aside.push(n);playEffect('compare',s.settings);refresh(`[data-claim-card="${n}"]`);
          return;
        }
        claims[index]=1;playEffect('success',s.settings);refresh('[data-review-next]');
      },{signal}));
      c.root.querySelector('[data-claim-zoom-close]')?.addEventListener('click',()=>{look.zoom=false;refresh('[data-claim-card]:not(:disabled)');},{signal});
      c.root.querySelectorAll<HTMLButtonElement>('[data-review-page]').forEach(button=>button.addEventListener('click',()=>{
        const page=Number(button.dataset.reviewPage);
        if(!Number.isInteger(page)||page<0||page>=total||!preview&&firstPending>=0&&page>firstPending)return;
        review.page=page;refresh('[data-review-heading]');
      },{signal}));
      c.root.querySelector('[data-review-next]')?.addEventListener('click',()=>{if(preview||claims[index]===1){review.page=index+1;refresh('[data-review-heading]');}},{signal});
      c.root.querySelector('[data-restoration="finish"]')?.addEventListener('click',()=>{if(preview||reviewPassed(review))c.root.dispatchEvent(new CustomEvent('activate-final',{bubbles:true}));},{signal});
      return ()=>events.abort();
    },
  };
}

/** A corrected answer stays visible as part of the learner's thinking, never as a mark against them. */
function changedFrom(s:Save,review:FinalReview,index:number) {
  const first=review.first?.[index]??-1,q=reviewQuestion(s,index);
  return first>=0&&first!==q.answer&&q.choices[first]?`<small class="final-changed">처음 고른 답: ${q.choices[first]}</small>`:'';
}

/** Expanded attempts unlock the notebook through four linked magnetic mechanisms. */
export function restorationView(s:Save,preview=false):View {
  const expanded=Object.values(s.activities).some(a=>a.values.puzzleRevision===2);
  if(!s.final.complete&&(s.final.puzzle||expanded&&!s.final.review)){
    const puzzle=plazaPuzzleView(s);if(puzzle)return puzzle;
  }
  // Old certificates remain earned; opening this summary must not add unanswered new work to their save.
  const legacyCompleted=s.final.complete&&!s.final.review;
  const review=legacyCompleted?{version:1 as const,page:5,answers:finalQuestions.map(()=>-1)}:initializeReview(s), done=reviewPassed(review);
  if(!legacyCompleted&&review.claims)return claimsView(s,review,preview);
  const firstPending=legacyCompleted?-1:finalQuestions.findIndex((q,index)=>review.answers[index]!==q.answer);
  if(!preview&&review.page>(firstPending<0?finalQuestions.length:firstPending))review.page=firstPending;
  const summary=review.page===finalQuestions.length, q=reviewQuestion(s,Math.min(review.page,4));
  const workshop=review.page===4&&s.idea&&s.activities[10]?.values.ideaVersion===1;
  const selected=review.answers[review.page], correct=selected===q.answer, answered=selected>=0;
  const count=finalQuestions.filter((item,index)=>review.answers[index]===item.answer).length;
  const tabs=finalQuestions.map((item,index)=>`<button type="button" class="final-bookmark" data-review-page="${index}" aria-current="${!summary&&review.page===index?'step':'false'}" ${!preview&&index>firstPending&&firstPending>=0?'disabled':''}><span aria-hidden="true">${review.answers[index]===item.answer?'✓':index+1}</span>${reviewQuestion(s,index).tab}</button>`).join('');
  const feedback=correct?`<strong>맞아! 수첩에 적어 두자.</strong><span>${emphasizeScience(q.reason)}</span>`:answered?`<strong>사진을 보고 한 번 더 골라 봐.</strong><span>${q.retry}</span>`:'<span>내가 본 움직임과 맞는 답을 찾아봐.</span>';
  const sheet=summary?`
    <div class="final-review-summary"><span class="final-note-tag">${legacyCompleted?'이전 탐험 수료 기록':done?'다섯 발견 완성':'교사용 미리보기'}</span><h1 tabindex="-1" data-review-heading>내 손으로 찾은 자석의 비밀</h1>
    <ul>${finalQuestions.map((item,index)=>`<li><img src="/assets/quest/resident-${index+1}.webp" alt=""><div><b>${reviewQuestion(s,index).tab}</b><p>${emphasizeScience(reviewQuestion(s,index).discovery)}</p>${changedFrom(s,review,index)}</div><span aria-label="${legacyCompleted?'이전 탐험의 발견':review.answers[index]===item.answer?'직접 정리 완료':'아직 선택하지 않음'}">${legacyCompleted?'✓':review.answers[index]===item.answer?'✓':'·'}</span></li>`).join('')}</ul>
    <footer>${legacyCompleted?'<button type="button" class="btn" data-action="city">도시로 돌아가기</button><button type="button" class="btn primary" data-action="certificate">내 수료증 보기</button>':`<button type="button" class="btn" data-review-page="0">수첩 다시 보기</button><button type="button" class="btn primary" data-restoration="finish" ${!done&&!preview?'disabled':''}>${preview?'축제 미리보기':'도시 축제 열기'} ${icon('spark',22)}</button>`}</footer></div>`:`
    <div class="final-review-pages"><aside class="final-experiment-note" aria-label="내가 했던 실험 기록"><span class="final-note-tag">${workshop?'내 발명':`내 실험 ${review.page+1}`}</span><div class="final-note-photos">${recordPhotos(s,review.page)}</div>${workshop?'':`<p class="final-hand-note">${q.note}</p>`}<div class="final-pencil-rule" data-written="${correct}">${correct?emphasizeScience(q.discovery):review.page===4?'발명 카드에서 쓴 자석의 성질을 살펴봐.':'사진 속 움직임을 살펴봐.'}</div></aside>
    <section class="final-question" aria-labelledby="final-question-title"><span class="final-question-label">정리 문제 ${review.page+1} / 5</span><h1 id="final-question-title" tabindex="-1" data-review-heading>${q.question}</h1>
    <p class="final-answer-instruction">답 하나를 골라 줘</p><div class="final-answer-options" role="group" aria-label="정리 문제의 답">${q.choices.map((choice,index)=>`<button type="button" data-review-answer="${index}" aria-pressed="${selected===index}" class="final-answer${selected===index?correct?' is-correct':' is-retry':''}" ${correct?'disabled':''}><span>${selected===index&&correct?'✓':index+1}</span>${choice}</button>`).join('')}</div>
    <div class="final-answer-feedback" role="status" aria-live="polite" data-result="${correct?'correct':answered?'retry':'waiting'}">${feedback}</div>
    <footer><button type="button" class="btn" data-review-page="${Math.max(0,review.page-1)}" ${review.page===0?'disabled':''}>이전 기록</button><button type="button" class="btn primary" data-review-next ${!correct&&!preview?'disabled':''}>${review.page===4?'수첩 완성하기':'다음 기록'} ${icon('arrow',20)}</button></footer></section></div>`;
  return {
    html:`<section class="final-review"><div class="final-notebook"><div class="final-clipboard-clip" aria-hidden="true"></div><header class="final-notebook-heading"><div><span>중앙 광장 · 발견 정리</span><strong>나의 자석 탐험 수첩</strong></div><b>${legacyCompleted?'수료 완료':`${count} / 5`}</b></header>${legacyCompleted?'':`<nav class="final-bookmarks" aria-label="건물별 실험 기록">${tabs}</nav>`}${sheet}<div class="final-note-host" aria-hidden="true">${mascot('mili',142,2)}</div></div></section>`,
    bind(c){
      const events=new AbortController(),signal=events.signal;
      const refresh=(focus?: string)=>{c.touch();c.refresh();if(focus&&typeof document!=='undefined')document.querySelector<HTMLElement>(`#final-root ${focus}`)?.focus({preventScroll:true});};
      c.root.querySelectorAll<HTMLButtonElement>('[data-review-answer]').forEach(button=>button.addEventListener('click',()=>{
        if(summary||review.answers[review.page]===q.answer)return;
        const answer=Number(button.dataset.reviewAnswer);
        if(!Number.isInteger(answer)||answer<0||answer>=q.choices.length)return;
        const first=review.first||=finalQuestions.map(()=>-1);if(first[review.page]<0)first[review.page]=answer;
        review.answers[review.page]=answer;playEffect(answer===q.answer?'success':'compare',s.settings);refresh(answer===q.answer?'[data-review-next]':`[data-review-answer="${answer}"]`);
      },{signal}));
      c.root.querySelectorAll<HTMLButtonElement>('[data-review-page]').forEach(button=>button.addEventListener('click',()=>{
        const page=Number(button.dataset.reviewPage);
        if(!Number.isInteger(page)||page<0||page>=5||!preview&&firstPending>=0&&page>firstPending)return;
        review.page=page;refresh('[data-review-heading]');
      },{signal}));
      c.root.querySelector('[data-review-next]')?.addEventListener('click',()=>{if(preview||review.answers[review.page]===q.answer){review.page++;refresh('[data-review-heading]');}},{signal});
      c.root.querySelector('[data-restoration="finish"]')?.addEventListener('click',()=>{if(preview||reviewPassed(review))c.root.dispatchEvent(new CustomEvent('activate-final',{bubbles:true}));},{signal});
      return ()=>events.abort();
    },
  };
}
