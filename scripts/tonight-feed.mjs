/** Turns two provider groups into the small file that Tonight reads. Fails rather than publish a doubtful feed. */
const NUMBERS=['MEAN_MOTION','ECCENTRICITY','INCLINATION','RA_OF_ASC_NODE','ARG_OF_PERICENTER','MEAN_ANOMALY','BSTAR','MEAN_MOTION_DOT','MEAN_MOTION_DDOT']
export const STATIONS={'25544':'ISS','48274':'Tiangong'}
export const FRESH_HOURS=72
function element(row,now){
  const id=String(row.NORAD_CAT_ID),epoch=String(row.EPOCH).endsWith('Z')?row.EPOCH:row.EPOCH+'Z',age=(now-Date.parse(epoch))/3600000
  if(!/^[1-9][0-9]{0,8}$/.test(id)||typeof row.OBJECT_NAME!=='string'||!Number.isFinite(age)||Math.abs(age)>FRESH_HOURS)return null
  if(NUMBERS.some(key=>typeof row[key]!=='number'||!Number.isFinite(row[key]))||row.MEAN_MOTION<=0||row.ECCENTRICITY<0||row.ECCENTRICITY>=1)return null
  return {NORAD_CAT_ID:id,OBJECT_NAME:row.OBJECT_NAME,OBJECT_ID:row.OBJECT_ID,EPOCH:epoch,CENTER_NAME:'EARTH',REF_FRAME:'TEME',TIME_SYSTEM:'UTC',MEAN_ELEMENT_THEORY:'SGP4',EPHEMERIS_TYPE:0,CLASSIFICATION_TYPE:row.CLASSIFICATION_TYPE,ELEMENT_SET_NO:row.ELEMENT_SET_NO,REV_AT_EPOCH:row.REV_AT_EPOCH,...Object.fromEntries(NUMBERS.map(key=>[key,row[key]]))}
}
export function compileTonight(sources,now){
  const all=group=>sources[group].rows.map(row=>element(row,now)).filter(Boolean),stations=all('stations').filter(x=>STATIONS[x.NORAD_CAT_ID]),seen=new Set(Object.keys(STATIONS))
  if(!stations.some(x=>x.NORAD_CAT_ID==='25544'))throw Error('No fresh ISS elements in the stations group')
  // The low, quick ones: a light that stands still teaches nobody where to look.
  const bright=all('visual').filter(x=>x.MEAN_MOTION>=11&&!seen.has(x.NORAD_CAT_ID)&&seen.add(x.NORAD_CAT_ID)).sort((a,b)=>Number(a.NORAD_CAT_ID)-Number(b.NORAD_CAT_ID))
  if(bright.length>400)throw Error('Unexpectedly large bright group')
  return {schemaVersion:1,kind:'tonight-elements',collectedUtc:now.toISOString(),freshHours:FRESH_HOURS,
    sources:Object.fromEntries(Object.entries(sources).map(([group,{url,sha256,rows}])=>[group,{url,sha256,rows:rows.length}])),
    rights:{id:'basic-ssa-citation',attribution:'CelesTrak standard GP; USSPACECOM / 18th Space Defense Squadron via Space-Track.org.',reference:'https://www.space-track.org/documentation#/odr',providerPolicy:'https://celestrak.org/usage-policy.php'},stations,bright}
}
