import React, {useLayoutEffect, useRef, useState} from 'react';

const ROW_HEIGHT=44;
export function skipIntervals(current:number) {
  const values=[5,10,15,20,30,45,60,90,120];
  if(Number.isInteger(current)&&current>=5&&current<=120&&!values.includes(current))values.push(current);
  return values.sort((a,b)=>a-b);
}

export function SkipRoller({name,label,value}:{name:string;label:string;value:number}) {
  const [values]=useState(()=>skipIntervals(value));
  const [index,setIndex]=useState(()=>Math.max(0,values.indexOf(value)));
  const [dragging,setDragging]=useState(false);
  const wheel=useRef<HTMLDivElement>(null);
  const target=useRef<number|null>(null);
  const drag=useRef<{pointer:number;y:number;scroll:number}|null>(null);
  useLayoutEffect(()=>{wheel.current!.scrollTop=index*ROW_HEIGHT;},[]);
  const limit=(next:number)=>Math.max(0,Math.min(values.length-1,next));
  function move(next:number) {
    const selected=limit(next);
    target.current=selected;setIndex(selected);
    wheel.current!.scrollTo({top:selected*ROW_HEIGHT,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function endDrag(event:React.PointerEvent<HTMLDivElement>) {
    if(drag.current?.pointer!==event.pointerId)return;
    drag.current=null;setDragging(false);
    move(Math.round(event.currentTarget.scrollTop/ROW_HEIGHT));
  }
  return <div className="skip-roller" style={{'--roller-row-height':`${ROW_HEIGHT}px`} as React.CSSProperties}>
    <span id={`${name}-roller-label`} className="roller-label">{label}</span>
    <input type="hidden" name={name} value={values[index]}/>
    <div className="roller-frame">
      <button className="roller-step" type="button" aria-label={`Increase ${label.toLowerCase()}`} disabled={index===values.length-1} onClick={()=>move((target.current??index)+1)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>
      <div className="roller-window"><div ref={wheel} className={`roller-wheel ${dragging?'is-dragging':''}`} role="spinbutton" tabIndex={0} aria-labelledby={`${name}-roller-label`} aria-valuemin={5} aria-valuemax={120} aria-valuenow={values[index]} aria-valuetext={`${values[index]} seconds`}
        onScroll={event=>{
          const position=event.currentTarget.scrollTop;
          if(target.current!==null){if(Math.abs(position-target.current*ROW_HEIGHT)<1)target.current=null;return;}
          setIndex(limit(Math.round(position/ROW_HEIGHT)));
        }}
        onWheel={()=>{target.current=null;}}
        onPointerDown={event=>{
          target.current=null;
          if(event.pointerType==='touch'||event.button!==0)return;
          event.preventDefault();event.currentTarget.focus({preventScroll:true});
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current={pointer:event.pointerId,y:event.clientY,scroll:event.currentTarget.scrollTop};setDragging(true);
        }}
        onPointerMove={event=>{if(drag.current?.pointer===event.pointerId)event.currentTarget.scrollTop=drag.current.scroll-(event.clientY-drag.current.y);}}
        onPointerUp={endDrag} onPointerCancel={endDrag}
        onKeyDown={event=>{
          const current=target.current??index;
          const next=event.key==='ArrowUp'?current+1:event.key==='ArrowDown'?current-1:event.key==='Home'?0:event.key==='End'?values.length-1:null;
          if(next!==null){event.preventDefault();move(next);}
        }}>
        {values.map((seconds,i)=><div className={`roller-value ${i===index?'is-selected':''}`} key={seconds} aria-hidden="true">{seconds}<span>sec</span></div>)}
      </div></div>
      <button className="roller-step roller-step-down" type="button" aria-label={`Decrease ${label.toLowerCase()}`} disabled={index===0} onClick={()=>move((target.current??index)-1)}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button>
    </div>
  </div>;
}
