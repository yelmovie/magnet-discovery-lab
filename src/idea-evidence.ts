import type { Save } from './domain';
import type { Trial } from './trial-records';

type Source = Pick<Save, 'evidence' | 'activities'>;
/** Finished districts first, then whatever is on the benches now. */
const trials = (s: Source): Trial[] => [...s.evidence.flatMap(e => e.activities), ...Object.values(s.activities)].flatMap(a => a?.trials ?? []);

/** One short line from the learner's own earlier trial for a magnet property, or '' when this save has none. Nothing new is stored. */
export function propertyEvidence(s: Source, id: string): string {
  const all = trials(s), done = (...keys: string[]) => all.some(t => keys.includes(t.key) && t.outcome === 'success');
  const pole = (outcome: string) => { const t = all.find(t => /^pole\d[NS]$/.test(t.key) && t.outcome === outcome); return t ? `${t.conditions.hidden}극에 ${t.conditions.facing}극을 대니 ` : ''; };
  switch (id) {
    case 'iron': {
      const stuck = new Set(all.filter(t => t.key.startsWith('sort-') && t.conditions.magnetic === true).map(t => t.key)).size;
      return stuck ? `자석을 대니 물체 ${stuck}개가 붙었어.` : done('key-pull') ? '철 열쇠가 자석에 붙어서 나왔어.' : '';
    }
    case 'distance': {
      const near = all.some(t => t.activity === 4 && t.outcome === 'success'), far = all.some(t => t.activity === 4 && t.outcome === 'none');
      return !near ? '' : far ? '멀리서는 그대로였고, 가까이 대니 끌려왔어.' : '자석을 가까이 대니 끌려왔어.';
    }
    case 'through': return done('clean') ? '유리 너머 자석 패드가 자석을 따라 움직였어.' : '';
    case 'opposite': return pole('attract') ? `${pole('attract')}당겨졌어.` : done('door1') ? '다른 극으로 빗장을 당겨 문을 열었어.' : done('join2', 'join3') ? '다른 극이 마주 본 고리가 붙었어.' : '';
    case 'same': return pole('repel') ? `${pole('repel')}밀려났어.` : done('door0') ? '같은 극으로 빗장을 밀어 문을 열었어.' : done('float2', 'float3') ? '같은 극이 마주 본 고리가 떠올랐어.' : '';
  }
  return '';
}
