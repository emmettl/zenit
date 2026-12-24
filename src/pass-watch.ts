import {Vector3} from 'three'
import {horizonDirection,type CameraPose} from './camera'
import {JOURNEY} from './journey'
import type {ObserverLocation} from './observer'
import {orbitalPosition,type Propagator} from './orbital'
import type {StationPass} from './pass-search.mjs'
/** Study milliseconds covered by the sky hold at 10×. */
export const WATCH=JOURNEY.sky*10
/** Study milliseconds of darkness kept beside a crossing of Earth's shadow. */
const SHADOW=55000
/** When to look up. A station that lights up or goes out does so within the watch; otherwise the
 * watch is centred on its highest visible point. */
export function watchStart(pass:StationPass):number {
  if(!pass.seen)return Date.parse(pass.peakUtc)-90000
  const start=Date.parse(pass.seen.startUtc),end=Date.parse(pass.seen.endUtc),last=end-WATCH
  if(pass.seen.begins==='shadow')return start-SHADOW
  if(pass.seen.ends==='shadow')return last+SHADOW
  return Math.max(Math.min(start,last),Math.min(Math.max(start,last),Date.parse(pass.seen.highestUtc)-WATCH/2))
}
/** The moment worth pausing on: the station's highest sunlit point, or culmination if it is never seen. */
export const bestMoment=(pass:StationPass):number=>Date.parse(pass.seen?.highestUtc??pass.peakUtc)
const LOWEST=22,HIGHEST=52
function direction(hero:Propagator|null,pass:StationPass,time:number,observer:ObserverLocation):Vector3 {
  const at=hero?orbitalPosition(hero,Math.max(Date.parse(pass.riseUtc),Math.min(Date.parse(pass.setUtc),time)),observer):null
  return at?horizonDirection(at.altitude,at.azimuth,observer):horizonDirection(pass.maximumElevationDegrees,pass.peakAzimuthDegrees,observer)
}
/** Half of the narrower field of view, in radians. */
export const narrowHalfAngle=(fieldOfView:number,aspect:number):number=>Math.atan(Math.tan(fieldOfView*Math.PI/360)*Math.min(1,aspect))
/** Gaze for the watch. It rests on the middle of the watch and turns only as far as the frame needs
 * to keep the station inside it, so a narrow phone pans while a wide screen stays nearly still. */
export function watchGaze(hero:Propagator|null,pass:StationPass,time:number,observer:ObserverLocation,aspect:number,fieldOfView=100):Vector3 {
  const up=horizonDirection(90,0,observer),level=(gaze:Vector3)=>{
    const altitude=Math.asin(Math.max(-1,Math.min(1,gaze.dot(up)))),bounded=Math.max(LOWEST*Math.PI/180,Math.min(HIGHEST*Math.PI/180,altitude))
    const flat=gaze.clone().addScaledVector(up,-gaze.dot(up)).normalize();return flat.multiplyScalar(Math.cos(bounded)).addScaledVector(up,Math.sin(bounded))
  }
  const rest=level(direction(hero,pass,watchStart(pass)+WATCH/2,observer)),station=direction(hero,pass,time,observer),angle=rest.angleTo(station),limit=.62*narrowHalfAngle(fieldOfView,aspect)
  if(angle<1e-6)return rest
  const turn=angle-limit*Math.tanh(angle/limit),axis=rest.clone().cross(station).normalize()
  return level(rest.applyAxisAngle(axis,turn))
}
/** Where a direction falls in the frame, in normalised device coordinates. */
export function framed(pose:CameraPose,aspect:number,target:Vector3):{x:number;y:number}|null {
  const local=target.clone().applyQuaternion(pose.rotation.clone().invert());if(local.z>=0)return null
  const scale=Math.tan(pose.fieldOfView*Math.PI/360);return {x:local.x/-local.z/scale/aspect,y:local.y/-local.z/scale}
}
