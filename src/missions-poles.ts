import { mascot } from './art';
import { opposite, type Point, type Pole } from './domain';
import { type TrialObject } from './trial-records';
import { distance, ringCount, ringFloating, ringPlaced, ringSlot, ringTray } from './mission-model';
import { playEffect } from './game-audio';
import { handRelease, afterHandRelease } from './experiment-hand';

import { doorHints, poleHints, ringHints } from './mission-content';
import { Surface, W, H, pt } from './mission-surface';
import { currentPrompt } from './inquiry-prompts';
import { createChoiceLock, type ChoiceLock } from './choice-lock';
import type { Activity } from './domain';

// After a ring test goes wrong, flipping waits until the rings were turned once in 3D. Kept for this visit only, never saved.
const ringLocks=new WeakMap<Activity,ChoiceLock>();
export const ringLook=(a:Activity)=>{let lock=ringLocks.get(a);if(!lock)ringLocks.set(a,lock=createChoiceLock({pick:['flip'],look:['view3d']}));return lock;};

const polarityParts = {
  covered:[2,2,316,108],
  north:[2,114,316,108],
  south:[2,226,316,108],
  stand:[2,338,316,108],
} as const;
function polarityPart(v:Surface,part:keyof typeof polarityParts,center:Point,width:number,height:number){
  const img=v.asset('polarity-parts','/assets/quest/polarity-parts.webp');
  if(!img.complete||!img.naturalWidth)return false;
  const [sx,sy,sw,sh]=polarityParts[part];
  v.ctx.drawImage(img,sx,sy,sw,sh,center.x*W/100-width/2,center.y*H/100-height/2,width,height);
  return true;
}

export function poles(v: Surface){
  const r=Number(v.a.values.round||0),hidden:Pole=r===0?'S':'N';
  const dock=pt(48,53),rest=pt(68,53),probeHome=pt(29,54);
  const probeWidth=192,coveredWidth=211;
  // On attraction the right pole of the reference touches the left end of the covered bar.
  const contact=pt(dock.x+100*(probeWidth+coveredWidth-2)/(2*W),dock.y);
  const repelled=pt(77,dock.y);
  if(v.a.values.poleLayout!==1){
    const saved=v.a.points['unknown-magnet'];
    if(saved?.y===53){
      if(saved.x===59)v.set('unknown-magnet',contact);
      else if(saved.x===72)v.set('unknown-magnet',repelled);
      else if(saved.x===64)v.set('unknown-magnet',rest);
    }
    v.a.values.poleLayout=1;
  }
  const stickerHome=(side:Pole)=>pt(side==='N'?33:47,78);
  let probe=(v.a.values.probePole||'N') as Pole,probeStart={...v.p('probe',probeHome)};
  let reaction=String(v.a.values.reaction||'');
  const covered=()=>v.p('unknown-magnet',rest);
  const tested=(face:Pole)=>v.has(`test${r}${face}`);
  const resetTrial=()=>{
    reaction='';delete v.a.values.reaction;delete v.a.points['initial:unknown-magnet'];
    probeStart={...probeHome};v.path=[];
  };
  // Finish an interrupted return, including old saves made after flipping only the reference bar.
  if(v.has('poleReturning')||(reaction&&!tested(opposite(probe))&&tested(probe))){
    resetTrial();v.set('probe',probeHome);v.set('unknown-magnet',rest);delete v.a.values.poleReturning;v.c.touch();
  }
  const end=(left:boolean)=>pt(covered().x+(left?-1:1)*5.5,covered().y);
  const atDock=(p:Point)=>Math.abs(p.x-dock.x)<=5&&Math.abs(p.y-dock.y)<=6;
  // Puzzle course: once the pole labels are restored, the same magnet is the bolt of a door
  // that only opens when a like pole pushes it away.
  const puzzle=v.a.values.puzzleVersion===1&&r===0;
  const doorPhase=()=>puzzle&&v.has('solved0')&&tested('N')&&tested('S');
  const pulling=v.a.values.puzzleRevision===2&&v.a.values.doorIndex===1;
  const doorOpen=()=>v.has(pulling?'doorPullOpen':'doorOpen');
  const startDoor=(afterReaction:boolean)=>{
    const ready=()=>{
      resetTrial();v.a.values.doorReady=true;
      v.tell(pulling?'이번 문은 빗장을 왼쪽으로 당겨야 열려. 마주 보는 극을 살펴봐.':'극 표시를 되찾았어! 이제 빗장 자석을 오른쪽으로 밀어내 문을 열어 줘.');v.draw();v.c.touch();v.c.meta();
    };
    if(!afterReaction){v.set('probe',probeHome);v.set('unknown-magnet',rest);ready();return;}
    // Leave the last reaction on the bench for a moment before the mechanism resets.
    v.settle({probe:probeHome,'unknown-magnet':rest},ready,t=>{const k=Math.max(0,(t-.55)/.45);return k*k*(3-2*k);},2200);
  };
  const tryDoor=(p:Point)=>{
    if(v.animating||!atDock(p))return;
    if(reaction||doorOpen()){v.set('probe',dock);v.draw();return;}
    const facing=opposite(probe),repel=facing===hidden,initial={...covered()},from={...probeStart};
    v.a.points['initial:unknown-magnet']={...initial};v.set('probe',dock);
    v.settle({'unknown-magnet':repel?repelled:contact},()=>{
      reaction=repel?'밀려났어':'당겨졌어';v.a.values.reaction=reaction;probeStart={...dock};
      if(repel===pulling){playEffect('snap',v.s.settings);v.a.values.doorMisses=Number(v.a.values.doorMisses||0)+1;v.miss(pulling?`${facing}극을 대니 빗장이 밀려나서 문은 그대로야.`:`${facing}극을 대니 빗장이 당겨져서 문은 그대로야.`,pulling?['빗장이 어느 쪽으로 움직여야 문이 열리는지 살펴봐.','다른 극끼리 마주 보면 끌어당겨. 기준 자석을 뒤집어 봐.']:doorHints);v.draw();return;}
      v.mark(pulling?'doorPullOpen':'doorOpen',pulling?'다른 극으로 문 열기':'같은 극으로 문 열기',pulling?'다른 극끼리 당기는 힘으로 빗장을 당겨 문을 열었어.':`빗장의 ${hidden}극에 같은 ${facing}극을 대서 밀어내 문을 열었어.`);
      const trial=v.proof(pulling?'door1':'door0',pulling?'다른 극끼리 당기는 힘으로 문 열기':'같은 극끼리 밀어내는 힘으로 빗장을 밀어 문 열기','success',{facing,hidden,course:'pole-door',method:pulling?'pull':'push'});
      trial.initialObjects=[{id:'probe',...from,pole:probe},{id:'unknown-magnet',...initial,pole:hidden}];
      trial.objects=[{id:'probe',...dock,pole:probe},{id:'unknown-magnet',...(pulling?contact:repelled),pole:hidden}];
      playEffect('reward',v.s.settings);v.tell(pulling?'다른 극끼리 당겨서 두 번째 문도 열렸어!':'같은 극끼리 밀어내서 빗장이 밀려났어. 문이 열렸다!',true);v.refresh();
    });
  };
  if(doorPhase()&&!doorOpen()&&!v.has('doorReady'))startDoor(false);
  const stickerButtons=(['N','S'] as Pole[]).map(pole=>({pole,button:v.c.root.querySelector<HTMLButtonElement>(`[data-drag="sticker${pole}"]`)!}));
  const test=(p:Point)=>{
    if(v.animating||!atDock(p))return;
    const facing=opposite(probe),repel=facing===hidden;
    if(reaction&&tested(facing)){v.set('probe',dock);v.draw();return;}
    const initial={...covered()},result=repel?repelled:contact;
    v.a.points['initial:unknown-magnet']={...initial};
    v.set('probe',dock);
    reaction='';v.tell(`기준 자석의 ${facing}극을 가까이 댔어. 가려진 자석을 봐.`);
    v.settle({'unknown-magnet':result},()=>{
      reaction=repel?'밀려났어':'당겨졌어';v.a.values.reaction=reaction;
      v.mark(`test${r}${facing}`,`기준 ${facing}극 접근`,`표시 없는 자석이 ${reaction}.`);
      const trial=v.proof(`pole${r}${facing}`,`${facing}극을 가까이 댄 반응`,repel?'repel':'attract',{facing,hidden});
      trial.initialObjects=[{id:'probe',...probeStart,pole:probe},{id:'unknown-magnet',...initial,pole:hidden}];
      trial.objects=[{id:'probe',...dock,pole:probe},{id:'unknown-magnet',...result,pole:hidden}];
      probeStart={...dock};
      playEffect(repel?'compare':'snap',v.s.settings);
      const labelled=v.has(`label${r}N`)&&v.has(`label${r}S`);
      v.tell(`${facing}극을 가까이 대니 ${reaction}. ${labelled?'붙인 스티커와 움직임이 맞는지 확인해 봐.':v.has(`test${r}N`)&&v.has(`test${r}S`)?'같은 거리에서 두 반응을 비교했어! 이제 종이 위 양끝에 스티커를 붙여 줘.':'지금 본 반응으로 스티커를 붙여 봐. 반대 극으로도 확인할 거야.'}`);v.draw();
      if(doorPhase()&&!v.has('doorReady'))startDoor(true);
    });
  };
  v.draw=()=>{
    v.base();
    const g=v.ctx,q=covered(),ref=v.p('probe',probeHome);
    const showEnds=v.has(`test${r}N`)||v.has(`test${r}S`);
    const facing=opposite(probe);
    if(!atDock(ref)&&!v.has('poleReturning')){
      v.target(dock,`${facing}극 대는 자리`,probeWidth+8,68);
      if(!reaction&&ref.x<=probeHome.x+1)v.arrow(pt(38,53),pt(46,53));
    }
    // Both poles are offered at the same slot to a magnet that starts from the same place, so the two results sit
    // side by side as one fair comparison. Once the labels are back, each row also says which pair of poles it was.
    const rows=(['N','S'] as Pole[]).map(face=>({face,trial:v.a.trials?.find(t=>t.key===`pole${r}${face}`)}));
    // While the second door waits for a picture prediction, its earlier results stay off the bench.
    if(rows.some(row=>row.trial)&&currentPrompt(5,v.a,v.s)?.kind!=='predict'){
      const known=v.has(`solved${r}`);
      // Labels are drawn at a fixed size on screen, so the line pitch follows the canvas scale (an upright tablet shows it at half size).
      const pitch=Math.max(20,18/Math.max(.5,v.c.root.querySelector('canvas')!.getBoundingClientRect().width/W))*1.3/H*100;
      v.label('같은 거리에서 비교',pt(27,33.5),true,'#47665d');
      rows.forEach(({face,trial},i)=>v.label(`${known?`${face===hidden?'같은 극':'다른 극'}(${face}·${hidden})`:`${face}극을 대면`} · ${trial?(trial.outcome==='repel'?'밀려났어':'당겨졌어'):'아직 안 해 봤어'}`,pt(27,33.5+(i+1)*pitch),true,trial?'#203e40':'#6b7d76'));
    }
    if(!reaction&&!v.animating&&!atDock(ref)&&Math.abs(q.x-rest.x)<.1){
      // The gap every trial starts with: from the end of the slot to the covered magnet.
      const from=(dock.x+100*(probeWidth+8)/(2*W)+.4)*W/100,to=(rest.x-100*coveredWidth/(2*W)-.4)*W/100,y=dock.y*H/100;
      g.save();g.strokeStyle='#2d7f71';g.lineWidth=3;g.beginPath();g.moveTo(from,y);g.lineTo(to,y);
      for(const x of [from,to]){g.moveTo(x,y-10);g.lineTo(x,y+10);}
      g.stroke();g.restore();
    }
    if(!polarityPart(v,'covered',q,coveredWidth,48)){
      g.fillStyle='#cda873';g.strokeStyle='#85663d';g.lineWidth=3;g.beginPath();g.roundRect(q.x*W/100-coveredWidth/2,q.y*H/100-25,coveredWidth,50,6);g.fill();g.stroke();
    }
    if(puzzle){
      const open=doorOpen(),phase=doorPhase(),door=pt(90,55);
      const closedArt=v.asset('pole-door-closed','/assets/quest/pole-door-closed.webp');
      const openArt=v.asset('pole-door-open','/assets/quest/pole-door-open.webp');
      const image=open&&openArt.complete&&openArt.naturalWidth?openArt:closedArt;
      if(image.complete&&image.naturalWidth){
        const height=208,width=height*image.naturalWidth/image.naturalHeight;
        g.save();g.shadowColor='#31251f42';g.shadowBlur=9;g.shadowOffsetY=5;
        g.drawImage(image,door.x*W/100-width/2,door.y*H/100-height/2,width,height);g.restore();
      }
      v.label(open?'열린 문':phase?(pulling?'당겨 여는 문':'밀어 여는 문'):'잠긴 문',pt(door.x,38),true,open?'#20765e':'#203e40');
      if(phase&&!open&&!reaction&&!v.animating)v.arrow(pt(q.x+(pulling?-3:3),43),pt(q.x+(pulling?-11:11),43),'#b8892f');
    }
    v.label(puzzle&&doorPhase()?'문 빗장 자석':'종이로 가린 자석',pt(q.x,q.y-10),true);
    v.magnet(ref,probe,probeWidth/150);
    v.label('기준 자석',pt(ref.x,ref.y+10),true);
    for(const {pole,button} of stickerButtons){
      const placed=v.has(`label${r}${pole}`),spot=end(pole===hidden);
      button.disabled=v.animating;
      if(placed){v.set(`sticker${pole}`,spot);continue;}
      g.save();g.beginPath();g.arc(spot.x*W/100,spot.y*H/100,22,0,2*Math.PI);
      g.fillStyle='#fff8e7';g.fill();
      if(showEnds){g.strokeStyle='#377669';g.lineWidth=3;g.setLineDash([5,4]);g.stroke();}
      g.restore();v.label('?',spot,true);
    }
    if(reaction){
      const before=v.a.points['initial:unknown-magnet']||rest;
      const arrowY=puzzle?63:66;
      if(Math.abs(before.x-q.x)>1)v.arrow(pt(before.x,arrowY),pt(q.x,arrowY));
      if(v.has('lens'))v.target(pt(before.x,39),'처음 위치',60,23);
      v.label(reaction,pt(q.x,puzzle?68:73),true);
    }
  };
  v.drag('probe',probeHome,p=>doorPhase()&&v.has('doorReady')?tryDoor(p):test(p));
  for(const {pole} of stickerButtons)v.drag(`sticker${pole}`,stickerHome(pole),p=>{
    const left=Math.abs(p.x-end(true).x)<=4.8,right=Math.abs(p.x-end(false).x)<=4.8;
    const attached=(left||right)&&Math.abs(p.y-covered().y)<=6;
    const observed=v.has(`test${r}N`)||v.has(`test${r}S`);
    if(!observed||!attached||pole!==(left?hidden:opposite(hidden))){
      delete v.a.values[`label${r}${pole}`];delete v.a.values[`solved${r}`];
      v.set(`sticker${pole}`,stickerHome(pole));
      const trial=v.a.trials?.filter(t=>t.key===`pole${r}N`||t.key===`pole${r}S`).at(-1);
      const clue=trial?`${trial.conditions.facing}극을 대니 ${trial.outcome==='repel'?'밀려났어. 같은 극끼리 밀어내':'당겨졌어. 다른 극끼리 당겨'}. `:'';
      // A wrong end takes the observation back: the next sticker waits for the reference magnet to be offered again.
      const missed=observed&&attached;
      if(missed){delete v.a.values[`test${r}N`];delete v.a.values[`test${r}S`];resetTrial();v.set('probe',probeHome);v.set('unknown-magnet',rest);v.c.touch();}
      if(missed&&v.a.values.puzzleVersion===1)v.miss(`${clue}기준 자석을 점선에 다시 대 보고 어느 끝인지 살펴봐.`,poleHints);
      else v.tell(!observed?'기준 자석을 한 번 가까이 대고 움직임을 먼저 봐.':!attached?'종이로 가린 자석의 물음표 위에 놓아 봐.':`${clue}기준 자석을 점선에 다시 대 보고 어느 끝인지 살펴봐.`);
      v.draw();return;
    }
    v.set(`sticker${pole}`,end(left));v.mark(`label${r}${pole}`,'자석 끝의 극 복원',`${left?'왼쪽':'오른쪽'} 끝을 ${pole}극으로 표시했어.`);
    if(v.has(`label${r}N`)&&v.has(`label${r}S`)){v.mark(`solved${r}`,'양쪽 극 표시 복원',`왼쪽은 ${hidden}극, 오른쪽은 ${opposite(hidden)}극으로 복원했어.`);v.proof(`gate${r}`,'관찰한 반응으로 양쪽 극 표시 복원');v.tell(v.has(`test${r}N`)&&v.has(`test${r}S`)?'두 반응과 스티커가 맞아! 양쪽 극을 찾았어.':'스티커를 잘 붙였어! 이제 기준 자석을 뒤집어 반대 극으로도 확인해 봐.',true);v.refresh();}
    else{v.tell('한쪽 극을 찾았어! 다른 쪽에도 표시를 붙여 줘.',true);v.draw();}
  },()=>{delete v.a.values[`label${r}${pole}`];delete v.a.values[`solved${r}`];v.c.meta();});
  v.button('flip',()=>{
    if(v.animating)return;
    probe=opposite(probe);v.a.values.probePole=probe;resetTrial();v.a.values.poleReturning=true;
    v.tell('다시 비교하려고 두 자석을 처음 자리에 놓을게.');v.draw();v.c.touch();v.c.meta();
    v.settle({probe:probeHome,'unknown-magnet':rest},()=>{
      delete v.a.values.poleReturning;
      v.tell(`처음 자리야. 앞 실험과 같은 거리에서 기준 자석의 ${opposite(probe)}극을 오른쪽 점선에 대 봐.`);
      v.draw();v.c.touch();v.c.meta();
    },undefined,520);
  });
  v.button('door-next',()=>{if(!v.has('doorOpen')||v.a.values.doorIndex===1)return;v.a.values.doorIndex=1;delete v.a.values.doorReady;delete v.a.values.doorMisses;resetTrial();v.refresh();});
  v.button('next',()=>{v.a.values.round=1;delete v.a.values.reaction;v.a.points={};v.refresh();});
}
export function rings(v: Surface){
  const r=Number(v.a.values.round||0),count=ringCount(v.a);
  const board=v.c.root.querySelector<HTMLElement>('.mission-board')!;
  let release=v.has('ringReleased')?1:0;
  const platform=v.a.values.puzzleRevision===2?document.createElement('div'):null;
  const stage=platform?document.createElement('strong'):null;
  const toolbar=board.querySelector<HTMLElement>('.ring-toolbar');
  const check=v.c.root.querySelector<HTMLButtonElement>('[data-mission="check"]');
  if(platform&&stage){
    platform.className='puzzle-platform';
    platform.classList.toggle('no-crossing-motion',!v.s.settings.motion);
    platform.setAttribute('aria-hidden','true');
    platform.innerHTML=`<div class="ring-riders">${mascot('mili',64,0)}${mascot('dangi',64,0)}</div><span></span>`;
    stage.className='ring-stage';
    board.append(platform,stage);
  }
  const pole=(i:number)=>(v.a.values[`ringPole${i}`]||'N') as Pole;
  const slot=(i:number)=>ringSlot(v.a,i),tray=(i:number)=>ringTray(v.a,i);
  const center=slot(0).x;
  const allPlaced=()=>Array.from({length:count},(_,i)=>ringPlaced(v.a,i)).every(Boolean);
  const ringWidth=166,ringHeight=75;
  // Stacked rings share the same projected top ellipse. Only the side wall separates their centres.
  const wall=17,contactSpacing=wall/H*100,floatSpacing=18;
  const standHeight=count===2?330:398;
  const stand=pt(center,slot(0).y-(standHeight*.27-wall/2)/H*100);
  const landingY=slot(0).y-(count-1)*contactSpacing-5;
  const drawStand=()=>{
    if(polarityPart(v,'stand',stand,standHeight*.67,standHeight))return;
    const g=v.ctx,x=stand.x*W/100,y=stand.y*H/100;
    g.fillStyle='#92693f';g.beginPath();g.ellipse(x,y+standHeight*.27,82,19,0,0,Math.PI*2);g.fill();
    g.fillStyle='#b99b50';g.fillRect(x-5,y-standHeight/2,10,standHeight*.77);
  };
  const positions=()=>{
    let y=slot(0).y;
    return Object.fromEntries(Array.from({length:count},(_,i)=>{
      if(i)y-=ringFloating(pole(i-1),pole(i))?floatSpacing:contactSpacing;
      return [`ring${i}`,pt(center,y)];
    }));
  };
  const snapshot=():TrialObject[]=>Array.from({length:count},(_,i)=>({id:`ring${i}`,...v.p(`ring${i}`,tray(i)),topPole:pole(i),bottomPole:opposite(pole(i))}));
  const look=ringLook(v.a);
  const flipRing=(i:number)=>{
    if(v.animating||platform&&v.has(`done${r}`))return;
    if(look.press('flip')==='block')return v.tell('「3D로 돌려 보기」에서 위아래로 마주 보는 두 면을 먼저 살펴봐.');
    v.a.values[`ringPole${i}`]=opposite(pole(i));
    if(platform&&r===2)v.a.values.ringLoweringChanged=true;
    release=0;
    if(v.has('ringReleased')){
      for(let j=0;j<count;j++)v.set(`ring${j}`,slot(j));
      v.a.values.ringReleased=false;
      v.tell(platform?'':'고리를 뒤집었어. 손을 떼고 마주 보는 두 면을 관찰해 봐.');
    }
    playEffect('compare',v.s.settings);v.draw();v.c.touch();v.c.meta();
  };
  const drawRing=(i:number)=>{
    const q=v.p(`ring${i}`,tray(i)),top=pole(i),bottom=opposite(top);
    const g=v.ctx,x=q.x*W/100,y=q.y*H/100;
    if(!polarityPart(v,top==='N'?'north':'south',q,ringWidth,ringHeight)){
      const topColor=top==='N'?'#c7483b':'#316e9c',bottomColor=top==='N'?'#316e9c':'#c7483b';
      const radius=(ringHeight-wall)/2;
      g.fillStyle=bottomColor;g.beginPath();g.ellipse(x,y+wall/2,ringWidth/2,radius,0,0,Math.PI*2);g.fill();g.fillRect(x-ringWidth/2,y-wall/2,ringWidth,wall);
      g.fillStyle=topColor;g.beginPath();g.ellipse(x,y-wall/2,ringWidth/2,radius,0,0,Math.PI*2);g.fill();
      g.fillStyle='#544634';g.beginPath();g.ellipse(x,y-wall/2,19,7,0,0,Math.PI*2);g.fill();
    }
    // The peg crosses in front of the back rim and disappears behind the front of the hole.
    if(Math.abs(q.x-stand.x)<1){
      g.save();g.beginPath();g.rect(x-12,y-ringHeight/2,24,ringHeight*.44);g.clip();drawStand();g.restore();
    }
    g.save();g.font='bold 21px "NanumSquareNeo",sans-serif';g.textBaseline='middle';g.textAlign='center';g.fillStyle='#fff';g.strokeStyle='#233b46';g.lineWidth=3;
    const lowerLabelX=platform&&v.has('ringReleased')&&i%2===0?49:21;
    for(const [label,dx,dy] of [[top,-49,-16],[bottom,lowerLabelX,28]] as const){g.strokeText(label,x+dx,y+dy);g.fillText(label,x+dx,y+dy);}
    g.restore();
    if(platform&&!v.has('ringReleased')&&!v.animating)v.label(`${i+1}번`,pt(q.x-9.5,q.y),true);
    else if(!platform&&Math.abs(q.x-center)>6)v.label(`${i+1}번 고리`,pt(q.x,q.y-9),true);
  };
  // Recalculate released geometry for activities saved with the previous artwork.
  if(v.has('ringReleased'))for(const [id,p] of Object.entries(positions()))v.set(id,p);
  v.draw=()=>{
    v.base();
    if(platform&&stage){
      const crossed=v.has('platformCrossed');
      const upper=v.p(`ring${count-1}`,tray(count-1));
      const g=v.ctx,x=W*.602,y=landingY*H/100,width=W*.192;
      g.save();
      g.fillStyle='#956b40';g.fillRect(x+width*.82,y,21,((81-landingY)/100)*H);
      g.fillStyle='#d4aa6c';g.strokeStyle='#765332';g.lineWidth=3;g.beginPath();g.roundRect(x,y-1,width,13,4);g.fill();g.stroke();g.restore();
      if(!crossed)v.label('건너편 길',pt(72,landingY-4),true);
      platform.classList.toggle('is-crossed',crossed);
      platform.style.left=`${center}%`;
      platform.style.top=`${crossed?landingY:Math.abs(upper.x-center)<7?upper.y-5:slot(count-1).y-5}%`;
      const title=crossed?'두 친구가 건넜어!':r<2?'발판 올리기':'발판 내리기';
      if(stage.textContent!==title)stage.textContent=title;
      if(toolbar)toolbar.hidden=crossed;
      if(check)check.disabled=v.has('ringReleased')||!allPlaced();
      if(crossed)board.querySelectorAll<HTMLButtonElement>('[data-drag]').forEach(button=>{button.hidden=true;});
    }
    v.c.root.querySelectorAll<HTMLButtonElement>('[data-mission^="flip-ring"], .ring-flip').forEach(button=>{button.disabled=look.locked;});
    drawStand();
    if(!v.has('ringReleased')&&!v.animating){
      for(let i=0;i<count;i++)if(distance(v.p(`ring${i}`,tray(i)),slot(i))>2){
        v.target(slot(i),'',ringWidth+8,62);
        if(platform)v.label(`${i+1}번`,pt(center-9.5,slot(i).y),true);
      }
    }
    for(let i=0;i<count;i++)drawRing(i);
    const upper=v.p(`ring${count-1}`,tray(count-1));
    if(!v.has('platformCrossed')&&(Math.abs(upper.x-center)<7||v.animating||v.has('ringReleased'))){
      if(!platform||v.animating||!v.has('ringReleased'))v.hand(pt(center+6,(platform?upper.y:slot(count-1).y)-1),release,'고리',!platform);
      else v.c.root.dataset.handState='released';
    }
    if(v.has('ringReleased')){
      const floating=Array.from({length:count-1},(_,i)=>ringFloating(pole(i),pole(i+1)));
      const message=floating.every(Boolean)?'같은 극끼리 밀어내서 떠 있어':floating.some(Boolean)?'마주 보는 극에 따라 간격이 달라':'다른 극끼리 끌어당겨 붙었어';
      if(!platform||v.has(`done${r}`))v.label(message,pt(platform?26:36,52),true);
    }
    if(!platform)v.label(r<2?`${count}개 고리를 서로 떨어져 있게!`:`${count}개 고리를 서로 붙게!`,pt(50,29),true);
  };
  for(let i=0;i<count&&!v.has('platformCrossed');i++){
    v.drag(`ring${i}`,tray(i),p=>{
      v.a.values.ringReleased=false;release=0;
      if(platform?ringPlaced(v.a,i):distance(p,slot(i))<11)v.set(`ring${i}`,slot(i));
      if(platform)v.tell('');
      v.draw();
    },()=>{
      if(platform&&v.has('ringReleased'))for(let j=0;j<count;j++)if(j!==i)v.set(`ring${j}`,slot(j));
      v.a.values.ringReleased=false;release=0;
    });
    const b=v.c.root.querySelector<HTMLElement>(`[data-drag="ring${i}"]`);b?.addEventListener('dblclick',()=>flipRing(i));
    if(platform){v.button(`flip-ring${i}`,()=>flipRing(i));continue;}
    const flip=document.createElement('button');flip.className='ring-flip';flip.textContent=`${i+1}번 뒤집기`;flip.setAttribute('aria-label',`${i+1}번 고리 뒤집기`);flip.style.left=`${tray(i).x}%`;flip.style.top='84%';flip.addEventListener('click',()=>flipRing(i));v.c.root.querySelector('.mission-board')!.append(flip);
  }
  v.button('check',()=>{
    if(v.animating)return;
    if(v.has('ringReleased'))return v.tell('고리를 뒤집어 마주 보는 극을 바꿔 봐.');
    if(!allPlaced())return v.tell(`고리를 아래부터 ${count===2?'1, 2':'1, 2, 3'}번 순서로 점선에 놓아 줘.`);
    const initial=snapshot(),targets=positions();
    const restoreFocus=platform&&document.activeElement===check;
    const pairs=Array.from({length:count-1},(_,i)=>ringFloating(pole(i),pole(i+1)));
    const correct=pairs.every(floats=>floats===(r<2)),allFloat=pairs.every(Boolean);
    v.settle(targets,()=>{
      v.a.values.ringReleased=true;release=1;
      const trial=v.proof(correct?(v.compact&&r===2?'join2':['float2','float3','join3'][r]):`rings-failed${r}`,r<2?`${count}개 고리 띄우기`:`${count}개 고리 붙이기`,correct?'success':'failure');
      trial.initialObjects=initial;trial.objects=snapshot();
      playEffect(allFloat?'compare':'snap',v.s.settings);
      if(!correct){
        look.press('flip',{missed:true});
        const wrong=r<2?'다른 극이 마주 본 고리가 붙었어. 「3D로 돌려 보기」에서 마주 보는 두 면을 살펴본 뒤 뒤집어 봐.':'같은 극이 마주 본 고리가 떠 있어. 「3D로 돌려 보기」에서 마주 보는 두 면을 살펴본 뒤 뒤집어 봐.';
        if(v.a.values.puzzleVersion===1)v.miss(wrong,ringHints);else v.tell(wrong);v.draw();return;
      }
      if(platform)v.a.values[r<2?'platformRaised':'platformCrossed']=true;
      v.mark(`done${r}`,'고리 배치 문제 해결',r<2?'같은 극이 마주 보자 고리가 밀려 떠올랐어.':'다른 극이 마주 보자 두 면이 맞닿았어.');
      if(platform&&r===2){
        v.tell('');v.draw();
        if(restoreFocus)v.c.root.closest('.quest-activity')?.querySelector<HTMLButtonElement>('[data-action="complete"]:enabled')?.focus({preventScroll:true});
      }else{
        v.refresh();
        if(restoreFocus)document.querySelector<HTMLButtonElement>('.ring-bench [data-mission="next"]')?.focus({preventScroll:true});
      }
    },t=>{release=handRelease(t);const motion=afterHandRelease(t);return allFloat?1-Math.exp(-5*motion)*Math.cos(6*motion)*(1-motion):Math.min(1,(motion/.78)**2);},900);
  });
  v.button('next',()=>{v.a.values.round=v.compact?2:r+1;v.a.values.ringReleased=false;if(v.compact){for(let i=0;i<count;i++)v.set(`ring${i}`,slot(i));}else v.a.points={};v.refresh();});
  v.button('view3d',()=>{if(look.press('view3d')==='open'){v.tell('이제 고리를 뒤집어 다시 시험해 봐.');v.draw();v.c.meta();}v.c.root.dispatchEvent(new CustomEvent('open-3d',{bubbles:true,detail:{kind:'rings',released:v.has('ringReleased'),rings:Array.from({length:count},(_,i)=>({top:pole(i),onPole:v.has('ringReleased')||ringPlaced(v.a,i)}))}}));});
}
