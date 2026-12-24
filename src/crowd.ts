import {BufferAttribute,BufferGeometry,Matrix4,Points,Quaternion,Scene,ShaderMaterial,Vector3} from 'three'
import {earthSurface,smoothBetween,type CameraPose} from './camera'
import release from './crowd-release.json'

export interface Crowd {count:number;start:number;step:number;samples:number;limit:number;positions:Int16Array}
export const CROWD_RATE=60
/** The model time shown so many milliseconds into the closing scene, inside the retained samples. */
export const crowdTime=(crowd:Pick<Crowd,'start'|'step'|'samples'>,elapsed:number)=>crowd.start+Math.max(0,Math.min(elapsed*CROWD_RATE,crowd.step*(crowd.samples-1)))

export function readCrowd(value:unknown):Crowd {
  const r=value as {schemaVersion:number;kind:string;constellation:string;release:string;startUtc:string;stepSeconds:number;samples:number;limit:number;count:number;rights:string;positions:string}
  if(r?.schemaVersion!==1||r.kind!=='crowd-positions'||r.release!==release.sourceSha256||r.rights!=='basic-ssa-citation'||r.count!==release.records||r.samples!==release.samples||r.stepSeconds!==release.stepSeconds||!(r.limit>1&&r.limit<2)||typeof r.positions!=='string')throw Error('Unsupported crowd release')
  const start=Date.parse(r.startUtc),bytes=Uint8Array.from(atob(r.positions),x=>x.charCodeAt(0))
  if(!Number.isFinite(start)||bytes.length!==r.count*r.samples*6)throw Error('Incomplete crowd release')
  return {count:r.count,start,step:r.stepSeconds*1000,samples:r.samples,limit:r.limit,positions:new Int16Array(bytes.buffer)}
}
export async function loadCrowd(signal:AbortSignal):Promise<Crowd> {
  const response=await fetch(release.file,{signal});if(!response.ok)throw Error('Crowd unavailable')
  const bytes=await response.arrayBuffer();if(bytes.byteLength>1000000)throw Error('Crowd payload exceeds bound')
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
  if(digest!==release.sha256)throw Error('Crowd integrity check failed')
  return readCrowd(JSON.parse(new TextDecoder().decode(bytes)))
}

/** An authored view across the evening edge of Earth, drifting slowly. */
export function crowdCamera(elapsed:number,aspect:number):CameraPose {
  const radius=3.3*Math.max(1,.92/Math.max(.2,aspect))*(1.06-.06*smoothBetween(0,9000,elapsed)),position=earthSurface(14,104-elapsed*.0016).normalize().multiplyScalar(radius)
  return {position,rotation:new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(position,new Vector3(),new Vector3(0,1,0))),fieldOfView:43}
}

export function crowdView(pixelRatio:number) {
  const scene=new Scene(),geometry=new BufferGeometry(),material=new ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,uniforms:{ratio:{value:pixelRatio},limit:{value:1},phase:{value:0},shown:{value:0},sun:{value:new Vector3(1,0,0)}},
    vertexShader:`attribute vec3 first;attribute vec3 second;attribute vec3 third;uniform float ratio;uniform float limit;uniform float phase;uniform float shown;uniform vec3 sun;varying float light;varying float alpha;
      void main(){
        vec3 a=phase<1.0?first:second,b=phase<1.0?second:third;float t=phase<1.0?phase:phase-1.0;
        vec3 place=normalize(mix(a,b,t))*mix(length(a),length(b),t)*limit;
        float along=dot(place,sun),beside=length(place-along*sun);light=along<0.0?smoothstep(0.985,1.005,beside):1.0;
        float order=fract(float(gl_VertexID)*0.61803398875);alpha=smoothstep(order*0.8,order*0.8+0.2,shown);
        gl_PointSize=(2.1+0.7*light)*ratio;gl_Position=projectionMatrix*modelViewMatrix*vec4(place,1.0);if(alpha<=0.0)gl_Position=vec4(2.0,2.0,2.0,1.0);
      }`,
    fragmentShader:`varying float light;varying float alpha;void main(){float r=length(gl_PointCoord-0.5)*2.0;if(r>1.0)discard;gl_FragColor=vec4(mix(vec3(0.24,0.40,0.52),vec3(0.92,0.96,1.0),light),alpha*mix(0.55,0.95,light)*(1.0-smoothstep(0.55,1.0,r)));}`})
  const points=new Points(geometry,material);points.frustumCulled=false;points.visible=false;scene.add(points);let held:Crowd|null=null
  return {scene,dispose:()=>{geometry.dispose();material.dispose()},update:(crowd:Crowd|null,elapsed:number,sun:Vector3)=>{
    points.visible=Boolean(crowd);if(!crowd)return 0
    if(held!==crowd){held=crowd;['first','second','third'].forEach((name,i)=>geometry.setAttribute(name,new BufferAttribute(crowd.positions.subarray(i*crowd.count*3,(i+1)*crowd.count*3),3,true)));geometry.setDrawRange(0,crowd.count)}
    const u=material.uniforms;u.limit.value=crowd.limit;u.phase.value=Math.min(crowd.samples-1.0001,(crowdTime(crowd,elapsed)-crowd.start)/crowd.step);u.shown.value=smoothBetween(300,4200,elapsed);u.sun.value.copy(sun).normalize()
    return crowd.count
  }}
}
