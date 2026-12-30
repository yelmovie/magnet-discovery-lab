import type { Save } from './domain';
import { scienceNotes } from './science-guidance';
import { keyRescueText } from './mission-content';

export interface FinalReview { version: 1; page: number; answers: number[]; first?: number[]; claims?: number[] }
export const finalQuestions = [
  {
    tab:'우편함', note:'자석을 넣고 빼며 덮개가 열리는지 비교했어.',
    question:'우편함 덮개를 붙잡아 준 힘은?',
    choices:['손잡이의 무게가 누르는 힘','자석이 철판을 끌어당기는 힘','철판이 자석을 밀어내는 힘'], answer:1,
    discovery:'자석은 철로 된 물체를 끌어당겨.',
    reason:'덮개의 자석과 몸체의 철판이 가까이 만나 붙었어.',
    retry:'덮개 안쪽 자석과 몸체의 철판을 봐. 닫을 때 두 부품이 붙었지?',
  },
  {
    tab:'철 클립', note:'간격을 비교한 뒤 같은 자리에 얇은 종이만 넣었어.',
    question:'얇은 종이 너머의 철 클립을 움직이려면?',
    choices:['클립이 움직일 만큼 자석을 가까이 놓아','클립을 반짝이는 색으로 칠해','종이가 있으면 어떤 거리에서도 못 움직여'], answer:0,
    discovery:'닿지 않아도 자석의 힘이 작용할 수 있어.',
    reason:'가까이 놓으니 얇은 종이가 있어도 철 클립이 자석 쪽으로 움직였어.',
    retry:'먼 자리와 가까운 자리의 움직임을 비교해 봐. 종이를 넣은 가까운 자리에서는 어땠지?',
  },
  {
    tab:'두 극', note:'기준 자석과 고리를 뒤집어 마주 보는 극을 바꿨어.',
    question:'같은 극끼리 마주 보게 하면?',
    choices:['서로 끌어당겨','색깔과 상관없이 늘 붙어','서로 밀어내'], answer:2,
    discovery:'같은 극은 밀어내고, 다른 극은 끌어당겨.',
    reason:'N과 N, S와 S는 서로 밀어내. 한쪽을 뒤집어 다른 극을 마주 보게 하면 끌어당겨.',
    retry:'같은 글자가 마주 봤을 때 자석이 가까워졌는지 멀어졌는지 살펴봐.',
  },
  {
    tab:'수조', note:'유리 밖 손잡이를 움직여 물속 패드로 얼룩을 닦았어.',
    question:'물속 청소 패드가 손잡이를 따라온 까닭은?',
    choices:['유리 양쪽 자석이 서로 끌어당겨서','유리 자체가 패드를 밀어서','물이 손잡이 쪽으로 흘러서'], answer:0,
    discovery:'유리를 사이에 두고도 자석끼리 당길 수 있어.',
    reason:'손으로 움직인 것은 밖의 손잡이야. 자석이 든 안쪽 패드가 따라와 얼룩을 닦았어.',
    retry:'손잡이와 패드 안에 들어 있는 부품을 생각해 봐. 유리 양쪽에 자석이 하나씩 있었어.',
  },
  {
    tab:'내 발명', note:'어떤 불편을 해결할지 정하고, 자석을 쓰는 방법을 친구에게 소개했어.',
    question:'장치의 부품 배치를 고친 뒤 꼭 할 일은?',
    choices:['고치기 전 성공 기록을 그대로 사용해','고친 배치로 다시 움직여 시험해','장치 이름만 멋지게 바꿔'], answer:1,
    discovery:'장치를 고쳤다면 새 배치로 다시 시험해.',
    reason:'위치·거리·마주 보는 극이 달라지면 움직임도 달라질 수 있어. 지금 만든 장치로 확인해야 해.',
    retry:'전에 성공했어도 부품의 자리가 달라졌지? 지금 배치가 작동하는지 확인할 방법을 골라 봐.',
  },
] as const;

// 12-25: the goblin's wrong claims, each answered with one of the learner's own experiment records (activity numbers).
// The plaza devices already re-test iron, distance, the same-pole push and glass, so these three look elsewhere.
export const finalClaims = [
  { activity: 2, tab: '우편함', say: '우편함 덮개는 자석이 없어도 저절로 꼭 닫혀 있어!', cards: [7, 2, 4],
    clue: finalQuestions[0].retry, why: finalQuestions[0].reason, discovery: finalQuestions[0].discovery },
  { activity: 3, tab: '재료 분류', say: '반짝이는 금속이면 뭐든 자석에 다 붙어!', cards: [8, 2, 3],
    clue: '여러 재료에 자석을 대 보고 나눈 기록을 찾아봐.', why: '알루미늄 포일은 반짝이는 금속인데도 자석에 붙지 않았어.', discovery: scienceNotes[2].rule },
  { activity: 5, tab: '두 극', say: '자석과 자석은 밀어내기만 해. 서로 당기는 일은 절대 없어!', cards: [4, 5, 3],
    clue: '자석 두 개의 끝을 마주 대 본 기록을 찾아봐.', why: finalQuestions[2].reason, discovery: finalQuestions[2].discovery },
] as const;

// Keep the answer index stable so a saved answer is still valid after an upgrade.
const workshopQuestion = {
  ...finalQuestions[4],
  question: '발명 카드에서 자석이 하는 일을 어떻게 설명하면 좋을까?',
  choices: ['발명품의 이름과 색깔만 말해', '자석을 놓은 자리와 그곳에서 생기는 움직임을 말해', '자석이 붙지 않는 물건에도 언제나 붙는다고 말해'],
  discovery: '자석을 어디에 쓰고 어떤 힘이 작용하는지 설명할 수 있어.',
  reason: '자석이 어디에 있는지, 무엇을 당기거나 밀어내는지 설명하면 친구도 작동 방법을 떠올릴 수 있어.',
  retry: '발명 카드에 적은 자석의 성질을 봐. 그 힘이 어디에서 무엇을 움직이는지 생각해 봐.',
} as const;

export function reviewQuestion(s: Save, index: number) {
  const mailbox = s.evidence.find(e => e.stage === 0)?.activities[1] ?? s.activities[2];
  // The note says only what this save shows: the shake without a magnet is optional on the short course.
  if (index === 0 && mailbox?.values.mailboxQuickRepair === true && mailbox.values.without0 !== true)
    return { ...finalQuestions[0], note: '자석을 끼웠더니 흔들어도 덮개가 닫혀 있었어.' };
  const distanceActivity = s.evidence.find(e => e.stage === 1)?.activities[1] ?? s.activities[4];
  if(index===1&&distanceActivity?.values.liveKeyRescue===true)return {
    ...finalQuestions[1],tab:'철 열쇠',note:'자석을 가까이 가져가 틈 속 철 열쇠를 꺼냈어.',
    question:'철 열쇠가 자석 쪽으로 움직이기 시작한 때는?',
    choices:['자석을 가까이 가져갔을 때','자석이 멀리 떨어져 있을 때','자석과 열쇠가 닿고 난 뒤에만'],
    reason:'가까이 가져가니 닿기 전부터 열쇠가 자석 쪽으로 움직였어.',
    retry:'자석이 멀리 있을 때와 가까이 왔을 때 열쇠가 움직였는지 떠올려 봐.',
  };
  if (index === 1 && distanceActivity?.values.puzzleRevision === 2) {
    const q = finalQuestions[1];
    return { ...q, tab: '철 열쇠', question: keyRescueText(q.question),
      choices: q.choices.map(keyRescueText), reason: keyRescueText(q.reason) };
  }
  return index === 4 && s.idea && s.activities[10]?.values.ideaVersion === 1 ? workshopQuestion : finalQuestions[index];
}

export function initializeReview(s:Save):FinalReview {
  const review = s.final.review ||= {version:1,page:0,answers:finalQuestions.map(()=>-1)};
  // A notebook nobody has answered yet moves to the claims; one already under way keeps its old questions.
  if (!review.claims && review.answers.every(answer => answer < 0)) { review.claims = finalClaims.map(() => -1); review.page = Math.min(review.page, finalClaims.length); }
  return review;
}
export function reviewPassed(review:FinalReview):boolean {
  if (review.version !== 1) return false;
  return review.claims ? review.claims.length === finalClaims.length && review.claims.every(claim => claim === 1)
    : finalQuestions.every((q,index)=>review.answers[index]===q.answer);
}
export function validReview(value:unknown):value is FinalReview {
  if(!value||typeof value!=='object')return false;
  const review=value as FinalReview;
  return review.version===1&&Number.isInteger(review.page)&&review.page>=0&&review.page<=finalQuestions.length&&
    Array.isArray(review.answers)&&review.answers.length===finalQuestions.length&&
    review.answers.every(answer=>Number.isInteger(answer)&&answer>=-1&&answer<=2)&&
    (review.claims===undefined||Array.isArray(review.claims)&&review.claims.length===finalClaims.length&&review.claims.every(claim=>claim===-1||claim===1)&&review.page<=finalClaims.length);
}
