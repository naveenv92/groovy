import {CapacitorHttp} from '@capacitor/core';
import {api,nativeIOS} from './api';
import {loadApplePodcasts} from './apple-podcasts';
const cache=new Map<string,{expires:number;items:Awaited<ReturnType<typeof loadApplePodcasts>>}>();
export async function discoveryPodcasts(category:string) {
  const previous=cache.get(category);
  if(previous&&previous.expires>Date.now())return previous.items;
  const query=category?`?category=${encodeURIComponent(category)}`:'';
  const clientLoad=()=>loadApplePodcasts(category,async url=>{
    if(nativeIOS){
      const response=await CapacitorHttp.get({url,headers:{Accept:'application/json','Accept-Language':'en-US,en;q=0.9'},connectTimeout:15000,readTimeout:15000});
      if(response.status!==200)throw new Error(`Apple Podcasts returned HTTP ${response.status}.`);
      return typeof response.data==='string'?JSON.parse(response.data):response.data;
    }
    if(!url.includes('/lookup?'))return api(`apple-chart${query}`);
    const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw new Error(`Apple Podcasts returned HTTP ${response.status}.`);
    return response.json();
  });
  let items;
  if(!nativeIOS)items=await clientLoad();
  else{
    try{items=await api<Awaited<ReturnType<typeof loadApplePodcasts>>>(`trending${query}`);}
    catch(error){
      if(!(error instanceof Error)||!error.message.includes('Apple Podcasts'))throw error;
      items=await clientLoad();
    }
  }
  cache.set(category,{items,expires:Date.now()+900000});return items;
}
