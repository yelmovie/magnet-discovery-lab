// A browser sends a click only for the first finger on the screen. A child rests a palm on the tablet, so a short tap
// by any later finger is passed on as one ordinary click (2026-12-27, after 11번 소리 src/finger-taps.js).
// The canvas, the direction pad, the villain attack button and draggable pieces answer pointer presses themselves and are left out.
const TAP_SLIP=16,TAP_MS=1000,TAPS='button,a[href],summary,label,[role="button"]',OWN='[data-map-pad],[data-map-attack-dock],[data-drag]';
export function bindFingerTaps(win){
 const downs=new Map();let passedAt=-Infinity;
 win.addEventListener('pointerdown',e=>{
  passedAt=-Infinity;
  if(e.pointerType==='mouse'||e.isPrimary)return;
  const target=e.target.closest?.(TAPS)&&!e.target.closest(OWN)?e.target:null;
  if(target)downs.set(e.pointerId,{target,x:e.clientX,y:e.clientY,at:e.timeStamp});
 },true);
 win.addEventListener('pointercancel',e=>downs.delete(e.pointerId),true);
 win.addEventListener('pointerup',e=>{
  const down=downs.get(e.pointerId);downs.delete(e.pointerId);
  if(!down||!down.target.isConnected||down.target.closest(':disabled'))return;
  // A longer rest is a palm, not a tap.
  if(Math.hypot(e.clientX-down.x,e.clientY-down.y)>=TAP_SLIP||e.timeStamp-down.at>TAP_MS)return;
  passedAt=e.timeStamp;
  down.target.dispatchEvent(new win.MouseEvent('click',{bubbles:true,cancelable:true,composed:true,view:win,detail:1,clientX:down.x,clientY:down.y}));
 });
 // Where the browser does send its own click after that release, it is the same tap and must not count twice.
 win.addEventListener('click',e=>{
  if(!e.isTrusted||e.detail===0||e.timeStamp-passedAt>500)return;
  passedAt=-Infinity;e.preventDefault();e.stopImmediatePropagation();
 },true);
}
