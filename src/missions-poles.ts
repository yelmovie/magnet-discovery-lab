import { icon, mascot } from './art';
import { opposite, type Point, type Pole } from './domain';
import { type TrialObject } from './trial-records';
import { ringFloating, ringProgress } from './mission-model';
import { playEffect } from './game-audio';

import { doorHints, poleHints } from './mission-content';
import { Surface, W, H, pt } from './mission-surface';
import { currentPrompt } from './inquiry-prompts';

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

export function ringControls(){
  return `<div class="puzzle-platform" aria-hidden="true">${mascot('mili',84,0)}${mascot('dangi',84,0)}</div>
    <div class="ring-result" aria-live="polite" aria-atomic="true"></div>
    <button type="button" class="ring-touch" data-mission="ring-tap" aria-label="윗고리를 눌러 뒤집기" tabindex="-1"></button>
    <button type="button" class="ring-turn" data-mission="turn-ring">${icon('reset',29)}<span>윗고리 뒤집기</span></button>
    <button type="button" class="ring-inspect" data-mission="view3d" aria-label="고리자석을 3D로 돌려 보기">${icon('eye',22)}3D 보기</button>`;
}

// In the side view the rims overlap. At contact the centres differ by one wall thickness.
const lowerY=71, highY=52, lowY=lowerY-21/H*100, deckOffset=7.2;
const postX=W/2;
const poleColor=(pole:Pole)=>pole==='N'?'#ce342a':'#1856b0';

function drawBridge(v:Surface, upperY:number, lower:Pole, upper:Pole, crossed:boolean){
  const g=v.ctx,top=upperY*H/100,base=lowerY*H/100;
  const deck=(x:number,level:number,width:number,lift=false)=>{
    const y=(level-deckOffset)*H/100;
    g.save();
    g.lineWidth=3;g.strokeStyle='#663f27';
    const rail=g.createLinearGradient(0,y,0,y+20);
    rail.addColorStop(0,lift?'#9aefe4':'#ffe6a8');
    rail.addColorStop(.45,lift?'#49b3a9':'#de9a51');
    rail.addColorStop(.5,lift?'#247971':'#ac6636');
    rail.addColorStop(1,lift?'#165a57':'#7d4527');
    g.fillStyle=rail;g.beginPath();g.roundRect(x,y,width,19,6);g.fill();g.stroke();
    for(const cx of [x+14,x+width-14]){
      g.beginPath();g.arc(cx,y+9,4,0,Math.PI*2);g.fillStyle='#ffdc7d';g.fill();
    }
    g.restore();
  };
  // Upper landing, lift and lower landing share their edges and meet at the same height.
  g.save();
  deck(200,highY,310);
  deck(770,lowY,310);
  const ground=(lowY-deckOffset)*H/100;
  g.strokeStyle='#79572b';g.lineWidth=7;g.beginPath();g.moveTo(1035,ground);g.lineTo(1035,ground-105);g.stroke();
  g.fillStyle=crossed?'#129171':'#ea8932';g.strokeStyle='#fff5c7';g.lineWidth=3;
  g.beginPath();g.moveTo(1035,ground-103);g.lineTo(1092,ground-80);g.lineTo(1035,ground-58);g.closePath();g.fill();g.stroke();
  if(crossed){
    g.fillStyle='#fff';g.font='bold 25px sans-serif';g.fillText('✓',1041,ground-72);
  }
  const stand=pt(50,lowerY-11);
  const drawStand=()=>{
    if(!polarityPart(v,'stand',stand,228,332)){
      g.fillStyle='#92693f';g.beginPath();g.ellipse(postX,base+49,100,23,0,0,Math.PI*2);g.fill();
      g.fillStyle='#bc9044';g.fillRect(postX-10,base-230,20,269);
    }
  };
  drawStand();
  for(const [y,pole] of [[base,lower],[top,upper]] as const){
    if(!polarityPart(v,pole==='N'?'north':'south',pt(50,y/H*100),208,94)){
      for(const [dy,face] of [[10,opposite(pole)],[-10,pole]] as const){
        g.fillStyle=poleColor(face);g.beginPath();
        g.ellipse(postX,y+dy,104,36,0,0,Math.PI*2);
        g.ellipse(postX,y+dy,54,17,0,0,Math.PI*2);g.fill('evenodd');
      }
    }
    g.save();g.beginPath();g.rect(postX-14,y-48,28,42);g.clip();drawStand();g.restore();
  }
  // Keep the two labels legible even when the faces touch. Point to the inner rims only.
  function face(p:Pole,cy:number,tip:number){
    const x=470,color=poleColor(p);
    g.lineCap='round';g.beginPath();g.moveTo(x,cy);g.lineTo(511,cy);g.lineTo(549,tip);g.lineTo(567,tip);
    g.strokeStyle='#fffbed';g.lineWidth=9;g.stroke();g.strokeStyle=color;g.lineWidth=5;g.stroke();
    g.fillStyle=color;g.beginPath();g.arc(x,cy,25,0,Math.PI*2);g.fill();
    g.lineWidth=4;g.strokeStyle='#fffbed';g.stroke();
    g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';
    g.font='bold 32px "NanumSquareNeo",sans-serif';g.fillText(p,x,cy+1);
  }
  const upperLabel=Math.min(top+21,base-70),lowerLabel=base+34;
  face(opposite(upper),upperLabel,top+19);
  face(lower,lowerLabel,base+15);
  // The arrows compare the forces at both faces, including the fixed lower magnet.
  if(crossed||v.animating||ringFloating(lower,upper)){
    const sign=ringFloating(lower,upper)?1:-1;
    const mid=(upperLabel+lowerLabel)/2;
    for(const dir of [-1,1]){
      const tip=mid+dir*(sign===1?22:5);
      const tail=tip-dir*sign*(sign===1?17:15);
      const wing=tip-dir*sign*8;
      g.beginPath();g.moveTo(470,tail);g.lineTo(470,tip);
      g.moveTo(462,wing);g.lineTo(470,tip);g.lineTo(478,wing);
      g.lineJoin='round';g.strokeStyle='#fffbed';g.lineWidth=9;g.stroke();
      g.strokeStyle='#155d56';g.lineWidth=4.5;g.stroke();
    }
  }
  deck(510,upperY,260,true);
  g.restore();
}

export function rings(v:Surface){
  const a=v.a,board=v.c.root.querySelector<HTMLElement>('.mission-board')!;
  const flip=v.c.root.querySelector<HTMLButtonElement>('[data-mission="turn-ring"]')!;
  const tap=v.c.root.querySelector<HTMLButtonElement>('[data-mission="ring-tap"]')!;
  const riders=board.querySelector<HTMLElement>('.puzzle-platform');
  const result=board.querySelector<HTMLElement>('.ring-result');
  const caption=flip.querySelector('span');
  const lower:Pole=a.values.ringPole0==='S'?'S':'N';
  let phase=ringProgress(a),upper:Pole=phase===1?opposite(lower):lower;
  let y=phase===1?highY:lowY,riderX=[28,50,71][phase],riderY=phase===0?highY:y;
  const storePosition=()=>{
    v.set('ring0',pt(50,lowerY));v.set('ring1',pt(50,y));
    Object.assign(a.values,{ringPole0:lower,ringPole1:upper,ringReleased:true,
      platformRaised:phase>0,platformCrossed:phase===2,round:phase?2:0,done0:phase>0,done2:phase===2});
  };
  const snapshot=():TrialObject[]=>[lower,upper].map((p,i)=>({
    id:'ring'+i,...a.points['ring'+i],topPole:p,bottomPole:opposite(p)
  }));
  // Only the live apparatus moves on resume. Earlier trials and the student's other work stay intact.
  storePosition();
  const messages=['마주 보는 극','같은 극끼리\n밀어내!','다른 극끼리\n끌어당겨!'];
  const motion=v.s.settings.motion&&!(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches);
  if(!motion)board.classList.add('still-rings');
  const update=()=>{
    board.dataset.lift=String(phase);
    if(caption)caption.textContent=['윗고리 뒤집기','한 번 더 뒤집기','다시 해 보기'][phase];
    if(result)result.textContent=messages[phase];
    flip.setAttribute('aria-label',(caption?.textContent??'윗고리 뒤집기')+'. 마주 보는 극은 '+opposite(upper)+'극과 '+lower+'극');
    tap.setAttribute('aria-label',phase===2?'윗고리 다시 뒤집기':'윗고리 뒤집기');
  };
  update();
  v.draw=()=>{
    v.base();
    drawBridge(v,y,lower,upper,phase===2);
    tap.style.top=y+'%';
    if(riders){
      riders.style.left=riderX+'%';
      riders.style.top=(riderY-deckOffset)+'%';
    }
  };
  let last=-Infinity;
  const turn=()=>{
    if(v.animating||performance.now()-last<300)return;
    last=performance.now();
    const keyboard=document.activeElement===flip;
    const replay=ringProgress(a)===2;
    const start=y;
    upper=opposite(upper);
    const rise=ringFloating(lower,upper),target=rise?highY:lowY;
    // Record each trial starting just after the flip, before the magnets move.
    const initial=snapshot();
    if(phase===2){phase=0;riderX=28;riderY=highY;board.dataset.lift='0';}
    if(result)result.textContent=messages[rise?1:2];
    playEffect('compare',v.s.settings);
    // Keep partial positions out of the save. The lift stops before the friends jump across.
    const finish=()=>{
      y=target;riderX=rise?50:71;riderY=target;phase=rise?1:2;
      if(!replay){
        storePosition();
        const trial=v.proof(rise?'float2':'join2',rise?'같은 극이 마주 볼 때':'다른 극이 마주 볼 때','success',
          {lowerFace:lower,upperFace:opposite(upper)});
        trial.initialObjects=initial;trial.objects=snapshot();
        v.mark(rise?'done0':'done2','고리자석 관찰',rise?'같은 극이 서로 밀어내서 윗고리가 떴어.':'다른 극이 서로 끌어당겨서 두 고리가 붙었어.');
      }
      update();v.draw();
      playEffect(rise?'snap':'success',v.s.settings);
      if(keyboard){
        const next=rise?flip:v.c.root.closest('.quest-activity')?.querySelector<HTMLButtonElement>('[data-action="complete"]:enabled');
        next?.focus({preventScroll:true});
      }
    };
    const animate=(t:number)=>{
      const move=Math.min(1,t/.59),jump=Math.max(0,(t-.59)/.41);
      const k=rise?1-Math.cos(5.5*move)*(1-move)**3:move**2;
      y=start+(target-start)*k;
      riderX=(rise?28:50)+(rise?22:21)*jump;
      riderY=(rise?highY:y)-20*jump*(1-jump);
      return t;
    };
    if(!motion)finish();
    else v.settle({},finish,animate,1150);
  };
  v.button('ring-tap',turn);
  v.button('turn-ring',turn);
  v.button('view3d',()=>{
    if(!v.animating)v.c.root.dispatchEvent(new CustomEvent('open-3d',{bubbles:true,detail:{
      kind:'rings',released:true,rings:[lower,upper].map(top=>({top,onPole:true}))
    }}));
  });
}
