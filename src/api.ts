import { Capacitor, registerPlugin } from '@capacitor/core';

export const nativeIOS = Capacitor.getPlatform() === 'ios';
export const nativeBridge = registerPlugin<{
  setBackEnabled(options:{enabled:boolean}):Promise<void>;
  addListener(name:'backSwipe',listener:(event:{phase:'start'|'move'|'end';progress:number;committed?:boolean})=>void):Promise<{remove():Promise<void>}>;
  addListener(name:'foreground',listener:()=>void):Promise<{remove():Promise<void>}>;
  addListener(name:'queueError',listener:(event:{message:string})=>void):Promise<{remove():Promise<void>}>;
  addListener(name:'progressSyncError',listener:(event:{message:string})=>void):Promise<{remove():Promise<void>}>;
  pendingProgress():Promise<{count:number}>;
  request(options:{path:string;method:string;data?:unknown}):Promise<{status:number;data:any}>;
}>('Groovy');

export async function api<T>(path:string,method='GET',data?:unknown,keepalive=false):Promise<T> {
  if(path==='me')path='me?compactLists=1';
  if(nativeIOS){
    if(path==='logout'){
      const pending=await nativeBridge.pendingProgress();
      if(pending.count>0){
        if(!window.confirm('Some listening progress has not synced. Sign out and discard it?'))throw new Error('Sign out cancelled. Your listening progress is kept on this device.');
        data={discardPending:true};
      }
    }
    const response=await nativeBridge.request({path,method,data});
    if(response.status<200||response.status>=300)throw new Error(response.data.error||'Request failed. Please retry.');
    return response.data;
  }
  const response=await fetch(`/api/${path}`,{method,credentials:'same-origin',keepalive,headers:data?{'Content-Type':'application/json'}:{},body:data?JSON.stringify(data):undefined});
  const result:any=await response.json();
  if(!response.ok)throw new Error(result.error||'Request failed. Please retry.');
  return result;
}
