import type {Propagator} from './orbital'
import type {ObserverLocation} from './observer'
export type SeenEdge='horizon'|'twilight'|'shadow'
export interface SeenPass {begins:SeenEdge;ends:SeenEdge;startUtc:string;endUtc:string;highestUtc:string;maximumElevationDegrees:number}
export interface StationPass {objectId:string;name:string;riseUtc:string;peakUtc:string;setUtc:string;maximumElevationDegrees:number;peakAzimuthDegrees:number;peakRangeKm:number;solarAltitudeDegrees:number;night:boolean;seen:SeenPass|null}
export function searchPasses(orbit:Propagator,observer:ObserverLocation,objectId?:string,name?:string):StationPass[]
export function recommendedPass(passes:StationPass[]):StationPass|null
export const SEEN:{minimumAltitude:number;darkSun:number;minimumSeconds:number}
export function fullySunlit(position:{x:number;y:number;z:number},date:Date):boolean
