// 첫 칸(0~127px)의 손에 든 말굽자석만: 위 팔 빨강, 아래 팔 파랑. 같은 자석의 원래 빨강·파랑 픽셀에서 밝기가 가장 가까운 색을 가져온다.
import sharp from 'sharp';
const D='public/assets/adventure/',lum=(r,g,b)=>.3*r+.59*g+.11*b;
for (const side of ['left','right']) {
  const {data:src,info}=await sharp(D+`map-villain-${side}-v2.webp`).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const p=Buffer.from(src),W=info.width,at=(i,y)=>(y*W+(side==='left'?i:127-i))*4;
  const reds=[],blues=[];
  for(let y=78;y<112;y++)for(let i=86;i<116;i++){const o=at(i,y),[r,g,b,a]=src.subarray(o,o+4);if(a<200)continue;if(r-b>60&&r-g>60)reds.push([r,g,b]);if(b-r>50&&b>g)blues.push([r,g,b]);}
  const rank=(set,l)=>{let best=set[0],d=1e9;for(const c of set){const e=Math.abs(lum(...c)-l);if(e<d){d=e;best=c;}}return best;};
  // 파랑과 빨강은 밝기 폭이 달라서, 각 묶음 안에서의 순위로 짝을 맞춘다
  const sorted=s=>s.map(c=>[lum(...c),c]).sort((a,b)=>a[0]-b[0]),R=sorted(reds),B=sorted(blues);
  const map=(from,to,l)=>{let k=from.findIndex(x=>x[0]>=l);if(k<0)k=from.length-1;const j=Math.round(k/(from.length-1)*(to.length-1)),w=to.slice(Math.max(0,j-3),j+4);return [0,1,2].map(q=>Math.round(w.reduce((s,x)=>s+x[1][q],0)/w.length));};
  for(let y=78;y<112;y++)for(let i=86;i<116;i++){
    const o=at(i,y),[r,g,b,a]=src.subarray(o,o+4),l=lum(r,g,b);if(a<20)continue;
    const purple=(i>=96&&i<=102&&r-g>25&&b-g>5)||(i>=94&&i<=99&&y>=97&&r-g>12);
    if(y<=95&&(b-r>8||(purple&&i>=97))&&i>=96)p.set(l<42?[Math.max(r,b),Math.min(r,g),Math.min(r,g)]:map(B,R,l),o);
    else if(y>=97&&i<=100&&((r-b>45&&r-g>45)||purple))p.set(l<42?[Math.min(g,b),Math.min(g,b),Math.max(r,b)]:map(R,B,l),o);
  }
  await sharp(p,{raw:{width:W,height:info.height,channels:4}}).webp({lossless:true,exact:true,effort:6}).toFile(D+`map-villain-${side}-v3.webp`);
  const b=await sharp(D+`map-villain-${side}-v3.webp`).ensureAlpha().raw().toBuffer();let out=0,ch=0;for(let k=0;k<src.length;k+=4){if(src.compare(b,k,k+4,k,k+4)){ch++;const x=k/4%W,i=side==='left'?x:127-x,y=Math.floor(k/4/W);if(i<86||i>115||y<78||y>111)out++;}}console.log(side,{바뀜:ch,자석밖:out});
}
const cell=async(s,v)=>sharp(D+`map-villain-${s}-${v}.webp`).extract({left:s==='left'?70:0,top:70,width:58,height:45}).resize(870,675,{kernel:'nearest'}).flatten({background:'#dfe8ee'}).png().toBuffer();
await sharp({create:{width:1740,height:1350,channels:3,background:'#fff'}}).composite([{input:await cell('left','v2'),left:0,top:0},{input:await cell('left','v3'),left:870,top:0},{input:await cell('right','v2'),left:0,top:675},{input:await cell('right','v3'),left:870,top:675}]).png().toFile('.tmp/villain-poles-1227/ba.png');
