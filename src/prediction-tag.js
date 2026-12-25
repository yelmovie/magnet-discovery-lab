// 과학34 공통본 prediction-tag · 판 1 · 2026-12-25 · 원본 1번 080a7a0 src/predictionChip.ts
// 처음 예상을 결과 옆에 붙인다. 예상이 없으면 아무것도 붙이지 않고, 달라도 틀렸다고 하지 않는다. 처음 예상은 부르는 쪽이 한 번만 저장한다.

/** words = { title: 「처음 생각」, same: 「예상대로」, differ: 「예상과 달라」, close: 「눌러서 닫기」 }처럼 화면 글을 받는다. */
export const predictionTag = (predicted, matched, words) => !predicted || matched == null ? null : { predicted, matched, stamp: matched ? words.same : words.differ };
/** 이름표를 host 안에 붙이고 돌려준다. 누르거나 ms가 지나면 사라진다. */
export function showPredictionTag(host, predicted, matched, words, { className = 'prediction-tag', ms = 7000 } = {}) {
  const tag = predictionTag(predicted, matched, words);
  if (!tag) return null;
  host.querySelector(`.${className}`)?.remove();
  const el = document.createElement('button'), timer = setTimeout(() => el.remove(), ms);
  el.type = 'button'; el.className = className; el.dataset.matched = String(matched);
  el.setAttribute('aria-label', `${words.title} ${predicted}. ${tag.stamp}. ${words.close}`);
  for (const [part, text] of [['title', words.title], ['pick', predicted], ['stamp', tag.stamp]]) {
    const span = document.createElement('span');
    span.className = `${className}-${part}`; span.textContent = text; el.append(span);
  }
  el.addEventListener('click', () => { clearTimeout(timer); el.remove(); }, { once: true });
  host.append(el);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.animate([{ transform: 'translateX(-40vw) scale(.7)', opacity: 0 }, { transform: 'translateX(-8px) scale(1.06)', opacity: 1, offset: .75 }, { transform: 'none', opacity: 1 }], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' });
    el.lastChild.animate([{ transform: 'scale(1.8) rotate(-12deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: 600, easing: 'ease-out', fill: 'backwards' });
  }
  return el;
}
