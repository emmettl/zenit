import {gstime} from 'satellite.js'
import {Vector3} from 'three'
import {earthSurface,EARTH_RADIUS_KM,horizonDirection,observerNormal} from './camera'
import {askForMotion,declination,DeviceSky,type Reading} from './device-sky'
import {earthFixedSun,illumination} from './illumination'
import {OBSERVERS,type ObserverLocation} from './observer'
import {orbitalPosition,orbitalState,type Propagator} from './orbital'
import type {StationPass} from './pass-search.mjs'
import {createSkyStage,handleGaze,skyLights} from './sky-stage'
import {horizonReading,loadCatalogue} from './stellar'
import {clock,compassWord,dayWords,likelyPlace,loadTonight,passWords,tonightName,tonightOrbit,untilWords,zoneOf,type PassPoint,type TonightRelease} from './tonight'

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
const deviceZone=Intl.DateTimeFormat().resolvedOptions().timeZone,reduced=matchMedia('(prefers-reduced-motion: reduce)')
const controller=new AbortController(),device=new DeviceSky(),labels=el('labels'),guide=el('guide'),note=el('note')
const PATH=[.98,.76,.46],WARM=[1,.95,.82],DARK=[.42,.55,.64],QUIET=[.78,.87,.94],SPEED=12
let observer:ObserverLocation=likelyPlace(deviceZone),release:TonightRelease|null=null,passes:StationPass[]=[],chosen:StationPass|null=null,search:Worker|null=null
let showing:{from:number;began:number;until:number}|null=null,holding=false,heard=false,revision=0
const orbits=new Map<string,Propagator>();let bright:{name:string;orbit:Propagator}[]=[]
const say=(text:string)=>{note.textContent=text;note.hidden=!text}
/** The clock on screen: now, or the moment of the crossing being shown. */
const skyTime=()=>showing?Math.min(showing.until,showing.from+(performance.now()-showing.began)*(reduced.matches?0:SPEED)):Date.now()

async function start(){
  const catalogue=await loadCatalogue(controller.signal,'../').catch(()=>null),stage=createSkyStage(el('sky'),catalogue,observer),lights=skyLights(1200,stage.ratio);stage.scene.add(lights.points);stage.look({altitude:32,azimuth:observer.latitude<0?0:180})
  const tag=(name:string)=>{const node=document.createElement('span');node.className=name;labels.append(node);return node},station=tag('station'),begins=tag('point'),ends=tag('point'),bearings=['N','E','S','W'].map(text=>{const node=tag('bearing');node.textContent=text;return node})
  const pin=(node:HTMLElement,direction:Vector3|null,text?:string)=>{const at=direction&&stage.project(direction);node.hidden=!at;if(at){if(text!==undefined&&node.textContent!==text)node.textContent=text;node.style.left=`${at.x}px`;node.style.top=`${at.y}px`}}
  const zone=()=>zoneOf(observer,deviceZone)
  const point=(orbit:Propagator,time:number):PassPoint=>{const p=orbitalPosition(orbit,time,observer)!;return {time,altitude:p.altitude,azimuth:p.azimuth}}
  let path:{direction:Vector3;lit:boolean}[]=[],pathEnds:{first:PassPoint;last:PassPoint}|null=null,others:{direction:Vector3;weight:number}[]=[],othersAt=0

  function choose(pass:StationPass|null){
    chosen=pass;path=[];pathEnds=null;const orbit=pass&&orbits.get(pass.objectId)
    if(pass&&orbit){
      const seen=pass.seen!,from=Date.parse(seen.startUtc),to=Date.parse(seen.endUtc)
      for(let t=Date.parse(pass.riseUtc);t<=Date.parse(pass.setUtc);t+=2500){const p=orbitalPosition(orbit,t,observer);if(p&&p.altitude>0)path.push({direction:horizonDirection(p.altitude,p.azimuth,observer),lit:t>=from&&t<=to})}
      pathEnds={first:point(orbit,from),last:point(orbit,to)}
      const peak=point(orbit,Date.parse(seen.highestUtc));el('words').textContent=passWords(pass,pathEnds.first,peak,pathEnds.last);if(!holding)stage.look({altitude:Math.min(45,Math.max(20,peak.altitude*.7)),azimuth:peak.azimuth})
    }
    el<HTMLButtonElement>('show').disabled=!pass;describe()
  }
  function describe(){
    const now=Date.now();el('clock').textContent=`${clock(skyTime(),zone())} ${observer.id==='own'?'':observer.name}`.trim()
    if(!chosen)return
    const from=Date.parse(chosen.seen!.startUtc),to=Date.parse(chosen.seen!.endUtc),live=now>=from&&now<=to
    el('when').textContent=`${live?'Right now':dayWords(from,now,zone())} · ${tonightName(chosen.objectId)}`;el('headline').textContent=live?'Look up now.':`Look up at ${clock(from,zone())}.`
    el('countdown').hidden=live;el('countdown').textContent=untilWords(from-now)
  }
  function list(){el('list').replaceChildren(...passes.slice(0,8).map(pass=>{const item=document.createElement('li'),button=document.createElement('button'),from=Date.parse(pass.seen!.startUtc);button.textContent=`${dayWords(from,Date.now(),zone())}, ${clock(from,zone())} · ${tonightName(pass.objectId)} · up to ${Math.round(pass.seen!.maximumElevationDegrees)}°`;button.onclick=()=>{choose(pass);el('more').removeAttribute('open')};item.append(button);return item}))}
  function find(){
    stopShowing();if(!release)return;search?.terminate();const key=++revision;passes=[];choose(null);list()
    el('when').textContent=`Tonight, above ${observer.id==='own'?'you':observer.name}`;el('headline').textContent='Finding the next crossing…';el('words').textContent='';el('countdown').hidden=true
    search=new Worker(new URL('./tonight.worker.ts',import.meta.url),{type:'module'});const failed=()=>{el('headline').textContent='The crossing could not be worked out.';el('words').textContent='The sky below still shows the present moment. Reload to try again.'}
    search.onerror=failed;search.onmessage=({data})=>{if(data.key!==revision)return;if(data.error){failed();return}
      passes=(data.passes as StationPass[]).filter(x=>Date.parse(x.seen!.endUtc)>Date.now());list()
      if(passes[0])choose(passes[0]);else{el('headline').textContent='Nothing to see here for now.';el('words').textContent='In the days these orbits cover, both stations cross this place only in daylight or in Earth’s shadow. This often lasts a week or two. Try another place.'}
    };search.postMessage({key,now:Date.now(),observer,stations:release.stations,freshHours:release.freshHours})
  }
  function stopShowing(){if(!showing)return;showing=null;el('show').textContent='Show me';mode()}
  function mode(){document.body.dataset.mode=showing?'showing':holding?'held':'page'}
  function move(next:ObserverLocation){observer=next;stage.place(next);othersAt=0;const own=next.id==='own',select=el<HTMLSelectElement>('place');select.querySelector('[value=own]')?.remove();if(own)select.add(new Option('Where I am','own'));select.value=next.id;find();if(!release)describe()}

  el<HTMLSelectElement>('place').replaceChildren(...OBSERVERS.map(x=>new Option(x.name,x.id)));el<HTMLSelectElement>('place').value=observer.id
  el<HTMLSelectElement>('place').onchange=event=>{const next=OBSERVERS.find(x=>x.id===(event.target as HTMLSelectElement).value);if(next){say('');move(next)}}
  el('locate').onclick=()=>{
    if(!navigator.geolocation){say('This browser cannot tell where you are. Choose the nearest place instead.');return}
    say('Asking your device where you are…');navigator.geolocation.getCurrentPosition(({coords})=>{say('');move({id:'own',name:'Where I am',latitude:coords.latitude,longitude:coords.longitude,heightKm:Math.max(.002,Math.min(8,(coords.altitude??50)/1000))})},
      ()=>say('No location, and that is fine. Choose the nearest place; the time is right to within a minute or two for about 100 km around it.'),{maximumAge:600000,timeout:15000})
  }
  el('show').onclick=()=>{
    if(showing){stopShowing();return}if(!chosen)return
    const from=Date.parse(chosen.seen!.startUtc)-15000,until=Date.parse(chosen.seen!.endUtc)+15000
    showing=reduced.matches?{from:Date.parse(chosen.seen!.highestUtc),until,began:performance.now()}:{from,until,began:performance.now()};el('show').textContent='Back to now';mode()
  }
  const listen=(event:Event)=>{const reading=event as unknown as Reading;if(reading.alpha===null)return;heard=true;if(event.type==='deviceorientation'&&reading.webkitCompassHeading===undefined&&!reading.absolute)return
    device.read(reading,screen.orientation?.angle??0,declination(observer.latitude,observer.longitude))}
  let patience=0
  function letGo(){clearTimeout(patience);holding=false;stage.hold(null);guide.hidden=true;el('hold').textContent='Hold up my phone';for(const name of ['deviceorientation','deviceorientationabsolute'])removeEventListener(name,listen);mode()}
  el('hold').onclick=async()=>{
    if(holding){letGo();return}say('')
    if(!await askForMotion()){say('No movement access, and that is fine. Drag the sky to look around.');return}
    holding=true;heard=false;device.trim=0;el('hold').textContent='Put it down';for(const name of ['deviceorientation','deviceorientationabsolute'])addEventListener(name,listen);mode()
    clearTimeout(patience);patience=window.setTimeout(()=>{if(holding&&!heard){letGo();say('This device does not report which way it points. Open this page on a phone, or drag the sky.')}},2500)
  }
  handleGaze(stage,(dx,dy)=>{if(holding){device.trim+=dx;return}stage.look({altitude:stage.gaze.altitude+dy,azimuth:stage.gaze.azimuth+dx})})

  /** Other bright satellites, a few times a second: sunlit, above the horizon, under a dark enough sky. */
  function lookForOthers(time:number,sun:Vector3){
    if(Math.abs(time-othersAt)<(showing?1500:400))return;othersAt=time;others=[];if(stage.sunHeight>-6)return
    const normal=observerNormal(observer.latitude,observer.longitude),site=earthSurface(observer.latitude,observer.longitude).addScaledVector(normal,observer.heightKm/EARTH_RADIUS_KM),turn=gstime(new Date(time))
    for(const {orbit} of bright){const state=orbitalState(orbit,time,turn);if(!state)continue;const direction=state.world.clone().sub(site).normalize();if(direction.dot(normal)<.03)continue;const weight=illumination(state.world,sun).transition;if(weight>.02)others.push({direction,weight})}
  }
  let lastText=0
  function frame(){
    const time=skyTime();if(showing&&!reduced.matches&&time>=showing.until)stopShowing()
    stage.at(time);const sun=earthFixedSun(time),target=chosen?orbits.get(chosen.objectId):null,place=target?orbitalPosition(target,time,observer):null,up=Boolean(place&&place.altitude>0),direction=up?horizonDirection(place!.altitude,place!.azimuth,observer):null,lit=up?illumination(place!.world,sun).transition:0
    if(showing&&direction&&!holding){const g=stage.gaze,turn=((place!.azimuth-g.azimuth+540)%360)-180,ease=reduced.matches?1:.06;stage.look({altitude:g.altitude+(Math.max(18,Math.min(70,place!.altitude))-g.altitude)*ease,azimuth:g.azimuth+turn*ease})}
    if(holding)stage.hold(device.rotation(observer))
    lookForOthers(time,sun);lights.begin();for(const step of path)lights.add(step.direction,step.lit?PATH:DARK,step.lit?.55:.3,step.lit?2.6:2)
    for(const other of others)lights.add(other.direction,QUIET,.85*other.weight,3.4)
    if(direction)lights.add(direction,lit>.5?WARM:DARK,lit>.5?1:.7,lit>.5?44:5);stage.canvas.dataset.lights=String(lights.commit());stage.canvas.dataset.others=String(others.length);stage.canvas.dataset.stationLight=lit.toFixed(3);stage.canvas.dataset.station=up?`${place!.altitude.toFixed(2)},${place!.azimuth.toFixed(2)}`:''
    stage.draw()
    pin(station,direction,chosen?`${tonightName(chosen.objectId)}${lit>.5?'':' · in shadow'}`:'');for(const [node,at] of [[begins,pathEnds?.first],[ends,pathEnds?.last]] as const)pin(node,at&&(!showing||!direction)?horizonDirection(at.altitude,at.azimuth,observer):null,at?clock(at.time,zone()):'')
    bearings.forEach((node,i)=>pin(node,horizonDirection(-1,i*90,observer)))
    const now=performance.now();if(now-lastText>500){lastText=now;describe();point_(time,direction)}
    if(!document.hidden)requestAnimationFrame(frame)
  }
  /** While the phone is held up: which way to turn it. */
  function point_(time:number,direction:Vector3|null){
    if(!holding){guide.hidden=true;return}guide.hidden=false
    if(!device.ready){guide.textContent='Hold the phone flat like a map for a moment, so it can find north.';return}
    const at=chosen?Date.parse(chosen.seen!.startUtc):0,target=direction&&time>=at-60000?direction:pathEnds?horizonDirection(pathEnds.first.altitude,pathEnds.first.azimuth,observer):null;if(!target){guide.hidden=true;return}
    const facing=horizonReading(new Vector3(0,0,-1).applyQuaternion(stage.camera.quaternion),observer.latitude,observer.longitude),goal=horizonReading(target,observer.latitude,observer.longitude),turn=((goal.azimuth-facing.azimuth+540)%360)-180,lift=goal.altitude-facing.altitude,off=new Vector3(0,0,-1).applyQuaternion(stage.camera.quaternion).angleTo(target)*180/Math.PI
    const what=target===direction?`${tonightName(chosen!.objectId)} is here`:`It ${chosen!.seen!.begins==='shadow'?'lights up':'appears'} here at ${clock(at,zone())}`
    guide.textContent=off<14?`${what}.`:[Math.abs(turn)>12&&facing.altitude<75?`Turn ${turn>0?'right':'left'}, to the ${compassWord(goal.azimuth)}`:'',Math.abs(lift)>10?`${lift>0?'tilt up':'tilt down'}`:''].filter(Boolean).join(', ').replace(/^t/,'T')||`${what}.`
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(chosen&&Date.parse(chosen.seen!.endUtc)<Date.now())find();requestAnimationFrame(frame)}})
  const resize=new ResizeObserver(()=>{const sheet=document.querySelector('main')!.getBoundingClientRect(),beside=sheet.width<innerWidth*.7;if(holding)stage.inset(0,0);else stage.inset(beside?sheet.width*.8:0,beside?0:Math.max(0,Math.min(innerHeight*.55,sheet.height-50)));stage.fit()});resize.observe(el('sky'));resize.observe(document.querySelector('main')!);stage.fit();mode();requestAnimationFrame(frame);document.documentElement.dataset.sky='ready'

  try{
    release=await loadTonight(controller.signal);for(const element of release.stations)orbits.set(String(element.NORAD_CAT_ID),tonightOrbit(element,release.freshHours));bright=release.bright.map(element=>({name:element.OBJECT_NAME,orbit:tonightOrbit(element,release!.freshHours)}))
    const age=(Date.now()-Date.parse(release.collectedUtc))/3600000;el('source').textContent=`Orbits collected ${new Date(release.collectedUtc).toISOString().slice(0,16).replace('T',' ')} UTC. They are used for three days, and are best on the first: a crossing days ahead can shift by seconds to a minute.`
    if(age>release.freshHours){el('headline').textContent='Today’s orbits have not arrived.';el('words').textContent='The last ones are too old to trust, so no time is given. The stars are still right for this moment.';return}
    find()
  }catch{el('headline').textContent='Today’s orbits could not be read.';el('words').textContent='The stars are still right for this moment. Reload to try again, or watch the journey.'}
}
start().catch(()=>{el('headline').textContent='This browser cannot draw the sky.';el('words').textContent='The page needs WebGL.'})
