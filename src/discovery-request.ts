import {CapacitorHttp} from '@capacitor/core';
import {api,nativeIOS} from './api';
import {loadApplePodcasts} from './apple-podcasts';
const cache=new Map<string,{expires:number;items:Awaited<ReturnType<typeof loadApplePodcasts>>}>();
export async function discoveryPodcasts(category:string) {
  const previous=cache.get(category);
  if(previous&&previous.expires>Date.now())return previous.items;
  const query=category?`?category=${encodeURIComponent(category)}`:'';
  let items;
  try{items=await api<Awaited<ReturnType<typeof loadApplePodcasts>>>(`trending${query}`);}
  catch(error){
    if(!(error instanceof Error)||!error.message.includes('Apple Podcasts'))throw error;
    items=await loadApplePodcasts(category,async url=>{
      try{
        if(nativeIOS){const response=await CapacitorHttp.get({url,headers:{Accept:'application/json','Accept-Language':'en-US,en;q=0.9'},connectTimeout:15000,readTimeout:15000});if(response.status!==200)throw new Error(`Apple Podcasts returned HTTP ${response.status}.`);return typeof response.data==='string'?JSON.parse(response.data):response.data;}
        const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw new Error(`Apple Podcasts returned HTTP ${response.status}.`);
        return await response.json();
      }catch(error){
        // Apple's marketing chart endpoint may lack browser CORS headers.
        if(!url.includes('/lookup?'))return api(`apple-chart${query}`);
        throw error;
      }
    });
  }
  cache.set(category,{items,expires:Date.now()+900000});return items;
}
