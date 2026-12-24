import {sgp4,gstime,eciToEcf,ecfToLookAngles} from 'satellite.js'
import {Body,GeoVector,Rotation_EQJ_HOR,Rotation_EQJ_EQD,RotateVector,Observer} from 'astronomy-engine'
/** A station is seen only while the Sun reaches it, the sky below is dark and it clears the murk near the horizon. */
export const SEEN={minimumAltitude:10,darkSun:-6,minimumSeconds:60}
const AU_KM=149597870.7,SUN_KM=695700,EARTH_KM=6378.137
/** Whole solar disc clear of a spherical Earth: the same angular contact rule as illumination.ts, here in TEME kilometres. */
export function fullySunlit(position,date){
 const equator=RotateVector(Rotation_EQJ_EQD(date),GeoVector(Body.Sun,date,false)),to=[equator.x*AU_KM-position.x,equator.y*AU_KM-position.y,equator.z*AU_KM-position.z],p=[-position.x,-position.y,-position.z],range=Math.hypot(...p),distance=Math.hypot(...to)
 return Math.acos(Math.max(-1,Math.min(1,(to[0]*p[0]+to[1]*p[1]+to[2]*p[2])/range/distance)))>=Math.asin(EARTH_KM/range)+Math.asin(SUN_KM/distance)
}
export function searchPasses(orbit,observer,objectId='25544',name='ISS / ZARYA'){
 const site={latitude:observer.latitude*Math.PI/180,longitude:observer.longitude*Math.PI/180,height:observer.heightKm},passes=[]
 const sample=time=>{if(time<orbit.start||time>orbit.end||Math.abs(time-orbit.epoch)>(orbit.maximumAge??86400000))return null;const pv=sgp4({...orbit.baseline},(time-orbit.epoch)/60000);if(!pv)return null;const look=ecfToLookAngles(site,eciToEcf(pv.position,gstime(new Date(time))));return {time,position:pv.position,altitude:look.elevation*180/Math.PI,azimuth:look.azimuth*180/Math.PI,rangeKm:look.rangeSat}}
 const crossing=(lo,hi)=>{const before=(sample(lo)?.altitude??-90)>0;while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(((sample(mid)?.altitude??-90)>0)===before)lo=mid;else hi=mid}return hi}
 const sunAltitude=time=>{const date=new Date(time),sun=RotateVector(Rotation_EQJ_HOR(date,new Observer(observer.latitude,observer.longitude,observer.heightKm*1000)),GeoVector(Body.Sun,date,false));return Math.asin(sun.z/Math.hypot(sun.x,sun.y,sun.z))*180/Math.PI}
 /** What the station leaves or meets at the edge of a visible stretch. */
 const edge=time=>{const p=sample(time);return !p||p.altitude<SEEN.minimumAltitude?'horizon':sunAltitude(time)>SEEN.darkSun?'twilight':'shadow'}
 /** Longest unbroken stretch, in whole seconds, in which the station could be seen. */
 const seen=(rise,set)=>{let best=null,run=null;for(let t=Math.ceil(rise/1000)*1000;t<=set;t+=1000){const p=sample(t);if(p&&p.altitude>=SEEN.minimumAltitude&&fullySunlit(p.position,new Date(t))&&sunAltitude(t)<=SEEN.darkSun){if(!run)run={start:t,end:t,peak:p};run.end=t;if(p.altitude>run.peak.altitude)run.peak=p;if(!best||run.end-run.start>best.end-best.start)best=run}else run=null}
  if(!best||best.end-best.start<SEEN.minimumSeconds*1000)return null
  return {startUtc:new Date(best.start).toISOString(),endUtc:new Date(best.end).toISOString(),highestUtc:new Date(best.peak.time).toISOString(),maximumElevationDegrees:best.peak.altitude,begins:edge(best.start-1000),ends:edge(best.end+1000)}}
 let current=null
 for(let time=orbit.start;time<=orbit.end+20000;time+=20000){const value=time<=orbit.end?sample(time):null
  if(value&&value.altitude>0){current??={rise:time,peak:value,truncated:time===orbit.start};if(value.altitude>current.peak.altitude)current.peak=value}
  else if(current){if(!current.truncated&&time<=orbit.end){const rise=crossing(current.rise-20000,current.rise),set=crossing(time-20000,time);let peak=sample(Math.round(current.peak.time/1000)*1000)??current.peak
   for(let t=Math.ceil(Math.max(rise,peak.time-20000)/1000)*1000;t<=Math.min(set,current.peak.time+20000);t+=1000){const p=sample(t);if(p&&p.altitude>peak.altitude)peak=p}
   if(peak.altitude>=20){const solar=sunAltitude(peak.time)
    passes.push({objectId,name,riseUtc:new Date(rise).toISOString(),peakUtc:new Date(peak.time).toISOString(),setUtc:new Date(set).toISOString(),maximumElevationDegrees:peak.altitude,peakAzimuthDegrees:peak.azimuth,peakRangeKm:peak.rangeKm,solarAltitudeDegrees:solar,night:solar<=-6,seen:seen(rise,set)})}}
   current=null}
 }
 return passes
}
const seconds=pass=>pass.seen?Math.min(200,(Date.parse(pass.seen.endUtc)-Date.parse(pass.seen.startUtc))/1000):0
/** Passes that can be seen come first: long enough to fill the watch, then high in the sky. */
export function recommendedPass(passes){return [...passes].sort((a,b)=>seconds(b)-seconds(a)||(b.seen?.maximumElevationDegrees??0)-(a.seen?.maximumElevationDegrees??0)||Number(b.night)-Number(a.night)||Number(b.solarAltitudeDegrees<=-18)-Number(a.solarAltitudeDegrees<=-18)||b.maximumElevationDegrees-a.maximumElevationDegrees||a.peakUtc.localeCompare(b.peakUtc))[0]??null}
