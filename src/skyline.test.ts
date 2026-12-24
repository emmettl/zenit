import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {customObserver,OBSERVERS} from './observer'
import {SKYLINE_BINS,skylineAltitude,skylineFor,skylineTexels} from './skyline'
import studies from './study-windows.json'

const place=(id:string)=>skylineFor(OBSERVERS.find(x=>x.id===id)!)!
describe('measured skylines',()=>{
  it('covers every named place in every direction, and no other point',()=>{
    for(const observer of OBSERVERS){const profile=skylineFor(observer)!;for(const row of [profile.terrain,profile.built]){expect(row).toHaveLength(SKYLINE_BINS);expect(row.every(x=>Number.isInteger(x)&&x>=0&&x*.02<42)).toBe(true)}}
    expect(skylineFor(customObserver(-33.9,18.4))).toBeNull()
  })
  it('stands Table Mountain, the Uetliberg and the Harbour Bridge in their true directions',()=>{
    // Bearings and heights from the summit coordinates, not from the compiled profile.
    const summit=(id:string,latitude:number,longitude:number,height:number,eye:number)=>{const p=place(id),north=(latitude-p.latitude)*110950,east=(longitude-p.longitude)*111320*Math.cos(p.latitude*Math.PI/180);return {azimuth:Math.atan2(east,north)*180/Math.PI,altitude:Math.atan2(height-eye,Math.hypot(north,east))*180/Math.PI}}
    const table=summit('cape-town',-33.9575,18.4031,1060,12),hill=summit('zurich',47.3494,8.4915,870,402)
    for(const [id,peak] of [['cape-town',table],['zurich',hill]] as const)expect(Math.abs(skylineAltitude(place(id),peak.azimuth)-peak.altitude)).toBeLessThan(1)
    const span=place('sydney').span!,middle=(span.start+span.archTop.length/2)*360/SKYLINE_BINS;expect(middle).toBeGreaterThan(340);expect(middle).toBeLessThan(360)
    const crown=Math.floor(span.archTop.length/2);expect(span.archLow[crown]).toBeGreaterThan(span.deckTop[crown])
  })
  it('keeps the bridge open between its arch and deck',()=>{const p=place('sydney'),span=p.span!,texels=skylineTexels(p),at=(SKYLINE_BINS+span.start+Math.floor(span.archTop.length/2))*4;expect(texels[at]).toBeGreaterThan(texels[at+1]);expect(texels[at+1]).toBeGreaterThan(texels[at+2]);expect(texels[at+2]).toBeGreaterThan(texels[at+3])})
  it('ships exactly the audited profiles',()=>{const audit=JSON.parse(readFileSync('docs/evidence/skylines-2026-12-24.json','utf8'));expect(createHash('sha256').update(readFileSync('src/skylines.json')).digest('hex')).toBe(audit.compiled.sha256);expect(Object.keys(audit.places).sort()).toEqual([...studies.observers.map(x=>x.id)].sort())})
})
