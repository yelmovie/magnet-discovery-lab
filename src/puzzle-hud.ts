import type { Activity } from './domain';
import type { Context } from './activity-types';
import { puzzleSolved } from './mission-model';
import { playNarration } from './game-audio';
import { voiceFor } from './voice-lines';
import './puzzle-hud.css';

let spoken: { src: string; at: number; stop: () => void } | undefined;

/** Introduce the device problem and the goal of each puzzle activity. */
const crises: Record<number, { title: string; task: string }> = {
  2: { title: '걸쇠 자석이 빠져서 우편함 덮개가 자꾸 열려!', task: '흔들려도 덮개가 열리지 않게 고쳐 줘. 편지가 날아가기 전에!' },
  3: { title: '부품 통이 엎어져 철 부품과 다른 재료가 섞였어!', task: '먼저 자석을 가까이 대 봐. 붙는 부품은 자석으로 위쪽 수리함에, 붙지 않는 조각은 손으로 아래쪽 분류함에 옮겨 줘.' },
  4: { title: '철 클립이 손이 닿지 않는 곳에 흩어져 있어!', task: '닿지 않고 자석의 힘만으로 클립을 끌어와 줘. 얼마나 가까이 대야 할까?' },
  5: { title: '자석 문의 극 표시가 지워져 어느 쪽이 N극인지 알 수 없어!', task: '기준 자석을 대 보고 극 표시를 되찾은 다음, 빗장 자석을 밀어내 문을 열어 줘.' },
  6: { title: '고리자석이 뒤집혀 완충 장치가 내려앉았어!', task: '고리를 뒤집어 띄우고, 다시 붙여서 장치를 고쳐 줘.' },
  7: { title: '수조 유리가 이끼로 뒤덮여 물고기가 보이지 않아!', task: '유리 밖 손잡이의 자석으로 물속 패드를 움직여 닦아 줘.' },
  8: { title: '택배를 유리벽 너머 보관실까지 보내야 해!', task: '손은 유리벽을 넘지 못해. 자석의 힘으로 카트를 깃발까지 보내 줘.' },
};

export function puzzleHud(n: number, a: Activity): string {
  const extended:Record<number,{title:string;task:string}>={
    4:{title:'철 열쇠가 깊은 틈에 떨어졌어!',task:a.values.liveKeyRescue?'자석을 열쇠 가까이 끌어 봐. 붙으면 자석과 함께 왼쪽으로 꺼내 줘.':'멀리서 살펴보고 가까이 가져가 봐. 종이 막이 있어도 자석으로 꺼낼 수 있을까?'},
    5:{title:'극 표시가 지워진 두 문이 길을 막았어!',task:'극 표시를 되찾고 빗장을 밀어 첫 문을, 당겨 두 번째 문을 열어 줘.'},
    6:{title:'승강 발판이 내려앉아서 두 친구가 건너지 못해!',task:'고리자석으로 발판을 올려 친구들을 태우고, 다시 내려 건너편 길과 이어 줘.'},
    8:{title:'택배를 유리벽 너머까지 보내야 해!',task:'먼저 중간 깃발에 멈춰 줘. 그다음 유리벽 너머 보관실까지 배달해 줘.'},
  };
  const crisis = a.values.puzzleRevision===2&&extended[n]?{...crises[n],...extended[n]}:crises[n];
  if (a.values.puzzleVersion !== 1 || !crisis) return '';
  const card = a.values.mailboxQuickRepair === true || a.values.crisisSeen === true || puzzleSolved(a) ? '' : `<div class="puzzle-crisis" role="group" aria-label="긴급 의뢰">
    <div class="puzzle-crisis-card">
    <div class="puzzle-crisis-portrait" aria-hidden="true" style="--crisis-portrait:url('/assets/quest/resident-${Math.ceil(n / 2)}-dialogue.webp')"><span></span></div>
    <div class="puzzle-crisis-copy"><small>긴급 의뢰</small><strong>${crisis.title}</strong><p>${crisis.task}</p>
    <button type="button" class="mission-action" data-mission="crisis-go">출동하기</button></div></div></div>`;
  return card;
}
export function bindPuzzleHud(c: Context): () => void {
  const card = c.root.querySelector<HTMLElement>('.puzzle-crisis');
  if (!card) return () => {};
  // ElevenLabs recording of the card, matched by the exact task sentence (docs/VOICE-FILL-20261118.json).
  const voice = voiceFor(card.querySelector('.puzzle-crisis-copy p')?.textContent);
  // Activity re-renders rebind the card; the line starts once per card, not on every refresh.
  if (voice && !(spoken?.src === voice && Date.now() - spoken.at < 9000)) spoken = { src: voice, at: Date.now(), stop: playNarration(voice, c.s.settings) };
  card.querySelector('[data-mission="crisis-go"]')?.addEventListener('click', () => {
    spoken?.stop(); spoken = undefined; c.a.values.crisisSeen = true; card.remove(); c.touch();
    c.root.querySelector<HTMLElement>('[data-drag]')?.focus({ preventScroll: true });
  });
  // A refresh draws the card again at once; when no card is left after the redraw, the learner has left the activity and the line stops with it.
  return () => queueMicrotask(() => { if (!document.querySelector('.puzzle-crisis')) { spoken?.stop(); spoken = undefined; } });
}
