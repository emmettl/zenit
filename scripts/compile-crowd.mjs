/** Offline: the Starlink positions behind the journey's last scene.
 * Reads the published, audited Starlink release, so it needs no source capture.
 * Three direct SGP4 samples per satellite, 240 s apart; the scene turns between them along the orbit's arc.
 */
import {readFile,writeFile,readdir,unlink} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {json2satrec,sgp4,eciToEcf,gstime} from 'satellite.js'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const index=JSON.parse(await readFile('src/large-constellation-releases.json','utf8')).starlink,bytes=await readFile('public/'+index.file.slice(2))
if(hash(bytes)!==index.sha256)throw Error('Starlink release does not match its index')
const release=JSON.parse(bytes),start=Date.parse(release.study.startUtc),STEP=240000,SAMPLES=3,LIMIT=1.25,end=start+STEP*(SAMPLES-1)
const movers=release.movers.filter(m=>Date.parse(m.eligibleStartUtc)<=start&&Date.parse(m.eligibleEndUtc)>=end)
const at=(record,epoch,time)=>{const state=sgp4({...record},(time-epoch)/60000),p=eciToEcf(state.position,gstime(new Date(time)));return [p.x/6378.137,p.z/6378.137,-p.y/6378.137]}
const length=v=>Math.hypot(...v),between=(a,b,t)=>{const mixed=a.map((x,i)=>x+(b[i]-x)*t),scale=(length(a)+(length(b)-length(a))*t)/length(mixed);return mixed.map(x=>x*scale)}
const packed=new Int16Array(movers.length*SAMPLES*3);let worst=0
movers.forEach((mover,i)=>{
  const record=json2satrec(mover.element,'a'),epoch=Date.parse(mover.element.EPOCH),points=Array.from({length:SAMPLES},(_,k)=>at(record,epoch,start+k*STEP))
  points.forEach((point,k)=>point.forEach((x,axis)=>{if(!Number.isFinite(x)||Math.abs(x)>=LIMIT)throw Error('Position outside the packed range: '+mover.id);packed[(k*movers.length+i)*3+axis]=Math.round(x/LIMIT*32767)}))
  for(let k=0;k<SAMPLES-1;k++)for(const t of [.25,.5,.75]){const real=at(record,epoch,start+(k+t)*STEP),drawn=between(points[k],points[k+1],t);worst=Math.max(worst,length(real.map((x,axis)=>x-drawn[axis]))*6378.137)}
})
if(worst>40)throw Error(`Interpolation error ${worst.toFixed(1)} km exceeds 40 km`)
const body=JSON.stringify({schemaVersion:1,kind:'crowd-positions',constellation:'starlink',release:index.sha256,startUtc:release.study.startUtc,stepSeconds:STEP/1000,samples:SAMPLES,limit:LIMIT,count:movers.length,rights:release.rights.id,positions:Buffer.from(packed.buffer).toString('base64')})+'\n',sha256=hash(body),file=`crowd-${sha256.slice(0,12)}.json`
for(const old of await readdir('public/data/orbital'))if(/^crowd-/.test(old)&&old!==file)await unlink('public/data/orbital/'+old)
await writeFile('public/data/orbital/'+file,body)
await writeFile('src/crowd-release.json',JSON.stringify({file:'./data/orbital/'+file,sha256,records:movers.length,startUtc:release.study.startUtc,stepSeconds:STEP/1000,samples:SAMPLES,sourceSha256:index.sha256,maximumInterpolationErrorKm:Math.round(worst*10)/10},null,2)+'\n')
console.log({records:movers.length,worstKm:worst,bytes:body.length,gzip:gzipSync(body).length,file})
