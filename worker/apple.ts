import { fetchLimited,fail,HttpError } from './lib';
const genres:Record<string,number>={'True Crime':1488,History:1487,Comedy:1303,Technology:1318,Business:1321,Science:1533,News:1489,Sports:1545};
export async function applePodcasts(category:string) {
  const get=async(url:string)=>{
    try{return JSON.parse(await fetchLimited(url,{'User-Agent':'Groovy/1.0 (https://groovy.naveen-venkatesan.workers.dev)','Accept':'application/json','Accept-Language':'en-US,en;q=0.9'}));}
    catch(error){if(error instanceof HttpError)fail(502,error.message.replace('The publisher','Apple Podcasts'));throw error;}
  };
  const chart=await get(category?`https://itunes.apple.com/us/rss/toppodcasts/limit=20/genre=${genres[category]}/json`:'https://rss.marketingtools.apple.com/api/v2/us/podcasts/top/20/podcasts.json');
  const entries=category?chart.feed?.entry:chart.feed?.results;
  if(!Array.isArray(entries))fail(502,'Apple Podcasts returned an invalid chart.');
  const ids=entries.map((entry:any)=>String(category?entry.id?.attributes?.['im:id']:entry.id)).filter((id:string)=>/^\d+$/.test(id));
  if(!ids.length)return [];
  const lookup=await get(`https://itunes.apple.com/lookup?id=${ids.join(',')}&entity=podcast&country=us`);
  if(!Array.isArray(lookup.results))fail(502,'Apple Podcasts returned an invalid lookup response.');
  const byId=new Map(lookup.results.filter((show:any)=>show&&typeof show.feedUrl==='string'&&show.feedUrl).map((show:any)=>[String(show.collectionId||show.trackId),show]));
  return ids.flatMap((id:string)=>{
    const show:any=byId.get(id);
    return show?[{url:show.feedUrl,title:show.collectionName||show.trackName||'Untitled podcast',author:show.artistName||'',artwork:show.artworkUrl600||show.artworkUrl100||'',description:''}]:[];
  });
}
