const genres:Record<string,number>={'True Crime':1488,History:1487,Comedy:1303,Technology:1318,Business:1321,Science:1533,News:1489,Sports:1545};
export const appleChartUrl=(category:string)=>category?`https://itunes.apple.com/us/rss/toppodcasts/limit=20/genre=${genres[category]}/json`:'https://rss.marketingtools.apple.com/api/v2/us/podcasts/top/20/podcasts.json';
export async function loadApplePodcasts(category:string,get:(url:string)=>Promise<any>) {
  const chart=await get(appleChartUrl(category));
  const entries=category?chart.feed?.entry:chart.feed?.results;
  if(!Array.isArray(entries))throw new Error('Apple Podcasts returned an invalid chart.');
  const ids=entries.map((entry:any)=>String(category?entry.id?.attributes?.['im:id']:entry.id)).filter((id:string)=>/^\d+$/.test(id));
  if(!ids.length)return [];
  const lookup=await get(`https://itunes.apple.com/lookup?id=${ids.join(',')}&entity=podcast&country=us`);
  if(!Array.isArray(lookup.results))throw new Error('Apple Podcasts returned an invalid lookup response.');
  const byId=new Map(lookup.results.filter((show:any)=>show&&typeof show.feedUrl==='string'&&show.feedUrl).map((show:any)=>[String(show.collectionId||show.trackId),show]));
  return ids.flatMap((id:string)=>{
    const show:any=byId.get(id);
    return show?[{url:show.feedUrl,title:show.collectionName||show.trackName||'Untitled podcast',author:show.artistName||'',artwork:show.artworkUrl600||show.artworkUrl100||'',description:''}]:[];
  });
}
