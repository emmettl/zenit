import {crowdOrbits,duskSample,type CrowdOrbit} from './dusk'
const scope=self as unknown as {onmessage:((e:MessageEvent)=>void)|null;postMessage:(v:unknown,transfer?:Transferable[])=>void}
let orbits:CrowdOrbit[]=[]
scope.onmessage=({data})=>{try{
  if(data.release){orbits=crowdOrbits(data.release);return}
  const sample=duskSample(orbits,data.observer,data.time);scope.postMessage({key:data.key,sample},[sample.buffer])
}catch{scope.postMessage({key:data?.key,error:true})}}
