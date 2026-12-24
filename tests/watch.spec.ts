import {test,expect,type Page} from '@playwright/test'
import {Quaternion,Vector3} from 'three'
test.describe.configure({timeout:60000})
async function advance(page:Page,target:number){const elapsed=Number(await page.locator('main').getAttribute('data-journey-elapsed'));await page.clock.fastForward(Math.max(1,target-elapsed));await page.clock.runFor(100)}
const vector=(value:string|null)=>new Vector3(...value!.split(',').map(Number) as [number,number,number])

test('the watched station leaves the shadow in frame, with one line saying which state it is in',async({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.install({time:new Date('2026-10-08T12:00:00Z')});await page.clock.pauseAt('2026-10-08T12:00:01Z');await page.goto('/');await expect(page.getByRole('button',{name:'Explore freely',exact:true})).toBeVisible({timeout:15000})
  const canvas=page.locator('canvas'),note=page.locator('.quiet-light'),size=page.viewportSize()!
  await advance(page,30300);await expect(note).toHaveText('ISS · dark, in Earth’s shadow');await expect(canvas).toHaveAttribute('data-hero-light','0.000000')
  for(const target of [34500,38000,42000,46000]){
    await advance(page,target);await expect(note).toHaveText('ISS · in sunlight');await expect(canvas).toHaveAttribute('data-hero-light','1.000000')
    const rotation=new Quaternion(...(await canvas.getAttribute('data-camera-rotation'))!.split(',').map(Number) as [number,number,number,number]).invert(),local=vector(await canvas.getAttribute('data-hero-position')).sub(vector(await canvas.getAttribute('data-camera-position'))).applyQuaternion(rotation),scale=Math.tan(50*Math.PI/180)
    expect(local.z).toBeLessThan(0);expect(Math.abs(local.x/-local.z/scale*size.height/size.width)).toBeLessThan(.9);expect(Math.abs(local.y/-local.z/scale)).toBeLessThan(.9)
  }
})

test('Journey reaches a sunlit pass in another window when this one has none',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');await expect(page.locator('canvas')).toHaveAttribute('data-orbital-count','616')
  await page.getByLabel('Observing place').selectOption('zurich');await expect(page.locator('.observer-controls')).toContainText('lost in a bright sky')
  await page.getByRole('button',{name:'Journey',exact:true}).click();await expect(page.locator('main')).toHaveAttribute('data-study-window','morning-2026-10-09');await expect(page.locator('main')).toHaveAttribute('data-observer','zurich');await expect(page.locator('canvas')).toHaveAttribute('data-hero-id','48274')
})
