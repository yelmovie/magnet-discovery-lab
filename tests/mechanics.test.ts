import { plazaPuzzleView } from '../src/final-mission';
import { mailbox } from '../src/mailbox';
import { mailboxParts, partKey, partInstalled } from '../src/mailbox-assembly';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyActivity, freshSave, validSave, type Activity, type Point, type Save } from '../src/domain';
import { missionView, prepareQuickMailbox } from '../src/mission-play';
import { deliveryCourse, missionReady, puzzleHint, puzzleSolved } from '../src/mission-model';
import type { Context } from '../src/activity-types';
import { bindPlacement } from '../src/manipulation';
import { bindEditor } from '../src/idea-lab';
import { emptyIdea } from '../src/idea-model';
import { glassStains } from '../src/aquarium-glass';
import { padHints, reachHints, sortHints } from '../src/mission-content';
import { coaching } from '../src/coach';
import { answerPrompt, currentPrompt, promptPending } from '../src/inquiry-prompts';
import { discoveries } from '../src/inquiry-content';

// Exercise the public manipulation events, including the animation clock, without
// depending on canvas pixels. Visual layout is checked in the actual browser.
class ElementStub extends EventTarget {
  style: Record<string, unknown> = { setProperty() {} };
  dataset: Record<string, string> = {};
  classList = { add() {}, remove() {}, toggle() {} };
  textContent = ''; className = ''; disabled = false; inert = false;
  elements = new Map<string, ElementStub>();
  board: ElementStub = this;
  captured = new Set<number>();
  getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; }
  querySelector(selector: string): ElementStub | null {
    for (const part of selector.split(',').map(s => s.trim())) {
      const element = this.elements.get(part); if (element) return element;
    }
    return null;
  }
  closest(selector: string) { return selector === '.play-board' ? this.board : null; }
  querySelectorAll(selector: string) { return selector.split(',').map(s=>this.elements.get(s.trim())).filter(Boolean) as ElementStub[]; }
  setAttribute() {}
  append(el: ElementStub) { if (el.dataset.object) this.elements.set(`[data-object="${el.dataset.object}"]`, el); }
  focus() {}
  setPointerCapture(id:number) { this.captured.add(id); }
  hasPointerCapture(id:number) { return this.captured.has(id); }
  releasePointerCapture(id:number) { this.captured.delete(id);this.dispatchEvent(new Event('lostpointercapture')); }
  click() { this.dispatchEvent(new Event('click')); }
}

let time = 0, rafId = 0;
let frames = new Map<number, FrameRequestCallback>();
let cleanups: (() => void)[] = [];
const imageInstances=new Map<string,ImageStub>();
class ImageStub extends EventTarget {
  complete=false;naturalWidth=0;naturalHeight=0;private path='';
  set src(value:string){this.path=value;imageInstances.set(value,this);}
  get src(){return this.path;}
}

beforeEach(() => {
  time = 0; rafId = 0; frames = new Map(); cleanups = [];
  vi.spyOn(performance, 'now').mockImplementation(() => time);
  const doc = Object.assign(new EventTarget(), {
    hidden: false, fonts: { ready: Promise.resolve() }, querySelector: () => null,
    createElement: () => new ElementStub(),
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { devicePixelRatio: 1 }));
  vi.stubGlobal('Image',ImageStub);
  vi.stubGlobal('PointerEvent', class extends Event {
    button=0;isPrimary=true;pointerId=1;clientX=0;clientY=0;
    constructor(type:string,init:Record<string,unknown>={}){super(type);Object.assign(this,init);}
  });
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frames.set(++rafId, fn); return rafId; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => { cleanups.forEach(fn => fn()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function tick(seconds: number) {
  for (let i = 0; i < seconds * 25; i++) {
    time += 40;
    const pending = [...frames.values()]; frames.clear(); pending.forEach(fn => fn(time));
  }
}
function mount(n: number, values: Record<string, string | number | boolean> = {}, saved?:{a:Activity;s:Save},plaza=false) {
  if(saved){cleanups.forEach(fn=>fn());cleanups=[];}
  const a = saved?.a||emptyActivity(), s = saved?.s||freshSave(); if(!saved)a.values = { playVersion: 4, ...values };
  s.activities[n] = a; s.settings.effects = false; s.settings.sound = false;
  const root = new ElementStub(), board = new ElementStub(), canvas = new ElementStub();
  board.board = board; root.board = board;
  const drawCalls=new Map<PropertyKey,ReturnType<typeof vi.fn>>();
  const draw = new Proxy({}, { get: (_, key) => {if(key==='createLinearGradient')return ()=>({addColorStop(){}});if(!drawCalls.has(key))drawCalls.set(key,vi.fn());return drawCalls.get(key);} });
  Object.assign(canvas, { getContext: () => draw });
  root.elements.set('canvas', canvas); root.elements.set('.mission-board', board);
  root.elements.set('.mission-feedback', new ElementStub());
  if(plaza){s.final.puzzle=a;root.elements.set('.plaza-puzzle',root);}
  const view = plaza?plazaPuzzleView(s)!:missionView(n, a, s);
  for (const match of view.html.matchAll(/data-(drag|mission)="([^"]+)"/g)) {
    const el = new ElementStub(); el.board = board;
    el.getBoundingClientRect = () => ({left:0,top:0,width:48,height:48});
    root.elements.set(`[data-${match[1]}="${match[2]}"]`, el);
  }
  const originalAppend = board.append.bind(board);
  board.append = (el: ElementStub) => { originalAppend(el); if (el.dataset.object) root.elements.set(`[data-object="${el.dataset.object}"]`, el); };
  const c: Context = { screen: n, s, a, root: root as unknown as HTMLElement, touch: vi.fn(), meta: vi.fn(), refresh: vi.fn(), notify: vi.fn() };
  const cleanup = view.bind(c); if (cleanup) cleanups.push(cleanup);
  const place = (id: string, p: Point) => {
    const el = root.querySelector(`[data-drag="${id}"]`); expect(el, id).not.toBeNull();
    el!.dispatchEvent(Object.assign(new Event('piece-place'), { detail: p }));
  };
  const click = (id: string) => { const el = root.querySelector(`[data-mission="${id}"]`); expect(el, id).not.toBeNull(); el!.click(); };
  const key = (id:string,key:string) => root.querySelector(`[data-drag="${id}"]`)!.dispatchEvent(Object.assign(new Event('keydown'),{key,shiftKey:false}));
  const drag = (id:string,from:Point,to:Point) => {const el=root.querySelector(`[data-drag="${id}"]`)!;for(const [type,p] of [['pointerdown',from],['pointermove',to],['pointerup',to]] as const)el.dispatchEvent(new PointerEvent(type,{clientX:p.x*12.8,clientY:p.y*7.2,button:0,isPrimary:true,pointerId:1}));};
  const cancelDrag = (id:string,from:Point,to:Point) => {const el=root.querySelector(`[data-drag="${id}"]`)!;for(const [type,p] of [['pointerdown',from],['pointermove',to]] as const)el.dispatchEvent(new PointerEvent(type,{clientX:p.x*12.8,clientY:p.y*7.2,button:0,isPrimary:true,pointerId:1}));el.dispatchEvent(new Event('pointercancel'));};
  return { a, s, c, place, click, key, drag, cancelDrag, drawCalls };
}
const assembledValues=()=>({assemblyVersion:1,...Object.fromEntries(mailboxParts.map(part=>[partKey(part),true]))});

describe('분리된 부품부터 조립하는 우편함',()=>{
  it('빠른 우편함도 여섯 부품부터 시작하고 조립·닫기·흔들기를 직접 마쳐야 한다',()=>{
    const s=freshSave(),a=s.activities[2]=emptyActivity();
    prepareQuickMailbox(a);
    let m=mount(2,{}, {a,s});
    const html=missionView(2,a,s).html;
    expect(html).not.toContain('mission-access');
    expect(html).not.toContain('puzzle-stars');
    expect(mailboxParts.every(part=>!partInstalled(a,part))).toBe(true);
    for(const [index,part] of mailboxParts.entries()){
      expect(a.points[partKey(part)]).toEqual(part.start);
      if(index%2)m.click('fit-part');else m.place(partKey(part),part.target);
      tick(.5);
      const saved=JSON.parse(JSON.stringify(m.s)) as Save;
      prepareQuickMailbox(saved.activities[2]);
      m=mount(2,{}, {a:saved.activities[2],s:saved});
      expect(mailboxParts.filter(part=>partInstalled(m.a,part))).toHaveLength(index+1);
      expect(missionReady(2,m.a,m.s)).toBe(false);
    }
    expect(m.a.points['repair-magnet']).toEqual(mailbox.socket);
    m.place('lid',mailbox.handleClosed);
    expect(missionReady(2,m.a,m.s)).toBe(false);
    m.click('shake');tick(1);
    expect(missionReady(2,m.a,m.s)).toBe(true);
    expect(m.a.trials?.find(t=>t.key==='repair0')?.conditions).toMatchObject({quick:true,assembled:true});
    prepareQuickMailbox(m.a);
    expect(mailboxParts.every(part=>partInstalled(m.a,part))).toBe(true);
    expect(m.a.points.lid).toEqual(mailbox.handleClosed);
  });
  it('빠른 우편함은 흔든 뒤 발견 물음을 묻고, 틀리면 다시 흔들어 봐야 다시 고를 수 있다',()=>{
    const s=freshSave(),a=s.activities[2]=emptyActivity();
    prepareQuickMailbox(a);Object.assign(a.values,assembledValues());
    const m=mount(2,{}, {a,s});
    m.place('lid',mailbox.handleOpen);m.place('repair-magnet',mailbox.socket);m.place('lid',mailbox.handleClosed);
    expect(currentPrompt(2,m.a,m.s)).toBeNull();
    m.click('shake');tick(1);
    const prompt=currentPrompt(2,m.a,m.s)!,answer=String(discoveries[0].answer),wrong=prompt.choices!.find(choice=>choice.id!==answer)!.id;
    expect(prompt).toMatchObject({kind:'reason',pending:true,locked:false,question:discoveries[0].question});
    expect(prompt.choices![0].id).not.toBe(answer);
    answerPrompt(2,m.a,m.s,wrong);
    expect(currentPrompt(2,m.a,m.s)).toMatchObject({pending:true,locked:true});
    expect(coaching(2,m.a,m.s).focus).toBe('shake');
    answerPrompt(2,m.a,m.s,answer);expect(m.a.values.reflected).not.toBe(true);
    m.click('shake');tick(1);
    expect(currentPrompt(2,m.a,m.s)).toMatchObject({pending:true,locked:false});
    answerPrompt(2,m.a,m.s,answer);
    expect(m.a.values.reflected).toBe(true);expect(promptPending(2,m.a,m.s)).toBe(false);
    // A mailbox finished before this question was added is not asked again.
    const old=freshSave(),done=old.activities[2]=structuredClone(m.a);delete done.values.reflected;delete done.values.reflection;old.completed.push(1,2);
    expect(currentPrompt(2,done,old)).toBeNull();
  });
  it('빠른 우편함은 자석을 뺀 채로도 흔들어 볼 수 있고, 그 기록은 완료 조건이 아니다',()=>{
    const s=freshSave(),a=s.activities[2]=emptyActivity();
    prepareQuickMailbox(a);Object.assign(a.values,assembledValues());
    const m=mount(2,{}, {a,s});
    m.place('repair-magnet',mailbox.looseMagnet);m.place('lid',mailbox.handleClosed);m.click('shake');tick(1);
    expect(m.a.values.without0).toBe(true);
    expect(m.a.trials?.find(t=>t.key==='nomagnet0')?.outcome).toBe('덮개가 열렸어');
    expect(m.a.points.lid).toEqual(mailbox.handleOpen);
    expect(missionReady(2,m.a,m.s)).toBe(false);
    m.place('repair-magnet',mailbox.socket);m.place('lid',mailbox.handleClosed);m.click('shake');tick(1);
    expect(missionReady(2,m.a,m.s)).toBe(true);
  });
  it('처음에는 여섯 부품만 조작할 수 있고 기다려도 조립이나 관찰이 완료되지 않는다',()=>{
    const m=mount(1,{paceVersion:1,mechanicsVersion:1});
    expect(m.c.root.querySelector('[data-drag="lid"]')).toBeNull();
    for(const part of mailboxParts){
      expect(m.c.root.querySelector(`[data-drag="${partKey(part)}"]`)).not.toBeNull();
      expect(m.a.points[partKey(part)]).toEqual(part.start);
      expect(partInstalled(m.a,part)).toBe(false);
    }
    tick(5);
    expect(m.a.values.found0).not.toBe(true);
    expect(m.a.values.latch0).not.toBe(true);
    expect(m.a.trials||[]).toHaveLength(0);
    expect(missionReady(1,m.a,m.s)).toBe(false);
  });
  it('순서가 다른 부품이나 점선에서 먼 부품은 원래 자리로 돌아온다',()=>{
    const m=mount(1,{paceVersion:1,mechanicsVersion:1});
    const body=mailboxParts[0],magnet=mailboxParts[5];
    m.place(partKey(magnet),magnet.target);tick(.5);
    expect(m.a.points[partKey(magnet)]).toEqual(magnet.start);
    expect(partInstalled(m.a,magnet)).toBe(false);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('먼저 우편함 몸체');
    m.place(partKey(body),{x:12,y:40});tick(.5);
    expect(m.a.points[partKey(body)]).toEqual(body.start);
    expect(partInstalled(m.a,body)).toBe(false);
    expect(m.a.trials||[]).toHaveLength(0);
  });
  it('중간 저장에서 조립을 이어가고 마지막 부품 뒤에도 직접 닫아야 완료된다',()=>{
    let m=mount(1,{paceVersion:1,mechanicsVersion:1});
    for(const [index,part] of mailboxParts.entries()){
      if(index===1)m.click('fit-part');
      else m.place(partKey(part),part.target);
      tick(.5);
      expect(partInstalled(m.a,part)).toBe(true);
      expect(m.a.points[partKey(part)]).toEqual(part.target);
      expect(m.a.values.latch0).not.toBe(true);
      expect(missionReady(1,m.a,m.s)).toBe(false);
      if(index===2){
        const saved:Save=JSON.parse(JSON.stringify(m.s));
        m=mount(1,{}, {a:saved.activities[1],s:saved});
        expect(mailboxParts.filter(part=>partInstalled(m.a,part))).toHaveLength(3);
        expect(m.a.values.found0).not.toBe(true);
      }else m=mount(1,{},m);
    }
    expect(m.a.values.found0).toBe(true);
    expect(m.a.trials?.map(t=>t.key)).toEqual(['inspect0']);
    expect(m.a.points.lid).toEqual(mailbox.handleOpen);
    expect(m.c.root.querySelector('[data-drag="assembly-magnet"]')).toBeNull();
    expect(m.c.root.querySelector('[data-drag="lid"]')).not.toBeNull();
    delete m.a.values.mechanicsVersion; // Older saved attempts must also require a real close.
    expect(missionReady(1,m.a,m.s)).toBe(false);
    m.place('lid',mailbox.handleClosed);tick(1);
    expect(m.a.values.latch0,'예상을 고르기 전에는 닫히지 않는다').not.toBe(true);
    m.a.values.predict='stick';mount(1,{},{a:m.a,s:m.s}).place('lid',mailbox.handleClosed);tick(1);
    expect(m.a.values.latch0).toBe(true);
    expect(missionReady(1,m.a,m.s)).toBe(true);
    const saved:Save=JSON.parse(JSON.stringify(m.s));
    m=mount(1,{}, {a:saved.activities[1],s:saved});
    expect(m.a.points.lid).toEqual(mailbox.handleClosed);
    expect(missionReady(1,m.a,m.s)).toBe(true);
  });
  it('기존에 닫기까지 마친 우편함은 업데이트 후 다시 해체하지 않는다',()=>{
    const m=mount(1,{paceVersion:1,mechanicsVersion:1,found0:true,latch0:true});
    expect(mailboxParts.every(part=>partInstalled(m.a,part))).toBe(true);
    expect(m.c.root.querySelector('[data-drag="assembly-body"]')).toBeNull();
    expect(m.a.points.lid).toEqual(mailbox.handleClosed);
    expect(m.a.values.latch0).toBe(true);
  });
});

describe('학생 조작으로 완성하는 탐구', () => {
  it('손잡이를 직접 끝까지 올리기 전에는 관찰 기록이 생기지 않는다',()=>{
    const m=mount(1,{...assembledValues(),paceVersion:1,mechanicsVersion:1});
    tick(3);m.place('lid',{x:44,y:56});tick(3);
    expect(m.a.trials||[]).toHaveLength(0);
    m.place('lid',{x:44,y:38});expect(m.a.trials?.map(t=>t.key)).toEqual(['inspect0']);
    tick(3);expect(m.a.values.latch0).toBeUndefined();
  });
  it.each([0,1])('두 대상에서 극을 번갈아 시험하면 안내·캔버스·기록을 즉시 갱신한다 (대상 %i)',round=>{
    const m=mount(5,{round});
    for(let i=0;i<4;i++){
      if(i){m.click('flip');tick(1);}
      const before={...m.a.points['unknown-magnet']};
      if(i%3===0)m.drag('probe',i?{x:29,y:54}:{x:29,y:54},{x:48,y:53});
      else if(i%3===1)m.place('probe',{x:48,y:53});
      else{for(let j=0;j<4;j++)m.key('probe','ArrowRight');m.key('probe','Enter');}
      tick(1);
      const facing=i%2?'N':'S',hidden=round===0?'S':'N',repel=facing===hidden;
      expect(m.a.values.reaction).toBe(repel?'밀려났어':'당겨졌어');
      expect(m.drawCalls.get('fillText')!.mock.calls.at(-1)?.[0]).toBe(m.a.values.reaction);
      const trial=m.a.trials!.find(t=>t.key===`pole${round}${facing}`)!;
      expect(trial.objects.find(o=>o.id==='unknown-magnet')).toMatchObject({x:repel?77:48+(192+211-2)/25.6,y:53,pole:hidden});
      expect(trial.initialObjects.find(o=>o.id==='unknown-magnet')).toMatchObject({...before,pole:hidden});
      expect(m.a.records.at(-1)?.result).not.toMatch(/repel|attract/);
    }
  });
  it('윗고리를 한 번 누르면 같은 극이 밀어내고 두 번째에는 다른 극이 끌어당긴다',()=>{
    const m=mount(6);
    expect(m.c.root.querySelector('[data-drag="ring0"]')).toBeNull();
    expect(m.c.root.querySelector('[data-mission="check"]')).toBeNull();
    expect(m.a.trials?.length||0).toBe(0);
    const start=m.a.points.ring1.y;
    m.click('ring-tap');tick(1.5);
    const lift=m.a.trials![0];
    expect(lift.key).toBe('float2');
    expect(lift.objects[0].topPole).toBe(lift.objects[1].bottomPole);
    expect(lift.initialObjects[1].y).toBe(start);
    expect(lift.objects[1].y).toBeLessThan(start);
    expect(missionReady(6,m.a,m.s)).toBe(false);
    m.click('turn-ring');tick(1.5);
    const down=m.a.trials![1];
    expect(down.key).toBe('join2');
    expect(down.initialObjects[1].y).toBe(lift.objects[1].y);
    expect(down.objects[0].topPole).not.toBe(down.objects[1].bottomPole);
    expect(down.objects[1].y).toBe(start);
    expect(missionReady(6,m.a,m.s)).toBe(true);
  });
  it('수조 연결이 복구되면 이전 거리 실패 안내를 지운다',()=>{
    const m=mount(7);m.place('cleaner',{x:77,y:74});tick(.1);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('너무 멀어');
    m.place('cleaner',{x:30,y:48});tick(.1);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('다시 연결');
  });
  it('유리를 빨리 문질러도 패드가 따라오고, 끝까지 확 당기면 떨어진다',()=>{
    const m=mount(7,{paceVersion:1,mechanicsVersion:1});
    const sweep=(from:number,to:number,seconds:number)=>{for(let t=.04;t<seconds+.04;t+=.04){m.place('cleaner',{x:from+(to-from)*Math.min(1,t/seconds),y:48});tick(.04);}};
    sweep(27,58,.2);for(let k=0;k<4;k++){sweep(58,26,.16);sweep(26,58,.16);}
    expect(m.a.values.padDetached).not.toBe(true);
    sweep(58,26,.3);sweep(26,77,.08);
    expect(m.a.values.padDetached).toBe(true);
  });
  it('활동 7에서 문지르는 도중 한 프레임이 늦어져도 패드가 떨어지지 않는다',()=>{
    const m=mount(7,{paceVersion:1, mechanicsVersion:1, puzzleVersion:1});
    const sample=(x:number,ms:number)=>{
      m.place('cleaner',{x,y:50.5});
      time+=ms;
      const callbacks=[...frames.values()]; frames.clear(); callbacks.forEach(fn=>fn(time));
      expect(m.a.values.padDetached).not.toBe(true);
    };
    // The same 150 ms stroke sampled once at 40 ms and again at 150 ms.
    sample(26,40); tick(.4);
    for(let i=0;i<4;i++){
      sample(34.4,40); sample(57.5,110);
      sample(49.1,40); sample(26,110);
    }
    expect(m.a.values.puzzleMisses??0).toBe(0);
    expect(m.a.values.clean0).toBe(true);
  });
  it('활동 7에서 정지 상태로부터 한 번에 멀리 떼면 중간 얼룩이 닦이지 않는다',()=>{
    const m=mount(7,{paceVersion:1, mechanicsVersion:1, puzzleVersion:1});
    m.place('cleaner',{x:59,y:50.5});tick(.12);
    expect(m.a.values.padDetached).toBe(true);
    expect(m.a.values.puzzleMisses).toBe(1);
    expect(m.a.mask).toEqual([]);
  });
  it('설계 부품은 끌어다 놓아도, 눌러 고른 뒤 판을 눌러도 한 개만 붙는다',()=>{
    const root=new ElementStub(),svg=new ElementStub(),part=new ElementStub(),i=emptyIdea();
    part.dataset.sticker='2';part.elements.set('svg',Object.assign(new ElementStub(),{cloneNode:()=>Object.assign(new ElementStub(),{remove(){}})}));
    Object.assign(svg,{getBoundingClientRect:()=>({left:200,top:0,right:360,bottom:90,width:160,height:90}),getScreenCTM:()=>({inverse:()=>({})})});
    vi.stubGlobal('DOMPoint',class{constructor(public x:number,public y:number){}matrixTransform(){return {x:this.x-200,y:this.y};}});
    root.elements.set('#idea-canvas',svg);root.elements.set('[data-sticker]',part);root.elements.set('.idea-buddy p',new ElementStub());
    for(const name of ['flip','remove','undo'])root.elements.set(`[data-edit="${name}"]`,new ElementStub());
    const s=freshSave();s.settings.effects=false;
    bindEditor({screen:9,s,a:emptyActivity(),root:root as unknown as HTMLElement,touch:vi.fn(),meta:vi.fn(),refresh:vi.fn(),notify:vi.fn()},i,()=>{});
    const send=(el:ElementStub,type:string,x:number,y=40,id=1)=>el.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:y,pointerId:id}));
    const click=()=>part.dispatchEvent(Object.assign(new Event('click'),{detail:1}));
    const drag=(end:number,last='pointerup')=>{send(part,'pointerdown',50);send(part,'pointermove',120);send(part,'pointermove',end);send(part,last,end);};
    drag(280);click();
    expect(i.stickers).toMatchObject([{id:'iron',x:80,y:40}]);
    drag(150);drag(280,'pointercancel');
    send(svg,'pointerdown',300);send(svg,'pointerup',300);
    expect(i.stickers).toHaveLength(1);
    send(part,'pointerdown',50);send(part,'pointermove',58);send(part,'pointerup',58);click();
    send(svg,'pointerdown',300);send(svg,'pointerup',300);
    expect(i.stickers).toMatchObject([{x:80},{x:100}]);
  });
  it('물속 패드가 닦은 자국은 저장되고 떨어진 손잡이만 움직이면 번지지 않는다',()=>{
    const m=mount(7,{paceVersion:1,mechanicsVersion:1});
    m.place('cleaner',{x:glassStains[0].x-4,y:glassStains[0].y});tick(1);
    const wipe=[...m.a.mask];
    expect(wipe.length).toBeGreaterThan(0);expect(m.a.values.clean0).not.toBe(true);
    m.place('cleaner',{x:66,y:44});tick(2);
    expect(m.a.values.padDetached).toBe(true);expect(m.a.mask).toEqual(wipe);
    const resume=mount(7,{},m);
    resume.place('cleaner',{x:59,y:65});tick(1);
    expect(resume.a.mask).toEqual(wipe);
    expect(resume.a.values.scrubDistance1).toBeUndefined();
    expect(resume.a.values.scrubDistance2).toBeUndefined();
  });
  it('조종 자석의 세 입력을 안전 영역에 제한하고 자석 떼기는 기존 기록을 보존한다',()=>{
    const m=mount(8,{car:50});m.a.records.push({key:'before',label:'지난 관찰',result:'관찰 기록'});
    const records=structuredClone(m.a.records);m.place('controller',{x:-100,y:-100});expect(m.a.points.controller.y).toBeGreaterThan(36);
    m.drag('controller',m.a.points.controller,{x:99,y:99});expect(m.a.points.controller.y).toBeLessThan(77);
    for(let i=0;i<30;i++)m.key('controller','ArrowUp');m.key('controller','Enter');expect(m.a.points.controller.y).toBeGreaterThan(36);
    m.click('detach');expect(m.a.records).toEqual(records);expect(m.a.values.car??50).toBe(50);
  });
  it('덮개를 열면 고정된 자석을 관찰하고 다시 닫아야 철판에 붙는다', () => {
    const m = mount(1,assembledValues());
    m.place('lid', { x: 50, y: 37 });
    expect(m.a.values.found0).toBe(true); expect(m.a.values.latch0).not.toBe(true);
    m.a.values.predict='stick';mount(1,{},{a:m.a,s:m.s}).place('lid', { x: 44, y: 59 }); tick(1); expect(m.a.values.latch0).toBe(true);
  });
  it('이미지 로딩 중 화면을 다시 열어도 현재 화면에 완성된 이미지가 그려진다',()=>{
    const existing=imageInstances.get('/assets/quest/mailbox-wood.webp');if(existing)existing.complete=false;
    const first=mount(1),image=imageInstances.get('/assets/quest/mailbox-wood.webp')!;
    const next=mount(1,{},first),oldDraws=first.drawCalls.get('clearRect')!.mock.calls.length,newDraws=next.drawCalls.get('clearRect')!.mock.calls.length;
    image.complete=true;image.naturalWidth=1024;image.naturalHeight=1024;image.dispatchEvent(new Event('load'));
    expect(first.drawCalls.get('clearRect')!.mock.calls).toHaveLength(oldDraws);
    expect(next.drawCalls.get('clearRect')!.mock.calls).toHaveLength(newDraws+1);
  });
  it('알루미늄은 관찰만으로 자동 분류되지 않고 잘못 넣으면 되돌아온다', () => {
    const m = mount(3);
    m.place('sweep-magnet', { x: 66, y: 43 });
    expect(m.a.values['tested-aluminum']).toBe(true); expect(m.a.values['sorted-aluminum']).not.toBe(true);
    m.place('material-2', { x: 86, y: 44 });
    expect(m.a.values['sorted-aluminum']).not.toBe(true); expect(m.a.points['material-2']).toEqual({ x: 66, y: 43 });
    // The wrong bin takes the test back: the right bin also waits until the magnet is brought near again.
    expect(m.a.values['tested-aluminum']).toBeUndefined();
    m.place('material-2', { x: 86, y: 70 }); expect(m.a.values['sorted-aluminum']).not.toBe(true);
    m.place('sweep-magnet', { x: 66, y: 43 }); m.place('material-2', { x: 86, y: 70 }); expect(m.a.values['sorted-aluminum']).toBe(true);
  });
  it('자석이 수리함에 놓여 있어도 그 함에 넣은 알루미늄은 관찰이 아니라 틀린 분류로 되돌아온다',()=>{
    const m=mount(3);m.place('sweep-magnet',{x:66,y:43});m.place('sweep-magnet',{x:86,y:44});
    m.drag('material-2',{x:66,y:43},{x:86,y:44});
    expect(m.a.values['sorted-aluminum']).not.toBe(true);expect(m.a.values['tested-aluminum']).toBeUndefined();
    m.place('material-2',{x:86,y:70});expect(m.a.values['sorted-aluminum']).not.toBe(true);
  });
  it('틀린 함에서 돌아온 재료는 다른 재료가 검사돼 있어도 안내 글과 빛나는 곳이 그 재료와 자석을 가리킨다',()=>{
    const m=mount(3);
    m.place('sweep-magnet',{x:36,y:66});expect(m.a.values['tested-wood']).toBe(true);
    m.place('sweep-magnet',{x:52,y:66});expect(m.a.values['tested-plastic']).toBe(true);
    expect(coaching(3,m.a,m.s)).toMatchObject({focus:'material-4'});
    m.place('material-4',{x:86,y:44});expect(m.a.values['tested-plastic']).toBeUndefined();
    expect(coaching(3,m.a,m.s)).toMatchObject({action:'플라스틱 조각에 자석을 다시 가까이 대 보고, 따라오는지 본 뒤 옮겨 줘.',focus:'sweep-magnet'});
  });
  it('오답 후 돌아온 재료에서 방향키를 누르면 현재 선반 위치부터 연속 이동한다',()=>{
    const m=mount(3);m.place('sweep-magnet',{x:66,y:43});m.place('material-2',{x:86,y:44});
    m.key('material-2','ArrowRight');expect(m.a.points['material-2']).toEqual({x:70,y:43});
    m.key('material-2','ArrowRight');expect(m.a.points['material-2']).toEqual({x:74,y:43});
  });
  it('오답 후 재료를 다시 집으면 옛 분류함으로 튀지 않고 현재 위치를 따라온다',()=>{
    const m=mount(3);m.place('sweep-magnet',{x:66,y:43});m.place('material-2',{x:86,y:44});
    m.drag('material-2',{x:66,y:43},{x:70,y:45});
    expect(m.a.points['material-2'].x).toBeCloseTo(70);expect(m.a.points['material-2'].y).toBeCloseTo(45);
  });
  it('철 부품은 손으로 분류함에 옮기는 것과 자석으로 운반하는 것을 구분한다', () => {
    const m = mount(3);
    m.place('sweep-magnet',{x:36,y:42});m.place('material-0',{x:86,y:44});
    expect(m.a.values['sorted-clip']).toBe(true);
    expect(m.a.values['delivered-clip']).not.toBe(true);
    expect(m.a.trials?.find(t=>t.key==='sort-clip')?.conditions.byMagnet).toBe(false);
    cleanups.splice(0).forEach(dispose=>dispose());
    const carried=mount(3);
    carried.place('sweep-magnet',{x:36,y:42});carried.place('sweep-magnet',{x:86,y:38});
    expect(carried.a.values['delivered-clip']).toBe(true);
  });
  it('이미 분류된 재료는 눌러서 이동이나 방향키로 다시 움직이지 않는다',()=>{
    const m=mount(3);m.place('sweep-magnet',{x:66,y:43});m.place('material-2',{x:86,y:70});
    const sorted={...m.a.points['material-2']};m.key('material-2','ArrowLeft');m.place('material-2',{x:36,y:65});
    expect(m.a.points['material-2']).toEqual(sorted);
  });
  it('닫힌 덮개가 저장된 기존 시도를 다시 열면 바로 흔들기 시험을 이어간다',()=>{
    const first=mount(2);first.place('repair-magnet',mailbox.socket);first.place('lid',{x:50,y:65});
    delete first.a.values.repairClosed;delete first.a.values.mailboxLayout;first.a.points['repair-magnet']={x:43,y:59};
    const resumed=mount(2,{},first);resumed.click('shake');tick(1);expect(resumed.a.values.with0).toBe(true);expect(resumed.a.points.lid).toEqual(mailbox.handleClosed);
    resumed.place('lid',{x:50,y:38});resumed.place('repair-magnet',{x:24,y:61});expect(resumed.a.values.repairClosed).toBe(false);expect(resumed.a.points.lid).toEqual(mailbox.handleOpen);
  });
  it('이전 오른쪽 홈에 끼워 둔 자석은 이어하기에서 가운데 홈에 장착된 채로 남는다',()=>{
    const previous=mount(2);
    previous.a.values.mailboxLayout=1;
    previous.a.values.without0=true;
    previous.a.values.repairClosed=true;
    previous.a.points['repair-magnet']={x:56,y:41};
    const resumed=mount(2,{},previous);
    expect(resumed.a.points['repair-magnet']).toEqual(mailbox.socket);
    resumed.click('shake');tick(1);
    expect(resumed.a.values.with0).toBe(true);
    expect(resumed.a.values.without0).toBe(true);
  });
  it('조사할 때 고정된 자석은 집을 수 없고 비교용 자석은 수리할 때만 뺄 수 있다',()=>{
    const inspection=mount(1,assembledValues());
    expect(inspection.c.root.querySelector('[data-drag="hidden-magnet"]')).toBeNull();
    inspection.place('lid',{x:44,y:60});expect(inspection.a.values.found0).not.toBe(true);
    inspection.place('lid',{x:44,y:38});expect(inspection.a.points['fixed-magnet']).toEqual(mailbox.socket);
    const repair=mount(2),magnet=repair.c.root.querySelector<HTMLButtonElement>('[data-drag="repair-magnet"]')!;
    repair.place('lid',{x:50,y:65});expect(magnet.disabled).toBe(false);
    repair.place('repair-magnet',mailbox.socket);expect(repair.a.points['repair-magnet']).toEqual(mailbox.looseMagnet);
    repair.place('lid',{x:44,y:38});repair.place('repair-magnet',mailbox.socket);repair.place('lid',{x:50,y:65});expect(magnet.disabled).toBe(true);
    repair.place('repair-magnet',{x:24,y:61});expect(repair.a.points['repair-magnet']).toEqual(mailbox.socket);
    repair.place('lid',{x:50,y:38});expect(magnet.disabled).toBe(false);repair.place('repair-magnet',{x:24,y:61});expect(repair.a.points['repair-magnet']).toEqual(mailbox.looseMagnet);
  });
  it('고장 증거를 확인하기 전에는 진단이나 철판 수리로 건너뛸 수 없다', () => {
    const m = mount(2, { round: 2 });
    m.click('fault-distance'); expect(m.a.values.diagnosis2).not.toBe(true);
    m.place('repair-plate', mailbox.plate); expect(m.a.points['repair-plate']).toEqual({ x: 75, y: 47 });
    m.place('repair-magnet', mailbox.socket); m.place('lid', { x: 50, y: 65 }); m.click('shake');tick(1);
    expect(m.a.values.faultObserved2).toBe(true);
    m.click('fault-distance'); expect(m.a.values.diagnosis2).toBe(true);
  });
  it('수조 얼룩은 손잡이를 올려두고 기다려도 지워지지 않으며 왕복해야 지워진다', () => {
    const m = mount(7),center=glassStains[0]; m.place('cleaner', center); tick(12);
    expect(m.a.values.clean0).not.toBe(true);
    for (const dx of [-6,6,-6,6,-6]) { m.place('cleaner', { x:center.x+dx, y:center.y }); tick(1.3); }
    expect(m.a.values.clean0).toBe(true); expect(Number(m.a.values.scrubTurns0)).toBeGreaterThanOrEqual(2);
  });
  it('수조 밖으로 끌다 조작이 취소돼도 실제 제한된 손잡이 위치를 저장한다',()=>{
    const m=mount(7);m.cancelDrag('cleaner',{x:27,y:47},{x:2,y:2});
    expect(m.a.points.cleaner).toEqual({x:26,y:35});
  });
  it.each(['resize','blur','visibilitychange','pointercancel','lostpointercapture'])('%s로 드래그가 끊겨도 포인터를 풀고 임의로 관찰 완료하지 않는다',type=>{
    const m=mount(5),el=m.c.root.querySelector('[data-drag="probe"]') as unknown as ElementStub;
    el.dispatchEvent(new PointerEvent('pointerdown',{clientX:29*12.8,clientY:54*7.2,pointerId:7,isPrimary:true,button:0}));
    el.dispatchEvent(new PointerEvent('pointermove',{clientX:48*12.8,clientY:53*7.2,pointerId:7,isPrimary:true,button:0}));
    expect(el.hasPointerCapture(7)).toBe(true);
    (type==='visibilitychange'?document:type.startsWith('pointer')||type==='lostpointercapture'?el:window).dispatchEvent(new Event(type));
    expect(el.hasPointerCapture(7)).toBe(false);expect(m.a.points.probe).toEqual({x:48,y:53});expect(m.a.values.test0S).not.toBe(true);
    el.dispatchEvent(new PointerEvent('pointerup',{pointerId:7,isPrimary:true,button:0}));expect(m.a.values.test0S).not.toBe(true);
    m.drag('probe',{x:48,y:53},{x:47,y:53});tick(1);expect(m.a.values.test0S).toBe(true);
  });
  it.each(['resize','blur','visibilitychange','pointercancel','lostpointercapture'])('%s 뒤 이전 손가락을 떼어도 선택한 물체가 엉뚱한 곳으로 배치되지 않는다',type=>{
    const root=new ElementStub(),piece=new ElementStub(),board=new ElementStub();let selecting=true,placed=0;
    root.closest=selector=>selector==='[data-drag]'&&selecting?piece:selector==='.play-board'?board:null;
    Object.assign(piece,{getAttribute:()=> '시험 물체. 이동'});piece.addEventListener('piece-place',()=>placed++);
    cleanups.push(bindPlacement(root as unknown as HTMLElement));root.dispatchEvent(new Event('piece-select'));selecting=false;
    const down=()=>root.dispatchEvent(new PointerEvent('pointerdown',{clientX:640,clientY:360,pointerId:7,isPrimary:true,button:0}));
    const up=()=>root.dispatchEvent(new PointerEvent('pointerup',{clientX:640,clientY:360,pointerId:7,isPrimary:true,button:0}));
    down();(type==='visibilitychange'?document:type.startsWith('pointer')||type==='lostpointercapture'?root:window).dispatchEvent(new Event(type));up();expect(placed).toBe(0);
    down();up();expect(placed).toBe(1);
  });
  it('손바닥이 먼저 닿아 있어도 다른 손가락으로 물체를 끝까지 끌고, 나중 손가락은 끌기를 끊거나 옮기지 않는다',()=>{
    const m=mount(5),el=m.c.root.querySelector('[data-drag="probe"]') as unknown as ElementStub;
    const ev=(type:string,id:number,p:Point)=>el.dispatchEvent(new PointerEvent(type,{clientX:p.x*12.8,clientY:p.y*7.2,pointerId:id,isPrimary:false,button:0}));
    ev('pointerdown',8,{x:29,y:54});ev('pointermove',8,{x:40,y:53});expect(el.hasPointerCapture(8)).toBe(true);
    ev('pointerdown',9,{x:60,y:60});ev('pointermove',9,{x:70,y:70});ev('pointerup',9,{x:70,y:70});expect(el.hasPointerCapture(8)).toBe(true);
    ev('pointermove',8,{x:48,y:53});ev('pointerup',8,{x:48,y:53});
    expect(m.a.points.probe).toEqual({x:48,y:53});expect(el.hasPointerCapture(8)).toBe(false);
  });
  it('보드에 손바닥을 댄 채 다른 손가락으로 누른 곳에 고른 물체가 놓이고, 손바닥을 떼도 다시 놓이지 않는다',()=>{
    const root=new ElementStub(),piece=new ElementStub(),board=new ElementStub();let selecting=true;const placed:number[]=[];
    root.closest=selector=>selector==='[data-drag]'&&selecting?piece:selector==='.play-board'?board:null;
    Object.assign(piece,{getAttribute:()=> '시험 물체. 이동'});piece.addEventListener('piece-place',e=>placed.push((e as CustomEvent<Point>).detail.x));
    cleanups.push(bindPlacement(root as unknown as HTMLElement));root.dispatchEvent(new Event('piece-select'));selecting=false;
    const ev=(type:string,id:number,x:number,isPrimary:boolean)=>root.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:360,pointerId:id,isPrimary,button:0}));
    ev('pointerdown',1,1200,true);ev('pointerdown',2,640,false);ev('pointerup',2,640,false);ev('pointerup',1,1200,true);
    expect(placed).toEqual([50]);
  });
  it('배달에는 추가 점검이나 스티커가 없고 실제 운반 없이 완료되지 않는다', () => {
    const m = mount(8, { car: 73,mechanicsVersion:1 });
    for(const id of ['checkpoint','next','tool','safe'])expect(m.c.root.querySelector(`[data-mission="${id}"]`)).toBeNull();
    m.place('controller', { x: 20, y: 35 });tick(1);
    expect(m.a.values.segment0).not.toBe(true);expect(missionReady(8,m.a,m.s)).toBe(false);
  });
  it('발명품은 현재 설계의 반응을 시험하고 변경하면 이전 시험과 구분한다', () => {
    const m = mount(9, { chosen: true });
    m.place('base', { x: 50, y: 61 }); m.place('design-magnet', { x: 44, y: 53 }); m.place('design-target', { x: 57, y: 53 });
    m.click('prototype'); const testedRevision = m.a.trials?.find(t => t.key === 'prototype')?.designRevision;
    expect(testedRevision).toBe(m.s.design.revision); expect(m.a.trials?.find(t => t.key === 'prototype')?.outcome).toBe('success');
    m.click('flip'); expect(testedRevision).not.toBe(m.s.design.revision);
  });
  it('설계 부품이 겹친 배치는 시제품 시험과 사용 시험 모두 실패한다',()=>{
    const m=mount(9,{chosen:true});m.place('base',{x:50,y:61});
    m.place('design-magnet',{x:48,y:55});m.place('design-target',{x:53,y:55});m.click('prototype');
    expect(m.a.trials?.find(t=>t.key==='prototype')?.outcome).toBe('failure');
    const use=mount(10,{},m);use.click('test');
    expect(use.a.trials?.some(t=>t.key==='use0'&&t.outcome==='success')).toBe(false);
  });
  it('발명품 손잡이를 조작한 뒤 새로고침해도 사용 시험을 이어간다',()=>{
    const first=mount(10);first.place('use-handle',{x:50,y:65});
    const resumed=mount(10,{},first);resumed.click('test');expect(resumed.a.values.use0).toBe(true);
    resumed.click('adjust');const revised=mount(10,{},resumed);revised.place('design-magnet',{x:44,y:55});
    expect(revised.a.values.use0).toBeUndefined();expect(revised.a.points['use-handle']).toEqual(mailbox.handleOpen);
  });
  it('원격 발명품이 목적지에 도착한 저장에서도 사용 시험을 이어간다',()=>{
    const a=emptyActivity(),s=freshSave();a.values={playVersion:4};s.design.template='remote';
    const first=mount(10,{}, {a,s});first.click('test');expect(a.values.use0).not.toBe(true);
    first.place('use-handle',{x:65,y:42});expect(a.points['use-handle']).toEqual({x:43,y:42});expect(a.points['operating-target']).toEqual({x:57,y:42});
    const resumed=mount(10,{},first);resumed.click('test');expect(resumed.a.values.use0).toBe(true);
  });
  it('새 실험에만 새 조작 규칙을 켜고 이미 진행 중인 v4 라운드는 보존한다',()=>{
    const a=emptyActivity(),s=freshSave();a.values={playVersion:4,round:1,found0:true};
    missionView(1,a,s);expect(a.values.mechanicsVersion).toBeUndefined();expect(a.values.round).toBe(1);expect(a.values.found0).toBe(true);
    const fresh=emptyActivity();missionView(1,fresh,s);expect(fresh.values.mechanicsVersion).toBe(1);
  });
  it('가까운 실험에서 직접 고른 위치를 종이 비교에도 보존해 끝까지 완료된다',()=>{
    const far=mount(4,{round:0,mechanicsVersion:1});far.click('release');far.a.values.round=1;
    const near=mount(4,{},far);near.place('distance-magnet',{x:52,y:55});near.click('release');
    expect(far.a.trials?.find(t=>t.key==='far')?.conditions.clearanceCells).toBe(5);
    expect(near.a.trials?.find(t=>t.key==='near')?.conditions.clearanceCells).toBe(.5);
    const next=mount(4,{},near);next.click('next');expect(next.a.points['distance-magnet']).toEqual({x:52,y:55});
    const paper=mount(4,{},next);paper.place('paper',{x:57,y:55});paper.click('release');
    expect(paper.a.trials?.find(t=>t.key==='paper')?.initialObjects).toEqual(paper.a.trials?.find(t=>t.key==='near')?.initialObjects);
    const paperTrial=paper.a.trials!.find(t=>t.key==='paper')!;
    expect(paperTrial.conditions.clearanceCells).toBe(.5);
    const finalClip=paperTrial.objects.find(o=>o.id==='clip')!;
    expect(finalClip.x).toBeGreaterThan(paper.a.points.paper.x);
    expect(finalClip.x).toBeLessThan(61);
    paper.a.values.round=3;const rescue=mount(4,{},paper);rescue.place('distance-magnet',{x:57,y:42});rescue.click('release');
    expect(missionReady(4,rescue.a,rescue.s)).toBe(true);
  });
});


describe('반복을 줄인 새 탐구 흐름', () => {
  const short = (n:number) => mount(n,{paceVersion:1,mechanicsVersion:1});
  const reopen = (n:number,m:ReturnType<typeof mount>) => mount(n,{},m);
  it('고정된 부품을 관찰한 뒤 덮개를 닫으면 이어하기에서도 탐색이 끝난다',()=>{
    let m=mount(1,{...assembledValues(),paceVersion:1,mechanicsVersion:1});
    expect(missionReady(1,m.a,m.s)).toBe(false);
    m.place('lid',mailbox.handleClosed);tick(1);
    expect(m.a.values.found0).not.toBe(true);
    m.place('lid',{x:50,y:37});
    expect(missionReady(1,m.a,m.s)).toBe(false);
    expect(missionView(1,m.a,m.s).html).toContain('data-inspection-step="1"');
    m.a.values.predict='stick';m=reopen(1,m);m.place('lid',{x:44,y:59});tick(1);
    expect(missionReady(1,m.a,m.s)).toBe(true);
    expect(missionView(1,m.a,m.s).html).toContain('data-inspection-step="2"');
    expect(missionView(1,m.a,m.s).html).not.toContain('책 보관함도 살펴보기');
    expect(m.a.values.found1).toBeUndefined();
  });
  it('자석 없는 경우와 있는 경우를 한 번씩 비교하고 수리를 끝낸다',()=>{
    let m=short(2);m.place('lid',{x:50,y:65});m.click('shake');tick(1);
    expect(missionReady(2,m.a,m.s)).toBe(false);
    m.place('repair-magnet',mailbox.socket);m.place('lid',{x:50,y:65});m.click('shake');tick(1);
    expect(missionReady(2,m.a,m.s)).toBe(true);
    expect(missionView(2,m.a,m.s).html).not.toContain('책 보관함도 고쳐');
  });
  it('처음부터 보이는 여섯 물건을 모두 검사하고 세 개씩 분류해야 진행된다',()=>{
    const m=short(3);
    for(const i of [0,1,2,3,4,6])expect(m.c.root.querySelector(`[data-drag="material-${i}"]`)).not.toBeNull();
    expect(m.c.root.querySelector('[data-drag="material-5"]')).toBeNull();
    for(const x of [36,52]){
      m.place('sweep-magnet',{x,y:42});m.place('sweep-magnet',{x:86,y:38});
    }
    for(const [i,x,y] of [[2,66,43],[3,36,65],[4,52,65]]){
      m.place('sweep-magnet',{x,y});m.place(`material-${i}`,{x:86,y:70});
    }
    expect(missionReady(3,m.a,m.s)).toBe(false);
    m.place('sweep-magnet',{x:66,y:65});m.place('sweep-magnet',{x:86,y:38});
    expect(missionReady(3,m.a,m.s)).toBe(true);
    expect(m.a.trials?.find(t=>t.key==='sort-nut')?.conditions).toMatchObject({material:'nut',magnetic:true,byMagnet:true});
    expect(new Set([0,1,6].map(i=>m.a.points[`material-${i}`].x)).size).toBe(3);
    expect(new Set([2,3,4].map(i=>m.a.points[`material-${i}`].x)).size).toBe(3);
  });
  it('철 클립, 철못, 너트를 한 자석에 붙인 채 수리함에 같이 옮긴다',()=>{
    let m=short(3);
    for(const [x,y] of [[36,42],[52,42],[66,65]])m.place('sweep-magnet',{x,y});
    for(const id of ['clip','nail','nut'])expect(m.a.values[`carry-${id}`]).toBeTruthy();
    m=mount(3,{},m);m.place('sweep-magnet',{x:86,y:44});
    for(const id of ['clip','nail','nut']){
      expect(m.a.values[`carry-${id}`]).toBeUndefined();
      expect(m.a.values[`delivered-${id}`]).toBe(true);
    }
  });
  it('비자성 검사를 마치면 손으로 분류할 재료를 자석이 가리지 않는다',()=>{
    const m=short(3);m.place('sweep-magnet',{x:66,y:43});
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('손으로 잡아 오른쪽 아래');
    expect(m.a.points['sweep-magnet']).toEqual({x:54,y:43});
    m.place('material-2',{x:86,y:70});
    const sorted=m.c.root.querySelector<HTMLButtonElement>('[data-drag="material-2"]')!;
    expect(sorted.disabled).toBe(true);expect(sorted.style.pointerEvents).toBe('none');
  });
  it.each([['wood',3],['plastic',4]])('손으로 %s 재료를 자석에 대고 아래 분류함에 넣을 수 있다',(id,index)=>{
    const m=short(3);
    m.place(`material-${index}`,{x:86,y:70});
    expect(m.a.values[`sorted-${id}`]).toBeUndefined();
    m.place(`material-${index}`,m.a.points['sweep-magnet']);
    expect(m.a.values[`tested-${id}`]).toBe(true);
    m.place(`material-${index}`,{x:86,y:70});
    expect(m.a.values[`sorted-${id}`]).toBe(true);
  });
  it('먼 곳·가까운 곳·종이 비교를 마치면 같은 개념의 구조 활동을 요구하지 않는다',()=>{
    let m=short(4);m.click('release');m=reopen(4,m);m.click('next');
    m=reopen(4,m);m.place('distance-magnet',{x:49,y:55});m.click('release');
    m=reopen(4,m);m.click('next');m=reopen(4,m);
    m.place('paper',{x:55,y:55});m.click('release');
    expect(missionReady(4,m.a,m.s)).toBe(true);
    expect(m.a.trials?.find(t=>t.key==='paper')?.initialObjects).toEqual(m.a.trials?.find(t=>t.key==='near')?.initialObjects);
    expect(missionView(4,m.a,m.s).html).not.toContain('철 열쇠를 구하자');
  });
  it('한 자석에서 두 극 반응을 비교한 뒤 양끝 표시를 복원한다',()=>{
    let m=short(5);m.place('probe',{x:48,y:53});tick(1);m.click('flip');tick(1);m=reopen(5,m);
    m.place('probe',{x:48,y:53});tick(1);
    const target=m.a.points['unknown-magnet'];
    m.place('stickerS',{x:59,y:40});expect(m.a.values.label0S).not.toBe(true);
    m.place('stickerS',{x:target.x-5.5,y:target.y});
    expect(missionReady(5,m.a,m.s)).toBe(false);
    m.place('stickerN',{x:target.x+5.5,y:target.y});expect(missionReady(5,m.a,m.s)).toBe(true);
    expect(missionView(5,m.a,m.s).html).not.toContain('두 번째 문 자석');
  });
  it('첫 반응부터 극 스티커를 붙이고 고칠 수 있지만 반대 극도 확인해야 완료된다',()=>{
    let m=short(5);m.place('probe',{x:48,y:53});tick(1);
    let target=m.a.points['unknown-magnet'];
    m.place('stickerS',{x:target.x-5.5,y:target.y});
    expect(m.a.values.label0S).toBe(true);
    m.place('stickerN',{x:target.x+5.5,y:target.y});
    expect(m.a.values.solved0).toBe(true);expect(missionReady(5,m.a,m.s)).toBe(false);
    m=reopen(5,m);
    target=m.a.points['unknown-magnet'];
    m.place('stickerS',{x:target.x+5.5,y:target.y});
    expect(m.a.values.label0S).toBeUndefined();expect(m.a.values.solved0).toBeUndefined();
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('같은 극끼리 밀어내');
    // The wrong end takes the observation back, so the next sticker waits for the reference magnet again.
    expect(m.a.values.test0S).toBeUndefined();expect(m.a.points.probe).toEqual({x:29,y:54});
    m.place('stickerS',{x:target.x-5.5,y:target.y});expect(m.a.values.label0S).toBeUndefined();
    m.place('probe',{x:48,y:53});tick(1);target=m.a.points['unknown-magnet'];
    m.place('stickerS',{x:target.x-5.5,y:target.y});expect(m.a.values.label0S).toBe(true);m=reopen(5,m);
    m.click('flip');tick(1);m.place('probe',{x:48,y:53});tick(1);
    expect(m.a.values.label0N).toBe(true);expect(m.a.values.label0S).toBe(true);
    expect(missionReady(5,m.a,m.s)).toBe(true);
  });
  it.each([true,false])('뒤집기는 두 자석의 출발점만 복원하고 다시 대야 두 번째 반응이 기록된다 (동작 효과 %s)',motion=>{
    const m=short(5);m.s.settings.motion=motion;m.place('probe',{x:48,y:53});tick(1);
    const first=structuredClone(m.a.trials!.find(t=>t.key==='pole0S')!);
    m.click('flip');tick(1);
    expect(m.a.trials).toEqual([first]);expect(m.a.values.reaction).toBeUndefined();
    expect(m.a.points.probe).toEqual({x:29,y:54});expect(m.a.points['unknown-magnet']).toEqual({x:68,y:53});
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('N극을 오른쪽 점선에');
    m.place('stickerN',{x:73.5,y:53});expect(m.a.values.label0N).toBe(true);
    m.place('probe',{x:48,y:53});tick(1);
    expect(m.a.values.test0N).toBe(true);expect(m.a.values.test0S).toBe(true);
    const trial=m.a.trials?.find(t=>t.key==='pole0N');
    expect(trial?.outcome).toBe('attract');
    expect(trial?.initialObjects.map(({id,x,y})=>({id,x,y}))).toEqual(first.initialObjects.map(({id,x,y})=>({id,x,y})));
    expect(trial?.objects.find(o=>o.id==='unknown-magnet')).toMatchObject({x:48+(192+211-2)/25.6,y:53});
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('스티커');
  });
  it('두 극을 같은 자리에서 댄 결과를 나란히 적어 같은 거리에서 비교하게 한다',()=>{
    let m=short(5);const drawn=()=>m.drawCalls.get('fillText')!.mock.calls.map(call=>String(call[0]));
    expect(drawn()).not.toContain('같은 거리에서 비교');
    m.place('probe',{x:48,y:53});tick(1);
    expect(drawn()).toContain('같은 거리에서 비교');
    expect(drawn()).toContain('S극을 대면 · 밀려났어');expect(drawn()).toContain('N극을 대면 · 아직 안 해 봤어');
    m.click('flip');tick(1);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('같은 거리에서');
    m.place('probe',{x:48,y:53});tick(1);
    expect(drawn()).toContain('N극을 대면 · 당겨졌어');
    const target=m.a.points['unknown-magnet'];
    m.place('stickerS',{x:target.x-5.5,y:target.y});m.place('stickerN',{x:target.x+5.5,y:target.y});
    m=reopen(5,m);
    expect(drawn()).toContain('같은 극(S·S) · 밀려났어');expect(drawn()).toContain('다른 극(N·S) · 당겨졌어');
  });
  it('뒤집기 버튼에 손가락이 연달아 두 번 닿아도 한 번만 뒤집힌다',()=>{
    const poles=short(5);poles.s.settings.motion=false;
    poles.click('flip');poles.click('flip');expect(poles.a.values.probePole).toBe('S');
    tick(.4);poles.click('flip');expect(poles.a.values.probePole).toBe('N');
    const cart=short(8);cart.click('flip');cart.click('flip');expect(cart.a.values.controllerPole).toBe('S');
    tick(.4);cart.click('flip');expect(cart.a.values.controllerPole).toBe('N');
  });
  it('원위치로 돌아오는 중 다시 열거나 예전 뒤집기 상태를 불러와도 첫 관찰을 보존한다',()=>{
    let m=short(5);m.place('probe',{x:48,y:53});tick(1);
    const first=structuredClone(m.a.trials);
    m.click('flip');tick(.12);expect(m.a.values.poleReturning).toBe(true);
    m=reopen(5,m);
    for(let i=0;i<2;i++){
      expect(m.a.points.probe).toEqual({x:29,y:54});expect(m.a.points['unknown-magnet']).toEqual({x:68,y:53});
      expect(m.a.values.reaction).toBeUndefined();expect(m.a.values.poleReturning).toBeUndefined();expect(m.a.trials).toEqual(first);
      if(!i){m.a.values.reaction='밀려났어';m.a.points['unknown-magnet']={x:77,y:53};m=reopen(5,m);}
    }
  });
  it('올라간 발판에서 새로 열면 이미 관찰한 기록은 그대로 두고 한 번에 건넌다',()=>{
    let m=short(6);
    m.a.values.ringPole0='S';
    m=reopen(6,m);m.click('turn-ring');tick(1.5);
    const first=structuredClone(m.a.trials![0]);
    expect(first.objects[1].bottomPole).toBe('S');
    // A pupil who already tried lowering the old platform could have a loose upper ring.
    m.a.values.ringReleased=false;m.a.points.ring1={x:25,y:56};
    m=reopen(6,m);
    expect(m.a.points.ring1.y).toBe(first.objects[1].y);
    m.click('ring-tap');tick(1.5);
    expect(m.a.trials![0]).toEqual(first);
    expect(m.a.trials![1].objects[1].bottomPole).toBe('N');
    expect(missionReady(6,m.a,m.s)).toBe(true);
    m=reopen(6,m);expect(m.a.values.platformCrossed).toBe(true);
  });
  it('청소는 기다리기로 통과하지 않고 짧게 쓸어 닦으면 된다',()=>{
    const m=short(7),center=glassStains[0];m.place('cleaner',center);tick(12);
    expect(m.a.values.clean0).not.toBe(true);
    for(const dx of [6,-6]){m.place('cleaner',{x:center.x+dx,y:center.y});tick(1.5);}
    expect(m.a.values.clean0).toBe(true);
    expect(Number(m.a.values.scrubTurns0)).toBeLessThan(2);
  });
  it('세 얼룩을 이어서 한 번씩 지나가면 되풀이해서 문지르지 않아도 청소된다',()=>{
    const m=short(7);
    for(const [x,y] of [[33.5,50.5],[42.5,50.5],[51.3,55.2],[60.3,55.2],[68.4,47],[77.4,47]]){
      m.place('cleaner',{x,y});tick(.8);
    }
    expect([0,1,2].every(i=>m.a.values[`clean${i}`]===true)).toBe(true);
    expect(missionReady(7,m.a,m.s)).toBe(true);
    expect([0,1,2].every(i=>Number(m.a.values[`scrubTurns${i}`])<2)).toBe(true);
  });
  it('당겨진 카트는 조종 자석을 통과해 방향이 뒤집히지 않는다',()=>{
    const m=short(8);m.place('controller',{x:35,y:59});tick(5);
    expect(Number(m.a.values.car)).toBeCloseTo(29,1);
    tick(5);expect(Number(m.a.values.car)).toBeCloseTo(29,1);
    expect(m.a.values.segment0).not.toBe(true);
  });
  it('조작 화면에서 설정을 여는 동안 카트와 운반 거리는 멈춘다',()=>{
    const m=short(8);m.place('controller',{x:41,y:59});tick(.2);
    const car=m.a.values.car,travel=m.a.values.controlled0;
    m.c.root.inert=true;tick(2);
    expect(m.a.values.car).toBe(car);expect(m.a.values.controlled0).toBe(travel);
    m.c.root.inert=false;tick(.5);expect(Number(m.a.values.car)).toBeGreaterThan(Number(car));
  });
  it('카트를 어느 쪽으로든 자유롭게 움직이고 특정 방법을 강요하지 않는다',()=>{
    const m=short(8);m.place('controller',{x:19,y:59});tick(.1);
    const left=Number(m.a.values.car);expect(left).toBeLessThan(27);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).not.toContain('이번 의뢰는');
    m.place('controller',{x:Number(m.a.values.car)+10,y:59});tick(.1);
    expect(Number(m.a.values.car)).toBeGreaterThan(left);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).not.toContain('이번 의뢰는');
  });
  it('당기기나 밀기 중 한 방법으로 한 번 배달하고 멈추면 완료한다',()=>{
    for(const pushing of [false,true]){
      let m=short(8);if(pushing)m.click('flip');
      expect(m.c.root.querySelector('[data-mission="checkpoint"]')).toBeNull();
      for(let i=0;i<80&&Number(m.a.values.car??27)<71;i++){
        m.place('controller',{x:Number(m.a.values.car??27)+(pushing?-8:8),y:59});tick(.2);
      }
      expect(m.a.values.segment0).not.toBe(true);
      const release=Number(m.a.values.car),speed=Number(m.a.values.cartSpeed);
      expect(speed).toBeGreaterThan(0);
      m.click('detach');
      expect(m.a.values.segment0).not.toBe(true);
      tick(.04);
      expect(Number(m.a.values.car)).toBeGreaterThan(release);
      expect(Number(m.a.values.cartSpeed)).toBeLessThan(speed);
      expect(m.a.trials?.some(t=>t.key==='stop0')).not.toBe(true);
      if(!pushing){
        const coastPosition=m.a.values.car;
        m.c.root.dataset.demoPaused='';tick(1);expect(m.a.values.car).toBe(coastPosition);
        delete m.c.root.dataset.demoPaused;
        m=reopen(8,m);
      }
      tick(1);
      expect(m.a.values.cartSpeed).toBe(0);
      expect(m.a.values.segment0).toBe(true);
      const stop=m.a.trials!.find(t=>t.key==='stop0')!;
      expect(stop.initialObjects.find(o=>o.id==='cart-magnet')).toMatchObject({x:release,pole:'N'});
      expect(stop.conditions.rollingDistance).toBeGreaterThan(0);
      const delivered=m.a.trials!.find(t=>t.key==='delivery0')!;
      expect(delivered.conditions).toMatchObject({method:pushing?'push':'pull',facing:'N',cartFacing:pushing?'N':'S'});
      expect(delivered.objects.find(o=>o.id==='controller')?.pole).toBe(pushing?'S':'N');
      expect(missionReady(8,m.a,m.s)).toBe(true);
      expect(m.a.values.segment1).toBeUndefined();
      const html=missionView(8,m.a,m.s).html;expect(html).not.toContain('data-mission="next"');expect(html).not.toContain('data-mission="tool"');
      delete m.a.values.paceVersion;m.a.values.round=1;
      expect(missionReady(8,m.a,m.s)).toBe(true);
    }
  });
  it('배달 도중 당기기에서 밀기로 바꿔도 도착한 실제 기록으로 완료한다',()=>{
    const m=short(8);
    for(let i=0;i<80&&Number(m.a.values.car??27)<50;i++){
      m.place('controller',{x:Number(m.a.values.car??27)+8,y:59});tick(.2);
    }
    m.click('flip');
    for(let i=0;i<80&&Number(m.a.values.car??27)<71;i++){
      m.place('controller',{x:Number(m.a.values.car??27)-8,y:59});tick(.2);
    }
    m.click('detach');tick(1);
    expect(missionReady(8,m.a,m.s)).toBe(true);
    expect(m.a.trials!.find(t=>t.key==='delivery0')!.conditions.method).toBe('mixed');
  });
  it('발명품은 현재 설계의 실제 사용 성공 한 번으로 끝나며 설계 변경은 무효화한다',()=>{
    let m=short(10);m.place('use-handle',{x:50,y:65});m.click('test');
    expect(missionReady(10,m.a,m.s)).toBe(true);
    const html=missionView(10,m.a,m.s).html;expect(html).not.toContain('다른 사용 상황');expect(html).not.toContain('data-drag="force-arrow"');
    m.click('adjust');m=reopen(10,m);m.place('design-magnet',{x:44,y:55});
    expect(missionReady(10,m.a,m.s)).toBe(false);
  });
});

describe('먼 거리 관찰 뒤 직접 고르는 거리',()=>{
  it('5칸을 본 다음 1칸을 바로 선택해도 종이 비교로 이어진다',()=>{
    let m=mount(4,{paceVersion:1,mechanicsVersion:1});
    expect(m.c.root.dataset.handState).toBe('held');
    m.click('release');tick(1);
    m=mount(4,{},m);m.click('next');m=mount(4,{},m);
    expect(missionView(4,m.a,m.s).html).toContain('붙을 것 같은 곳은?');
    m.click('gap-1');m.click('release');
    tick(.16);
    expect(m.c.root.dataset.handState).toBe('released');
    tick(1);
    expect(m.a.values.done1).toBe(true);
    expect(m.a.trials?.find(t=>t.key==='near')?.conditions.clearanceCells).toBe(1);
    expect(m.a.trials?.filter(t=>t.key.startsWith('distance-choice')).length||0).toBe(0);
    m=mount(4,{},m);m.click('next');
    expect(m.a.values.round).toBe(2);
    expect(m.a.points['distance-magnet']).toEqual({x:49,y:55});
  });
  it('2~4칸에서는 손을 놓아도 클립은 그대로이고 다른 자리를 고를 수 있다',()=>{
    const m=mount(4,{paceVersion:1,mechanicsVersion:1,round:1,done0:true});
    for(const gap of [2,4,3]){
      m.click(`gap-${gap}`);expect(m.c.root.dataset.handState).toBe('held');
      m.click('release');tick(1);
      const t=m.a.trials!.find(t=>t.key===`distance-choice-${gap}`)!;
      expect(t.objects).toEqual(t.initialObjects);
      expect(m.a.values.done1).not.toBe(true);
      expect(m.c.root.dataset.handState).toBe('released');
    }
    m.click('gap-1');m.click('release');tick(1.2);
    expect(m.a.values.done1).toBe(true);
    const t=m.a.trials!.find(t=>t.key==='near')!;
    expect(t.objects.find(o=>o.id==='clip')!.x).toBeLessThan(t.initialObjects.find(o=>o.id==='clip')!.x);
  });
  it('진행 중이던 열쇠 실험을 이어도 가까이 끄는 조작으로 시작하고 별을 깎지 않는다',()=>{
    const m=mount(4,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1,puzzleRevision:2,round:1,done0:true});
    expect(m.a.values.liveKeyRescue).toBe(true);
    m.place('distance-magnet',{x:35,y:55});
    expect(m.a.values.puzzleMisses||0).toBe(0);
    expect(m.a.values.keyAttached).toBeUndefined();
    expect(missionReady(4,m.a,m.s)).toBe(false);
  });
  it('움직임 줄이기에서도 놓은 손과 관찰 결과가 남는다',()=>{
    const m=mount(4,{paceVersion:1,round:1});m.s.settings.motion=false;
    m.click('gap-3');m.click('release');expect(m.c.root.dataset.handState).toBe('released');
    m.click('gap-1');m.click('release');expect(m.a.values.done1).toBe(true);
  });
});

// Every activity, many seeds: arbitrary touches in any order may never break the state a save depends on.
describe('아무렇게나 조작해도 깨지지 않는 실험대',()=>{
  const rng=(seed:number)=>()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296;};
  const controls=(m:ReturnType<typeof mount>)=>[...(m.c.root as unknown as ElementStub).elements.keys()].filter(k=>/^\[data-(drag|mission)=/.test(k)&&!/bench-view|view3d/.test(k));
  const sound=(m:ReturnType<typeof mount>)=>{
    for(const [id,p] of Object.entries(m.a.points)){expect(Number.isFinite(p.x)&&Number.isFinite(p.y),id).toBe(true);expect(p.x,id).toBeGreaterThanOrEqual(-5);expect(p.x,id).toBeLessThanOrEqual(105);expect(p.y,id).toBeGreaterThanOrEqual(-5);expect(p.y,id).toBeLessThanOrEqual(105);}
    expect(validSave(m.s)).toBe(true);
    missionReady(m.c.screen,m.a,m.s);
  };
  for(let n=1;n<=8;n++)it(`활동 ${n}: 시드 12개 × 조작 120번`,()=>{
    for(let seed=1;seed<=12;seed++){
      const random=rng(seed*97+n);
      let m=mount(n,{paceVersion:1,mechanicsVersion:1,inquiryVersion:2,inquiryActivity:n,inquiryPhase:'experiment'});
      for(let step=0;step<120;step++){
        const list=controls(m),target=list[Math.floor(random()*list.length)];
        const id=/="([^"]+)"/.exec(target||'')?.[1];
        const point={x:random()*100,y:random()*100};
        if(id&&target.startsWith('[data-drag'))random()<.5?m.place(id,point):m.drag(id,m.a.points[id]||point,point);
        else if(id)m.click(id);
        tick(.28);
        // The real page redraws after refresh(); a reopen is that redraw, with the same saved state.
        if(step%15===14){sound(m);m=mount(n,{},m);}
      }
      sound(m);tick(2);sound(m);
      cleanups.forEach(fn=>fn());cleanups=[];
    }
  });
});

describe('택배 퍼즐 코스 · 유리벽 보관실',()=>{
  const puzzle = () => mount(8,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1});
  const car = (m:ReturnType<typeof mount>) => Number(m.a.values.car??deliveryCourse.start);
  it('새로 시작한 활동 2~8만 퍼즐 코스가 되고, 진행 중이던 활동은 그대로다',()=>{
    const fresh=emptyActivity(), s=freshSave();
    missionView(8,fresh,s);expect(fresh.values.puzzleVersion).toBe(1);
    const rings=missionView(6,emptyActivity(),s).html;
    expect(rings).not.toContain('puzzle-crisis');
    expect(rings).toContain('turn-ring');
    for(const n of [2,3,4,5,7]){const a=emptyActivity();expect(missionView(n,a,s).html).toContain('puzzle-crisis');expect(a.values.puzzleVersion).toBe(1);}
    const other=emptyActivity();expect(missionView(1,other,s).html).not.toContain('puzzle-');expect(other.values.puzzleVersion).toBeUndefined();
    const saved=emptyActivity();saved.values={playVersion:4,mechanicsVersion:1,paceVersion:1};
    missionView(8,saved,s);expect(saved.values.puzzleVersion).toBeUndefined();
  });
  it('조종 자석은 유리벽을 넘지 못하고, 당기기만으로는 카트가 벽 앞에서 멈춘다',()=>{
    const m=puzzle();m.place('controller',{x:70,y:59});
    expect(m.a.points.controller.x).toBeLessThanOrEqual(deliveryCourse.reach);
    for(let i=0;i<60;i++){m.place('controller',{x:car(m)+8,y:59});tick(.1);}
    expect(m.a.points.controller.x).toBeLessThanOrEqual(deliveryCourse.reach);
    tick(3);
    expect(car(m)).toBeCloseTo(deliveryCourse.reach-6,1);
    expect(car(m)).toBeLessThan(deliveryCourse.goal-deliveryCourse.tolerance);
    expect(m.a.values.puzzleMisses).toBe(1);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('유리벽');
    tick(4);expect(m.a.values.puzzleMisses).toBe(1);
    m.click('detach');tick(1);
    expect(m.a.points.controller.x).toBe(20);
    expect(m.a.values.segment0).not.toBe(true);expect(missionReady(8,m.a,m.s)).toBe(false);
  });
  it('뒤집어 뒤에서 밀면 보관실 안으로 들어가고, 깃발에서 떼면 배달이 끝난다',()=>{
    const m=puzzle();m.click('flip');
    for(let i=0;i<200&&car(m)<deliveryCourse.goal-1;i++){m.place('controller',{x:car(m)-8,y:59});tick(.1);}
    expect(car(m)).toBeGreaterThan(deliveryCourse.wall);
    expect(m.a.points.controller.x).toBeLessThanOrEqual(deliveryCourse.reach);
    expect(m.a.values.segment0).not.toBe(true);
    m.click('detach');tick(1.5);
    expect(m.a.values.segment0).toBe(true);expect(missionReady(8,m.a,m.s)).toBe(true);
    const delivered=m.a.trials!.find(t=>t.key==='delivery0')!;
    expect(delivered.conditions).toMatchObject({method:'push',course:'glass-room',manual:true});
    expect(Math.abs(Number(delivered.conditions.car)-deliveryCourse.goal)).toBeLessThan(deliveryCourse.tolerance);
  });
  it('깃발을 지나치면 한 번 빗나간 것으로 세고, 다른 극으로 당겨 되돌릴 수 있다',()=>{
    const m=puzzle();m.click('flip');
    for(let i=0;i<400&&car(m)<deliveryCourse.goal+deliveryCourse.tolerance+.5;i++){m.place('controller',{x:Math.min(car(m)-8,deliveryCourse.reach),y:59});tick(.1);}
    m.click('detach');tick(1.5);
    expect(car(m)).toBeGreaterThan(deliveryCourse.goal+deliveryCourse.tolerance);
    expect(m.a.values.segment0).not.toBe(true);expect(m.a.values.puzzleMisses).toBe(1);
    expect(m.c.root.querySelector('.mission-feedback')!.textContent).toContain('지나쳤어');
    m.click('flip');m.place('controller',{x:deliveryCourse.reach,y:59});
    const before=car(m);tick(1);expect(car(m)).toBeLessThan(before);
    for(let i=0;i<300&&car(m)>deliveryCourse.goal+1;i++)tick(.1);
    m.click('detach');tick(1.5);
    expect(m.a.values.segment0).toBe(true);expect(m.a.values.puzzleMisses).toBe(1);
  });
  it('퍼즐별 성공 기록을 구분하고, 빗나간 횟수에 맞춰 힌트를 준다',()=>{
    // Each course ends on its own stored proof; other trials never count as solving it.
    for(const [activity,key] of [[2,'repair0'],[3,'materials'],[4,'paper'],[5,'door0'],[6,'join2'],[7,'clean'],[8,'delivery0']] as const){
      const b=emptyActivity();b.values={puzzleVersion:1,puzzleMisses:1};
      b.trials=[{id:`${activity}:near`,key:'near',activity,modelVersion:1,conditions:{manual:true},initialObjects:[],objects:[],input:[],outcome:'success',pinned:true}];
      expect(puzzleSolved(b)).toBe(false);
      b.trials.push({...b.trials[0],id:`${activity}:${key}`,key});
      expect(puzzleSolved(b)).toBe(true);
      delete b.values.puzzleVersion;expect(puzzleSolved(b)).toBe(false);
    }
    expect(puzzleHint(0)).toBe(0);expect(puzzleHint(1)).toBe(0);expect(puzzleHint(2)).toBe(1);expect(puzzleHint(3)).toBe(2);expect(puzzleHint(7)).toBe(3);
  });
});

describe('우편함 퍼즐 코스 · 어긋난 철판',()=>{
  const puzzle = () => mount(2,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1});
  const shake = (m:ReturnType<typeof mount>) => {m.place('lid',{x:50,y:65});m.click('shake');tick(1);};
  const feedback = (m:ReturnType<typeof mount>) => m.c.root.querySelector('.mission-feedback')!.textContent;
  it('새로 시작한 덮개 활동은 철판까지 옮길 수 있는 퍼즐이 된다',()=>{
    const fresh=emptyActivity(), s=freshSave(), html=missionView(2,fresh,s).html;
    expect(fresh.values.puzzleVersion).toBe(1);expect(html).toContain('data-drag="repair-plate"');
    expect(html).not.toContain('data-mission="fault-distance"');
    const saved=emptyActivity();saved.values={playVersion:4,mechanicsVersion:1,paceVersion:1};
    expect(missionView(2,saved,s).html).not.toContain('data-drag="repair-plate"');
  });
  it('지금 상태로 먼저 흔들어 보기 전에는 부품을 끼우거나 옮길 수 없다',()=>{
    const m=puzzle();
    m.place('repair-magnet',mailbox.socket);expect(m.a.points['repair-magnet']).toEqual(mailbox.looseMagnet);
    expect(feedback(m)).toContain('먼저');
    m.place('repair-plate',mailbox.plate);expect(m.a.points['repair-plate']).toEqual({x:75,y:47});
    shake(m);expect(m.a.values.without0).toBe(true);expect(m.a.values.puzzleMisses).toBeUndefined();
  });
  it('자석을 끼워도 철판이 어긋나 있으면 덮개가 열리고, 철판을 맞추면 닫혀 있다',()=>{
    const m=puzzle();shake(m);
    m.place('repair-magnet',mailbox.socket);shake(m);
    expect(m.a.values.with0).not.toBe(true);expect(missionReady(2,m.a,m.s)).toBe(false);
    expect(m.a.values.faultObserved0).toBe(true);expect(m.a.values.puzzleMisses).toBe(1);
    expect(feedback(m)).toContain('철판');
    expect(m.a.records.find(r=>r.key==='without0')!.label).toContain('자석 없이');
    m.place('repair-plate',{x:mailbox.plate.x+3,y:mailbox.plate.y-2});
    expect(m.a.points['repair-plate']).toEqual(mailbox.plate);
    shake(m);
    expect(m.a.values.with0).toBe(true);expect(missionReady(2,m.a,m.s)).toBe(true);
    expect(m.a.trials!.find(t=>t.key==='repair0')!.conditions).toMatchObject({manual:true,course:'loose-plate'});
    expect(puzzleSolved(m.a)).toBe(true);
  });
  it('철판이 어긋난 것을 먼저 알아채고 고치면 한 번에 풀린다',()=>{
    const m=puzzle();shake(m);
    m.place('repair-plate',mailbox.plate);m.place('repair-magnet',mailbox.socket);shake(m);
    expect(missionReady(2,m.a,m.s)).toBe(true);expect(m.a.values.puzzleMisses).toBeUndefined();
  });
});

describe('퍼즐 빗나감과 단계별 단서',()=>{
  const puzzle = (n:number,values:Record<string,string|number|boolean>={}) => mount(n,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1,...values});
  const feedback = (m:ReturnType<typeof mount>) => m.c.root.querySelector('.mission-feedback')!.textContent;

  it('활동 3은 잘못된 분류를 세고 단서를 늘리며 올바른 재시도를 받는다',()=>{
    const m=puzzle(3);
    m.place('sweep-magnet',{x:66,y:43});
    for(let miss=1;miss<=4;miss++){
      if(miss>1)m.place('sweep-magnet',{x:66,y:43});
      m.place('material-2',{x:86,y:44});
      expect(m.a.values.puzzleMisses).toBe(miss);
      expect(m.a.values['sorted-aluminum']).not.toBe(true);
      if(miss===1)expect(feedback(m)).not.toContain(sortHints[0]);
      if(miss===2)expect(feedback(m)).toContain(sortHints[0]);
      if(miss>=3)expect(feedback(m)).toContain(sortHints[1]);
    }
    m.place('sweep-magnet',{x:66,y:43});m.place('material-2',{x:86,y:70});
    expect(m.a.values['sorted-aluminum']).toBe(true);
    expect(m.a.values.puzzleMisses).toBe(4);
    expect(missionReady(3,m.a,m.s)).toBe(false);
  });

  it('활동 4는 필수 먼 거리 관찰을 빗나감으로 세지 않고 선택한 거리의 재시도만 센다',()=>{
    let m=puzzle(4);m.click('release');tick(1);
    expect(m.a.values.done0).toBe(true);
    expect(m.a.values.puzzleMisses).toBeUndefined();
    m=mount(4,{},m);m.click('next');m=mount(4,{},m);
    for(const gap of [3,2]){m.click(`gap-${gap}`);m.click('release');tick(1);}
    expect(m.a.values.puzzleMisses).toBe(2);
    expect(feedback(m)).toContain(reachHints[0]);
    expect(m.a.values.done1).not.toBe(true);
    m.click('gap-1');m.click('release');tick(1.2);
    expect(m.a.values.done1).toBe(true);
    m=mount(4,{},m);
    expect(m.a.values.puzzleMisses).toBe(2);
  });

  it('윗고리와 버튼을 연달아 눌러도 한 번만 뒤집고 도중에 나가면 관찰을 만들지 않는다',()=>{
    let m=puzzle(6);
    m.click('turn-ring');m.click('ring-tap');tick(.3);
    expect(m.a.trials?.length||0).toBe(0);
    m=mount(6,{},m);tick(1.5);
    expect(m.a.values.platformRaised).toBe(false);
    m.click('ring-tap');m.click('turn-ring');tick(1.5);
    expect(m.a.trials!.map(t=>t.key)).toEqual(['float2']);
    expect(coaching(6,m.a,m.s).focus).toBe('turn-ring');
    expect(m.a.values.puzzleMisses).toBeUndefined();
  });

  it('활동 7은 패드가 떨어진 순간만 세고 다시 붙인 뒤의 이탈에도 단서를 준다',()=>{
    let m=puzzle(7);
    const detach=()=>{m.place('cleaner',{x:77,y:74});tick(.2);};
    detach();expect(m.a.values.puzzleMisses).toBe(1);
    tick(3);expect(m.a.values.puzzleMisses).toBe(1);
    m=mount(7,{},m);tick(.2);expect(m.a.values.puzzleMisses).toBe(1);
    m.place('cleaner',m.a.points['inner-pad']);tick(.2);
    expect(m.a.values.padDetached).toBe(false);
    detach();expect(m.a.values.puzzleMisses).toBe(2);
    expect(feedback(m)).toContain(padHints[0]);
    expect(missionReady(7,m.a,m.s)).toBe(false);
  });
});

describe('극 퍼즐 코스 · 같은 극으로 여는 문',()=>{
  const puzzle = () => mount(5,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1});
  const dock = {x:48,y:53};
  // Test S (repelled), flip, test N (attracted), then restore both pole stickers and reopen as the app re-renders.
  const restoreLabels = (m:ReturnType<typeof mount>) => {
    m.place('probe',dock);tick(1);m.click('flip');tick(1);m.place('probe',dock);tick(1);
    const t=m.a.points['unknown-magnet'];m.place('stickerS',{x:t.x-5.5,y:t.y});m.place('stickerN',{x:t.x+5.5,y:t.y});
    expect(m.a.values.solved0).toBe(true);
    return mount(5,{},m);
  };
  const feedback = (m:ReturnType<typeof mount>) => m.c.root.querySelector('.mission-feedback')!.textContent;
  it('극 표시를 되찾아도 문을 열기 전에는 끝나지 않고, 두 자석은 처음 자리로 돌아온다',()=>{
    const m=restoreLabels(puzzle());
    expect(missionReady(5,m.a,m.s)).toBe(false);expect(puzzleSolved(m.a)).toBe(false);
    expect(m.a.points.probe).toEqual({x:29,y:54});expect(m.a.points['unknown-magnet']).toEqual({x:68,y:53});
    expect(m.a.values.doorReady).toBe(true);expect(feedback(m)).toContain('문');
  });
  it('다른 극을 대면 빗장이 당겨져 문이 그대로이고, 뒤집어 같은 극을 대면 열린다',()=>{
    const m=restoreLabels(puzzle());
    expect(coaching(5,m.a,m.s)).toMatchObject({action:'이번 문은 빗장이 밀려나야 열려',focus:'probe'});
    m.place('probe',dock);tick(1);
    expect(coaching(5,m.a,m.s).action).toBe('빗장이 당겨졌어. 이번 문은 빗장이 밀려나야 열려');
    expect(m.a.values.doorOpen).not.toBe(true);expect(m.a.values.puzzleMisses).toBe(1);expect(feedback(m)).toContain('당겨져');
    m.place('probe',{x:30,y:54});m.place('probe',dock);tick(1);expect(m.a.values.puzzleMisses).toBe(1);
    m.click('flip');tick(1);m.place('probe',dock);tick(1);
    expect(m.a.values.doorOpen).toBe(true);expect(m.a.points['unknown-magnet'].x).toBe(77);
    expect(missionReady(5,m.a,m.s)).toBe(true);
    expect(m.a.trials!.find(t=>t.key==='door0')!.conditions).toMatchObject({facing:'S',hidden:'S',course:'pole-door',manual:true});
  });
  it('스티커를 보고 먼저 뒤집어 같은 극을 대면 한 번에 열린다',()=>{
    const m=restoreLabels(puzzle());
    m.click('flip');tick(1);m.place('probe',dock);tick(1);
    expect(m.a.values.doorOpen).toBe(true);expect(m.a.values.puzzleMisses).toBeUndefined();
  });
  it('스티커를 먼저 붙이고 반대 극을 확인한 경우에도 반응을 본 뒤 문 단계가 시작된다',()=>{
    const m=puzzle();m.place('probe',dock);tick(1);
    const t=m.a.points['unknown-magnet'];m.place('stickerS',{x:t.x-5.5,y:t.y});m.place('stickerN',{x:t.x+5.5,y:t.y});
    m.click('flip');tick(1);m.place('probe',dock);tick(1);
    expect(m.a.values.test0N).toBe(true);expect(m.a.values.doorReady).not.toBe(true);
    tick(3);
    expect(m.a.values.doorReady).toBe(true);expect(m.a.points.probe).toEqual({x:29,y:54});
    expect(missionReady(5,m.a,m.s)).toBe(false);
  });
});

describe('승인된 확장 퍼즐 경로',()=>{
  const expanded=(n:number)=>mount(n,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1,puzzleRevision:2});
  it('새 시도에만 확장 규칙을 붙이고 진행 중이던 퍼즐은 유지한다',()=>{
    const fresh=emptyActivity(),s=freshSave();
    missionView(4,fresh,s);expect(fresh.values.puzzleRevision).toBe(2);
    const old=emptyActivity();old.values={playVersion:4,puzzleVersion:1};
    missionView(4,old,s);expect(old.values.puzzleRevision).toBeUndefined();
  });
  it('열쇠를 가까이 끌어당겨 붙인 뒤 틈 밖으로 꺼내야 완료한다',()=>{
    let m=expanded(4);
    expect(m.c.root.querySelector('[data-mission=release]')).toBeNull();
    m.place('distance-magnet',{x:35,y:55});
    expect(m.a.values.keyAttached).toBeUndefined();
    m.place('distance-magnet',{x:48,y:55});
    expect(m.a.values.keyAttached).toBe(true);
    expect(missionReady(4,m.a,m.s)).toBe(false);
    m=mount(4,{},m);m.place('distance-magnet',{x:40,y:55});
    expect(m.a.trials!.find(t=>t.key==='key-pull')?.objects).toContainEqual({id:'key',x:46,y:55});
    expect(missionReady(4,m.a,m.s)).toBe(true);
    expect(puzzleSolved(m.a)).toBe(true);
  });
  it('밀어 여는 문 뒤에 당겨 여는 문도 통과해야 완료한다',()=>{
    let m=expanded(5);m.place('probe',{x:48,y:53});tick(1);m.click('flip');tick(1);m.place('probe',{x:48,y:53});tick(1);
    const q=m.a.points['unknown-magnet'];m.place('stickerS',{x:q.x-5.5,y:q.y});m.place('stickerN',{x:q.x+5.5,y:q.y});m=mount(5,{},m);
    m.click('flip');tick(1);m.place('probe',{x:48,y:53});tick(1);
    expect(m.a.values.doorOpen).toBe(true);expect(missionReady(5,m.a,m.s)).toBe(false);expect(puzzleSolved(m.a)).toBe(false);
    m=mount(5,{},m);m.click('door-next');m=mount(5,{},m);
    m.place('probe',{x:48,y:53});tick(1);expect(m.a.values.doorPullOpen).not.toBe(true);
    m.click('flip');tick(1);m.place('probe',{x:48,y:53});tick(1);
    expect(m.a.values.doorPullOpen).toBe(true);expect(missionReady(5,m.a,m.s)).toBe(true);
    expect(m.a.trials!.find(t=>t.key==='door1')!.conditions.facing).not.toBe('S');
  });
  it('활동 6은 동작 줄이기에서도 별도 관찰이나 3D 없이 두 번 만에 완료한다',()=>{
    const m=expanded(6);
    m.s.settings.motion=false;
    m.click('turn-ring');
    expect(m.a.values.platformRaised).toBe(true);expect(missionReady(6,m.a,m.s)).toBe(false);
    tick(.4);m.click('turn-ring');
    expect(m.a.values.platformCrossed).toBe(true);expect(missionReady(6,m.a,m.s)).toBe(true);
    expect(puzzleSolved(m.a)).toBe(true);
    expect(coaching(6,m.a,m.s).focus).toBe('complete');
    const records=structuredClone(m.a.trials);
    tick(.5);m.click('turn-ring');tick(.5);m.click('turn-ring');
    expect(m.a.trials).toEqual(records);
  });
  it('확장 택배는 첫 정차만으로 완료되지 않는다',()=>{
    const m=expanded(8);m.a.values.segment0=true;
    const old=mount(8,{paceVersion:1,mechanicsVersion:1,puzzleVersion:1});
    expect(missionReady(8,m.a,m.s)).toBe(false);
    expect(old.a.values.puzzleRevision).toBeUndefined();
  });
});


describe('광장 연결 퍼즐 실제 조작',()=>{
  it('네 성질을 직접 연결하고 중간에 다시 열어도 증거를 보존한다',()=>{
    let m=mount(8,{},undefined,true);
    m.place('plaza-magnet',{x:54,y:55});m.place('plaza-magnet',{x:29,y:55});
    expect(m.a.trials!.map(t=>t.key)).toEqual(['plaza-iron']);
    m=mount(8,{},m,true);m.click('plaza-next');m=mount(8,{},m,true);
    m.place('plaza-magnet',{x:30,y:55});expect(m.a.trials).toHaveLength(1);
    m.place('plaza-magnet',{x:54,y:55});tick(1);expect(m.a.trials).toHaveLength(1);
    m=mount(8,{},m,true);m.place('plaza-magnet',{x:32,y:55});
    expect(m.a.trials!.map(t=>t.key)).toEqual(['plaza-iron','plaza-distance']);
    m=mount(8,{},m,true);m.click('plaza-next');m=mount(8,{},m,true);
    m.place('plaza-magnet',{x:54,y:55});tick(1);expect(m.a.trials).toHaveLength(2);
    m.click('plaza-flip');tick(1);
    m=mount(8,{},m,true);m.click('plaza-next');m=mount(8,{},m,true);
    m.place('plaza-magnet',{x:80,y:55});expect(m.a.points['plaza-magnet'].x).toBe(47);
    m.place('plaza-magnet',{x:46,y:40});expect(m.a.trials).toHaveLength(4);
    m=mount(8,{},m,true);m.click('plaza-next');
    expect(m.a.values.notebook).toBe(true);expect(plazaPuzzleView(m.s)).toBeUndefined();
    expect(m.a.trials!.every(t=>t.conditions.manual===true)).toBe(true);
  });
  it('광장은 직접 조작하기 전에는 연결 기록을 만들지 않는다',()=>{
    const m=mount(8,{},undefined,true);tick(2);
    expect(m.c.root.querySelector('[data-mission="plaza-demo"]')).toBeNull();
    expect(m.a.trials ?? []).toHaveLength(0);
  });
});
