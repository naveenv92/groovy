import React, {useEffect,useState} from 'react';
import { discoveryPodcasts } from './discovery-request';
import { discoveryCategories } from './discovery-categories';
import type { Podcast } from './types';

export function Discover({category,onCategory,renderPodcast}:{category:string;onCategory:(category:string)=>void;renderPodcast:(podcast:Podcast & {description:string})=>React.ReactNode}) {
  const [podcasts,setPodcasts]=useState<(Podcast & {description:string})[]>([]);
  const [source,setSource]=useState('apple');
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    let cancelled=false;
    setLoading(true);setError('');setPodcasts([]);
    discoveryPodcasts(category)
      .then(results=>{if(!cancelled){setPodcasts(results);setSource(results[0]?.source||'apple');}})
      .catch(e=>{if(!cancelled)setError(e.message);})
      .finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;};
  },[category,retry]);
  return <section className="discovery" aria-labelledby="discovery-title">
    <div className="category-chips" role="group" aria-label="Browse podcast categories">
      {['',...discoveryCategories].map(value=><button key={value} className="secondary" aria-pressed={category===value} onClick={()=>onCategory(value)}>{value||'All categories'}</button>)}
    </div>
    <div className="section-heading"><h2 id="discovery-title">{category?`Popular in ${category}`:'Popular now'}</h2></div>
    <p className="fine discovery-source">{source==='podcastindex'?'Trending on Podcast Index · English-language shows':'Popular on Apple Podcasts · US'}</p>
    {loading?<p className="loading" role="status">Finding something good…</p>:error?<div className="error" role="alert">{error} <button className="secondary" onClick={()=>setRetry(value=>value+1)}>Retry</button></div>:podcasts.length?<div className="podcast-grid discovery-grid">{podcasts.map(renderPodcast)}</div>:<p className="muted" role="status">No charting podcasts in this category right now. Try another category.</p>}
  </section>;
}
