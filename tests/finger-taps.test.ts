// @ts-nocheck: the page is a plain stand-in object.
import { expect, it } from 'vitest';
import {bindFingerTaps} from '../src/finger-taps.js';

it('손바닥을 댄 채 둘째 손가락으로 톡 누르면 한 번만 세고, 긴 누름·끌기·첫 손가락·스스로 받는 단추는 넘기지 않는다',()=>{
 const on={},win={MouseEvent:class{constructor(type,init){Object.assign(this,{type},init);}},addEventListener:(type,fn)=>(on[type]??=[]).push(fn)};
 const fire=(type,event)=>{const e={detail:1,stopped:false,preventDefault(){},stopImmediatePropagation(){this.stopped=true;},...event};for(const fn of on[type]??[])if(!e.stopped)fn(e);return e;};
 let clicks=0;
 const button=(own=false,off=false)=>({isConnected:true,closest(css){return css===':disabled'?off:css.includes('data-map-pad')?own:css.includes('canvas')?null:this;},dispatchEvent(e){expect(e.detail).toEqual(1);clicks++;}});
 bindFingerTaps(win);
 const press=({target=button(),first=false,mouse=false,slip=0,ms=80,cancel=false}={})=>{
  clicks=0;const finger={pointerId:2,pointerType:mouse?'mouse':'touch',isPrimary:first,target,clientY:10};
  fire('pointerdown',{...finger,clientX:10,timeStamp:1000});if(cancel)fire('pointercancel',finger);fire('pointerup',{...finger,clientX:10+slip,timeStamp:1000+ms});return clicks;
 };
 expect(press()).toEqual(1);
 expect(fire('click',{isTrusted:true,timeStamp:1090}).stopped, '같은 뗌에 뒤따르는 브라우저 click은 버린다').toEqual(true);
 expect(fire('click',{isTrusted:true,timeStamp:1100}).stopped).toEqual(false);
 press();expect(fire('click',{isTrusted:true,detail:0,timeStamp:1090}).stopped, '키보드는 그대로').toEqual(false);
 expect([press({slip:14}),press({slip:40}),press({ms:1300}),press({cancel:true})]).toEqual([1,0,0,0]);
 expect([press({first:true}),press({first:true,slip:14}),press({first:true,mouse:true})]).toEqual([0,0,0]);
 expect([press({target:button(true)}),press({target:button(false,true)})], '지도 공격·방향 단추·끄는 물건과 꺼진 단추').toEqual([0,0]);
});
