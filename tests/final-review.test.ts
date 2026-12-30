import { afterEach, describe, expect, it, vi } from 'vitest';
import { coreReady, emptyActivity, freshSave, migrateSave, validSave, type Save } from '../src/domain';
import { finalClaims, finalQuestions, initializeReview, reviewPassed, validReview } from '../src/final-review';
import { restorationView } from '../src/restoration';
import type { Context } from '../src/activity-types';

vi.mock('../src/game-audio',()=>({playEffect:vi.fn()}));
class Button extends EventTarget {
  dataset:Record<string,string>={}; disabled=false;
  constructor(public tag:string){super();this.disabled=/\sdisabled(?:\s|>)/.test(tag);for(const attr of tag.matchAll(/data-([\w-]+)="([^"]*)"/g))this.dataset[attr[1].replace(/-([a-z])/g,(_,c:string)=>c.toUpperCase())]=attr[2];}
  // Dispatch even on a disabled control to verify the handler's own gate as well.
  press(){this.dispatchEvent(new Event('click'));}
}
class Root extends EventTarget {
  buttons:Button[];
  constructor(html:string){super();this.buttons=Array.from(html.matchAll(/<button\b[^>]*>/g),match=>new Button(match[0]));}
  querySelectorAll(selector:string){const attr=selector.slice(1,-1);return this.buttons.filter(button=>attr.includes('=')?button.tag.includes(attr):button.tag.includes(`${attr}=`)||button.tag.includes(`${attr} `)||button.tag.includes(`${attr}>`));}
  querySelector(selector:string){return this.querySelectorAll(selector)[0]||null;}
}
function collected():Save {
  const s=freshSave();s.final.report=true;
  for(let stage=0;stage<5;stage++){s.completed.push(stage*2+1,stage*2+2);s.evidence.push({stage,date:s.updated,activities:[emptyActivity(),emptyActivity()],summary:[]});}
  return s;
}
function mount(s:Save,preview=false){
  const view=restorationView(s,preview),root=new Root(view.html),refresh=vi.fn(),touch=vi.fn(),activate=vi.fn();
  root.addEventListener('activate-final',activate);
  const dispose=view.bind({screen:10,s,a:emptyActivity(),root:root as unknown as HTMLElement,refresh,touch,meta:vi.fn(),notify:vi.fn()} satisfies Context);
  return {html:view.html,root,refresh,touch,activate,dispose,press:(selector:string)=>{const button=root.querySelector(selector);expect(button,selector).not.toBeNull();button!.press();}};
}
afterEach(()=>vi.unstubAllGlobals());

describe('광장의 다섯 실험 정리 문제',()=>{
  it('도깨비의 틀린 주장 셋을 내 실험 사진으로 바로잡기 전에는 다음과 수료를 허용하지 않는다',()=>{
    vi.stubGlobal('CustomEvent',class extends Event{constructor(type:string,init?:EventInit){super(type,init);}});
    const s=collected(),evidence=structuredClone(s.evidence),design=structuredClone(s.design);
    let page=mount(s);
    expect(s.final.review?.claims).toEqual([-1,-1,-1]);expect(page.html).toContain(finalClaims[0].say);
    expect(page.html).not.toContain('data-review-answer');expect(page.html).not.toContain('data-restoration="finish"');
    page.press('[data-review-next]');page.press('[data-review-page="2"]');
    expect(s.final.review?.page).toBe(0);expect(coreReady(s)).toBe(false);
    // A wrong photo is never saved against the learner. The other photos close until the picked one is looked at large.
    const wrong=finalClaims[0].cards.find(n=>n!==finalClaims[0].activity)!,right=`[data-claim-card="${finalClaims[0].activity}"]`;
    page.press(`[data-claim-card="${wrong}"]`);expect(s.final.review?.claims).toEqual([-1,-1,-1]);page.dispose?.();
    page=mount(s);expect(page.root.querySelector(`[data-claim-card="${wrong}"]`)!.disabled).toBe(false);expect(page.root.querySelector(right)!.disabled).toBe(true);
    page.press(right);expect(s.final.review?.claims).toEqual([-1,-1,-1]);
    page.press(`[data-claim-card="${wrong}"]`);page.dispose?.();
    page=mount(s);expect(page.html).not.toContain('data-claim-card=');page.press('[data-claim-zoom-close]');page.dispose?.();
    page=mount(s);expect(page.root.querySelector(`[data-claim-card="${wrong}"]`)!.disabled).toBe(true);expect(page.root.querySelector(right)!.disabled).toBe(false);page.dispose?.();
    for(let index=0;index<finalClaims.length;index++){
      page=mount(s);expect(s.final.review?.page).toBe(index);expect(page.html).toContain(finalClaims[index].say);
      expect(page.html.match(/data-claim-card=/g)).toHaveLength(3);
      page.press(`[data-claim-card="${finalClaims[index].activity}"]`);page.dispose?.();
      page=mount(s);expect(page.html.replace(/<[^>]*>/g, '')).toContain(finalClaims[index].why);expect(page.html).toContain('data-result="correct"');
      page.press('[data-review-next]');page.dispose?.();
    }
    page=mount(s);page.press('[data-restoration="finish"]');
    expect(page.activate).toHaveBeenCalledOnce();expect(coreReady(s)).toBe(true);
    expect(s.evidence).toEqual(evidence);expect(s.design).toEqual(design);
    s.final.complete=true;s.final.date=s.updated;expect(validSave(s)).toBe(true);
    page.dispose?.();
  });
  it('세 문제에서 틀린 말과 할 일을 표시하고, 해결한 문제는 다시 열어도 바로잡은 말만 보여 준다',()=>{
    const s=collected();
    const text=(html:string)=>html.replace(/<[^>]*>/g,'').replaceAll('&nbsp;',' ');
    for(const [i,claim] of finalClaims.entries()){
      const page=mount(s);
      expect(page.html).toContain('도깨비의 틀린 말을 바로잡아 줘!');
      expect(page.html).toContain('aria-labelledby="claim-label final-question-title"');
      expect(page.html).toContain('aria-describedby="claim-action"');
      expect(text(page.html)).toContain('틀린 말');
      expect(text(page.html)).toContain(claim.say);
      expect(text(page.html)).not.toContain(claim.discovery);
      expect(page.html).toMatch(/이 말이 틀린 걸 보여 주는 실험을 골라 봐\.[\s\S]*data-claim-card=/);
      page.press(`[data-claim-card="${claim.activity}"]`);page.dispose?.();

      const saved=migrateSave(structuredClone(s))!;
      const solved=mount(saved);
      expect(text(solved.html)).toContain('바로잡은 말');
      expect(text(solved.html)).toContain(claim.discovery);
      expect(text(solved.html)).toContain(claim.why);
      expect(solved.html).not.toContain(claim.say);
      expect(solved.html).not.toContain('실험을 골라 봐.');
      expect(solved.root.querySelector('[data-review-next]')!.disabled).toBe(false);
      expect(saved.final.review!.page).toBe(i);
      solved.dispose?.();
      const next=mount(s);next.press('[data-review-next]');next.dispose?.();
    }
    expect(text(restorationView(s).html)).toContain('금속이라고 모두 자석에 붙지는 않아.');
  });
  it('고르기 수는 예전 다섯 문제보다 적고, 고르는 카드는 모두 학생이 한 실험이다',()=>{
    expect(finalClaims.reduce((n,c)=>n+c.cards.length,0)).toBeLessThan(finalQuestions.reduce((n,q)=>n+q.choices.length,0));
    // A learner who always taps the first photo is wrong on every claim.
    expect(finalClaims.every(c=>(c.cards as readonly number[])[0]!==c.activity)).toBe(true);
    for(const c of finalClaims){expect(c.cards).toContain(c.activity);expect(new Set(c.cards).size).toBe(c.cards.length);expect(c.cards.every(n=>n>=1&&n<=8)).toBe(true);}
  });
  it('이미 풀던 옛 수첩은 남은 문제를 그대로 이어 간다',()=>{
    vi.stubGlobal('CustomEvent',class extends Event{constructor(type:string,init?:EventInit){super(type,init);}});
    const s=collected();s.final.review={version:1,page:1,answers:[finalQuestions[0].answer,-1,-1,-1,-1]};
    let page=mount(s);expect(s.final.review.claims).toBeUndefined();expect(page.html).toContain(finalQuestions[1].question);page.dispose?.();
    for(let index=1;index<5;index++){
      page=mount(s);page.press(`[data-review-answer="${finalQuestions[index].answer}"]`);page.dispose?.();
      page=mount(s);page.press('[data-review-next]');page.dispose?.();
    }
    page=mount(s);page.press('[data-restoration="finish"]');expect(page.activate).toHaveBeenCalledOnce();expect(coreReady(s)).toBe(true);page.dispose?.();
  });
  it('저장한 문제 위치와 직접 선택한 답을 이어서 읽으며 초기화하면 모두 없어진다',()=>{
    const s=collected(),review=initializeReview(s);review.claims![0]=1;review.page=1;
    const loaded=migrateSave(JSON.parse(JSON.stringify(s)))!;
    expect(loaded.final.review).toEqual(review);expect(restorationView(loaded).html).toContain(finalClaims[1].say);
    expect(freshSave().final.review).toBeUndefined();expect(coreReady(freshSave())).toBe(false);
    loaded.final.review!.page=4;restorationView(loaded);expect(loaded.final.review!.page).toBe(1);
  });
  it('현재 다시 하는 실험 대신 완료 당시 보관한 실험 사진을 수첩에 보여 준다',()=>{
    const s=collected(),saved='data:image/webp;base64,U0FWRUQ=',current='data:image/webp;base64,Q1VSUkVOVA==';
    s.evidence[0].activities[1].experimentPhoto=saved;s.activities[2]=emptyActivity();s.activities[2].experimentPhoto=current;
    const before=structuredClone(s.evidence),html=restorationView(s).html;
    expect(html).toContain(saved);expect(html).not.toContain(current);expect(html).toContain('내 실험');expect(html).toContain('장치 예시');
    expect(s.evidence).toEqual(before);
  });
  it('교사용은 답을 대신 기록하지 않고 모든 문제와 마지막 화면을 살펴볼 수 있다',()=>{
    const s=freshSave();let page=mount(s,true);page.press('[data-review-page="2"]');page.dispose?.();
    page=mount(s,true);expect(page.html).toContain(finalClaims[2].say);page.press('[data-review-next]');page.dispose?.();
    page=mount(s,true);expect(page.html).toContain('축제 미리보기');expect(s.final.review?.answers).toEqual([-1,-1,-1,-1,-1]);expect(s.final.review?.claims).toEqual([-1,-1,-1]);
    expect(coreReady(s)).toBe(false);expect(coreReady(s,true)).toBe(true);expect(s.evidence).toEqual([]);page.dispose?.();
  });
  it('예전 버전에서 받은 수료증은 새로운 미응답 문제 때문에 사라지지 않는다',()=>{
    const old=collected();Object.assign(old.final,{complete:true,latch:'S',ring:'S',plate:24,date:old.updated});
    const before=structuredClone(old),html=restorationView(old).html;
    expect(html).toContain('이전 탐험 수료 기록');expect(html).toContain('data-action="certificate"');
    expect(old).toEqual(before);expect(validSave(old)).toBe(true);expect(migrateSave(old)?.final.complete).toBe(true);
  });
  it('오답이나 부족한 건물 기록으로 수료를 만들지 않으며 손상된 정리 기록을 거른다',()=>{
    const s=collected(),review=initializeReview(s);review.answers=finalQuestions.map(q=>q.answer);
    expect(reviewPassed(review)).toBe(false);review.claims=[1,1,1];
    expect(reviewPassed(review)).toBe(true);expect(coreReady(s)).toBe(true);
    s.evidence.pop();expect(coreReady(s)).toBe(false);
    for(const value of [{...review,version:2},{...review,page:6},{...review,answers:[1]},{...review,answers:[1,0,2,0,3]},{...review,claims:[1,1]},{...review,claims:[1,1,2]},{...review,page:4}])expect(validReview(value)).toBe(false);
    const wrong=collected();initializeReview(wrong);wrong.final.complete=true;expect(validSave(wrong)).toBe(false);
  });
});
