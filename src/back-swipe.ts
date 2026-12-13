// Keep a visual copy above the previous page while the native edge gesture is active.
export function beginBackSwipe(openPrevious:()=>void,finished:(committed:boolean)=>void) {
  const content=document.querySelector<HTMLElement>('.content');
  if(!content)return null;
  const rect=content.getBoundingClientRect();
  const overlay=document.createElement('div');
  overlay.className='back-swipe-overlay';
  overlay.setAttribute('aria-hidden','true');
  overlay.inert=true;
  const snapshot=content.cloneNode(true) as HTMLElement;
  snapshot.removeAttribute('id');
  snapshot.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));
  Object.assign(snapshot.style,{position:'absolute',margin:'0',top:`${rect.top}px`,left:`${rect.left}px`,width:`${rect.width}px`,height:`${rect.height}px`});
  overlay.appendChild(snapshot);
  document.body.appendChild(overlay);
  const overflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  openPrevious();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let progress=0,ending=false;
  function move(value:number) {
    if(ending)return;
    progress=Math.min(1,Math.max(0,value));
    if(reduced)return;
    snapshot.style.transform=`translateX(${progress*window.innerWidth}px)`;
    snapshot.style.opacity=String(1-progress);
    content!.style.transform=`translateX(${(progress-1)*12}%)`;
    content!.style.opacity=String(0.5+progress*0.5);
  }
  function cleanup(committed:boolean) {
    overlay.remove();
    content!.style.removeProperty('transform');
    content!.style.removeProperty('opacity');
    document.body.style.overflow=overflow;
    finished(committed);
  }
  move(0);
  return {
    move,
    end(committed:boolean) {
      if(ending)return;
      const target=committed?1:0;
      const from=progress;
      move(target);
      ending=true;
      if(reduced){cleanup(committed);return;}
      const options={duration:200,easing:'cubic-bezier(.22,1,.36,1)',fill:'both' as FillMode};
      const outgoing=snapshot.animate([
        {transform:`translateX(${from*window.innerWidth}px)`,opacity:1-from},
        {transform:`translateX(${target*window.innerWidth}px)`,opacity:1-target}
      ],options);
      const incoming=content!.animate([
        {transform:`translateX(${(from-1)*12}%)`,opacity:0.5+from*0.5},
        {transform:`translateX(${(target-1)*12}%)`,opacity:0.5+target*0.5}
      ],options);
      const done=()=>{outgoing.cancel();incoming.cancel();cleanup(committed);};
      void outgoing.finished.then(done,done);
    },
    cancel(){if(!ending){ending=true;cleanup(false);}}
  };
}
