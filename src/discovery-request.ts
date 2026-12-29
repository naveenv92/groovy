import {CapacitorHttp} from '@capacitor/core';
import {api,nativeIOS} from './api';
import type {Podcast} from './types';
import {loadApplePodcasts} from './apple-podcasts';
const cache=new Map<string,{expires:number;items:(Awaited<ReturnType<typeof loadApplePodcasts>>[number]&{source:string})[]}>();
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
  let source='apple';
  try{
  if(!nativeIOS)items=await clientLoad();
  else{
    try{items=await api<Awaited<ReturnType<typeof loadApplePodcasts>>>(`trending${query}`);}
    catch(error){
      items=await clientLoad();
    }
  }
  if(!items.length)throw new Error('No Apple results');
  }catch{items=(await api<Podcast[]>(`trending-index${query}`)).map(item=>({...item,description:''}));source='podcastindex';}
  const sourced=items.map(item=>({...item,source}));
  cache.set(category,{items:sourced,expires:Date.now()+900000});return sourced;
}

export async function searchPodcasts(query:string):Promise<Podcast[]> {
  const term=query.trim();
  if(term.length<2||term.length>100)throw new Error('Enter 2–100 characters to search.');
  try{
    const url=`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=podcast&entity=podcast&country=us&limit=30`;
    let data;
    if(nativeIOS){
      const response=await CapacitorHttp.get({url,headers:{Accept:'application/json','Accept-Language':'en-US,en;q=0.9'},connectTimeout:15000,readTimeout:15000});
      if(response.status!==200)throw new Error('Apple search failed');
      data=typeof response.data==='string'?JSON.parse(response.data):response.data;
    }else{
      const response=await fetch(url,{credentials:'omit',signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('Apple search failed');
      data=await response.json();
    }
    if(!Array.isArray(data.results))throw new Error('Invalid Apple results');
    const items:Podcast[]=data.results.filter((item:any)=>item&&typeof item.feedUrl==='string'&&item.feedUrl).map((item:any)=>({url:item.feedUrl,title:item.collectionName||item.trackName||'Untitled podcast',author:item.artistName||'',artwork:item.artworkUrl600||item.artworkUrl100||''}));
    if(items.length)return items;
  }catch{/* Podcast Index is the final provider when Apple is unavailable. */}
  return api<Podcast[]>(`search?q=${encodeURIComponent(term)}`);
}
