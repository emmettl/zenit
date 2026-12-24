import {test,expect,type Page} from '@playwright/test'
test.describe.configure({timeout:60000})
const canvas=(page:Page)=>page.locator('canvas'),now='2026-10-08T18:30:00Z'
async function tonight(page:Page,feed:'fresh'|'missing'='fresh'){
  await page.route('**/tonight-feed/tonight.json',route=>feed==='fresh'?route.fulfill({path:'tests/fixtures/tonight.json',contentType:'application/json',headers:{'access-control-allow-origin':'*'}}):route.abort())
  await page.clock.install({time:new Date(now)});await page.goto('/tonight/')
}
/** The visitor's answer about movement. Browsers differ in what they assume when nobody is there to ask. */
const motion=(page:Page,answer:'granted'|'denied')=>page.addInitScript(answer=>{
  const type=(window as unknown as {DeviceOrientationEvent?:object}).DeviceOrientationEvent??class extends Event{}
  Object.assign(type,{requestPermission:async()=>answer});Object.assign(window,{DeviceOrientationEvent:type})
},answer)
test.describe('tonight, above you',()=>{
  test.use({timezoneId:'Europe/Zurich'})
  test('names the next seen crossing for the likely place without asking for anything, and shows it',async({page})=>{
    await page.addInitScript(()=>{(window as unknown as {asked:number}).asked=0;navigator.geolocation.getCurrentPosition=()=>{(window as unknown as {asked:number}).asked++}})
    await tonight(page);await expect(page.locator('#headline')).toHaveText('Look up at 06:21.',{timeout:20000});await expect(page.locator('#when')).toHaveText('Tomorrow morning · Tiangong');await expect(page.locator('#words')).toContainText('lights up low in the southwest');await expect(page.locator('#place')).toHaveValue('zurich')
    expect(await page.evaluate(()=>(window as unknown as {asked:number}).asked)).toBe(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
    await page.getByRole('button',{name:'Show me',exact:true}).click();await expect(page.locator('body')).toHaveAttribute('data-mode','showing');await page.clock.runFor(6000);await expect.poll(async()=>Number(await canvas(page).getAttribute('data-time'))).toBeGreaterThan(Date.parse('2026-10-09T04:20:00Z'))
    await page.getByRole('button',{name:'Back to now',exact:true}).click();await expect(page.locator('body')).toHaveAttribute('data-mode','page');await expect.poll(async()=>Number(await canvas(page).getAttribute('data-time'))).toBeLessThan(Date.parse('2026-10-08T19:00:00Z'))
  })
  test('works for a visitor who says no, and for one whose orbits did not arrive',async({page})=>{
    await page.addInitScript(()=>{navigator.geolocation.getCurrentPosition=(_ok,no)=>no?.({code:1} as GeolocationPositionError)})
    await tonight(page);await expect(page.locator('#headline')).toContainText('Look up at',{timeout:20000});await page.getByRole('button',{name:'Use my location'}).click();await expect(page.locator('#note')).toContainText('that is fine');await expect(page.locator('#headline')).toContainText('Look up at')
    await page.locator('#place').selectOption('singapore');await expect(page.locator('#headline')).toContainText('Look up at');await expect(page.locator('#clock')).toContainText('Singapore')
    await page.unroute('**/tonight-feed/tonight.json');await page.route('**/tonight-feed/tonight.json',route=>route.abort());await page.reload();await expect(page.locator('#headline')).toHaveText('Today’s orbits could not be read.');await expect(page.locator('html')).toHaveAttribute('data-sky','ready')
  })
  test('uses a given location on the device only, and turns the sky with the phone',async({page})=>{
    const sent:string[]=[];page.on('request',request=>sent.push(request.url()+(request.postData()??'')))
    await page.addInitScript(()=>{navigator.geolocation.getCurrentPosition=ok=>ok({coords:{latitude:47.4123,longitude:8.4321,altitude:null}} as GeolocationPosition)});await motion(page,'granted')
    await tonight(page);await expect(page.locator('#headline')).toContainText('Look up at',{timeout:20000});await page.getByRole('button',{name:'Use my location'}).click();await expect(page.locator('#place')).toHaveValue('own');await expect(page.locator('#headline')).toContainText('Look up at');await expect(canvas(page)).toHaveAttribute('data-skyline','none')
    // A phone reports its direction all the time, so keep the last reading coming; the burst settles the smoothing.
    const turn=(alpha:number,beta:number,heading:number)=>page.evaluate(v=>{
      const state=window as unknown as {reading?:number[]},send=()=>{const [alpha,beta,heading]=state.reading!;dispatchEvent(Object.assign(new Event('deviceorientation'),{alpha,beta,gamma:0,webkitCompassHeading:heading,webkitCompassAccuracy:5}))}
      if(!state.reading)setInterval(send,50);state.reading=v;for(let i=0;i<40;i++)send()
    },[alpha,beta,heading])
    await turn(0,120,0);await page.getByRole('button',{name:'Hold up my phone'}).click();await expect(page.locator('body')).toHaveAttribute('data-mode','held');await turn(0,120,0);await expect(page.locator('#guide')).toContainText('flat like a map');await turn(0,30,0);await expect(canvas(page)).toHaveAttribute('data-held','true');await turn(0,115,180);await expect(page.locator('#guide')).toContainText('Turn')
    await page.getByRole('button',{name:'Put it down'}).click();await expect(canvas(page)).toHaveAttribute('data-held','false');expect(sent.filter(x=>x.includes('47.4')||x.includes('8.43'))).toEqual([])
  })
  test('stays whole for a visitor who keeps movement private',async({page})=>{
    await motion(page,'denied');await tonight(page);await expect(page.locator('#headline')).toContainText('Look up at',{timeout:20000});await page.getByRole('button',{name:'Hold up my phone'}).click()
    await expect(page.locator('#note')).toContainText('No movement access, and that is fine');await expect(page.locator('body')).toHaveAttribute('data-mode','page');await expect(page.locator('#headline')).toContainText('Look up at')
  })
  test('a silent device is told so, and a second try gets its full wait',async({page})=>{
    await motion(page,'granted')
    await tonight(page);await expect(page.locator('#headline')).toContainText('Look up at',{timeout:20000});await page.clock.pauseAt(new Date(Date.parse(now)+600000))
    const body=page.locator('body');await page.getByRole('button',{name:'Hold up my phone'}).click();await expect(body).toHaveAttribute('data-mode','held');await page.clock.runFor(1500)
    await page.getByRole('button',{name:'Put it down'}).click();await page.getByRole('button',{name:'Hold up my phone'}).click();await page.clock.runFor(1500);await expect(body).toHaveAttribute('data-mode','held')
    await page.clock.runFor(1500);await expect(body).toHaveAttribute('data-mode','page');await expect(page.locator('#note')).toContainText('does not report which way it points')
  })
})
test('the crowd above one evening goes dark, and can be paused, moved and placed',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/from-dusk/?from=cape-town');await expect(page.locator('html')).toHaveAttribute('data-dusk','ready',{timeout:30000});await expect(page.getByRole('button',{name:'Play',exact:true})).toBeVisible();await expect(canvas(page)).toHaveAttribute('data-skyline','cape-town')
  const number=async(name:string)=>Number(await canvas(page).getAttribute('data-'+name)),slider=page.getByRole('slider',{name:'Time of evening'})
  await expect.poll(()=>number('lit')).toBeGreaterThan(120);const lit=await number('lit');await slider.fill('950');await expect.poll(()=>number('dark')).toBeGreaterThan(80);expect(await number('lit')).toBeLessThan(lit/2)
  await page.locator('#place').selectOption('sydney');await expect(canvas(page)).toHaveAttribute('data-skyline','sydney');await expect(page.locator('#when')).toHaveText('Sydney · 2 November 2026');const start=await number('time');await page.getByRole('button',{name:'Play',exact:true}).click();await expect.poll(()=>number('time'),{timeout:15000}).toBeGreaterThan(start+60000);await page.getByRole('button',{name:'Pause',exact:true}).click()
  const gaze=await canvas(page).getAttribute('data-gaze');await canvas(page).press('ArrowLeft');await expect(canvas(page)).not.toHaveAttribute('data-gaze',gaze!);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
})
test('the main edition leads to both ground pages',async({page})=>{await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/?explore=discover');await expect(page.getByRole('link',{name:/The whole crowd, from dusk/})).toHaveAttribute('href','./from-dusk/');await expect(page.getByRole('navigation',{name:'Experience'}).getByRole('link',{name:'Tonight'})).toHaveAttribute('href','./tonight/')})
