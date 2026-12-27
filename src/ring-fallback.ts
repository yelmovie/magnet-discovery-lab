import { opposite, type Pole } from './domain';

// Keep the current faces visible even if the renderer or its lazy module fails.
// The table gives no prediction about whether the rings will float.
export function ringFallback(rings: { top: Pole }[]) {
  return `<div class="ring-faces">${rings.map((ring, i) => {
    const top = ring.top === 'S' ? 'S' : 'N';
    const bottom = opposite(top);
    return `<div><strong>${i + 1}번 고리</strong>
      <span data-pole="${top}">윗면 ${top}</span>
      <span data-pole="${bottom}">아랫면 ${bottom}</span></div>`;
  }).join('')}</div>`;
}
