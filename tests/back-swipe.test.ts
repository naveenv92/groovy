import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginBackSwipe } from '../src/back-swipe';

test('interactive back follows the finger, settles once, and restores styles on cancellation',async()=>{
  const originalDocument=Object.getOwnPropertyDescriptor(globalThis,'document');
  const originalWindow=Object.getOwnPropertyDescriptor(globalThis,'window');
  const style=()=>Object.assign({} as Record<string,any>,{removeProperty(name:string){delete this[name];}});
  const animations:{frames:any;cancelled:boolean}[]=[];
  const node=()=>({style:style(),inert:false,className:'',removed:false,
    setAttribute(){},removeAttribute(){},querySelectorAll:()=>[],appendChild(){},remove(){this.removed=true;},
    animate(frames:any){const animation={frames,cancelled:false};animations.push(animation);return {finished:Promise.resolve(),cancel(){animation.cancelled=true;}};}
  });
  const snapshot=node();
  const content={...node(),getBoundingClientRect:()=>({top:-100,left:0,width:390,height:1000}),cloneNode:()=>snapshot};
  const overlay=node();
  const body={style:{overflow:'auto'},appendChild(){}};
  let reduced=false,opened=0;
  const outcomes:boolean[]=[];
  Object.defineProperty(globalThis,'document',{configurable:true,value:{body,querySelector:()=>content,createElement:()=>overlay}});
  Object.defineProperty(globalThis,'window',{configurable:true,value:{innerWidth:390,matchMedia:()=>({matches:reduced})}});
  try {
    const swipe=beginBackSwipe(()=>opened++,committed=>outcomes.push(committed))!;
    assert.equal(opened,1);
    swipe.move(0.5);
    assert.equal(snapshot.style.transform,'translateX(195px)');
    assert.equal(snapshot.style.opacity,'0.5');
    assert.equal(content.style.transform,'translateX(-6%)');
    swipe.end(false);swipe.end(true);
    await Promise.resolve();
    assert.deepEqual(outcomes,[false]);
    assert.equal(overlay.removed,true);
    assert.equal(body.style.overflow,'auto');
    assert.equal(content.style.transform,undefined);
    assert(animations.every(animation=>animation.cancelled));
    assert.equal(animations[0].frames[1].opacity,1);
    const committed=beginBackSwipe(()=>opened++,result=>outcomes.push(result))!;
    committed.move(0.7);committed.end(true);await Promise.resolve();
    assert.deepEqual(outcomes,[false,true]);
    assert.equal(animations[2].frames[1].opacity,0);
    reduced=true;
    const quiet=beginBackSwipe(()=>opened++,result=>outcomes.push(result))!;
    quiet.move(0.5);quiet.cancel();
    assert.deepEqual(outcomes,[false,true,false]);
    assert.equal(animations.length,4);
  } finally {
    if(originalDocument)Object.defineProperty(globalThis,'document',originalDocument);else Reflect.deleteProperty(globalThis,'document');
    if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');
  }
});
