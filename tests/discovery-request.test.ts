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
