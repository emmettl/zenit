import {Vector3} from 'three'
import {describe,expect,it} from 'vitest'
import {declination,DeviceSky,deviceRotation} from './device-sky'
import {OBSERVERS} from './observer'
import {horizonReading} from './stellar'
const zurich=OBSERVERS[1],facing=(sky:DeviceSky)=>horizonReading(new Vector3(0,0,-1).applyQuaternion(sky.rotation(zurich)!),zurich.latitude,zurich.longitude)
describe('phone held to the sky',()=>{
  it('knows how far magnetic north stands from true north',()=>{
    // NOAA calculator, 2027: Sydney about 12.8° east, Zurich about 3.6° east, Toronto about 10° west.
    expect(Math.abs(declination(-33.87,151.21)-12.8)).toBeLessThan(1);expect(Math.abs(declination(47.38,8.54)-3.6)).toBeLessThan(1);expect(Math.abs(declination(43.65,-79.38)+10)).toBeLessThan(1.2);expect(declination(0,180)).toBeCloseTo(declination(0,-180),6)
  })
  it('points the back of an upright Android phone where the W3C angles say',()=>{
    const sky=new DeviceSky();for(let i=0;i<60;i++)sky.read({alpha:0,beta:90,gamma:0,absolute:true},0,0);expect(facing(sky).altitude).toBeCloseTo(0,3);expect(Math.abs(((facing(sky).azimuth+180)%360)-180)).toBeLessThan(.01)
    for(let i=0;i<60;i++)sky.read({alpha:270,beta:130,gamma:0,absolute:true},0,0);expect(facing(sky).azimuth).toBeCloseTo(90,1);expect(facing(sky).altitude).toBeCloseTo(40,1)
    sky.trim=10;expect(facing(sky).azimuth).toBeCloseTo(100,1)
  })
  it('learns an iPhone’s north while it is tilted like a map, and keeps it when held up',()=>{
    const sky=new DeviceSky();expect(sky.read({alpha:200,beta:100,gamma:0,webkitCompassHeading:77,webkitCompassAccuracy:10},0,0)).toBe(false)
    // Its own angle frame is 50° out: at alpha 0 the top edge really points to 50°.
    for(let i=0;i<20;i++)expect(sky.read({alpha:0,beta:30,gamma:0,webkitCompassHeading:50,webkitCompassAccuracy:10},0,3)).toBe(true)
    for(let i=0;i<60;i++)sky.read({alpha:0,beta:120,gamma:0,webkitCompassHeading:230,webkitCompassAccuracy:10},0,3);expect(facing(sky).azimuth).toBeCloseTo(53,1);expect(facing(sky).altitude).toBeCloseTo(30,1)
  })
  it('keeps the W3C axes',()=>{expect(new Vector3(0,1,0).applyMatrix4(deviceRotation(90,0,0)).x).toBeCloseTo(-1,9)})
})
