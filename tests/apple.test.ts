import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applePodcasts} from '../worker/apple';
test('Apple charts resolve RSS feeds in chart order, support categories, and skip missing feeds',async()=>{
 const original=globalThis.fetch;const hits:string[]=[];
 globalThis.fetch=async(input)=>{
   const url=String(input);if(url.includes('cloudflare-dns.com'))return Response.json({Answer:[{type:1,data:'1.1.1.1'}]});hits.push(url);
   if(url.includes('/lookup?'))return Response.json({results:[{collectionId:2,collectionName:'Two',feedUrl:'https://example.org/two'},{collectionId:1,collectionName:'One',feedUrl:'https://example.org/one'},{collectionId:3}]});
   if(url.includes('/rss/'))return Response.json({feed:{entry:[{id:{attributes:{'im:id':'1'}}},{id:{attributes:{'im:id':'2'}}}]}});
   return Response.json({feed:{results:[{id:'1'},{id:'2'},{id:'3'}]}});
 };
 try{
   const all=await applePodcasts('');assert.deepEqual(all.map(show=>show.title),['One','Two']);
   assert.equal(all[0].url,'https://example.org/one');assert(hits[0].includes('rss.marketingtools.apple.com'));assert(hits[1].includes('id=1,2,3'));
   await applePodcasts('True Crime');assert(hits[2].includes('genre=1488'));
   globalThis.fetch=async(input)=>String(input).includes('cloudflare-dns.com')?Response.json({Answer:[{type:1,data:'1.1.1.1'}]}):Response.json({feed:{}});
   await assert.rejects(()=>applePodcasts(''),/invalid chart/);
 }finally{globalThis.fetch=original;}
});
