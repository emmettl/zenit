/** Daily: collect the orbital elements behind Tonight.
 * Usage: node scripts/collect-tonight.mjs <output file> [previous file]
 * One request per group. CelesTrak refreshes these groups every two hours and asks not to be polled more often.
 * This runs in its own scheduled job, never in the build and never from a visitor's browser.
 */
import {createHash} from 'node:crypto'
import {mkdir,writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'
import {compileTonight} from './tonight-feed.mjs'
const output=process.argv[2];if(!output)throw Error('Name the output file')
const sources={}
for(const group of ['stations','visual']){
  const url=`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=json`,response=await fetch(url,{headers:{'User-Agent':'orbital-study-daily-collector'},signal:AbortSignal.timeout(60000)}),text=await response.text()
  if(!response.ok)throw Error(`CelesTrak answered ${response.status} for ${group}: ${text.slice(0,200)}`)
  let rows;try{rows=JSON.parse(text)}catch{throw Error(`CelesTrak sent no data for ${group}: ${text.slice(0,200)}`)}
  sources[group]={url,sha256:createHash('sha256').update(text).digest('hex'),rows}
}
const release=compileTonight(sources,new Date())
await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(release)+'\n')
console.log(`Collected ${release.stations.length} stations and ${release.bright.length} bright satellites; station elements from ${release.stations.map(x=>x.EPOCH).join(', ')}.`)
