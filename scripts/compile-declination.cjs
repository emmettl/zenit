/** Offline: magnetic declination on a coarse grid, so a phone's compass can be turned to true north.
 * Usage: node scripts/compile-declination.cjs <unpacked geomagnetism 0.2.0 package>
 */
const {writeFileSync}=require('node:fs'),{resolve}=require('node:path'),geomagnetism=require(resolve(process.argv[2]))
const date=new Date('2027-01-01T00:00:00Z'),model=geomagnetism.model(date),south=-80,step=5,lonStep=10,tenths=[]
for(let lat=south;lat<=80;lat+=step)for(let lon=-180;lon<180;lon+=lonStep)tenths.push(Math.round(model.point([lat,lon]).decl*10))
writeFileSync('src/declination.json',JSON.stringify({model:'WMM2025 (NOAA/BGS, public domain), geomagnetism 0.2.0',date:date.toISOString(),south,step,west:-180,lonStep,rows:33,columns:36,tenths})+'\n')
