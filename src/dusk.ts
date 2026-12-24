import {eciToEcf,gstime,json2satrec,sgp4,type SatRec} from 'satellite.js'
import {Vector3} from 'three'
import {EARTH_RADIUS_KM,earthSurface,observerNormal,smoothBetween} from './camera'
import type {ConstellationRelease} from './constellation'
import {earthFixedSun,illumination} from './illumination'
import type {ObserverLocation} from './observer'
import {horizonReading} from './stellar'

/** One evening for each place, all inside a day of the retained 2 November release, so nobody is missing from the crowd. */
export const EVENINGS:Record<string,{start:string;minutes:number;day:string;by:'north'|'south'}>={
  sydney:{start:'2026-11-02T08:43:00Z',minutes:137,day:'2 November 2026',by:'north'},
  singapore:{start:'2026-11-02T11:08:00Z',minutes:120,day:'2 November 2026',by:'south'},
  zurich:{start:'2026-11-01T16:30:00Z',minutes:140,day:'1 November 2026',by:'south'},
  'cape-town':{start:'2026-11-01T17:31:00Z',minutes:140,day:'1 November 2026',by:'south'},
  toronto:{start:'2026-11-01T22:28:00Z',minutes:140,day:'1 November 2026',by:'south'},
}
export const DUSK_RATE=100,DUSK_STEP=20000
export interface CrowdOrbit {baseline:SatRec;epoch:number}
export const crowdOrbits=(release:Pick<ConstellationRelease,'movers'>):CrowdOrbit[]=>release.movers.map(m=>({baseline:json2satrec(m.element,'a'),epoch:Date.parse(m.element.EPOCH)}))
/** Four numbers per satellite: its place as seen from the observer, in Earth radii, and how much of the Sun reaches it.
 * The last is −1 when it is below the horizon or its elements are more than a day old. */
export function duskSample(orbits:readonly CrowdOrbit[],observer:ObserverLocation,time:number):Float32Array {
  const out=new Float32Array(orbits.length*4),turn=gstime(new Date(time)),sun=earthFixedSun(time),up=observerNormal(observer.latitude,observer.longitude),site=earthSurface(observer.latitude,observer.longitude).addScaledVector(up,observer.heightKm/EARTH_RADIUS_KM),world=new Vector3(),from=new Vector3()
  orbits.forEach((orbit,i)=>{
    out[i*4+3]=-1;if(Math.abs(time-orbit.epoch)>86400000)return
    const state=sgp4({...orbit.baseline},(time-orbit.epoch)/60000);if(!state)return
    const fixed=eciToEcf(state.position,turn);world.set(fixed.x,fixed.z,-fixed.y).divideScalar(EARTH_RADIUS_KM);if(!Number.isFinite(world.x+world.y+world.z))return
    from.copy(world).sub(site);if(from.dot(up)<=-.02)return
    out[i*4]=from.x;out[i*4+1]=from.y;out[i*4+2]=from.z;out[i*4+3]=illumination(world,sun).transition
  })
  return out
}
/** Where to look: from the side where the shadow rises, round to the last light over the sunset. */
export function duskGaze(observer:ObserverLocation,fraction:number) {
  const evening=EVENINGS[observer.id],start=Date.parse(evening.start),sun=horizonReading(earthFixedSun(start).normalize(),observer.latitude,observer.longitude).azimuth
  const from=(sun+180)%360,sweep=evening.by==='south'?((sun-from+360)%360):-((from-sun+360)%360),t=smoothBetween(.04,.94,fraction)
  return {altitude:31-6*t,azimuth:((from+sweep*(.12+.88*t))%360+360)%360}
}
