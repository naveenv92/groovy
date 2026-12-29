import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatListeningTime, listeningStats } from '../src/stats';

test('listening time rounds to minutes and carries into hours and days', () => {
  assert.equal(formatListeningTime(0), '0 minutes');
  assert.equal(formatListeningTime(29), '0 minutes');
  assert.equal(formatListeningTime(30), '1 minute');
  assert.equal(formatListeningTime(300), '5 minutes');
  assert.equal(formatListeningTime(3599), '1 hour, 0 minutes');
  assert.equal(formatListeningTime(86399), '1 day, 0 minutes');
  assert.equal(formatListeningTime(93780), '1 day, 2 hours, 3 minutes');
});

test('stats sum all progress and count only completed episodes, reflecting resets', () => {
  assert.deepEqual(listeningStats({}, {}), {time: '0 minutes', episodes: 0, mostPopular: null});
  assert.deepEqual(listeningStats({one: 90, two: 60, three: 30}, {one: true, two: false, three: true}), {time: '3 minutes', episodes: 2, mostPopular: null});
  assert.deepEqual(listeningStats({one: 0, two: 60, three: 30}, {one: false, two: false, three: true}), {time: '2 minutes', episodes: 1, mostPopular: null});
});

test('most popular sums listening time including unfinished episodes and breaks ties by title', () => {
  const a={url:'https://example.com/a',title:'Alpha',author:'',artwork:''};
  const b={...a,url:'https://example.com/b',title:'Beta'};
  const podcasts={one:a,two:b,three:b,four:a};
  assert.equal(listeningStats({one:1000,two:60,three:60}, {one:false,two:true,three:true}, podcasts).mostPopular,'Alpha');
  assert.equal(listeningStats({one:100,two:60,three:60}, {}, podcasts).mostPopular,'Beta');
  assert.equal(listeningStats({one:120,two:60,three:60}, {}, podcasts).mostPopular,'Alpha');
  assert.equal(listeningStats({one:0,missing:500}, {one:true}, podcasts).mostPopular,null);
});

test('history separates completed episodes from unfinished progress and excludes untouched entries',async()=>{
  const {historyByStatus}=await import('../src/stats');
  const entry=(id:string,position:number,completed:boolean)=>({episode:{id,title:id,audio:'https://example.org/audio',artwork:'',description:'',date:'',duration:100},podcast:{url:'https://example.org/rss',title:'Show',author:'',artwork:''},position,completed,updatedAt:1});
  const history=[entry('finished',100,true),entry('started',12,false),entry('untouched',0,false),entry('marked',0,true)];
  assert.deepEqual(historyByStatus(history,'progress').map(item=>item.episode.id),['started']);
  assert.deepEqual(historyByStatus(history,'listened').map(item=>item.episode.id),['finished','marked']);
  assert.equal(history.length,4);
});

test('history search matches titles and podcast names within the selected status',async()=>{
 const {historyByStatus}=await import('../src/stats');
 const episode={id:'a',title:'A Story',audio:'',artwork:'',description:'',date:'',duration:100};
 const podcast={url:'https://example.org/rss',title:'Daily Science',author:'',artwork:''};
 const history=[{episode,podcast,position:10,completed:false,updatedAt:1},{episode:{...episode,id:'b'},podcast,position:100,completed:true,updatedAt:2}];
 assert.equal(historyByStatus(history,'progress',' STORY ').length,1);
 assert.equal(historyByStatus(history,'listened','science')[0].episode.id,'b');
 assert.equal(historyByStatus(history,'progress','missing').length,0);
});
