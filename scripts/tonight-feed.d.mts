import type {TonightRelease} from '../src/tonight'
export const STATIONS:Record<string,string>
export const FRESH_HOURS:number
export function compileTonight(sources:Record<string,{url:string;sha256:string;rows:Record<string,unknown>[]}>,now:Date):TonightRelease&{schemaVersion:1;kind:string}
