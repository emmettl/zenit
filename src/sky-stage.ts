import {BufferGeometry,Color,Float32BufferAttribute,Matrix4,PerspectiveCamera,Points,Quaternion,Scene,ShaderMaterial,Vector3,WebGLRenderer} from 'three'
import {EARTH_RADIUS_KM,earthSurface,horizonDirection,observerNormal,smoothBetween} from './camera'
import type {ObserverLocation} from './observer'
import {groundLayer,starField} from './sky-field'
import {skylineView} from './skyline'
import {type Catalogue,solarAltitude,stellarRotation,twilightOpacity} from './stellar'

/** Lights given as directions from the observer. Shapes: 0 a lit satellite, 1 a dot along a path. */
export function skyLights(capacity:number,pixelRatio:number) {
  const geometry=new BufferGeometry(),attribute=(name:string,size:number)=>{const value=new Float32BufferAttribute(new Float32Array(capacity*size),size);geometry.setAttribute(name,value);return value}
  const position=attribute('position',3),tint=attribute('tint',3),strength=attribute('strength',1),size=attribute('size',1)
  const material=new ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{ratio:{value:pixelRatio}},
    vertexShader:`attribute vec3 tint;attribute float strength;attribute float size;uniform float ratio;varying vec3 colour;varying float alpha;varying float wide;void main(){colour=tint;alpha=strength;wide=step(9.0,size);gl_PointSize=size*ratio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);if(strength<=0.0)gl_Position=vec4(2.0,2.0,2.0,1.0);}`,
    fragmentShader:`varying vec3 colour;varying float alpha;varying float wide;void main(){float r=length(gl_PointCoord-0.5)*2.0;if(r>1.0)discard;float plain=1.0-smoothstep(0.45,1.0,r),glow=max(smoothstep(0.22,0.13,r),exp(-r*5.0)*(1.0-r)*0.7);gl_FragColor=vec4(colour,alpha*mix(plain,glow,wide));}`})
  const points=new Points(geometry,material);points.frustumCulled=false;let used=0
  return {points,begin(){used=0},add(direction:Vector3,colour:readonly number[],alpha:number,width:number){if(used>=capacity||alpha<=0)return;position.setXYZ(used,direction.x,direction.y,direction.z);tint.setXYZ(used,colour[0],colour[1],colour[2]);strength.setX(used,alpha);size.setX(used,width);used++},commit(){geometry.setDrawRange(0,used);for(const x of [position,tint,strength,size])x.needsUpdate=true;return used},dispose(){geometry.dispose();material.dispose()}}
}

const NIGHT=new Color('#05090e'),DUSK=new Color('#13283d'),DAY=new Color('#2d5f86')
export interface Gaze {altitude:number;azimuth:number}
/** A sky seen from one place: stars, ground and skyline around the visitor, and whatever lights a page adds. */
export function createSkyStage(host:HTMLElement,catalogue:Catalogue|null,observer:ObserverLocation,view={portrait:72,landscape:58,stars:1}) {
  const renderer=new WebGLRenderer({antialias:true}),ratio=Math.min(devicePixelRatio,2);renderer.setPixelRatio(ratio);renderer.autoClear=false;host.append(renderer.domElement)
  const canvas=renderer.domElement,scene=new Scene(),stars=new Scene(),ground=new Scene(),camera=new PerspectiveCamera(70,1,.1,3),up=new Vector3(),field=starField(catalogue,ratio,up),layer=groundLayer(up),skyline=skylineView()
  stars.add(field.stars);ground.add(layer.groundQuad);field.starMaterial.uniforms.ground.value=1;layer.groundMaterial.uniforms.amount.value=1
  let place=observer,gaze:Gaze={altitude:35,azimuth:0},held:Quaternion|null=null,time=Date.now(),sunHeight=-90,covered={left:0,bottom:0}
  const site=(from:ObserverLocation)=>earthSurface(from.latitude,from.longitude).addScaledVector(observerNormal(from.latitude,from.longitude),from.heightKm/EARTH_RADIUS_KM)
  const stage={canvas,scene,camera,ratio,
    get gaze(){return gaze},get held(){return held!==null},get sunHeight(){return sunHeight},get observer(){return place},
    place(next:ObserverLocation){place=next},
    at(next:number){time=next},
    look(next:Gaze){gaze={altitude:Math.max(-15,Math.min(88,next.altitude)),azimuth:((next.azimuth%360)+360)%360}},
    /** While a phone holds the view, its rotation replaces the gaze. */
    hold(next:Quaternion|null){held=next},
    /** Pixels a panel covers; the gaze is centred in what remains. */
    inset(left:number,bottom:number){covered={left,bottom}},
    toward:(altitude:number,azimuth:number)=>horizonDirection(altitude,azimuth,place),
    /** Where a direction falls on the page, in CSS pixels. */
    project(direction:Vector3){const point=direction.clone().applyMatrix4(camera.matrixWorldInverse);if(point.z>=0)return null;point.applyMatrix4(camera.projectionMatrix);return {x:(point.x+1)/2*host.clientWidth,y:(1-point.y)/2*host.clientHeight}},
    draw(){
      up.copy(observerNormal(place.latitude,place.longitude));sunHeight=solarAltitude(time,place)
      if(held)camera.quaternion.copy(held);else camera.quaternion.setFromRotationMatrix(new Matrix4().lookAt(new Vector3(),horizonDirection(gaze.altitude,gaze.azimuth,place),up))
      camera.updateMatrixWorld();field.stars.matrix.copy(stellarRotation(new Date(time).toISOString()));field.stars.matrixWorldNeedsUpdate=true
      field.starMaterial.uniforms.solarOpacity.value=view.stars*twilightOpacity(sunHeight);const dark=1-smoothBetween(-14,-4,sunHeight),day=smoothBetween(-6,4,sunHeight)
      renderer.setClearColor(NIGHT.clone().lerp(DUSK,1-dark).lerp(DAY,day))
      const u=layer.groundMaterial.uniforms;u.origin.value.copy(site(place));u.cameraWorld.value.copy(camera.matrixWorld);u.inverseProjection.value.copy(camera.projectionMatrixInverse)
      canvas.dataset.skyline=skyline.update(place,camera,camera.matrixWorld,1,1-smoothBetween(-10,-2,sunHeight))
      canvas.dataset.time=String(time);canvas.dataset.gaze=`${gaze.altitude.toFixed(2)},${gaze.azimuth.toFixed(2)}`;canvas.dataset.held=String(held!==null)
      renderer.clear();renderer.render(stars,camera);renderer.render(scene,camera);renderer.render(ground,camera);renderer.render(skyline.scene,camera)
    },
    fit(){const {width,height}=host.getBoundingClientRect();if(!width||!height)return;renderer.setSize(width,height);camera.aspect=width/height;camera.fov=height>width?view.portrait:view.landscape;field.starMaterial.uniforms.compact.value=Math.min(width,height)<=650?1:0;if(covered.left||covered.bottom)camera.setViewOffset(width,height,-covered.left/2,covered.bottom/2,width,height);else camera.clearViewOffset();camera.updateProjectionMatrix();stage.draw()},
    dispose(){field.starGeometry.dispose();field.starMaterial.dispose();layer.groundGeometry.dispose();layer.groundMaterial.dispose();skyline.dispose();renderer.dispose()},
  }
  return stage
}
export type SkyStage=ReturnType<typeof createSkyStage>
/** Drag, arrow keys and pinch, shared by the pages that stand on the ground. */
export function handleGaze(stage:SkyStage,turned:(horizontal:number,vertical:number)=>void) {
  const canvas=stage.canvas;canvas.tabIndex=0;canvas.style.touchAction='none';let last:{id:number;x:number;y:number}|null=null
  const turn=(dx:number,dy:number)=>turned(dx,dy)
  canvas.addEventListener('pointerdown',event=>{if(!event.isPrimary||event.button!==0)return;last={id:event.pointerId,x:event.clientX,y:event.clientY};canvas.setPointerCapture(event.pointerId)})
  canvas.addEventListener('pointermove',event=>{if(last?.id!==event.pointerId)return;const scale=stage.camera.fov/Math.max(1,canvas.clientHeight);turn(-(event.clientX-last.x)*scale/Math.max(.35,Math.cos(stage.gaze.altitude*Math.PI/180)),(event.clientY-last.y)*scale);last={id:event.pointerId,x:event.clientX,y:event.clientY}})
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)canvas.addEventListener(name,event=>{if(last?.id===event.pointerId)last=null})
  canvas.addEventListener('keydown',event=>{const steps:Record<string,[number,number]>={ArrowLeft:[-4,0],ArrowRight:[4,0],ArrowUp:[0,4],ArrowDown:[0,-4]};if(steps[event.key]){event.preventDefault();turn(...steps[event.key])}})
}
