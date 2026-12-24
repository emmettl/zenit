import {smoothBetween} from './camera'
// Authored real-time composition. Every sky/body position still uses one dated UTC sample.
export const JOURNEY = {overview:16000,descent:12000,sky:20000,ascent:12000,crowd:9000,fade:1000} as const
export const JOURNEY_DURATION=JOURNEY.overview+JOURNEY.descent+JOURNEY.sky+JOURNEY.ascent
/** The closing crowd plays only once its own dated release has arrived. */
export const journeyDuration=(crowd:boolean)=>JOURNEY_DURATION+(crowd?JOURNEY.crowd:0)
export function journeySample(elapsed:number,initial:number,start:number,end:number,place='Sydney',withCrowd=false) {
  const duration=journeyDuration(withCrowd),t=((elapsed%duration)+duration)%duration
  const opening=Math.max(start,initial-12000*600),last=Math.min(end,initial+JOURNEY.sky*10)
  let crowd:number|null=null,progress=0,time=opening,rate=(initial-opening)/12000,stage='Orbital shells'
  if(t<JOURNEY.overview){time=opening+Math.min(t,12000)*rate;if(t>=12000)rate=0}
  else if(t<JOURNEY.overview+JOURNEY.descent){progress=(t-JOURNEY.overview)/JOURNEY.descent;time=initial;rate=0;stage=`Descending to ${place}`}
  else if(t<JOURNEY.overview+JOURNEY.descent+JOURNEY.sky){progress=1;rate=(last-initial)/JOURNEY.sky;time=initial+(t-JOURNEY.overview-JOURNEY.descent)*rate;stage=`The sky above ${place}`}
  else if(t>=JOURNEY_DURATION){crowd=t-JOURNEY_DURATION;time=last;rate=0;stage='The crowd in orbit'}
  else{progress=1-(t-JOURNEY.overview-JOURNEY.descent-JOURNEY.sky)/JOURNEY.ascent;time=last;rate=0;stage='Returning to orbit'}
  // The date changes behind black, both on the way in and at the repeat.
  const local=crowd??t,length=crowd===null?JOURNEY_DURATION:JOURNEY.crowd
  const opacity=smoothBetween(0,JOURNEY.fade,local)*(1-smoothBetween(length-JOURNEY.fade,length,local))
  return {elapsed:t,crowd,progress,time,rate,stage,opacity}
}
