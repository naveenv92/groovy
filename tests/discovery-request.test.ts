import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discoveryPodcasts} from '../src/discovery-request';
test('browser uses proxied charts and direct lookup without attempting known blocked requests',async()=>{
 const original=globalThis.fetch;const hits:string[]=[];
 globalThis.fetch=async(input)=>{
  const url=String(input);if(url.startsWith('/api/discovery-cache'))return Response.json({fresh:false,refreshToken:'test',items:null});hits.push(url);
  if(url==='/api/trending')return Response.json({error:'Apple Podcasts returned HTTP 403.'},{status:502});
  if(url.startsWith('https://rss.'))throw new TypeError('CORS');
  if(url==='/api/apple-chart')return Response.json({feed:{results:[{id:'1'}]}});
  if(url.startsWith('https://itunes.apple.com/lookup?'))return Response.json({results:[{collectionId:1,collectionName:'Show',feedUrl:'https://example.org/rss'}]});
  throw new Error('Unexpected request');
 };
 try{const items=await discoveryPodcasts('');assert.equal(items[0].title,'Show');assert.equal(hits.length,2);assert.equal(hits[0],'/api/apple-chart');assert(hits[1].startsWith('https://itunes.apple.com/lookup?'));await discoveryPodcasts('');assert.equal(hits.length,2);}finally{globalThis.fetch=original;}
});

test('discovery uses Podcast Index as the final fallback and identifies its source',async()=>{
 const original=globalThis.fetch;const hits:string[]=[];
 globalThis.fetch=async(input)=>{
  const url=String(input);if(url.startsWith('/api/discovery-cache'))return Response.json({fresh:false,refreshToken:'test',items:null});hits.push(url);
  if(url==='/api/apple-chart?category=Science')return Response.json({error:'Apple Podcasts returned HTTP 403.'},{status:502});
  if(url==='/api/trending-index?category=Science')return Response.json([{url:'https://example.org/rss',title:'Science',author:'',artwork:''}]);
  throw new Error('Unexpected request');
 };
 try{const items=await discoveryPodcasts('Science');assert.equal(items[0].source,'podcastindex');assert.equal(hits.length,2);}finally{globalThis.fetch=original;}
});

test('search prefers Apple and falls back on errors or empty usable results',async()=>{
 const {searchPodcasts}=await import('../src/discovery-request');
 const original=globalThis.fetch;let fallback=0,mode='success';
 globalThis.fetch=async(input)=>{
  const url=String(input);if(url.startsWith('/api/discovery-cache'))return Response.json({fresh:false,refreshToken:'test',items:null});
  if(url.startsWith('/api/search?')){fallback++;return Response.json([{url:'https://example.org/index',title:'Index',author:'',artwork:''}]);}
  const parsed=new URL(url);assert.equal(parsed.hostname,'itunes.apple.com');assert.equal(parsed.searchParams.get('term'),'science & history');assert.equal(parsed.searchParams.get('entity'),'podcast');
  if(mode==='error')throw new TypeError('Network error');
  return Response.json({results:mode==='empty'?[{collectionName:'No public feed'}]:[{collectionName:'Apple',feedUrl:'https://example.org/apple'}]});
 };
 try{
  assert.equal((await searchPodcasts('science & history'))[0].title,'Apple');assert.equal(fallback,0);
  mode='error';assert.equal((await searchPodcasts('science & history'))[0].title,'Index');
  mode='empty';assert.equal((await searchPodcasts('science & history'))[0].title,'Index');assert.equal(fallback,2);
 }finally{globalThis.fetch=original;}
});

test('discovery persists category results for a day and deduplicates concurrent fetches',async()=>{
 const originalFetch=globalThis.fetch,originalNow=Date.now,originalStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 let now=originalNow(),calls=0;
 const stored=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>stored.get(key)||null,setItem:(key:string,value:string)=>stored.set(key,value)}});
 Date.now=()=>now;
 globalThis.fetch=async(input)=>{if(String(input).startsWith('/api/discovery-cache'))return Response.json({fresh:false,refreshToken:'test',items:null});calls++;return String(input).startsWith('/api/apple-chart')?Response.json({feed:{entry:[{id:{attributes:{'im:id':'99'}}}]}}):Response.json({results:[{collectionId:99,collectionName:'Cached',feedUrl:'https://example.org/rss'}]});};
 try{
  await Promise.all([discoveryPodcasts('News'),discoveryPodcasts('News')]);assert.equal(calls,2);
  assert(stored.has('groovy.discover.v1.us:News'));
  now+=23*3600000;await discoveryPodcasts('News');assert.equal(calls,2);
  now+=2*3600000;await discoveryPodcasts('News');assert.equal(calls,4);
  stored.set('groovy.discover.v1.us:Business',JSON.stringify({expires:now+86400000,items:[{url:'https://example.org/stored',title:'Persisted',author:'',artwork:'',description:'',source:'apple'}]}));
  assert.equal((await discoveryPodcasts('Business'))[0].title,'Persisted');assert.equal(calls,4);
 }finally{globalThis.fetch=originalFetch;Date.now=originalNow;if(originalStorage)Object.defineProperty(globalThis,'localStorage',originalStorage);else Reflect.deleteProperty(globalThis,'localStorage');}
});

test('fresh shared discovery results avoid Apple requests entirely',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input)=>{calls++;assert.equal(String(input),'/api/discovery-cache?category=Sports');return Response.json({fresh:true,items:[{url:'https://example.org/rss',title:'Shared show',author:'',artwork:'',description:'',source:'apple'}]});};
 try{assert.equal((await discoveryPodcasts('Sports'))[0].title,'Shared show');assert.equal(calls,1);}finally{globalThis.fetch=original;}
});
