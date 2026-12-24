import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {compileTonight} from '../scripts/tonight-feed.mjs'
import {OBSERVERS} from './observer'
import {orbitalPosition} from './orbital'
import {searchPasses} from './pass-search.mjs'
import {dayWords,likelyPlace,passWords,readTonight,tonightOrbit,untilWords} from './tonight'

const fixture=JSON.parse(readFileSync('tests/fixtures/tonight.json','utf8')),now=new Date('2026-10-08T18:00:00Z')
const rows=(items:Record<string,unknown>[])=>items.map(x=>({...x,NORAD_CAT_ID:Number(x.NORAD_CAT_ID),EPOCH:String(x.EPOCH).replace('Z','')}))
const sources=(stations=rows(fixture.stations),visual=rows([...fixture.bright,...fixture.stations]))=>({stations:{url:'s',sha256:'a',rows:stations},visual:{url:'v',sha256:'b',rows:visual}})
describe('tonight feed',()=>{
  it('keeps both stations and each bright satellite once, in a form the page accepts',()=>{
    const feed=compileTonight(sources(),now);expect(feed.stations.map(x=>String(x.NORAD_CAT_ID)).sort()).toEqual(['25544','48274']);expect(feed.bright).toHaveLength(fixture.bright.length);expect(readTonight(JSON.parse(JSON.stringify(feed))).stations).toHaveLength(2)
  })
  it('refuses to publish without fresh, whole ISS elements',()=>{
    expect(()=>compileTonight(sources(),new Date('2026-10-20T00:00:00Z'))).toThrow('ISS');expect(()=>compileTonight(sources(rows(fixture.stations).map(x=>({...x,INCLINATION:null}))),now)).toThrow('ISS')
    expect(()=>readTonight({...fixture,rights:{id:'other'}})).toThrow()
  })
  it('finds seen crossings beyond the studies’ one-day limit, and none beyond its own',()=>{
    const orbit=tonightOrbit(fixture.stations[0],72),passes=searchPasses({...orbit,start:now.getTime()},OBSERVERS[0]).filter(x=>x.seen);expect(passes.length).toBeGreaterThan(0);expect(passes.some(x=>Date.parse(x.peakUtc)>orbit.epoch+86400000)).toBe(true)
    expect(orbitalPosition(orbit,orbit.epoch+71*3600000)).not.toBeNull();expect(orbitalPosition(orbit,orbit.epoch+73*3600000)).toBeNull()
  })
})
describe('plain words',()=>{
  const zone='Europe/Zurich',at=(text:string)=>Date.parse(text)
  it('names the day as a person would',()=>{
    const evening=at('2026-10-08T17:00:00Z');expect(dayWords(at('2026-10-08T18:30:00Z'),evening,zone)).toBe('Tonight');expect(dayWords(at('2026-10-09T04:20:00Z'),evening,zone)).toBe('Tomorrow morning');expect(dayWords(at('2026-10-08T23:30:00Z'),evening,zone)).toBe('Late tonight');expect(dayWords(at('2026-10-10T18:00:00Z'),evening,zone)).toBe('Saturday evening')
    expect(untilWords(20000)).toBe('in less than a minute');expect(untilWords(125*60000)).toBe('in 2 h 5 min');expect(untilWords(50*3600000)).toBe('in 2 d 2 h')
    expect(likelyPlace('Europe/Zurich').id).toBe('zurich');expect(likelyPlace('Pacific/Auckland').id).toBe('sydney')
  })
  it('says where to look in one sentence',()=>{
    const pass={seen:{startUtc:'2026-10-08T18:00:00Z',endUtc:'2026-10-08T18:04:00Z',begins:'horizon',ends:'shadow'}} as never,p=(altitude:number,azimuth:number)=>({time:0,altitude,azimuth})
    expect(passWords(pass,p(10,290),p(61,200),p(40,120))).toBe('It climbs out of the west, reaches 61° in the south and goes dark in the southeast. 4 minutes, brighter than most stars.')
  })
})
