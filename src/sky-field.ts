import {BufferGeometry,Float32BufferAttribute,Matrix4,Mesh,PlaneGeometry,Points,ShaderMaterial,Vector3} from 'three'
import {type Catalogue,catalogueDirection,starColour} from './stellar'

/** Catalogue stars as unit directions. The caller owns the rotation and the uniforms. */
export function starField(catalogue:Catalogue|null,pixelRatio:number,up:Vector3) {
  const directions=(catalogue?.stars??[]).map(catalogueDirection),starGeometry=new BufferGeometry()
  starGeometry.setAttribute('position',new Float32BufferAttribute(directions.flatMap(x=>x.toArray()),3))
  starGeometry.setAttribute('tint',new Float32BufferAttribute((catalogue?.stars??[]).flatMap(x=>starColour(x.bv)),3))
  starGeometry.setAttribute('magnitude',new Float32BufferAttribute((catalogue?.stars??[]).map(x=>x.mag),1))
  starGeometry.setAttribute('starIndex',new Float32BufferAttribute(directions.map((_,i)=>i),1))
  const starMaterial=new ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{pixelRatio:{value:pixelRatio},selected:{value:-1},ground:{value:0},solarOpacity:{value:1},compact:{value:0},up:{value:up}},vertexShader:`attribute vec3 tint; attribute float magnitude; attribute float starIndex;
    uniform float pixelRatio; uniform float selected; uniform float ground; uniform float solarOpacity; uniform float compact; uniform vec3 up;
    varying vec3 colour; varying float opacity;
    void main(){float chosen=1.0-step(0.1,abs(starIndex-selected));colour=mix(tint,vec3(1.0,0.77,0.42),chosen);float intensity=mix(clamp(0.52+(6.0-magnitude)*0.08,0.52,1.0),clamp(0.68+(6.0-magnitude)*0.075,0.68,1.0),compact);float diameter=mix(clamp(2.0+(6.0-magnitude)*0.42,2.0,5.0),clamp(2.15+(6.0-magnitude)*0.5,2.15,5.8),compact);opacity=intensity*solarOpacity;gl_PointSize=(diameter+chosen*5.0)*pixelRatio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);if(ground>0.5&&dot((modelMatrix*vec4(position,1.0)).xyz,up)<=0.0)gl_Position=vec4(2.0,2.0,2.0,1.0);}`,
    fragmentShader:`uniform float compact;varying vec3 colour; varying float opacity;void main(){vec2 p=gl_PointCoord-0.5;float r=length(p);if(r>0.5)discard;float soft=exp(-10.0*dot(p,p))*(1.0-smoothstep(0.3,0.5,r));float core=exp(-6.0*dot(p,p))*(1.0-smoothstep(0.35,0.5,r));float light=mix(soft,core,compact);gl_FragColor=vec4(colour,opacity*light);}`})
  const stars=new Points(starGeometry,starMaterial);stars.frustumCulled=false;stars.matrixAutoUpdate=false
  return {stars,directions,starGeometry,starMaterial}
}
/** The opaque analytic WGS84 horizon, drawn over the globe or on its own. */
export function groundLayer(up:Vector3) {
  const groundGeometry=new PlaneGeometry(2,2)
  const groundMaterial=new ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{origin:{value:new Vector3()},cameraWorld:{value:new Matrix4()},inverseProjection:{value:new Matrix4()},up:{value:up},amount:{value:0}},vertexShader:`varying vec2 screen;void main(){screen=position.xy;gl_Position=vec4(position.xy,0.0,1.0);}`,fragmentShader:`precision highp float;varying vec2 screen;uniform vec3 origin;uniform mat4 cameraWorld;uniform mat4 inverseProjection;uniform vec3 up;uniform float amount;
    void main(){vec3 ray=normalize(mat3(cameraWorld)*(inverseProjection*vec4(screen,1.0,1.0)).xyz);vec3 o=origin*vec3(1.0,${1/ (1-1/298.257223563)},1.0);vec3 d=ray*vec3(1.0,${1/ (1-1/298.257223563)},1.0);float a=dot(d,d),b=dot(o,d),c=dot(o,o)-1.0;float disc=b*b-a*c;bool ground=b<0.0&&disc>=0.0&&(-b-sqrt(max(0.0,disc)))/a>0.0;float limb=(b/sqrt(a)+sqrt(max(c,0.0)))/length(o);float band=exp(-abs(limb)*70.0);vec3 colour=ground?vec3(0.018,0.035,0.041)+band*vec3(0.03,0.055,0.065):vec3(0.13,0.25,0.31);gl_FragColor=vec4(colour,amount*(ground?1.0:band*0.5));}`})
  const groundQuad=new Mesh(groundGeometry,groundMaterial);groundQuad.frustumCulled=false;
  return {groundQuad,groundGeometry,groundMaterial}
}
