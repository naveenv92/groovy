import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindPlayerSwipe } from '../src/player-swipe';

test('player swipe dismisses downward drags while preserving taps, sliders, scrolling and cancellation',()=>{
  const listeners=new Map<string,Function>();
  let collapsed=0,prevented=0;
  const player={scrollTop:0,addEventListener:(name:string,handler:Function)=>listeners.set(name,handler),removeEventListener:(name:string)=>listeners.delete(name)};
  const dispose=bindPlayerSwipe(player as unknown as HTMLElement,()=>collapsed++);
  function send(name:string,x:number,y:number,control=false,count=1){
    const point={clientX:x,clientY:y};
    listeners.get(name)?.({touches:Array(count).fill(point),changedTouches:[point],target:{closest:()=>control?{}:null},cancelable:true,preventDefault:()=>prevented++});
  }
  function swipe(x:number,y:number,control=false){send('touchstart',100,100,control);send('touchmove',100+x,100+y);send('touchend',100+x,100+y);}
  swipe(5,100);assert.equal(collapsed,1);assert(prevented>0);
  swipe(0,0);swipe(0,30);swipe(100,20);swipe(0,-100);swipe(0,100,true);
  assert.equal(collapsed,1);
  player.scrollTop=20;swipe(0,100);assert.equal(collapsed,1);player.scrollTop=0;
  send('touchstart',100,100);send('touchmove',100,200);send('touchcancel',100,200);send('touchend',100,200);
  assert.equal(collapsed,1);
  send('touchstart',100,100);send('touchmove',100,200,false,2);send('touchend',100,200);
  assert.equal(collapsed,1);
  dispose();assert.equal(listeners.size,0);
});
