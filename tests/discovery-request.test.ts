import {test} from 'node:test';
import assert from 'node:assert/strict';
import {discoveryPodcasts} from '../src/discovery-request';
test('blocked Worker lookup falls back to client lookup and proxies a chart without CORS',async()=>{
 const original=globalThis.fetch;const hits:string[]=[];
 globalThis.fetch=async(input)=>{
  const url=String(input);hits.push(url);
  if(url==='/api/trending')return Response.json({error:'Apple Podcasts returned HTTP 403.'},{status:502});
  if(url.startsWith('https://rss.'))throw new TypeError('CORS');
  if(url==='/api/apple-chart')return Response.json({feed:{results:[{id:'1'}]}});
  if(url.startsWith('https://itunes.apple.com/lookup?'))return Response.json({results:[{collectionId:1,collectionName:'Show',feedUrl:'https://example.org/rss'}]});
  throw new Error('Unexpected request');
 };
 try{const items=await discoveryPodcasts('');assert.equal(items[0].title,'Show');assert.equal(hits.length,4);await discoveryPodcasts('');assert.equal(hits.length,4);}finally{globalThis.fetch=original;}
});
