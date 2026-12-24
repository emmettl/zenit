import {ClampToEdgeWrapping,DataTexture,FloatType,NearestFilter,PlaneGeometry,Mesh,RGBAFormat,Scene,ShaderMaterial,Vector3,type Matrix4,type PerspectiveCamera} from 'three'
import {observerNormal} from './camera'
import type {ObserverLocation} from './observer'
import source from './skylines.json' with {type:'json'}

interface Span {start:number;archTop:number[];archLow:number[];deckTop:number[];deckLow:number[]}
interface Profile {viewpoint:string;latitude:number;longitude:number;terrain:number[];built:number[];span?:Span}
const PLACES=source.places as Record<string,Profile>
export const SKYLINE_BINS=source.bins

/** The named places have a measured skyline; a point of your own keeps the bare horizon. */
export const skylineFor=(observer:ObserverLocation):Profile|null=>Object.hasOwn(PLACES,observer.id)?PLACES[observer.id]:null
/** How high the skyline stands, in degrees, at a true bearing. */
export function skylineAltitude(profile:Profile,azimuth:number){const bin=Math.floor(((azimuth%360+360)%360)*SKYLINE_BINS/360)%SKYLINE_BINS;return Math.max(profile.terrain[bin],profile.built[bin])*source.stepDegrees}

/** Two rows of angles: terrain and buildings, then the two open bands of a bridge. */
export function skylineTexels(profile:Profile){
  const texels=new Float32Array(SKYLINE_BINS*2*4)
  for(let i=0;i<SKYLINE_BINS;i++){texels[i*4]=profile.terrain[i]*source.stepDegrees;texels[i*4+1]=profile.built[i]*source.stepDegrees}
  const span=profile.span
  if(span)span.archTop.forEach((top,i)=>texels.set([top,span.archLow[i],span.deckTop[i],span.deckLow[i]].map(x=>x*source.stepDegrees),(SKYLINE_BINS+(span.start+i)%SKYLINE_BINS)*4))
  return texels
}

export interface SkylineView {update:(observer:ObserverLocation,camera:PerspectiveCamera,world:Matrix4,amount:number,night:number)=>string;scene:Scene;dispose:()=>void}
export function skylineView():SkylineView {
  const scene=new Scene(),geometry=new PlaneGeometry(2,2),textures=new Map<string,DataTexture>()
  const material=new ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{profile:{value:null},cameraWorld:{value:null},inverseProjection:{value:null},up:{value:new Vector3()},north:{value:new Vector3()},east:{value:new Vector3()},amount:{value:0},night:{value:1}},
    vertexShader:`varying vec2 screen;void main(){screen=position.xy;gl_Position=vec4(position.xy,0.0,1.0);}`,
    fragmentShader:`precision highp float;varying vec2 screen;uniform sampler2D profile;uniform mat4 cameraWorld;uniform mat4 inverseProjection;uniform vec3 up;uniform vec3 north;uniform vec3 east;uniform float amount;uniform float night;
      const float BINS=${SKYLINE_BINS}.0;
      vec4 at(float bin,int row){return texelFetch(profile,ivec2(int(mod(bin,BINS)),row),0);}
      float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      void main(){
        vec3 ray=normalize(mat3(cameraWorld)*(inverseProjection*vec4(screen,1.0,1.0)).xyz);
        float altitude=degrees(asin(clamp(dot(ray,up),-1.0,1.0)));
        float edge=max(fwidth(altitude),0.0001);
        if(altitude< -0.5||altitude>42.0)discard;
        float azimuth=degrees(atan(dot(ray,east),dot(ray,north)+1e-9)),x=mod(azimuth,360.0)*BINS/360.0,bin=floor(x);
        vec4 here=at(bin,0),span=at(bin,1);
        float ridge=mix(here.r,at(bin+1.0,0).r,x-bin);
        #define BELOW(limit) clamp(((limit)-altitude)/edge+0.5,0.0,1.0)
        float land=ridge>0.0?BELOW(ridge):0.0,built=here.g>0.0?BELOW(here.g):0.0;
        float bridge=span.r>0.0?max(BELOW(span.r)*(1.0-BELOW(span.g)),BELOW(span.b)*(1.0-BELOW(span.a))):0.0;
        // Authored: town light in the low sky, so the outline reads, a floodlit bridge and a few lit windows.
        float glow=exp(-max(altitude,0.0)/6.0)*0.5*night;
        vec4 colour=vec4(0.30,0.27,0.24,glow);
        float haze=exp(-max(altitude,0.0)/3.0);
        colour=mix(colour,vec4(vec3(0.026,0.046,0.060)+haze*vec3(0.014,0.020,0.022),1.0),land);
        colour=mix(colour,vec4(vec3(0.030,0.040,0.048)+night*vec3(0.20,0.16,0.105),1.0),bridge);
        colour=mix(colour,vec4(vec3(0.010,0.019,0.026)+haze*vec3(0.006,0.007,0.007),1.0),built);
        vec2 grid=vec2(x/1.9,altitude/0.20),cell=floor(grid),inside=abs(fract(grid)-0.5);
        float lit=step(0.90,hash(cell))*step(inside.x,0.26)*step(inside.y,0.24);
        float room=step(altitude+0.22,here.g)*step(0.12,altitude);
        colour.rgb+=built*room*lit*night*(0.25+0.5*hash(cell+7.0))*vec3(0.95,0.70,0.40);
        gl_FragColor=vec4(colour.rgb,colour.a*amount);
      }`})
  const quad=new Mesh(geometry,material);quad.frustumCulled=false;scene.add(quad)
  return {scene,dispose:()=>{for(const texture of textures.values())texture.dispose();geometry.dispose();material.dispose()},update:(observer,camera,world,amount,night)=>{
    const profile=amount>0?skylineFor(observer):null;quad.visible=Boolean(profile);if(!profile)return 'none'
    let texture=textures.get(observer.id);if(!texture){texture=new DataTexture(skylineTexels(profile),SKYLINE_BINS,2,RGBAFormat,FloatType);texture.minFilter=texture.magFilter=NearestFilter;texture.wrapS=texture.wrapT=ClampToEdgeWrapping;texture.needsUpdate=true;textures.set(observer.id,texture)}
    const u=material.uniforms;u.profile.value=texture;u.cameraWorld.value=world;u.inverseProjection.value=camera.projectionMatrixInverse;u.amount.value=amount;u.night.value=night
    const up=observerNormal(observer.latitude,observer.longitude);u.up.value.copy(up);u.north.value.set(0,1,0).addScaledVector(up,-up.y).normalize();u.east.value.copy(u.north.value).cross(up).normalize()
    return observer.id
  }}
}
