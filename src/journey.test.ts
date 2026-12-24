import {describe,it,expect} from 'vitest'
import {journeySample,journeyDuration,JOURNEY_DURATION,JOURNEY} from './journey'
import {cameraPose,ARRIVAL,LOOK_UP} from './camera'
const initial=Date.parse('2026-10-07T17:57:19Z'),start=Date.parse('2026-10-07T11:58:49Z'),end=Date.parse('2026-10-07T23:58:49Z')
const sample=(t:number)=>journeySample(t,initial,start,end)
describe('dated cinematic journey',()=>{
  it('covers the retained peak with a held descent clock and a 10x sky clock',()=>{
    expect(sample(12000).time).toBe(initial)
    expect(sample(15000).time).toBe(initial)
    expect(sample(JOURNEY.overview+JOURNEY.descent*ARRIVAL).time).toBe(initial)
    expect(sample(JOURNEY.overview+JOURNEY.descent*LOOK_UP).time).toBe(initial)
    expect(sample(JOURNEY.overview+JOURNEY.descent+9000).time).toBe(Date.parse('2026-10-07T17:58:49Z'))
    expect(sample(37000).progress).toBe(1)
    expect(sample(48000).time).toBe(initial+200000)
    expect(sample(59000).time).toBe(initial+200000)
  })
  it('stays inside dated bounds including narrowed windows',()=>{
    for(let t=0;t<180000;t+=73){const frame=sample(t);expect(frame.time).toBeGreaterThanOrEqual(start);expect(frame.time).toBeLessThanOrEqual(end);expect(frame.progress).toBeGreaterThanOrEqual(0);expect(frame.progress).toBeLessThanOrEqual(1)}
    for(let t=0;t<60000;t+=101){const frame=journeySample(t,initial,initial-1000,initial+1000);expect(frame.time).toBeGreaterThanOrEqual(initial-1000);expect(frame.time).toBeLessThanOrEqual(initial+1000)}
  })
  it('keeps camera and date continuous at each interior phase boundary',()=>{
    for(const t of [12000,JOURNEY.overview,JOURNEY.overview+JOURNEY.descent,48000]){const before=sample(t-.001),after=sample(t+.001);expect(Math.abs(before.time-after.time)).toBeLessThan(1);expect(cameraPose(before.progress).position.distanceTo(cameraPose(after.progress).position)).toBeLessThan(1e-6);expect(cameraPose(before.progress).rotation.angleTo(cameraPose(after.progress).rotation)).toBeLessThan(1e-6)}
  })
  it('conceals the dated repeat at a black orbital seam, with overshoot preserved',()=>{
    expect(sample(0).opacity).toBe(0);expect(sample(JOURNEY_DURATION-.001).opacity).toBeLessThan(1e-10)
    expect(sample(1000).opacity).toBe(1);expect(sample(59000).opacity).toBe(1)
    expect(sample(JOURNEY_DURATION+321)).toEqual(sample(321));expect(sample(JOURNEY_DURATION*5+321)).toEqual(sample(321))
    expect(cameraPose(sample(0).progress).position.distanceTo(cameraPose(sample(60000-.001).progress).position)).toBeLessThan(1e-6)
  })
  it('adds the closing crowd after the same journey, behind black at both ends',()=>{
    const whole=(t:number)=>journeySample(t,initial,start,end,'Sydney',true)
    for(const t of [0,9000,30000,59000,59900])expect(whole(t)).toEqual(sample(t))
    expect(journeyDuration(false)).toBe(JOURNEY_DURATION);expect(whole(JOURNEY_DURATION).opacity).toBeCloseTo(0,8);expect(whole(journeyDuration(true)-.001).opacity).toBeLessThan(1e-6)
    expect(whole(JOURNEY_DURATION+4000)).toMatchObject({crowd:4000,progress:0,opacity:1,stage:'The crowd in orbit'});expect(whole(journeyDuration(true)+321)).toEqual(sample(321));expect(sample(JOURNEY_DURATION+4000).crowd).toBeNull()
  })
})
