import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discoveryPodcasts} from '../src/discovery-request';
test('browser uses proxied charts and direct lookup without attempting known blocked requests',async()=>{
 const original=globalThis.fetch;const hits:string[]=[];
 globalThis.fetch=async(input)=>{
  const url=String(input);hits.push(url);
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
  const url=String(input);hits.push(url);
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
  const url=String(input);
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
