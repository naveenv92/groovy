import { fetchLimited,fail,HttpError } from './lib';
import {loadApplePodcasts,appleChartUrl} from '../src/apple-podcasts';
export async function appleGet(url:string) {
  try{return JSON.parse(await fetchLimited(url,{'User-Agent':'Groovy/1.0 (https://groovy.naveen-venkatesan.workers.dev)','Accept':'application/json','Accept-Language':'en-US,en;q=0.9'}));}
  catch(error){if(error instanceof HttpError)fail(502,error.message.replace('The publisher','Apple Podcasts'));throw error;}
}
export const applePodcasts=(category:string)=>loadApplePodcasts(category,appleGet);
export const appleChart=(category:string)=>appleGet(appleChartUrl(category));
