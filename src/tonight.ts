import {json2satrec,type OMMJsonObject} from 'satellite.js'
import {OBSERVERS,type ObserverLocation} from './observer'
import type {Propagator} from './orbital'
import type {StationPass} from './pass-search.mjs'
/** The daily file is kept, with its history, on this repository's own feed branch. Visitors never contact the provider. */
export const FEED='https://raw.githubusercontent.com/emmettl/zenit/tonight-feed/tonight.json'
export const LOOK_AHEAD=72*3600000
export interface TonightRelease {collectedUtc:string;freshHours:number;stations:OMMJsonObject[];bright:OMMJsonObject[]}
export function readTonight(value:unknown):TonightRelease {
  const r=value as TonightRelease&{schemaVersion:number;kind:string;rights?:{id:string}}
  if(r?.schemaVersion!==1||r.kind!=='tonight-elements'||r.rights?.id!=='basic-ssa-citation'||r.freshHours!==72||!Number.isFinite(Date.parse(r.collectedUtc))||!Array.isArray(r.stations)||!Array.isArray(r.bright)||r.stations.length<1||r.stations.length>2||r.bright.length>400)throw Error('Unsupported feed')
  for(const e of [...r.stations,...r.bright])if(!/^[1-9][0-9]{0,8}$/.test(String(e.NORAD_CAT_ID))||typeof e.OBJECT_NAME!=='string'||!Number.isFinite(Date.parse(e.EPOCH))||!e.EPOCH.endsWith('Z')||e.REF_FRAME!=='TEME'||!(Number(e.MEAN_MOTION)>0)||!(Number(e.ECCENTRICITY)>=0&&Number(e.ECCENTRICITY)<1))throw Error('Invalid feed elements')
  if(r.stations.some(e=>!['25544','48274'].includes(String(e.NORAD_CAT_ID))))throw Error('Unexpected station')
  return r
}
export async function loadTonight(signal:AbortSignal):Promise<TonightRelease> {
  const response=await fetch(FEED,{signal,cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer'});if(!response.ok)throw Error('Feed unavailable')
  const text=await response.text();if(text.length>1000000)throw Error('Feed exceeds bound');return readTonight(JSON.parse(text))
}
export function tonightOrbit(element:OMMJsonObject,freshHours:number):Propagator {const epoch=Date.parse(element.EPOCH),age=freshHours*3600000;return {baseline:json2satrec(element,'a'),epoch,start:epoch-age,end:epoch+age,maximumAge:age}}
export const tonightName=(id:string)=>id==='25544'?'The Space Station':'Tiangong'

const ZONES:Record<string,string>={sydney:'Australia/Sydney',zurich:'Europe/Zurich',toronto:'America/Toronto',singapore:'Asia/Singapore','cape-town':'Africa/Johannesburg'}
/** A first guess from the browser's own clock setting, so the page means something before anyone is asked for anything. */
export function likelyPlace(zone:string):ObserverLocation {return OBSERVERS.find(x=>ZONES[x.id]===zone)??OBSERVERS[0]}
export const zoneOf=(observer:ObserverLocation,device:string)=>ZONES[observer.id]??device
export const clock=(time:number,zone:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'}).format(time)
const dayKey=(time:number,zone:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:zone}).format(time)
/** "Tonight", "Tomorrow morning", "Saturday evening": how a person would say it. */
export function dayWords(time:number,now:number,zone:string):string {
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(time)),part=hour<4?'night':hour<12?'morning':hour<18?'afternoon':'evening'
  if(dayKey(time,zone)===dayKey(now,zone))return part==='morning'?'This morning':part==='night'?'In the small hours':'Tonight'
  if(dayKey(time,zone)===dayKey(now+86400000,zone))return part==='night'?'Late tonight':`Tomorrow ${part}`
  return `${new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'long'}).format(time)} ${part}`
}
export function untilWords(milliseconds:number):string {const minutes=Math.max(0,Math.round(milliseconds/60000)),hours=Math.floor(minutes/60);return minutes<1?'in less than a minute':hours===0?`in ${minutes} min`:hours<24?`in ${hours} h ${minutes%60} min`:`in ${Math.floor(hours/24)} d ${hours%24} h`}
const WORDS=['north','northeast','east','southeast','south','southwest','west','northwest']
export const compassWord=(azimuth:number)=>WORDS[Math.round(((azimuth%360)+360)%360/45)%8]
export const heightWords=(altitude:number)=>altitude>=75?'almost overhead':altitude>=50?'high':altitude>=30?'halfway up':'low'
export interface PassPoint {time:number;altitude:number;azimuth:number}
/** One plain sentence for where to look. */
export function passWords(pass:StationPass,begin:PassPoint,peak:PassPoint,end:PassPoint):string {
  const seen=pass.seen!,minutes=Math.max(1,Math.round((Date.parse(seen.endUtc)-Date.parse(seen.startUtc))/60000))
  const first=seen.begins==='shadow'?`It lights up ${heightWords(begin.altitude)} in the ${compassWord(begin.azimuth)}`:`It climbs out of the ${compassWord(begin.azimuth)}`
  const middle=peak.altitude>=75?', passes almost overhead':`, reaches ${Math.round(peak.altitude)}° in the ${compassWord(peak.azimuth)}`
  const last=seen.ends==='shadow'?` and goes dark in the ${compassWord(end.azimuth)}`:seen.ends==='twilight'?' and fades into the dawn':` and sinks in the ${compassWord(end.azimuth)}`
  return `${first}${middle}${last}. ${minutes} minute${minutes===1?'':'s'}, brighter than most stars.`
}
