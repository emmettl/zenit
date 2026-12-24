/** Offline: choose each place's station pass again from the published element sets. Payloads and manifests stay untouched. */
import {readFile,writeFile} from 'node:fs/promises'
import {json2satrec} from 'satellite.js'
import {searchPasses,recommendedPass} from '../src/pass-search.mjs'
const read=async path=>JSON.parse(await readFile(path,'utf8')),index=await read('src/study-windows.json')
for(const window of index.windows){
  const manifest=await read('public/'+window.manifest.slice(2)),cohorts=await read('public/data/'+manifest.evidence.orbital.file),start=Date.parse(window.study.startUtc),end=Date.parse(window.study.endUtc)
  const stations=cohorts.movers.filter(mover=>['25544','48274'].includes(mover.id)),sequences={}
  for(const observer of index.observers){
    const passes=stations.flatMap(({id,name,element})=>{const epoch=Date.parse(element.EPOCH);return searchPasses({baseline:json2satrec(element,'a'),epoch,start:Math.max(start,epoch-86400000),end:Math.min(end,epoch+86400000)},observer,id,name)})
    const pass=recommendedPass(passes);if(pass)sequences[observer.id]=pass
    console.log(window.id,observer.id,pass?.name,pass?.peakUtc,pass?.seen?`seen ${pass.seen.startUtc.slice(11,19)}–${pass.seen.endUtc.slice(11,19)}, up to ${pass.seen.maximumElevationDegrees.toFixed(0)}°`:'not seen')
  }
  window.sequences=sequences
}
await writeFile('src/study-windows.json',JSON.stringify(index,null,2)+'\n')
