import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {json2satrec} from 'satellite.js'
import {cameraPose,horizonDirection} from './camera'
import {readCohorts} from './cohorts'
import {earthFixedSun,illumination} from './illumination'
import {OBSERVERS} from './observer'
import {orbitalPosition,type Propagator} from './orbital'
import {recommendedPass,searchPasses} from './pass-search.mjs'
import {bestMoment,framed,watchGaze,watchStart,WATCH} from './pass-watch'
import {solarAltitude} from './stellar'
import {STUDIES} from './studies'
const journeys=STUDIES.flatMap(window=>{
  const manifest=JSON.parse(readFileSync('public/'+window.manifest.slice(2),'utf8')),cohorts=readCohorts(JSON.parse(readFileSync('public/data/'+manifest.evidence.orbital.file,'utf8')))
  return OBSERVERS.map(observer=>{
    const pass=window.sequences[observer.id],body=cohorts.movers.find(x=>x.id===pass.objectId)!
    const hero:Propagator={baseline:json2satrec(body.element,'a'),epoch:Date.parse(body.element.EPOCH),start:Date.parse(body.eligibleStartUtc),end:Date.parse(body.eligibleEndUtc)}
    return {name:`${observer.name} ${window.id}`,window,observer,pass,hero}
  })
})
const watched=journeys.filter(x=>x.pass.seen)
const state=(x:typeof journeys[number],time:number)=>illumination(orbitalPosition(x.hero,time,x.observer)!.world,earthFixedSun(time)).state
describe('watching a pass that can be seen',()=>{
  it('gives every place a sunlit station in a dark sky in some window',()=>{
    for(const observer of OBSERVERS)expect(watched.some(x=>x.observer.id===observer.id)).toBe(true)
    expect(STUDIES[0].sequences.sydney.seen).not.toBeNull()
  })
  it('agrees with the drawn shadow, the local horizon and the solar altitude throughout',()=>{
    for(const x of watched)for(let t=Date.parse(x.pass.seen!.startUtc);t<=Date.parse(x.pass.seen!.endUtc);t+=10000){
      // The shared illumination check and the pass search reach the Sun through different frames; allow a second at the edges.
      if(t>Date.parse(x.pass.seen!.startUtc)+1000&&t<Date.parse(x.pass.seen!.endUtc)-1000)expect(state(x,t),x.name).toBe('sunlit')
      expect(orbitalPosition(x.hero,t,x.observer)!.altitude).toBeGreaterThan(9.99);expect(solarAltitude(t,x.observer)).toBeLessThan(-5.9)
    }
  })
  it('spends most of every watch on the sunlit station',()=>{
    for(const x of watched){const start=watchStart(x.pass);let lit=0;for(let t=start;t<start+WATCH;t+=2000)if(state(x,t)==='sunlit')lit++;expect(lit/(WATCH/2000),x.name).toBeGreaterThan(.65);expect(bestMoment(x.pass)).toBeGreaterThanOrEqual(start);expect(bestMoment(x.pass)).toBeLessThanOrEqual(start+WATCH)}
  })
  it('keeps the station in frame for the whole watch on phones, tablets and wide screens',()=>{
    for(const x of watched)for(const aspect of [390/844,390/664,820/1180,4/3,16/9]){const start=watchStart(x.pass);for(let t=start;t<=start+WATCH;t+=2000){
      const at=orbitalPosition(x.hero,t,x.observer)!,point=framed(cameraPose(1,watchGaze(x.hero,x.pass,t,x.observer,aspect),4.2,undefined,x.observer),aspect,horizonDirection(at.altitude,at.azimuth,x.observer))
      expect(point,x.name).not.toBeNull();expect(Math.abs(point!.x),`${x.name} ${aspect}`).toBeLessThan(.85);expect(Math.abs(point!.y),`${x.name} ${aspect}`).toBeLessThan(.85)
    }}
  })
  it('turns smoothly',()=>{
    for(const x of watched){const start=watchStart(x.pass);let last=watchGaze(x.hero,x.pass,start,x.observer,390/844);for(let t=start+250;t<=start+WATCH;t+=250){const next=watchGaze(x.hero,x.pass,t,x.observer,390/844);expect(next.angleTo(last)*180/Math.PI,x.name).toBeLessThan(1);last=next}}
  })
  it('ranks a visible pass above a higher one lost in shadow',()=>{
    const zurich=journeys.find(x=>x.observer.id==='zurich'&&x.window.id==='morning-2026-10-09')!,passes=searchPasses(zurich.hero,zurich.observer,'48274')
    const dark=passes.filter(p=>p.night&&!p.seen);expect(dark.length).toBeGreaterThan(0);expect(recommendedPass(passes)!.seen).not.toBeNull()
  })
})
