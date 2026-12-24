import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {Vector3} from 'three'
import {constellationOrbits,constellationState,type ConstellationRelease} from './constellation'
import {crowdCamera,crowdTime,readCrowd} from './crowd'
import index from './crowd-release.json'
import releases from './large-constellation-releases.json'

const bytes=readFileSync('public/'+index.file.slice(2)),crowd=readCrowd(JSON.parse(bytes.toString()))
const source=JSON.parse(readFileSync('public/'+releases.starlink.file.slice(2),'utf8')) as ConstellationRelease
describe('closing crowd',()=>{
  it('is the audited Starlink release, complete for its eight minutes',()=>{
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(index.sha256);expect(index.sourceSha256).toBe(releases.starlink.sha256)
    const end=crowd.start+crowd.step*(crowd.samples-1);expect(source.movers.filter(m=>Date.parse(m.eligibleStartUtc)<=crowd.start&&Date.parse(m.eligibleEndUtc)>=end)).toHaveLength(crowd.count)
    expect(()=>readCrowd({...JSON.parse(bytes.toString()),count:5})).toThrow()
  })
  it('keeps each packed place within a kilometre of direct SGP4',()=>{
    const end=crowd.start+crowd.step*(crowd.samples-1),orbits=constellationOrbits({...source,movers:source.movers.filter(m=>Date.parse(m.eligibleStartUtc)<=crowd.start&&Date.parse(m.eligibleEndUtc)>=end)})
    for(let i=0;i<crowd.count;i+=397)for(let k=0;k<crowd.samples;k++){const real=constellationState(orbits[i],crowd.start+k*crowd.step)!.world,at=(k*crowd.count+i)*3,packed=new Vector3().fromArray(crowd.positions,at).multiplyScalar(crowd.limit/32767);expect(packed.distanceTo(real)*6378.137).toBeLessThan(1)}
  })
  it('never asks for a time outside its samples, and frames all of Earth on phone and desktop',()=>{
    expect(crowdTime(crowd,-5)).toBe(crowd.start);expect(crowdTime(crowd,9000)).toBeLessThanOrEqual(crowd.start+480000);expect(crowdTime(crowd,1e9)).toBe(crowd.start+480000)
    for(const aspect of [390/844,1280/720])for(const t of [0,9000]){const pose=crowdCamera(t,aspect),half=Math.tan(43*Math.PI/360)*Math.min(1,aspect);expect(Math.tan(Math.asin(1/pose.position.length()))).toBeLessThan(half)}
  })
})
