import {test,expect} from '@playwright/test'
test('two fingers zoom the orbital view without selecting',async({page,browserName,isMobile})=>{
  test.skip(browserName!=='chromium','Playwright drives several touch points through Chromium only');void isMobile
  await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:'Explore',exact:true}).click();await page.getByRole('button',{name:/^Navigation shells/}).click()
  const canvas=page.locator('canvas'),radius=async()=>Number(await canvas.getAttribute('data-camera-radius')),before=await radius(),time=await canvas.getAttribute('data-study-time')
  const input=await page.context().newCDPSession(page);await input.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2})
  const touch=(type:'touchStart'|'touchMove'|'touchEnd',points:[number,number][])=>input.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))})
  await touch('touchStart',[[170,330]]);await touch('touchStart',[[170,330],[220,330]]);await touch('touchMove',[[145,330],[245,330]])
  await expect.poll(radius).toBeCloseTo(before/2,1);await touch('touchMove',[[170,330],[220,330]]);await expect.poll(radius).toBeCloseTo(before,1)
  await touch('touchEnd',[]);await expect(canvas).toHaveAttribute('data-study-time',time!);await expect(canvas).toHaveAttribute('data-following','none')
})
test('phone journey leaves most of the screen to the scene, and touching it opens no panels',async({page})=>{
  await page.setViewportSize({width:390,height:664});await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.install({time:new Date('2026-10-08T12:00:00Z')});await page.clock.pauseAt('2026-10-08T12:00:01Z');await page.goto('/');await expect(page.getByRole('button',{name:'Explore freely',exact:true})).toBeVisible({timeout:15000})
  await page.clock.runFor(1500);const caption=(await page.getByRole('region',{name:'Orbital introduction'}).boundingBox())!,controls=(await page.getByRole('region',{name:'Study and camera controls'}).boundingBox())!
  expect((controls.y-caption.y-caption.height)/664).toBeGreaterThan(.55)
  await page.mouse.move(195,360);await page.mouse.down();await page.mouse.move(240,360,{steps:4});await page.mouse.up()
  await expect(page.locator('main')).toHaveAttribute('data-journey-phase','Exploring');await expect(page.getByRole('region',{name:'Object catalogue'})).toBeHidden();await expect(page.getByRole('button',{name:'Play study',exact:true})).toBeVisible()
})
