import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Account, Episode, Feed, Podcast, Settings, Playback, ListeningHistory, EpisodeList } from './types';
import './style.css';
import { filterEpisodes, sortEpisodes } from './episodes';
import { listeningStats, historyByStatus } from './stats';
import { mediaArtwork } from './media-artwork';
import { seekPosition, playbackSpeed, findResume, playbackSnapshot, loadPaused } from './playback';

import { api, nativeIOS, nativeBridge } from './api';
import { createAudioEngine } from './audio-engine';
import { SkipRoller } from './skip-roller';
import { Discover } from './discover';
import { searchPodcasts } from './discovery-request';
import { beginBackSwipe } from './back-swipe';
import { bindPlayerSwipe } from './player-swipe';
if(nativeIOS)document.documentElement.classList.add('native-ios');
const clock = (seconds: number) => { const n = Math.floor(Number.isFinite(seconds) ? Math.max(0,seconds) : 0); return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`; };
const minutes = (seconds: number) => seconds ? `${Math.round(seconds/60)} min` : '';
function Icon({name,size=22}: {name:string;size?:number}) {
  const paths: Record<string,React.ReactNode> = {
    star:<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>,
    bookmark:<path d="M6 3h12v18l-6-4-6 4Z"/>,
    queue:<><path d="M3 5h15M3 10h15M3 15h7M17 14v8M13 18h8"/></>,
    caret:<path d="m5 15 7-7 7 7"/>,
    more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    tiles:<><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    list:<path d="M4 6h16M4 12h16M4 18h16"/>,
    graph:<path d="M4 3v17h17M7 14l4-5 4 3 5-7"/>,
    knob:<><circle cx="12" cy="12" r="7"/><path d="m12 12 3-4M4 4 2.5 2.5M12 2V0.5M20 4l1.5-1.5M2 12H.5M22 12h1.5"/></>,
    mic:<><rect x="7" y="2" width="10" height="14" rx="5"/><path d="M7 6h4m2 0h4M7 10h4m2 0h4M4 11v1a8 8 0 0 0 16 0v-1M12 20v2m-4 0h8"/></>,
    play:<path d="m9 5 11 7-11 7Z"/>,pause:<><path d="M8 5v14M16 5v14"/></>,search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,library:<><path d="M4 4v16M9 4v16M14 5l5-1 3 15-5 1Z"/></>,plus:<path d="M12 5v14M5 12h14"/>,check:<path d="m5 12 4 4L19 6"/>,arrow:<path d="m14 5-7 7 7 7"/>,wave:<><path d="M4 10v4M8 5v14M12 8v8M16 3v18M20 9v6"/></>,settings:<><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></>,logout:<><path d="M9 4H4v16h5M13 12h9m-4-4 4 4-4 4"/></>,back:<><path d="M5.64 5.64A9 9 0 1 1 3 12M5.64 1.64v4h4"/></>,forward:<><path d="M18.36 5.64A9 9 0 1 0 21 12M18.36 1.64v4h-4"/></>,close:<path d="m6 6 12 12M6 18 18 6"/>,headphones:<><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/></>,link:<><path d="m10 13 4-4M9 16l-2 2a4 4 0 0 1-5-5l4-4a4 4 0 0 1 6 0m0 6a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.wave}</svg>;
}
function Art({src,title,small=false}:{src:string;title:string;small?:boolean}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  return <div className={`art ${small?'small':''}`}>{src&&!failed?<img src={src} alt={`${title} artwork`} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Icon name="wave" size={small?25:54}/>}</div>;
}
function PodcastActions({podcast,disabled,onUnfollow}:{podcast:Podcast;disabled:boolean;onUnfollow:()=>void}) {
  const details=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const close=(event:PointerEvent)=>{if(details.current&&!details.current.contains(event.target as Node))details.current.open=false;};
    document.addEventListener('pointerdown',close);
    return()=>document.removeEventListener('pointerdown',close);
  },[]);
  return <details ref={details} className="podcast-actions" name="podcast-actions" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}><summary aria-label={`Options for ${podcast.title}`}><Icon name="more" size={22}/></summary><div><button disabled={disabled} onClick={()=>{if(details.current)details.current.open=false;onUnfollow();}}>Unfollow</button></div></details>;
}
function SpeedSlider({speed}:{speed:number}) {
  const [value,setValue]=useState(speed);
  return <label className="speed-slider"><span className="speed-slider-heading">Playback speed <output>{value}×</output></span><input name="speed" type="range" min="0.5" max="2" step="0.25" value={value} aria-valuetext={`${value} times normal speed`} onChange={e=>setValue(Number(e.target.value))} style={{'--speed-fill':`${(value-.5)/1.5*100}%`} as React.CSSProperties}/><span className="speed-stops" aria-hidden="true">{[.5,.75,1,1.25,1.5,1.75,2].map(speed=><span key={speed} className={speed===value?'selected':''}>{speed}×</span>)}</span></label>;
}
function App() {
  const [account,setAccount]=useState<Account|null>(null),[boot,setBoot]=useState(true),[password,setPassword]=useState('');
  const [searched,setSearched]=useState(false);
  const [libraryTab,setLibraryTab]=useState(()=>{try{return localStorage.getItem('groovy.libraryTab')==='episodes'?'episodes':'following';}catch{return 'following';}});
  const [notice,setNotice]=useState('');
  const [undoPlayed,setUndoPlayed]=useState<{playback:Playback;position:number;completed:boolean}|null>(null);
  const [undoRemoval,setUndoRemoval]=useState<{kind:EpisodeList;playback:Playback;position:number}|null>(null);
  useEffect(()=>{try{localStorage.setItem('groovy.libraryTab',libraryTab);}catch{}},[libraryTab]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>{setNotice('');setUndoRemoval(null);setUndoPlayed(null);},undoRemoval||undoPlayed?8000:2500);return()=>clearTimeout(timer);},[notice,undoRemoval,undoPlayed]);
  const [collection,setCollection]=useState<EpisodeList>('later');
  const [collectionQuery,setCollectionQuery]=useState(''),[collectionPage,setCollectionPage]=useState(1);
  const [groupFavorites,setGroupFavorites]=useState(()=>{try{return localStorage.getItem('groovy.groupFavorites')!=='false';}catch{return true;}});
  const [collectionResult,setCollectionResult]=useState<{items:Playback[];total:number;counts?:Record<string,number>}>({items:[],total:0});
  const [collectionLoading,setCollectionLoading]=useState(false),[collectionError,setCollectionError]=useState('');
  const [collapsedPodcasts,setCollapsedPodcasts]=useState<string[]>([]);
  useEffect(()=>{try{localStorage.setItem('groovy.groupFavorites',String(groupFavorites));}catch{}},[groupFavorites]);

  const fromCollection=useRef(false);
  const [discoveryCategory,setDiscoveryCategory]=useState('');
  const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
  const [oldestFirst,setOldestFirst]=useState(false);
  const [visibleEpisodes,setVisibleEpisodes]=useState(50);
  const [visibleHistory,setVisibleHistory]=useState(50);
  const [historyOpen,setHistoryOpen]=useState(false);
  const [historyStatus,setHistoryStatus]=useState<'progress'|'listened'>('progress');
  const [historyQuery,setHistoryQuery]=useState('');
  const filteredHistory=historyByStatus(account?.history||[],historyStatus,historyQuery);
  const [episodeQuery,setEpisodeQuery]=useState('');
  const [appliedEpisodeQuery,setAppliedEpisodeQuery]=useState('');
  useEffect(()=>{
    if(episodeQuery===appliedEpisodeQuery)return;
    const timer=window.setTimeout(()=>{setAppliedEpisodeQuery(episodeQuery);setVisibleEpisodes(50);},200);
    return()=>window.clearTimeout(timer);
  },[episodeQuery,appliedEpisodeQuery]);
  const libraryList=account?.libraryView==='list';
  async function setLibraryView(libraryView:'tiles'|'list') {
    await action(async()=>{
      await api('settings','PUT',{libraryView});
      setAccount(a=>a?{...a,libraryView}:a);
    });
  }
  const [descriptionExpanded,setDescriptionExpanded]=useState(false);
  const [selectedEpisode,setSelectedEpisode]=useState<Episode|null>(null);
  const episodeListScroll=useRef(0);
  const [playerExpanded,setPlayerExpanded]=useState(false);
  const [view,setView]=useState<'library'|'discover'|'stats'>('library'),[query,setQuery]=useState(''),[rss,setRss]=useState(''),[results,setResults]=useState<Podcast[]>([]);
  const [failedFeed,setFailedFeed]=useState<{podcast:Podcast;message:string}|null>(null);
  const [feed,setFeed]=useState<Feed|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[settingsOpen,setSettingsOpen]=useState<false|'speed'|'all'>(false);
  const [current,setCurrent]=useState<{episode:Episode;podcast:Podcast}|null>(null),[playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[duration,setDuration]=useState(0),[buffering,setBuffering]=useState(false);
  const audio=useRef(useMemo(createAudioEngine,[])),accountRef=useRef(account),currentRef=useRef(current),restore=useRef(0),feedRequest=useRef(0),lastSave=useRef(0),playbackRevision=useRef(0);
  accountRef.current=account; currentRef.current=current;
  useEffect(()=>{
    if(!nativeIOS)return;
    const queueError=nativeBridge.addListener('queueError',event=>setError(event.message));
    const listener=nativeBridge.addListener('progressSyncError',event=>setError(`Listening progress could not sync: ${event.message} It is saved on this device for retry.`));
    return()=>{void queueError.then(handle=>handle.remove());void listener.then(handle=>handle.remove());};
  },[]);
  useEffect(()=>{api<Account>('me').then(setAccount).catch(e=>{if(e.message!=='Please sign in.')setError(e.message);}).finally(()=>setBoot(false));},[]);
  async function restoreSession(next:Account,cancelled=()=>false,revision=playbackRevision.current) {
    const active=await audio.current.restoreActive?.();
    const saved=await findResume(next.resume,url=>api<Feed>(`feed?url=${encodeURIComponent(url)}`),active);
    if(cancelled()||revision!==playbackRevision.current||accountRef.current?.accountId!==next.accountId)return;
    const keepNative=!!(active?.item&&(active.playing||active.unsynced));
    if(nativeIOS&&!keepNative&&!audio.current.paused)return;
    if(!nativeIOS&&currentRef.current)return;
    if(!saved){if(nativeIOS&&currentRef.current)dismissPlayer();return;}
    const item={episode:saved.episode,podcast:saved.podcast};
    currentRef.current=item;setCurrent(item);setPosition(saved.position);setDuration(saved.episode.duration);setPlaying(!!saved.playing);
    if(keepNative)return;
    restore.current=nativeIOS?0:saved.position;
    audio.current.configure?.(item,next.settings.skipBack,next.settings.skipForward,saved.position);
    loadPaused(audio.current,item,playbackSpeed(next,item.podcast.url));
    if(!nativeIOS&&'mediaSession' in navigator)navigator.mediaSession.playbackState='paused';
  }
  useEffect(()=>{
    if(boot||!account)return;
    let cancelled=false;
    void restoreSession(account,()=>cancelled).catch(e=>{if(!cancelled)setError((e as Error).message);});
    return()=>{cancelled=true;};
  },[boot,!!account]);
  useEffect(()=>{
    if(!nativeIOS)return;
    let refreshing=false,cancelled=false;
    const listener=nativeBridge.addListener('foreground',()=>{
      const previous=accountRef.current;
      if(!previous||refreshing)return;
      const revision=playbackRevision.current;
      refreshing=true;
      void api<Account>('me').then(async next=>{
        if(cancelled||accountRef.current?.accountId!==previous.accountId||revision!==playbackRevision.current)return;
        accountRef.current=next;setAccount(next);
        await restoreSession(next,()=>cancelled,revision);
      }).catch(e=>{if(!cancelled)setError((e as Error).message);}).finally(()=>{refreshing=false;});
    });
    return()=>{cancelled=true;void listener.then(handle=>handle.remove());};
  },[]);
  async function action(work:()=>Promise<void>) { setBusy(true);setError('');try {await work();}catch(e){setError((e as Error).message);}finally{setBusy(false);} }
  async function refresh() { const next=await api<Account>('me');accountRef.current=next;setAccount(next); }
  useLayoutEffect(()=>{
    if(feed)window.scrollTo(0,0);
  },[feed]);
  async function openFeed(podcast:Podcast) {
    setHistoryOpen(false);
    fromCollection.current=false;
    const request=++feedRequest.current;setBusy(true);setError('');setFailedFeed(null);setFeed(null);setSelectedEpisode(null);
    try { const result=await api<Feed>(`feed?url=${encodeURIComponent(podcast.url)}`);if(request===feedRequest.current){setFeed(result);setSelectedEpisode(null);setOldestFirst(false);setVisibleEpisodes(50);setEpisodeQuery('');setAppliedEpisodeQuery('');setDescriptionExpanded(false);} }
    catch(e){if(request===feedRequest.current)setFailedFeed({podcast,message:(e as Error).message});}
    finally {if(request===feedRequest.current)setBusy(false);}
  }
  async function unfollow(podcast:Podcast) {
    await action(async()=>{
      await api('subscriptions','DELETE',{url:podcast.url});
      await refresh();
      if(failedFeed?.podcast.url===podcast.url)changeView('library');
    });
  }
  function findReplacement(podcast:Podcast) {
    changeView('discover');setQuery(podcast.title.slice(0,100));setResults([]);setSearched(false);
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('.search-form input')?.focus());
  }
  async function subscribe(podcast:Podcast) {
    await action(async()=>{await api('subscriptions',subscribed(podcast.url)?'DELETE':'POST',{url:podcast.url});await refresh();});
  }
  async function signOut() {
    playbackRevision.current++;
    await action(async()=>{
      await saveProgress();audio.current?.pause();await api('logout','POST',{});
      currentRef.current=null;setCurrent(null);setAccount(null);setUndoRemoval(null);setUndoPlayed(null);setNotice('');setSettingsOpen(false);setPlayerExpanded(false);
      setFeed(null);setFailedFeed(null);setSelectedEpisode(null);setResults([]);setQuery('');setRss('');setSearched(false);
      if(!nativeIOS&&'mediaSession'in navigator){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}
    });
  }
  const subscribed=(url:string)=>account?.subscriptions.some(p=>p.url===url);
  function updateEpisodeProgress(id:string,position:number,completed:boolean,playback?:Playback) {
    const a=accountRef.current;if(!a)return;
    const item=playback||(currentRef.current?.episode.id===id?currentRef.current:undefined);
    const history=(a.history||[]).filter(entry=>entry.episode.id!==id);
    if(item&&(position>0||completed))history.unshift({...playbackSnapshot(item,item.episode.duration),position,completed,updatedAt:Date.now()});
    const next={...a,history,progress:{...a.progress,[id]:position},completed:{...a.completed,[id]:completed},episodePodcasts:item?{...a.episodePodcasts,[id]:item.podcast}:a.episodePodcasts};
    accountRef.current=next;setAccount(next);
  }
  async function markEpisode(episode:Episode,podcast:Podcast) {
    playbackRevision.current++;
    await action(async()=>{
      const completed=!accountRef.current?.completed?.[episode.id];
      if(currentRef.current?.episode.id===episode.id){audio.current?.pause();await saveProgress();}
      const previous={playback:{episode,podcast},position:accountRef.current?.progress[episode.id]||0,completed:!!accountRef.current?.completed?.[episode.id]};
      const position=completed?episode.duration||accountRef.current?.progress[episode.id]||0:0;
      await api('progress','PUT',{id:episode.id,position,completed,playback:playbackSnapshot({episode,podcast},episode.duration)});
      updateEpisodeProgress(episode.id,position,completed,{episode,podcast});
      setUndoRemoval(null);setUndoPlayed(previous);setNotice(completed?'Marked played':'Marked unplayed');
      if(currentRef.current?.episode.id===episode.id)dismissPlayer();
    });
  }
  useEffect(()=>{
    if(!account||view!=='library'||libraryTab!=='episodes'||feed)return;
    let cancelled=false;
    setCollectionLoading(true);setCollectionError('');
    const timer=setTimeout(()=>{
      void api<{items:Playback[];total:number}>(`episode-lists?kind=${collection}&page=${collectionPage}&q=${encodeURIComponent(collectionQuery)}${collection==='favorites'&&groupFavorites?'&group=podcast':''}`)
        .then(result=>{if(!cancelled){if(collectionPage>1&&!result.items.length){setCollectionPage(value=>value-1);return;}setCollectionResult(result);}})
        .catch(e=>{if(!cancelled)setCollectionError(e.message);})
        .finally(()=>{if(!cancelled)setCollectionLoading(false);});
    },200);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[account,view,libraryTab,feed,collection,collectionPage,collectionQuery,groupFavorites]);
  async function changeEpisodeList(kind:EpisodeList,episode:Episode,podcast:Podcast,first=false) {
    await action(async()=>{
      const exists=accountRef.current?.episodeLists?.[kind]?.some(item=>item.episode.id===episode.id);
      const result=await api<{removed?:{playback:Playback;position:number}|null}>('episode-lists',first?'POST':exists?'DELETE':'PUT',first||exists?{kind,id:episode.id}:{kind,playback:{...playbackSnapshot({episode,podcast},episode.duration),episode:{...episode,description:episode.description.slice(0,4000)}}});
      setUndoPlayed(null);
      setUndoRemoval(result.removed?{kind,...result.removed}:null);
      await refresh();
      setNotice(first?'Moved to play next':`${exists?'Removed from':'Added to'} ${kind==='favorites'?'Favorites':kind==='later'?'Saved':'Queue'}`);
    });
  }
  async function undoEpisodeRemoval() {
    if(undoPlayed){
      const previous=undoPlayed;
      await action(async()=>{
        playbackRevision.current++;
        if(currentRef.current?.episode.id===previous.playback.episode.id){audio.current.pause();await saveProgress();dismissPlayer();}
        await api('progress','PUT',{id:previous.playback.episode.id,position:previous.position,completed:previous.completed,playback:playbackSnapshot(previous.playback,previous.playback.episode.duration)});
        updateEpisodeProgress(previous.playback.episode.id,previous.position,previous.completed,previous.playback);
        setUndoPlayed(null);setNotice('Listening status restored');
      });
      return;
    }
    const removed=undoRemoval;
    if(!removed)return;
    await action(async()=>{
      await api('episode-lists','PUT',{kind:removed.kind,playback:removed.playback,restorePosition:removed.position});
      setUndoRemoval(null);setNotice('Episode restored');await refresh();
    });
  }
  function episodeActions(episode:Episode,podcast:Podcast) {
    return <div className="episode-actions" role="group" aria-label={`Episode actions: ${episode.title}`}>
      <button className="episode-action episode-mark" title={account?.completed?.[episode.id]?'Mark unplayed':'Mark played'} aria-label={`${account?.completed?.[episode.id]?'Mark unplayed':'Mark played'}: ${episode.title}`} aria-pressed={!!account?.completed?.[episode.id]} disabled={busy} onClick={()=>void markEpisode(episode,podcast)}><Icon name="check" size={20}/></button>
      {(['favorites','later','queue'] as EpisodeList[]).map(kind=>{
        const active=!!account?.episodeLists?.[kind]?.some(item=>item.episode.id===episode.id);
        const label=kind==='favorites'?'favorites':kind==='later'?'Saved':'queue';
        return <button key={kind} className="episode-action" title={`${active?'Remove from':'Add to'} ${label}`} aria-label={`${active?'Remove from':'Add to'} ${label}: ${episode.title}`} aria-pressed={active} disabled={busy} onClick={()=>void changeEpisodeList(kind,episode,podcast)}><Icon name={kind==='favorites'?'star':kind==='later'?'bookmark':'queue'} size={20}/></button>;
      })}
    </div>;
  }
  function episodeControls(episode:Episode,podcast:Podcast) {
    const active=current?.episode.id===episode.id;
    return <div className="episode-controls"><button className={`episode-play ${active?'is-active':(account?.progress[episode.id]||0)>0&&!account?.completed?.[episode.id]?'in-progress':''}`} aria-label={`${active&&playing?'Pause':'Play'} ${episode.title}`} onClick={()=>void play(episode,podcast)}><Icon name={active&&playing?'pause':'play'} size={22}/></button>{episodeActions(episode,podcast)}</div>;
  }
  async function advanceQueue() {
    const revision=playbackRevision.current;
    try {
      const next=await api<{playback:Playback|null}>('queue/next','POST',{});
      if(revision!==playbackRevision.current)return;
      await refresh();
      if(next.playback)await play(next.playback.episode,next.playback.podcast);
    }catch(e){setError(`The next queued episode could not start: ${(e as Error).message}`);}
  }
  function dismissPlayer(stop=true) {
    playbackRevision.current++;
    currentRef.current=null;setCurrent(null);setPlaying(false);setPlayerExpanded(false);setBuffering(false);
    restore.current=0;setPosition(0);setDuration(0);
    if(settingsOpen==='speed')setSettingsOpen(false);
    const element=audio.current;
    if(element&&stop){element.pause();element.removeAttribute('src');element.load();}
    if(!nativeIOS&&'mediaSession' in navigator){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}
  }
  async function saveProgress(keepalive=false) {
    const item=currentRef.current,element=audio.current;
    if (!item||!element||element.readyState<1||element.currentSrc!==item.episode.audio||!Number.isFinite(element.currentTime))return;
    const p=element.currentTime;
    const completed=!!accountRef.current?.completed?.[item.episode.id]||element.ended||(Number.isFinite(element.duration)&&element.duration>0&&p>=element.duration);
    const snapshot=playbackSnapshot(item,element.duration);
    updateEpisodeProgress(item.episode.id,p,completed,item);
    try{if(!nativeIOS)await api('progress','PUT',{id:item.episode.id,position:p,playback:snapshot,completed},keepalive);}catch{setError('Progress could not sync. Check your connection; playback can continue.');}
  }
  useEffect(()=>{
    const timer=window.setInterval(()=>{if(audio.current&&!audio.current.paused)void saveProgress();},10000);
    const hide=()=>{if(document.visibilityState==='hidden')void saveProgress(true);};
    const leave=()=>void saveProgress(true);
    document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',leave);
    return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',leave);};
  },[]);
  async function play(episode:Episode,podcast:Podcast) {
    const revision=++playbackRevision.current;
    setError('');const element=audio.current!;
    if(currentRef.current?.episode.id===episode.id){toggle();return;}
    if(accountRef.current?.episodeLists?.queue.some(item=>item.episode.id===episode.id)){
      try{await api('episode-lists','DELETE',{kind:'queue',id:episode.id});await refresh();}
      catch(e){setError(`Could not update the queue: ${(e as Error).message}`);return;}
      if(revision!==playbackRevision.current)return;
    }
    void saveProgress();element.pause();
    restore.current=accountRef.current?.completed?.[episode.id]?0:accountRef.current?.progress[episode.id] || 0;
    currentRef.current={episode,podcast};setCurrent({episode,podcast});setPosition(restore.current);setDuration(episode.duration);setBuffering(true);
    element.configure?.({episode,podcast},accountRef.current?.settings.skipBack||15,accountRef.current?.settings.skipForward||30);element.src=episode.audio;element.playbackRate=playbackSpeed(accountRef.current,podcast.url);element.preservesPitch=true;
    try{await element.play();}catch{if(currentRef.current?.episode.id===episode.id&&element.paused&&element.currentTime===0)dismissPlayer();setBuffering(false);setError('Could not play this episode. Tap play to retry, or try another episode.');}
  }
  function openEpisode(episode:Episode) {
    episodeListScroll.current=window.scrollY;
    setSelectedEpisode(episode);
  }
  async function openHistoryEpisode(entry:ListeningHistory) {
    if(busy)return;
    const request=++feedRequest.current,scroll=window.scrollY;
    setBusy(true);setError('');
    try {
      const result=await api<Feed>(`feed?url=${encodeURIComponent(entry.podcast.url)}`);
      if(request===feedRequest.current){
        setFeed(result);episodeListScroll.current=scroll;
        setSelectedEpisode(result.episodes.find(episode=>episode.id===entry.episode.id)||entry.episode);
      }
    }catch(e){if(request===feedRequest.current)setError((e as Error).message);}
    finally{if(request===feedRequest.current)setBusy(false);}
  }
  function closeEpisode() {
    const id=selectedEpisode?.id;
    if(historyOpen)setFeed(null);
    if(fromCollection.current){setFeed(null);fromCollection.current=false;}
    setSelectedEpisode(null);
    requestAnimationFrame(()=>{
      const target=Array.from(document.querySelectorAll<HTMLButtonElement>(historyOpen?'.history-open':'.episode-title')).find(button=>button.dataset.episodeId===id);
      (target||document.querySelector<HTMLElement>(historyOpen?'.listening-history h1':'.saved-episodes h2'))?.focus({preventScroll:true});
      window.scrollTo(0,episodeListScroll.current);
    });
  }
  useEffect(()=>{
    if(!selectedEpisode)return;
    window.scrollTo(0,0);
    document.querySelector<HTMLElement>('.episode-detail h1')?.focus({preventScroll:true});
  },[selectedEpisode]);
  function toggleDescription(button:HTMLButtonElement) {
    const text=button.querySelector<HTMLElement>('.feed-description-text')!;
    const from=button.getBoundingClientRect().height;
    button.getAnimations().forEach(animation=>animation.cancel());
    const reset=()=>{text.style.removeProperty('display');text.style.removeProperty('-webkit-line-clamp');text.style.removeProperty('max-height');button.style.removeProperty('overflow');};
    reset();
    flushSync(()=>setDescriptionExpanded(!descriptionExpanded));
    const to=button.getBoundingClientRect().height;
    if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      // Keep all text visible inside the animated height; restore the ellipsis only when it settles.
      text.style.display='block';text.style.webkitLineClamp='unset';text.style.maxHeight='none';button.style.overflow='hidden';
      const animation=button.animate([{height:`${from}px`},{height:`${to}px`}],{duration:600,easing:'cubic-bezier(.4,0,.2,1)'});
      animation.onfinish=reset;
    }
  }
  function expandPlayer(expanded:boolean) {
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(()=>flushSync(()=>setPlayerExpanded(expanded)));
    } else setPlayerExpanded(expanded);
  }
  useEffect(()=>{
    if(!nativeIOS||!playerExpanded||settingsOpen)return;
    const player=document.querySelector<HTMLElement>('.player-expanded');
    if(player)return bindPlayerSwipe(player,()=>expandPlayer(false));
  },[playerExpanded,settingsOpen]);
  function toggle(){playbackRevision.current++;const a=audio.current,item=currentRef.current;if(!a||!item)return;if(a.paused){if(a.ended||accountRef.current?.completed?.[item.episode.id]){seek(0);}a.play().catch(()=>setError('Playback failed. The publisher may be unavailable.'));}else a.pause();}
  function seek(value:number){playbackRevision.current++;const a=audio.current;if(!a||a.readyState<1)return;const next=seekPosition(value,a.duration);try{a.currentTime=next;setPosition(next);updatePosition();}catch{setError('This episode cannot seek to that position yet.');}}
  function skip(direction:number,button?:HTMLButtonElement){
    seek((audio.current?.currentTime||0)+direction*(direction<0?(accountRef.current?.settings.skipBack||15):(accountRef.current?.settings.skipForward||30)));
    const arrow=button?.querySelector('svg');
    if(arrow&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
      arrow.getAnimations().forEach(animation=>animation.cancel());
      arrow.animate([{transform:'rotate(0deg)'},{transform:`rotate(${direction*360}deg)`}],{duration:450,easing:'cubic-bezier(.22,.61,.36,1)'});
    }
  }
  function updatePosition(){const a=audio.current;if(!nativeIOS&&'mediaSession'in navigator&&a&&Number.isFinite(a.duration)&&a.duration>0){try{navigator.mediaSession.setPositionState({duration:a.duration,playbackRate:a.playbackRate,position:Math.min(a.currentTime,a.duration)});}catch{/* Browser may not support position state. */}}}
  async function settings(next:Settings,podcast?:{url:string;enabled:boolean}) {
    const previous=accountRef.current;if(!previous)return;
    const podcastSpeeds={...previous.podcastSpeeds};
    if(podcast){if(podcast.enabled)podcastSpeeds[podcast.url]=next.speed;else delete podcastSpeeds[podcast.url];}
    const updated={...previous,settings:podcast?.enabled?previous.settings:next,podcastSpeeds};
    accountRef.current=updated;setAccount(updated);
    if(audio.current){audio.current.updateSettings?.(updated.settings.skipBack,updated.settings.skipForward);audio.current.playbackRate=playbackSpeed(updated,currentRef.current?.podcast.url);updatePosition();}
    try{await api('settings','PUT',{...next,...(podcast?{podcastUrl:podcast.url,override:podcast.enabled}:{})});}
    catch(e){
      setAccount(a=>a?{...a,settings:previous.settings,podcastSpeeds:previous.podcastSpeeds}:a);
      accountRef.current={...accountRef.current!,settings:previous.settings,podcastSpeeds:previous.podcastSpeeds};
      if(audio.current){audio.current.updateSettings?.(previous.settings.skipBack,previous.settings.skipForward);audio.current.playbackRate=playbackSpeed(accountRef.current,currentRef.current?.podcast.url);updatePosition();}
      setError((e as Error).message);
    }
  }

  useEffect(()=>{
    if(nativeIOS||!current||!('mediaSession'in navigator))return;
    const {episode,podcast}=current;
    const artwork=episode.artwork||podcast.artwork;
    const metadata={title:episode.title,artist:podcast.title,album:podcast.title};
    navigator.mediaSession.metadata=new MediaMetadata({...metadata,artwork:artwork?[{src:artwork}]:[]});
    let cancelled=false;
    void mediaArtwork(artwork).then(images=>{if(!cancelled&&currentRef.current?.episode.id===episode.id)navigator.mediaSession.metadata=new MediaMetadata({...metadata,artwork:images});});
    const handlers: [MediaSessionAction,MediaSessionActionHandler][]=[['play',()=>{void audio.current?.play().catch(()=>setError('Tap play to resume.'));}],['pause',()=>audio.current?.pause()],['previoustrack',()=>skip(-1)],['nexttrack',()=>skip(1)],['seekbackward',d=>d.seekOffset?seek((audio.current?.currentTime||0)-d.seekOffset):skip(-1)],['seekforward',d=>d.seekOffset?seek((audio.current?.currentTime||0)+d.seekOffset):skip(1)],['seekto',d=>{if(d.seekTime!==undefined)seek(d.seekTime);}]];
    for(const [name,handler]of handlers){try{navigator.mediaSession.setActionHandler(name,handler);}catch{/* Unsupported action on this browser. */}}
    return()=>{cancelled=true;for(const [name]of handlers){try{navigator.mediaSession.setActionHandler(name,null);}catch{}}};
  },[current]);
  useEffect(()=>{
    if(!settingsOpen&&!playerExpanded)return;
    const previous=document.activeElement as HTMLElement|null;
    const dialog=document.querySelector<HTMLElement>(settingsOpen?'.modal':'.player-expanded');
    const overflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    dialog?.querySelector<HTMLButtonElement>('button')?.focus();
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){if(settingsOpen)setSettingsOpen(false);else expandPlayer(false);return;}
      if(e.key!=='Tab'||!dialog)return;
      const items=Array.from(dialog.querySelectorAll<HTMLElement>('button,input,select'));
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=overflow;(playerExpanded&&!settingsOpen?document.querySelector<HTMLButtonElement>('button.now-playing'):previous)?.focus();};
  },[settingsOpen,playerExpanded]);
  const changeView=(next:'library'|'discover'|'stats')=>{setHistoryOpen(false);if(next==='stats')setVisibleHistory(50);feedRequest.current++;setBusy(false);setView(next);setFailedFeed(null);setFeed(null);setSelectedEpisode(null);setError('');};
  const backEnabled=!!account&&!settingsOpen&&!playerExpanded&&!!(historyOpen||selectedEpisode||failedFeed||(feed&&view!=='stats'));
  const backAnimating=useRef(false);
  function navigateBack() {
    if(!backEnabled||backAnimating.current)return;
    const update=()=>{
      if(selectedEpisode)closeEpisode();
      else if(historyOpen){setHistoryOpen(false);setFeed(null);}
      else if(failedFeed)changeView(view==='library'?'library':'discover');
      else {feedRequest.current++;setBusy(false);setFeed(null);}
    };
    if(!document.startViewTransition||window.matchMedia('(prefers-reduced-motion: reduce)').matches){update();return;}
    backAnimating.current=true;
    document.documentElement.classList.add('navigating-back');
    const transition=document.startViewTransition(()=>flushSync(update));
    const cleanup=()=>{backAnimating.current=false;document.documentElement.classList.remove('navigating-back');};
    void transition.finished.then(cleanup,cleanup);
  }
  const swipeSession=useRef<ReturnType<typeof beginBackSwipe>>(null);
  const backAction=useRef((_event:{phase:'start'|'move'|'end';progress:number;committed?:boolean})=>{});
  backAction.current=event=>{
    if(event.phase==='start'){
      if(!backEnabled||backAnimating.current)return;
      const previousScroll=window.scrollY;
      swipeSession.current=beginBackSwipe(()=>{
        backAnimating.current=true;
        flushSync(()=>{
          if(selectedEpisode)closeEpisode();
      else if(historyOpen){setHistoryOpen(false);setFeed(null);}
          else if(failedFeed)changeView(view==='library'?'library':'discover');
          else {feedRequest.current++;setBusy(false);setFeed(null);}
        });
      },committed=>{
        if(!committed){
          flushSync(()=>{setView(view);setHistoryOpen(historyOpen);setFeed(feed);setSelectedEpisode(selectedEpisode);setFailedFeed(failedFeed);});
          window.scrollTo(0,previousScroll);
          requestAnimationFrame(()=>window.scrollTo(0,previousScroll));
        }
        backAnimating.current=false;
        swipeSession.current=null;
      });
    }
    swipeSession.current?.move(event.progress);
    if(event.phase==='end')swipeSession.current?.end(!!event.committed);
  };
  useEffect(()=>{
    if(!nativeIOS)return;
    const listener=nativeBridge.addListener('backSwipe',event=>backAction.current(event));
    return()=>{swipeSession.current?.cancel();void listener.then(handle=>handle.remove());};
  },[]);
  useEffect(()=>{
    if(nativeIOS)void nativeBridge.setBackEnabled({enabled:backEnabled});
  },[backEnabled]);
  useEffect(()=>{
    const element=audio.current;
    if(!nativeIOS)document.body.appendChild(element as HTMLAudioElement);
    const handlers:[string,()=>void][]=[
      ['loadedmetadata',()=>{const a=audio.current!;setDuration(Number.isFinite(a.duration)?a.duration:currentRef.current?.episode.duration||0);if(restore.current){const p=restore.current;restore.current=0;seek(p);}a.playbackRate=playbackSpeed(accountRef.current,currentRef.current?.podcast.url);updatePosition();void saveProgress();}],
      ['timeupdate',()=>{setPosition(audio.current?.currentTime||0);if(Date.now()-lastSave.current>1000){updatePosition();lastSave.current=Date.now();}}],
      ['play',()=>{const id=currentRef.current?.episode.id;if(!id)return;if(accountRef.current?.completed?.[id]){updateEpisodeProgress(id,0,false);seek(0);}setPlaying(true);if(!nativeIOS&&'mediaSession'in navigator)navigator.mediaSession.playbackState='playing';void saveProgress();}],
      ['pause',()=>{setPlaying(false);setBuffering(false);if(!nativeIOS&&'mediaSession'in navigator)navigator.mediaSession.playbackState=currentRef.current?'paused':'none';void saveProgress();}],
      ['waiting',()=>setBuffering(true)],
      ['playing',()=>setBuffering(false)],
      ['ended',()=>{void saveProgress();dismissPlayer(!nativeIOS);if(!nativeIOS)void advanceQueue();}],
      ['queueadvance',()=>{const item=(element as typeof element & {queuedItem?:Playback}).queuedItem;if(!item)return;currentRef.current=item;setCurrent(item);setPosition(element.currentTime);setDuration(item.episode.duration);setPlaying(!element.paused);void refresh();}],
      ['error',()=>{setBuffering(false);setPlaying(false);setError('This audio could not load. Retry playback or choose another episode.');}],
    ];
    for(const [name,handler] of handlers)element.addEventListener(name,handler);
    return()=>{for(const [name,handler] of handlers)element.removeEventListener(name,handler);element.dispose?.();if(!nativeIOS)(element as HTMLAudioElement).remove();};
  },[]);
  const player=null;
  const podcastOverride=current?account?.podcastSpeeds?.[current.podcast.url]:undefined;
  const currentSpeed=playbackSpeed(account,current?.podcast.url);
  const matchingEpisodes=useMemo(()=>sortEpisodes(filterEpisodes(feed?.episodes||[],appliedEpisodeQuery),oldestFirst),[feed,appliedEpisodeQuery,oldestFirst]);
  const stats=account?listeningStats(account.progress,account.completed||{},account.episodePodcasts||{}):null;
  const selectedPlaying=!!selectedEpisode&&current?.episode.id===selectedEpisode.id&&playing;
  const selectedInProgress=!!selectedEpisode&&(account?.progress[selectedEpisode.id]||0)>0&&!account?.completed?.[selectedEpisode.id];
  const nowPlaying=current&&<><Art src={current.episode.artwork||current.podcast.artwork} title={current.podcast.title} small={!playerExpanded}/><div><strong id="player-title">{current.episode.title}</strong><span>{current.podcast.title}</span></div></>;
  if(boot)return <div className="boot"><Icon name="wave" size={40}/><p>Loading Groovy…</p></div>;
  if(!account)return <div className="login"><div className="login-story"><div className="brand"><Icon name="mic" size={30}/>groovy<span className="brand-dot">.</span></div><div><span className="eyebrow">A LITTLE LESS NOISE</span><h1>Good stories.<br/>Your own pace.</h1><p>A home for the voices that stay with you.</p><div className="sound-art" aria-hidden="true">{Array.from({length:27},(_,i)=><i key={i} style={{height:`${22+Math.sin(i*.65)**2*110}px`}}/>)}</div></div><span className="story-bottom">PRESS PLAY. GET SOMEWHERE NEW.</span></div><main className="login-form"><span className="pill"><span/> YOUR LISTENING SPACE</span><h2>Welcome back.</h2><p>Great listening starts here. Enter your personal password to make yourself at home.</p><form onSubmit={e=>{e.preventDefault();void action(async()=>{await api('login','POST',{password});await refresh();setPassword('');});}}><label htmlFor="password">Your password</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Enter your personal password"/><button className="primary" disabled={busy}>{busy?'Signing in…':'Start listening'} <span>→</span></button></form>{error&&<p className="error" role="alert">{error}</p>}<p className="fine">Invite only, for now. Use the password shared with you by the app owner.</p><div className="login-features"><span><Icon name="headphones" size={18}/> Your pace</span><span><Icon name="wave" size={18}/> Your podcasts</span></div></main></div>;
  return <div className={`app ${current?'has-player':''} ${sidebarCollapsed?'sidebar-collapsed':''}`}>{notice&&<div className="action-notice" role="status"><span>{notice}</span>{(undoRemoval||undoPlayed)&&<button disabled={busy} onClick={()=>void undoEpisodeRemoval()}>Undo</button>}</div>}{player}<aside className="sidebar" inert={playerExpanded||!!settingsOpen}><div className="brand-row"><button className="brand" onClick={()=>changeView('library')} aria-label="Groovy — My library"><Icon name="mic" size={28}/><span className="brand-word">groovy<span className="brand-dot">.</span></span></button><button className="avatar mobile-settings" onClick={()=>setSettingsOpen('all')} aria-label="Open playback settings"><Icon name="headphones" size={20}/></button><button className="sidebar-toggle" onClick={()=>setSidebarCollapsed(value=>!value)} aria-expanded={!sidebarCollapsed} aria-controls="primary-navigation" aria-label={sidebarCollapsed?'Expand sidebar':'Collapse sidebar'} title={sidebarCollapsed?'Expand sidebar':'Collapse sidebar'}><Icon name="arrow" size={18}/></button></div><nav id="primary-navigation" aria-label="Main navigation" style={{'--tab-index':view==='library'?0:view==='discover'?1:2} as React.CSSProperties}><span className="nav-indicator" aria-hidden="true"/><button className={view==='library'?'active':''} aria-label="My library" title="My library" aria-current={view==='library'?'page':undefined} onClick={()=>changeView('library')}><Icon name="library"/><span className="sidebar-text">My library</span></button><button className={view==='discover'?'active':''} aria-label="Discover" title="Discover" aria-current={view==='discover'?'page':undefined} onClick={()=>changeView('discover')}><Icon name="search"/><span className="sidebar-text">Discover</span></button><button className={view==='stats'?'active':''} aria-label="Stats" title="Stats" aria-current={view==='stats'?'page':undefined} onClick={()=>changeView('stats')}><Icon name="graph"/><span className="sidebar-text">Stats</span></button></nav><div className="sidebar-bottom"><button aria-label="Playback settings" title="Playback settings" onClick={()=>setSettingsOpen('all')}><Icon name="settings"/><span className="sidebar-text">Playback settings</span></button><button aria-label="Sign out" title="Sign out" onClick={()=>void signOut()}><Icon name="logout"/><span className="sidebar-text">Sign out</span></button></div></aside><div className="workspace" inert={playerExpanded||!!settingsOpen}><header className="topbar"><button className="avatar" onClick={()=>setSettingsOpen('all')} aria-label="Open playback settings"><Icon name="headphones" size={20}/></button></header><main className="content">{error&&<div className="error banner" role="alert"><span>{error}</span><button onClick={()=>setError('')} aria-label="Dismiss error"><Icon name="close" size={18}/></button></div>}
    {failedFeed?<section className="feed-recovery"><button className="back-link" onClick={navigateBack}><Icon name="arrow" size={16}/>Back to {view==='library'?'library':'discovery'}</button><div className="feed-hero"><Art src={failedFeed.podcast.artwork} title={failedFeed.podcast.title}/><div><span className="eyebrow">FEED UNAVAILABLE</span><h1>{failedFeed.podcast.title||'This podcast'}</h1><p>{failedFeed.podcast.author}</p><p role="alert">{failedFeed.message}</p></div></div><p>You can retry or search for a replacement feed. Unfollowing keeps your listening history.</p><div className="feed-recovery-actions"><button className="primary" disabled={busy} onClick={()=>void openFeed(failedFeed.podcast)}>Retry</button><button className="secondary" disabled={busy||failedFeed.podcast.title.trim().length<2} onClick={()=>findReplacement(failedFeed.podcast)}>Find replacement</button>{subscribed(failedFeed.podcast.url)&&<button className="secondary" disabled={busy} onClick={()=>void unfollow(failedFeed.podcast)}>Unfollow</button>}</div></section>:historyOpen&&!selectedEpisode?<section className="listening-history"><button className="back-link" onClick={navigateBack}><Icon name="arrow" size={16}/>Back to Your episodes</button><div className="page-heading"><h1 tabIndex={-1}>Listening history.</h1></div><input className="history-search" type="search" aria-label="Search listening history" placeholder="Search episodes or podcasts" maxLength={100} value={historyQuery} onChange={e=>{setHistoryQuery(e.target.value);setVisibleHistory(50);}}/><div className="library-segments" role="group" aria-label="History status">{(['progress','listened'] as const).map(status=><button key={status} aria-pressed={historyStatus===status} onClick={()=>{setHistoryStatus(status);setVisibleHistory(50);}}>{status==='progress'?'In progress':'Listened'}</button>)}</div><p className="fine">Most recent first. Dates reflect the last saved progress update, including episodes marked played.</p>{filteredHistory.length?<><ul>{filteredHistory.slice(0,visibleHistory).map(entry=><li className="history-row" key={entry.episode.id} onClick={e=>{if(!(e.target as HTMLElement).closest('button')){setHistoryOpen(true);void openHistoryEpisode(entry);}}}><Art src={entry.episode.artwork||entry.podcast.artwork} title={entry.podcast.title} small/><div className="history-details"><h3><button className="history-open" data-episode-id={entry.episode.id} disabled={busy} onClick={()=>{setHistoryOpen(true);void openHistoryEpisode(entry);}}>{entry.episode.title}</button></h3><p>{entry.podcast.title}</p></div><time dateTime={new Date(entry.updatedAt).toISOString()} title={new Date(entry.updatedAt).toLocaleString()} aria-label={`Date listened: ${new Date(entry.updatedAt).toLocaleDateString()}`}>{new Date(entry.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}</time></li>)}</ul>{filteredHistory.length>50&&<div className="episode-pagination"><p className="fine" role="status">Showing {Math.min(visibleHistory,filteredHistory.length)} of {filteredHistory.length} episodes</p>{visibleHistory<filteredHistory.length&&<button className="secondary" onClick={()=>setVisibleHistory(count=>count+50)}>Show more history</button>}</div>}</>:<p className="muted">{historyQuery.trim()?'No episodes match your search.':historyStatus==='progress'?'No episodes in progress.':'No listened episodes yet.'}</p>}</section>:view==='stats'&&!selectedEpisode?<section className="stats-page"><div className="page-heading"><h1 tabIndex={-1}>Stats.</h1></div><dl className="listening-stats"><div><dt>Total time listened</dt><dd>{stats!.time}</dd></div><div><dt>Total episodes listened</dt><dd>{stats!.episodes.toLocaleString()}</dd></div><div><dt>Most popular</dt><dd>{stats!.mostPopular||'No listening history yet'}</dd></div></dl><p className="fine">Based on episode progress and completed episodes, including those marked played.</p></section>:feed&&selectedEpisode?<section className="episode-detail"><button className="back-link" onClick={navigateBack}><Icon name="arrow" size={16}/>{historyOpen?'Back to history':'Back to podcast'}</button><div className="episode-detail-hero"><Art src={selectedEpisode.artwork||feed.artwork} title={selectedEpisode.title}/><div><p className="eyebrow">{feed.title}</p><div className="episode-detail-title"><h1 tabIndex={-1}>{selectedEpisode.title}</h1><button className={`episode-play ${current?.episode.id===selectedEpisode.id?'is-active':selectedInProgress?'in-progress':''}`} disabled={busy} aria-label={`${selectedPlaying?'Pause':'Play'} ${selectedEpisode.title}`} onClick={()=>void play(selectedEpisode,feed)}><Icon name={selectedPlaying?'pause':'play'} size={22}/></button></div></div></div>{episodeActions(selectedEpisode,feed)}<div className="episode-detail-description"><h2>About this episode</h2><p>{selectedEpisode.description||'No description provided for this episode.'}</p></div></section>:feed?<><button className="back-link" onClick={navigateBack}><Icon name="arrow" size={16}/>Back to {view==='library'?'library':'discovery'}</button><div className="feed-hero"><Art src={feed.artwork} title={feed.title}/><div><span className="eyebrow">PODCAST</span><h1>{feed.title}</h1><p className="author">{feed.author}</p><button className={`feed-description ${descriptionExpanded?'expanded':''}`} aria-expanded={descriptionExpanded} onClick={e=>toggleDescription(e.currentTarget)}><span className="feed-description-text">{feed.description}</span></button><button className={subscribed(feed.url)?'secondary':'primary'} disabled={busy} onClick={()=>void subscribe(feed)}><Icon name={subscribed(feed.url)?'check':'plus'} size={18}/>{subscribed(feed.url)?'Following':'Follow podcast'}</button></div></div><div className="section-heading"><h2>Episodes <span className="count">{matchingEpisodes.length}</span></h2><label className="episode-sort">Sort: <select aria-label="Episode order" value={oldestFirst?'oldest':'newest'} onChange={e=>{setOldestFirst(e.target.value==='oldest');setVisibleEpisodes(50);}}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label></div><div className="search-form episode-search" role="search" aria-label="Episode search"><Icon name="search"/><input type="search" aria-label="Search episodes" placeholder="Search episodes" value={episodeQuery} onChange={e=>setEpisodeQuery(e.target.value)}/></div><div className="episode-list">{feed.episodes.length===0&&<p className="muted">This feed has no playable audio episodes.</p>}{feed.episodes.length>0&&matchingEpisodes.length===0&&<p className="muted" role="status">No episodes match your search.</p>}{matchingEpisodes.slice(0,visibleEpisodes).map(ep=>{const active=current?.episode.id===ep.id;const saved=account.progress[ep.id]||0;const completed=!!account.completed?.[ep.id];const date=new Date(ep.date);return <article className={`episode ${active?'selected':''} ${completed?'completed':''}`} key={ep.id} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))openEpisode(ep);}}><div className="episode-body"><div className="episode-meta">{!Number.isNaN(date.getTime())&&date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}{ep.duration>0&&<><span>·</span>{minutes(ep.duration)}</>}{completed?<span className="progress-label">Completed</span>:saved>0&&<span className="progress-label">{clock(saved)} listened</span>}</div><div className="episode-summary"><h3><button className="episode-title" data-episode-id={ep.id} onClick={()=>openEpisode(ep)}>{ep.title}</button></h3><p>{ep.description}</p></div><button className={`episode-play ${active?'is-active':saved>0&&!completed?'in-progress':''}`} onClick={()=>void play(ep,feed)} aria-label={`${active&&playing?'Pause':'Play'} ${ep.title}`}><Icon name={active&&playing?'pause':'play'} size={22}/></button>{episodeActions(ep,feed)}</div></article>;})}</div>{matchingEpisodes.length>50&&<div className="episode-pagination"><p className="fine" role="status">Showing {Math.min(visibleEpisodes,matchingEpisodes.length)} of {matchingEpisodes.length} episodes</p>{visibleEpisodes<matchingEpisodes.length&&<button className="secondary" onClick={()=>setVisibleEpisodes(count=>count+50)}>Show more episodes</button>}</div>}</>:<><div className="page-heading"><div><h1>{view==='library'?'Your library.':'Find your next favorite.'}</h1>{view==='discover'&&<p>Big ideas, small discoveries, and everything in between.</p>}</div>{view==='library'&&<button className="secondary" onClick={()=>changeView('discover')}><Icon name="plus" size={18}/>Find podcasts</button>}</div>
    {view==='library'?<><div className="library-segments" role="group" aria-label="Library sections"><button aria-pressed={libraryTab==='following'} onClick={()=>setLibraryTab('following')}>Following</button><button aria-pressed={libraryTab==='episodes'} onClick={()=>setLibraryTab('episodes')}>Your episodes</button></div>{libraryTab==='following'?<><div className="section-heading"><h2>Following <span className="count">{account.subscriptions.length}</span></h2><div className="library-view-toggle" role="group" aria-label="Library view"><button aria-label="Tile view" aria-pressed={!libraryList} disabled={busy} onClick={()=>void setLibraryView('tiles')}><Icon name="tiles" size={20}/></button><button aria-label="List view" aria-pressed={libraryList} disabled={busy} onClick={()=>void setLibraryView('list')}><Icon name="list" size={20}/></button></div></div>{account.subscriptions.length?<div className={libraryList?'library-list':'podcast-grid'}>{account.subscriptions.map(p=><article className="library-item" key={p.url}><button className="podcast-card" onClick={()=>void openFeed(p)} disabled={busy}><Art src={p.artwork} title={p.title}/><div className="podcast-card-details"><h3>{p.title}</h3><p>{p.author||'Independent podcast'}</p></div></button><PodcastActions podcast={p} disabled={busy} onUnfollow={()=>void unfollow(p)}/></article>)}</div>:<div className="empty"><div className="empty-icon"><Icon name="library" size={30}/></div><h3>Your next obsession starts here.</h3><p>Follow a podcast to give it a home in your library.</p><button className="primary" onClick={()=>changeView('discover')}><Icon name="search" size={18}/>Explore podcasts</button></div>}</>:<><section className="saved-episodes"><h2 tabIndex={-1}>Your episodes</h2><button className="history-entry" onClick={()=>{setHistoryOpen(true);setVisibleHistory(50);window.scrollTo(0,0);}}><Icon name="graph" size={26}/><span><strong>Listening history</strong><small>In progress and listened episodes</small></span><span aria-hidden="true">→</span></button><div className="collection-selectors" role="group" aria-label="Episode lists">{(['favorites','later','queue'] as EpisodeList[]).map(kind=><button key={kind} className="secondary" aria-pressed={collection===kind} onClick={()=>{setCollection(kind);setCollectionQuery('');setCollectionPage(1);setCollapsedPodcasts([]);}}><Icon name={kind==='favorites'?'star':kind==='later'?'bookmark':'list'}/><span>{kind==='favorites'?'Favorites':kind==='later'?'Saved':'Queue'}</span> <span>{account.episodeLists?.[kind]?.length||0}</span></button>)}</div>{collection==='queue'&&<p className="fine">Plays from top to bottom when the current episode finishes.</p>}<div className="collection-tools"><input type="search" aria-label="Search this collection" placeholder="Search episodes or podcasts" maxLength={100} value={collectionQuery} onChange={e=>{setCollectionQuery(e.target.value);setCollectionPage(1);}}/>{collection==='favorites'&&<label className="toggle-setting"><input type="checkbox" role="switch" checked={groupFavorites} onChange={e=>{setGroupFavorites(e.target.checked);setCollectionPage(1);}}/> Group by podcast</label>}</div>{collectionLoading?<p role="status">Loading episodes…</p>:collectionError?<p className="error" role="alert">{collectionError}</p>:collectionResult.items.length?<><ul className="saved-episode-list">{collectionResult.items.map((item,index)=>{
      const grouped=collection==='favorites'&&groupFavorites;
      const heading=grouped&&(index===0||collectionResult.items[index-1].podcast.url!==item.podcast.url);
      const collapsed=collapsedPodcasts.includes(item.podcast.url);
      return <React.Fragment key={item.episode.id}>{heading&&<li className="collection-group"><button aria-expanded={!collapsed} onClick={()=>setCollapsedPodcasts(values=>collapsed?values.filter(url=>url!==item.podcast.url):[...values,item.podcast.url])}><strong>{item.podcast.title} ({collectionResult.counts?.[item.podcast.url]||0})</strong><span>{collapsed?'Expand':'Collapse'}</span></button></li>}{!collapsed&&<li key={item.episode.id}><Art src={item.episode.artwork||item.podcast.artwork} title={item.podcast.title} small/><div className="saved-episode-details"><button className="saved-episode-open" disabled={busy} onClick={()=>{setHistoryOpen(false);fromCollection.current=true;void openHistoryEpisode({...item,position:account.progress[item.episode.id]||0,completed:!!account.completed?.[item.episode.id],updatedAt:0});}}><strong>{item.episode.title}</strong><span>{item.podcast.title}</span></button>{collection==='queue'&&(index>0||collectionPage>1||!!collectionQuery)&&<button className="secondary" disabled={busy} onClick={()=>void changeEpisodeList('queue',item.episode,item.podcast,true)}>Play next</button>}{episodeControls(item.episode,item.podcast)}</div></li>}</React.Fragment>;
    })}</ul><div className="collection-pagination"><button className="secondary" disabled={collectionPage===1} onClick={()=>setCollectionPage(value=>value-1)}>Previous</button><span role="status">{collectionPage} / {Math.max(1,Math.ceil(collectionResult.total/25))} · {collectionResult.total} episodes</span><button className="secondary" disabled={collectionPage*25>=collectionResult.total} onClick={()=>setCollectionPage(value=>value+1)}>Next</button></div></>:<p className="muted">{collectionQuery?'No episodes match your search.':collection==='favorites'?'Star episodes to keep your favorites here.':collection==='later'?'Save episodes you want to come back to.':'Add episodes to build your listening queue.'}</p>}</section></>}</>:<><form className="search-form" onSubmit={e=>{e.preventDefault();void action(async()=>{setResults(await searchPodcasts(query));setSearched(true);});}}><Icon name="search"/><input aria-label="Search podcasts" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search podcasts, topics, or people" minLength={2} maxLength={100} required/><button className="primary" disabled={busy}>{busy?'Searching…':'Search'}</button></form>{searched?<><div className="search-results-heading"><h2>Search results</h2><button className="secondary" onClick={()=>{setSearched(false);setResults([]);}}>Browse podcasts</button></div>{results.length?<div className="podcast-grid">{results.map(p=><button className="podcast-card" key={p.url} onClick={()=>void openFeed(p)} disabled={busy}><Art src={p.artwork} title={p.title}/><h3>{p.title}</h3><p>{p.author}</p><span className="card-link">Explore episodes <span>↗</span></span></button>)}</div>:<div className="empty"><div className="empty-icon"><Icon name="search" size={30}/></div><h3>{searched?'No podcasts found.':'Follow your curiosity.'}</h3><p>Search for a favorite show or a topic you love.<br/>Public RSS feeds are always welcome here.</p></div>}</>:<Discover category={discoveryCategory} onCategory={setDiscoveryCategory} renderPodcast={p=><article className="discovery-card" key={p.url}><button className="podcast-card" onClick={()=>void openFeed(p)} disabled={busy}><Art src={p.artwork} title={p.title}/><h3>{p.title}</h3><p>{p.author||'Independent podcast'}</p></button>{p.description&&<p className="discovery-description">{p.description}</p>}<button className="secondary discovery-follow" disabled={busy||!!subscribed(p.url)} onClick={()=>void subscribe(p)}>{subscribed(p.url)?'Following':'Follow'}</button></article>}/>}<div className="rss-panel"><div><Icon name="link" size={22}/><div><strong>Already have a feed?</strong><p>Add any freely accessible podcast RSS URL.</p></div></div><form onSubmit={e=>{e.preventDefault();void openFeed({url:rss,title:'',author:'',artwork:''});}}><input aria-label="RSS feed URL" type="url" required placeholder="https://example.com/feed.xml" value={rss} onChange={e=>setRss(e.target.value)}/><button className="secondary" disabled={busy}>Open feed <span>→</span></button></form></div></> }</>}{busy&&<p role="status" className="loading">Tuning in…</p>}<footer className="page-footer"><span>GROOVY <span className="brand-dot">●</span></span></footer></main></div>
    {current&&<section className={`player ${playerExpanded?'player-expanded':''}`} role={playerExpanded?'dialog':undefined} aria-modal={playerExpanded?true:undefined} aria-label="Audio player" inert={!!settingsOpen} onClick={e=>{if(!playerExpanded&&!(e.target as HTMLElement).closest('button,input,select,label'))expandPlayer(true);}}>
      {playerExpanded&&<header className="expanded-player-header"><button className="player-close" onClick={()=>expandPlayer(false)} aria-label="Close full player"><Icon name="arrow" size={26}/></button><span className="eyebrow">NOW PLAYING</span><Icon name="mic" size={24}/></header>}
      {playerExpanded?<div className="now-playing">{nowPlaying}</div>:<button className="now-playing" onClick={()=>expandPlayer(true)} aria-label="Open full player" aria-expanded={false}>{nowPlaying}</button>}
      {playerExpanded&&error&&<p className="error" role="alert">{error}</p>}<div className="player-center"><div className="transport"><button className="skip" onClick={e=>skip(-1,e.currentTarget)} aria-label={`Back ${account.settings.skipBack} seconds`}><Icon name="back" size={28}/><small>{account.settings.skipBack}</small></button><button className="main-play" onClick={toggle} aria-label={buffering?'Loading audio':playing?'Pause':'Play'} aria-busy={buffering}>{buffering?<svg className="play-spinner" width="23" height="23" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2.5" opacity=".3"/><path d="M12 4a8 8 0 0 1 8 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/></svg>:<Icon name={playing?'pause':'play'} size={23}/>}</button><button className="skip" onClick={e=>skip(1,e.currentTarget)} aria-label={`Forward ${account.settings.skipForward} seconds`}><Icon name="forward" size={28}/><small>{account.settings.skipForward}</small></button>{!playerExpanded&&<button className="compact-expand" onClick={()=>expandPlayer(true)} aria-label="Open full player" aria-expanded={false}><Icon name="caret" size={28}/></button>}</div><div className="timeline"><span>{clock(position)}</span><input aria-label="Playback position" type="range" min="0" max={duration||0} step="1" value={Math.min(position,duration||0)} disabled={!duration} onChange={e=>seek(Number(e.target.value))} onPointerUp={()=>void saveProgress()}/><span title="Time remaining">{clock(duration-position)}</span></div></div><div className="player-settings"><button className={`speed-knob ${podcastOverride!==undefined?'has-override':''}`} onClick={()=>setSettingsOpen('speed')} aria-label={`Playback speed: ${currentSpeed} times.${podcastOverride!==undefined?' Podcast override active.':''} Adjust speed.`}><Icon name="knob" size={24}/><span>{currentSpeed}×</span></button>{playerExpanded&&<button className="secondary player-mark" disabled={busy} onClick={()=>void markEpisode(current.episode,current.podcast)}>{account.completed?.[current.episode.id]?'Mark unplayed':'Mark played'}</button>}</div>{playerExpanded&&episodeActions(current.episode,current.podcast)}</section>}
    {settingsOpen&&<div className="modal-backdrop" onClick={()=>setSettingsOpen(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setSettingsOpen(false)} aria-label="Close settings" autoFocus><Icon name="close"/></button><span className="eyebrow">MAKE IT YOURS</span><h2 id="settings-title">{settingsOpen==='speed'?'Playback speed.':'Your listening pace.'}</h2><p>Saved to your account, wherever you listen.</p><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);void settings({speed:Number(data.get('speed')),skipBack:Number(data.get('back')??account.settings.skipBack),skipForward:Number(data.get('forward')??account.settings.skipForward)},settingsOpen==='speed'&&current?{url:current.podcast.url,enabled:data.has('podcastOverride')}:undefined);setSettingsOpen(false);}}><SpeedSlider speed={settingsOpen==='speed'?currentSpeed:account.settings.speed}/>{settingsOpen==='speed'&&current&&<label className="podcast-speed-override toggle-setting"><input type="checkbox" role="switch" name="podcastOverride" defaultChecked={podcastOverride!==undefined}/><span>Override speed for <strong>{current.podcast.title}</strong></span></label>}{settingsOpen==='all'&&<div className="settings-row"><SkipRoller name="back" label="Skip back" value={account.settings.skipBack}/><SkipRoller name="forward" label="Skip forward" value={account.settings.skipForward}/></div>}<p className="fine">Pitch stays natural at every speed. Car display artwork depends on your phone and receiver.</p><button className="primary">{settingsOpen==='speed'?'Save speed':'Save preferences'}</button></form>{settingsOpen==='all'&&<button className="signout-setting" disabled={busy} onClick={()=>void signOut()}><Icon name="logout" size={16}/>Sign out</button>}</section></div>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
