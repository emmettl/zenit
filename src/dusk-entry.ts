import {Vector3} from 'three'
import {observerNormal} from './camera'
import {loadConstellation} from './constellation'
import {DUSK_RATE,DUSK_STEP,duskGaze,EVENINGS} from './dusk'
import {OBSERVERS,type ObserverLocation} from './observer'
import {createSkyStage,handleGaze,skyLights} from './sky-stage'
import {loadCatalogue} from './stellar'
import {clock,likelyPlace,zoneOf} from './tonight'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const signal=new AbortController().signal,deviceZone=Intl.DateTimeFormat().resolvedOptions().timeZone,reduced=matchMedia('(prefers-reduced-motion: reduce)')
const LIT=[1,.96,.86],EMBER=[1,.52,.2],DARK=[.34,.47,.58]
async function start(){
  const asked=new URLSearchParams(location.search).get('from');let observer:ObserverLocation=OBSERVERS.find(x=>x.id===asked)??likelyPlace(deviceZone)
  const catalogue=await loadCatalogue(signal,'../').catch(()=>null),stage=createSkyStage(el('sky'),catalogue,observer,{portrait:88,landscape:72,stars:.38}),lights=skyLights(5000,stage.ratio);stage.scene.add(lights.points)
  const play=el<HTMLButtonElement>('play'),slider=el<HTMLInputElement>('time'),choice=el<HTMLSelectElement>('place'),tally=document.querySelector<HTMLElement>('.tally')!
  const bearings=['N','E','S','W'].map((text,i)=>{const node=document.createElement('span');node.className='bearing';node.textContent=text;el('labels').append(node);return {node,azimuth:i*90}})
  let evening=EVENINGS[observer.id],began=Date.parse(evening.start),length=evening.minutes*60000,elapsed=0,playing=false,guided=true,last=performance.now(),place=0,worker:Worker|null=null,count=0,shown=new Float32Array(0),lastText=0
  const samples=new Map<number,Float32Array>(),asking=new Set<string>()
  const ask=(index:number)=>{const key=`${place}:${index}`;if(!worker||samples.has(index)||asking.has(key)||asking.size>2)return;asking.add(key);worker.postMessage({key,observer,time:began+index*DUSK_STEP})}
  function begin(next:ObserverLocation){observer=next;evening=EVENINGS[next.id];began=Date.parse(evening.start);length=evening.minutes*60000;elapsed=0;place++;samples.clear();shown.fill(-1);guided=true;stage.place(next);el('when').textContent=`${next.name} · ${evening.day}`;slider.value='0'}
  function set(on:boolean){playing=on;last=performance.now();play.textContent=on?'Pause':elapsed>=length?'Again':'Play'}
  const up=new Vector3(),direction=new Vector3()
  function draw(step:number){
    const index=Math.min(Math.floor(elapsed/DUSK_STEP),Math.floor(length/DUSK_STEP)-1),a=samples.get(index),b=samples.get(index+1);for(let i=index;i<index+4;i++)ask(i)
    for(const key of samples.keys())if(key<index-1||key>index+6)samples.delete(key)
    const ready=Boolean(a&&b);stage.at(began+elapsed);if(guided)stage.look(duskGaze(observer,elapsed/length))
    if(a&&b){
      const t=(elapsed-index*DUSK_STEP)/DUSK_STEP,ease=step<=0?1:1-Math.exp(-step/450),dusk=Math.max(0,Math.min(1,(-stage.sunHeight-3)/6));let lit=0,dark=0,above=0;up.copy(observerNormal(observer.latitude,observer.longitude));lights.begin()
      for(let i=0;i<count;i++){
        const k=i*4,from=a[k+3],to=b[k+3];if(from<0||to<0){shown[i]=-1;continue}
        direction.set(a[k]+(b[k]-a[k])*t,a[k+1]+(b[k+1]-a[k+1])*t,a[k+2]+(b[k+2]-a[k+2])*t).normalize();const height=direction.dot(up);if(height<=0){shown[i]=-1;continue}
        const light=from+(to-from)*t,was=shown[i]<0?light:shown[i],now=was+(light-was)*ease;shown[i]=now;above++;if(height>.17365)light>.5?lit++:dark++
        const leaving=Math.max(0,now-light),low=Math.min(1,height*6),colour=leaving>.04?EMBER:now>.3?LIT:DARK
        lights.add(direction,colour,low*Math.max(.32*dusk,now*(.25+.7*dusk)),leaving>.04?7:now>.3?4.6:2.2)
        // A short wake, so a moving light is never mistaken for a star.
        if(now>.3)for(let wake=1;wake<=4;wake++){const s=t-wake*.11;direction.set(a[k]+(b[k]-a[k])*s,a[k+1]+(b[k+1]-a[k+1])*s,a[k+2]+(b[k+2]-a[k+2])*s).normalize();lights.add(direction,colour,low*now*(.42-.08*wake)*(.3+.7*dusk),2.6-.3*wake)}
      }
      lights.commit();stage.canvas.dataset.above=String(above);stage.canvas.dataset.lit=String(lit);stage.canvas.dataset.dark=String(dark)
      const now=performance.now();if(now-lastText>200||step<=0){lastText=now;el('lit').textContent=`${lit} in sunlight`;el('dark').textContent=`${dark} gone dark`}
    }
    stage.draw();for(const {node,azimuth} of bearings){const at=stage.project(stage.toward(-1,azimuth));node.hidden=!at;if(at){node.style.left=`${at.x}px`;node.style.top=`${at.y}px`}}
    el('clock').textContent=`${clock(began+elapsed,zoneOf(observer,deviceZone))} ${observer.name}`;slider.setAttribute('aria-valuetext',`${clock(began+elapsed,zoneOf(observer,deviceZone))} in ${observer.name}, Sun ${Math.round(Math.abs(stage.sunHeight))}° ${stage.sunHeight<0?'below':'above'} the horizon`)
    return ready
  }
  function frame(now:number){
    const step=Math.min(100,now-last);last=now;const ready=draw(step);if(playing&&ready){elapsed=Math.min(length,elapsed+step*DUSK_RATE);slider.value=String(Math.round(elapsed/length*1000));if(elapsed>=length)set(false)}
    if(!document.hidden)requestAnimationFrame(frame)
  }
  choice.replaceChildren(...OBSERVERS.map(x=>new Option(x.name,x.id)));choice.value=observer.id
  choice.onchange=()=>{begin(OBSERVERS.find(x=>x.id===choice.value)!);set(!reduced.matches)}
  play.onclick=()=>{if(elapsed>=length){elapsed=0;guided=true;shown.fill(-1)}set(!playing)}
  slider.oninput=()=>{set(false);elapsed=Number(slider.value)/1000*length;shown.fill(-1)}
  handleGaze(stage,(dx,dy)=>{guided=false;stage.look({altitude:stage.gaze.altitude+dy,azimuth:stage.gaze.azimuth+dx})})
  document.addEventListener('visibilitychange',()=>{if(document.hidden)set(false);else{last=performance.now();requestAnimationFrame(frame)}})
  reduced.addEventListener('change',()=>{if(reduced.matches)set(false)})
  begin(observer);const sheet=document.querySelector('main')!,resize=new ResizeObserver(()=>{const box=sheet.getBoundingClientRect(),beside=box.width<innerWidth*.7;stage.inset(beside?box.width*.8:0,beside?0:Math.max(0,Math.min(innerHeight*.45,box.height-50)));stage.fit()});resize.observe(el('sky'));resize.observe(sheet);stage.fit();requestAnimationFrame(frame)

  const release=await loadConstellation(signal,'starlink');count=release.movers.length;shown=new Float32Array(count).fill(-1)
  worker=new Worker(new URL('./dusk.worker.ts',import.meta.url),{type:'module'});const failed=()=>{set(false);play.disabled=slider.disabled=true;el('words').hidden=false;el('words').textContent='The calculation stopped. Reload to try again.'}
  worker.onerror=failed;worker.onmessage=({data})=>{asking.delete(data.key);if(data.error){failed();return}const [at,index]=String(data.key).split(':').map(Number);if(at===place)samples.set(index,data.sample)}
  worker.postMessage({release:{movers:release.movers}});el('words').textContent='The Sun has set here. It still shines on them.';tally.hidden=false;play.disabled=slider.disabled=false
  el('source').textContent=`${count.toLocaleString('en')} satellites from one retained snapshot of 2 November 2026. Positions are calculated every ${DUSK_STEP/1000} seconds and joined by straight lines.`
  document.documentElement.dataset.dusk='ready';set(!reduced.matches)
}
start().catch(()=>{el('words').textContent='The crowd could not be brought in. Reload to try again.'})
