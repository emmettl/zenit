import {validObserver} from './observer'
import {searchPasses} from './pass-search.mjs'
import {LOOK_AHEAD,tonightName,tonightOrbit} from './tonight'
const scope=self as unknown as {onmessage:((e:MessageEvent)=>void)|null;postMessage:(v:unknown)=>void}
scope.onmessage=({data})=>{try{
  if(!validObserver(data.observer)||!Array.isArray(data.stations)||data.stations.length>2||!Number.isFinite(data.now))throw Error('Invalid request')
  const passes=data.stations.flatMap((element:never)=>{const orbit=tonightOrbit(element,data.freshHours),id=String((element as {NORAD_CAT_ID:string}).NORAD_CAT_ID);return searchPasses({...orbit,start:Math.max(orbit.start,data.now-900000),end:Math.min(orbit.end,data.now+LOOK_AHEAD)},data.observer,id,tonightName(id))})
  scope.postMessage({key:data.key,passes:passes.filter((x:{seen:unknown})=>x.seen).sort((a:{seen:{startUtc:string}},b:{seen:{startUtc:string}})=>a.seen.startUtc.localeCompare(b.seen.startUtc))})
}catch{scope.postMessage({key:data?.key,error:true})}}
