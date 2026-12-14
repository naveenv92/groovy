export function bindPlayerSwipe(player:HTMLElement,collapse:()=>void) {
  let start:{x:number;y:number}|null=null;
  let dragging=false;
  const reset=()=>{start=null;dragging=false;};
  const begin=(event:TouchEvent)=>{
    reset();
    if(event.touches.length!==1||player.scrollTop>0||(event.target as Element).closest('input,select,textarea'))return;
    const touch=event.touches[0];
    start={x:touch.clientX,y:touch.clientY};
  };
  const move=(event:TouchEvent)=>{
    if(!start)return;
    if(event.touches.length!==1){reset();return;}
    const touch=event.touches[0],dx=Math.abs(touch.clientX-start.x),dy=touch.clientY-start.y;
    if(!dragging){
      if(Math.max(dx,Math.abs(dy))<10)return;
      if(dy<=dx){reset();return;}
      dragging=true;
    }
    if(event.cancelable)event.preventDefault();
  };
  const end=(event:TouchEvent)=>{
    const touch=event.changedTouches[0];
    const dismiss=!!start&&dragging&&!!touch&&touch.clientY-start.y>=70&&touch.clientY-start.y>Math.abs(touch.clientX-start.x);
    reset();
    if(dismiss){if(event.cancelable)event.preventDefault();collapse();}
  };
  player.addEventListener('touchstart',begin,{passive:true});
  player.addEventListener('touchmove',move,{passive:false});
  player.addEventListener('touchend',end,{passive:false});
  player.addEventListener('touchcancel',reset);
  return()=>{
    player.removeEventListener('touchstart',begin);
    player.removeEventListener('touchmove',move);
    player.removeEventListener('touchend',end);
    player.removeEventListener('touchcancel',reset);
  };
}
