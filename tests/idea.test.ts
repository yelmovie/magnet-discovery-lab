import { describe, expect, it } from 'vitest';
import { emptyActivity, freshSave, migrateSave, ready, type Save } from '../src/domain';
import { buddyFeedback, emptyIdea, ideaReady, usesIdeaLab, validIdea, type Idea } from '../src/idea-model';
import { ideaGate, ideaView } from '../src/idea-lab';
import { finalQuestions } from '../src/final-review';
import { restorationView } from '../src/restoration';
import { ideaProperties } from '../src/idea-content';
import { propertyEvidence } from '../src/idea-evidence';
import { addTrial } from '../src/trial-records';

const magnet = (uid: number, x: number, pole: 'N' | 'S' = 'N') => ({ uid, id: 'magnet', x, y: 40, pole });
const iron = (uid: number, x: number) => ({ uid, id: 'iron', x, y: 40 });
const arrow: [{ x: number; y: number }, { x: number; y: number }] = [{ x: 10, y: 10 }, { x: 40, y: 10 }];
const idea = (over: Partial<Idea> = {}): Idea => ({ ...emptyIdea(), problem: 'eraser', properties: ['iron'], stickers: [magnet(1, 40), iron(2, 60)], arrows: [arrow], ...over });

describe('idea workshop completion', () => {
  it('lets a learner reach the presentation without a sketch or written explanation', () => {
    expect(ideaReady(9, idea({ properties: [] }))).toBe(false);
    expect(ideaReady(9, idea({ stickers: [], arrows: [] }))).toBe(true);
    expect(ideaReady(9, idea({ problem: 'custom', custom: '짧' }))).toBe(false);
  });
  it('completes with a written introduction and display, without requiring a friend’s comment', () => {
    const shared = { name: '착착 집', shown: true };
    expect(ideaReady(10, idea({ ...shared, pitch: '지우개가 칠판에 붙어서 안 떨어져요' }))).toBe(true);
    expect(ideaReady(10, idea({ ...shared, voice: true }))).toBe(true);
    expect(ideaReady(10, idea(shared))).toBe(false);
  });
  it('explains what is missing at each step', () => {
    expect(ideaGate(9, 0, emptyIdea())).toContain('불편');
    expect(ideaGate(10, 0, idea())).toContain('이름');
    expect(ideaGate(10, 2, idea({ name: '착착 집', pitch: '지우개가 칠판에 붙어서 안 떨어져요', shown: true }))).toBe('');
    expect(ideaGate(9, 2, idea())).toBe('');
  });
  it('routes ready() to the idea only for activities in the new workshop', () => {
    const s = freshSave(), a = emptyActivity(); s.idea = idea({ pitch: '지우개가 칠판에 붙어서 안 떨어져요' });
    expect(ready(9, a, s)).toBe(false);
    a.values.ideaVersion = 1;
    expect(ready(9, a, s)).toBe(true);
  });
});

describe('idea workshop records', () => {
  it('keeps the idea explanation and presentation as separate evidence', () => {
    const s = freshSave(), first = emptyActivity(), second = emptyActivity();
    s.idea = idea({ step9: 3, step10: 3, name: '착착 집', pitch: '지우개가 칠판에 붙어서 안 떨어져요', shown: true, feedback: buddyFeedback(idea()) });
    ideaView(9, first, s); ideaView(10, second, s);
    expect(first.records.map(r => r.key)).toEqual(['idea']);
    expect(second.records.map(r => r.key)).toEqual(['share']);
    expect(first.records[0].result).toContain('칠판에 붙어서');
    expect(second.records[0].result).toBe('착착 집');
    expect(s.idea.step9).toBe(2);
    expect(s.idea.step10).toBe(2);
  });
  it('shows the invention card in the plaza notebook', () => {
    const s = freshSave(), a = emptyActivity(); a.values.ideaVersion = 1;
    s.activities[10] = a; s.idea = idea({ name: '착착 집' });
    s.final.review = { version: 1, page: 4, answers: finalQuestions.map(q => q.answer) };
    expect(restorationView(s, true).html).toContain('idea-card');
  });
});

describe('existing saves', () => {
  const save = (over: Partial<Save>) => ({ ...freshSave(), ...over });
  it('lets a learner between the old design and use tests finish them', () => {
    expect(usesIdeaLab(save({ completed: [1, 2, 3, 4, 5, 6, 7, 8, 9] }), 10)).toBe(false);
    expect(usesIdeaLab(save({ completed: [1, 2, 3, 4, 5, 6, 7, 8] }), 9)).toBe(true);
    expect(usesIdeaLab(save({ completed: [1, 2, 3, 4, 5, 6, 7, 8, 9], idea: emptyIdea() }), 10)).toBe(true);
    expect(usesIdeaLab(save({}), 8)).toBe(false);
  });
  it('drops a damaged idea without losing the rest of the save', () => {
    const s = freshSave(); (s as unknown as { idea: unknown }).idea = { problem: 1 };
    const migrated = migrateSave(s)!;
    expect(migrated.idea).toBeUndefined();
    expect(validIdea(idea())).toBe(true);
  });
});

describe('자석의 성질 고르기: 두 묶음과 내 시험 결과', () => {
  const trial = (a: ReturnType<typeof emptyActivity>, activity: number, key: string, outcome = 'success', conditions: Record<string, string | number | boolean> = {}) =>
    addTrial(a, { key, activity, conditions, initialObjects: [], objects: [], input: [], outcome });
  it('성질마다 자석과 물체 사이인지 자석과 자석 사이인지 하나로 정해져 있다', () => {
    expect(ideaProperties.filter(p => p.kind === 'object').map(p => p.id)).toEqual(['iron', 'distance']);
    expect(ideaProperties.filter(p => p.kind === 'magnet').map(p => p.id)).toEqual(['same', 'opposite', 'through']);
  });
  it('성질 고르기 화면은 두 묶음을 따로 보여 준다', () => {
    const s = freshSave(); s.idea = idea({ step9: 1 });
    const html = ideaView(9, emptyActivity(), s).html;
    const object = html.indexOf('자석과 물체 사이'), magnet = html.indexOf('자석과 자석 사이');
    expect(object).toBeGreaterThan(-1); expect(magnet).toBeGreaterThan(object);
    const within = (id: string) => html.indexOf(`data-property="${id}"`);
    for (const id of ['iron', 'distance']) { expect(within(id)).toBeGreaterThan(object); expect(within(id)).toBeLessThan(magnet); }
    for (const id of ['same', 'opposite', 'through']) expect(within(id)).toBeGreaterThan(magnet);
  });
  it('앞 활동에서 남긴 시험 기록을 성질별 한 줄로 읽어 준다', () => {
    const s = freshSave(), sorting = emptyActivity(), key = emptyActivity(), poles = emptyActivity(), glass = emptyActivity();
    trial(sorting, 3, 'sort-clip', 'success', { magnetic: true }); trial(sorting, 3, 'sort-nut', 'success', { magnetic: true }); trial(sorting, 3, 'sort-coin', 'success', { magnetic: false });
    trial(key, 4, 'key-pull');
    trial(poles, 5, 'pole0S', 'repel', { facing: 'S', hidden: 'S' }); trial(poles, 5, 'pole0N', 'attract', { facing: 'N', hidden: 'S' });
    trial(glass, 7, 'clean');
    s.evidence = [{ stage: 0, date: '', activities: [], summary: [] }, { stage: 1, date: '', activities: [sorting, key], summary: [] }, { stage: 2, date: '', activities: [poles], summary: [] }];
    s.activities[7] = glass;
    expect(propertyEvidence(s, 'iron')).toBe('자석을 대니 물체 2개가 붙었어.');
    expect(propertyEvidence(s, 'distance')).toBe('자석을 가까이 대니 끌려왔어.');
    expect(propertyEvidence(s, 'through')).toBe('유리 너머 자석 패드가 자석을 따라 움직였어.');
    expect(propertyEvidence(s, 'same')).toBe('S극에 S극을 대니 밀려났어.');
    expect(propertyEvidence(s, 'opposite')).toBe('S극에 N극을 대니 당겨졌어.');
  });
  it('시험 기록이 없는 저장은 빈 줄로 두고, 고른 성질의 결과는 설계 화면에도 보인다', () => {
    const s = freshSave(), poles = emptyActivity();
    expect(ideaProperties.map(p => propertyEvidence(s, p.id))).toEqual(['', '', '', '', '']);
    s.idea = idea({ step9: 1 });
    expect(ideaView(9, emptyActivity(), s).html).not.toContain('내 시험 결과');
    trial(poles, 5, 'pole0S', 'repel', { facing: 'S', hidden: 'S' }); s.activities[5] = poles;
    const choose = ideaView(9, emptyActivity(), s).html;
    expect(choose).toContain('내 시험 결과 · S극에 S극을 대니 밀려났어.');
    // A card shows two lines at most: the learner's result takes the place of where the property was found.
    expect(choose.match(/극의 탑에서 찾은 발견/g)).toHaveLength(1);
    // The sketch step's instruction stays on the sketch step, not under the property cards.
    expect(choose).toContain('생활의 불편을 해결'); expect(choose).not.toContain('science-check');
    s.idea = idea({ step9: 2, properties: ['same'] });
    const sketch = ideaView(9, emptyActivity(), s).html;
    expect(sketch).toContain('idea-used'); expect(sketch).toContain('S극에 S극을 대니 밀려났어.');
    s.idea = idea({ step9: 2, properties: ['iron'] });
    expect(ideaView(9, emptyActivity(), s).html).not.toContain('idea-used');
  });
});
