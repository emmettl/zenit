import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {Vector3} from 'three'
import type {ConstellationRelease} from './constellation'
import {crowdOrbits,duskGaze,DUSK_STEP,duskSample,EVENINGS} from './dusk'
import {horizonDirection} from './camera'
import {OBSERVERS} from './observer'
import {orbitalPosition} from './orbital'
import {solarAltitude} from './stellar'
import index from './large-constellation-releases.json'
const release=JSON.parse(readFileSync('public/'+index.starlink.file.slice(2),'utf8')) as ConstellationRelease,orbits=crowdOrbits(release)
describe('one evening under the crowd',()=>{
  it('starts after sunset in every place, stays within a day of the elements and ends mostly dark',()=>{
    for(const place of OBSERVERS){const evening=EVENINGS[place.id],start=Date.parse(evening.start),end=start+evening.minutes*60000;expect(solarAltitude(start,place)).toBeLessThan(-3);expect(solarAltitude(start,place)).toBeGreaterThan(-7);expect(solarAltitude(end,place)).toBeLessThan(-26)
      const stale=orbits.filter(o=>Math.max(Math.abs(start-o.epoch),Math.abs(end-o.epoch))>86400000).length;expect(stale/orbits.length).toBeLessThan(.05)
      const count=(time:number)=>{const s=duskSample(orbits,place,time);let lit=0,dark=0;for(let i=3;i<s.length;i+=4)if(s[i]>=0)s[i]>.5?lit++:dark++;return {lit,dark}},first=count(start),last=count(end);expect(first.dark/(first.lit+first.dark)).toBeLessThan(.2);expect(last.lit).toBeLessThan(first.lit/2)}
  })
  it('matches direct look angles, also halfway between two samples',()=>{
    const place=OBSERVERS[0],time=Date.parse(EVENINGS.sydney.start)+3600000,a=duskSample(orbits,place,time),b=duskSample(orbits,place,time+DUSK_STEP);let checked=0
    for(let i=0;i<orbits.length;i+=7){if(a[i*4+3]<0||b[i*4+3]<0)continue
      const o={...orbits[i],start:-Infinity,end:Infinity};for(const [t,mix] of [[time,0],[time+DUSK_STEP/2,.5]] as const){const real=orbitalPosition(o,t,place)!;if(real.altitude<5)continue;const drawn=new Vector3(...[0,1,2].map(k=>a[i*4+k]+(b[i*4+k]-a[i*4+k])*mix) as [number,number,number]).normalize();expect(drawn.angleTo(horizonDirection(real.altitude,real.azimuth,place))*180/Math.PI).toBeLessThan(.25);checked++}}
    expect(checked).toBeGreaterThan(20)
  })
  it('turns from the rising shadow to the sunset, past the Harbour Bridge and Table Mountain',()=>{
    const swept=(id:string)=>{const place=OBSERVERS.find(x=>x.id===id)!;return Array.from({length:101},(_,i)=>duskGaze(place,i/100).azimuth)}
    expect(swept('sydney').some(x=>x>345&&x<355)).toBe(true);expect(swept('cape-town').some(x=>x>180&&x<195)).toBe(true);for(const id of Object.keys(EVENINGS)){const path=swept(id);expect(path[100]).toBeGreaterThan(235);expect(path[100]).toBeLessThan(275)}
  })
})
