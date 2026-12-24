import {Matrix4,Quaternion,Vector3} from 'three'
import grid from './declination.json'
import {observerBasis} from './camera'
import type {ObserverLocation} from './observer'
const RADIANS=Math.PI/180

/** Degrees that magnetic north lies east of true north, from a coarse World Magnetic Model grid. */
export function declination(latitude:number,longitude:number):number {
  const row=Math.max(0,Math.min(grid.rows-1.0001,(latitude-grid.south)/grid.step)),column=((longitude-grid.west)/grid.lonStep%grid.columns+grid.columns)%grid.columns
  const r=Math.floor(row),c=Math.floor(column),at=(y:number,x:number)=>grid.tenths[y*grid.columns+x%grid.columns]/10,u=column-c,v=row-r,base=at(r,c),near=(x:number)=>base+((x-base+540)%360+360)%360-180
  return base*(1-u)*(1-v)+near(at(r,c+1))*u*(1-v)+near(at(r+1,c))*(1-u)*v+near(at(r+1,c+1))*u*v
}
/** Device axes in a frame of x east, y north, z up, from the W3C Z-X'-Y'' angles. */
export function deviceRotation(alpha:number,beta:number,gamma:number):Matrix4 {
  return new Matrix4().makeRotationZ(alpha*RADIANS).multiply(new Matrix4().makeRotationX(beta*RADIANS)).multiply(new Matrix4().makeRotationY(gamma*RADIANS))
}
export interface Reading {alpha:number|null;beta:number|null;gamma:number|null;absolute?:boolean;webkitCompassHeading?:number;webkitCompassAccuracy?:number}
/** Turns motion readings into where the back of the phone points.
 * Android gives angles from magnetic north. An iPhone's turning angle starts anywhere, so north is learned
 * from its compass, and only while the phone is tilted like a map: held upright, "the way the top points" flips over. */
export class DeviceSky {
  private north:number|null=null
  private view:Quaternion|null=null
  /** Degrees added by the visitor to line the picture up with something they can see. */
  trim=0
  get ready(){return this.north!==null&&this.view!==null}
  read(event:Reading,screenAngle:number,magnetic:number):boolean {
    if(event.alpha===null||event.beta===null||event.gamma===null||![event.alpha,event.beta,event.gamma].every(Number.isFinite))return false
    const rotation=deviceRotation(event.alpha,event.beta,event.gamma),top=new Vector3(0,1,0).transformDirection(rotation),face=new Vector3(0,0,1).transformDirection(rotation)
    if(event.webkitCompassHeading!==undefined){
      if(face.z>.35&&Math.hypot(top.x,top.y)>.4&&(event.webkitCompassAccuracy??0)>=0){
        const offset=event.webkitCompassHeading-Math.atan2(top.x,top.y)/RADIANS,turn=this.north===null?0:((offset-this.north+540)%360+360)%360-180
        this.north=this.north===null?offset:this.north+turn*.08
      }
    }else if(event.absolute)this.north=0
    const turned=rotation.multiply(new Matrix4().makeRotationZ(-screenAngle*RADIANS)),next=new Quaternion().setFromRotationMatrix(new Matrix4().makeRotationZ(-((this.north??0)+magnetic)*RADIANS).multiply(turned))
    this.view=this.view?this.view.slerp(next,.35):next
    return this.ready
  }
  /** Camera rotation in the Earth-fixed frame. */
  rotation(observer:ObserverLocation):Quaternion|null {
    if(!this.view||this.north===null)return null
    const {east,north,up}=observerBasis(observer.latitude,observer.longitude),frame=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(east,north,up)),trim=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-this.trim*RADIANS)
    return frame.multiply(trim).multiply(this.view)
  }
}
/** Ask for motion only from a tap. Resolves false when the visitor or the browser says no. */
export async function askForMotion():Promise<boolean> {
  const type=(window as unknown as {DeviceOrientationEvent?:{requestPermission?:()=>Promise<string>}}).DeviceOrientationEvent
  if(!type)return false
  if(!type.requestPermission)return true
  try{return await type.requestPermission()==='granted'}catch{return false}
}
