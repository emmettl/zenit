import {test,expect,type Page} from '@playwright/test'
test.describe.configure({timeout:60000})
async function advance(page:Page,target:number){const elapsed=Number(await page.locator('main').getAttribute('data-journey-elapsed'));await page.clock.fastForward(Math.max(1,target-elapsed));await page.clock.runFor(100)}
async function begin(page:Page){await page.emulateMedia({reducedMotion:'no-preference'});await page.clock.install({time:new Date('2026-10-08T12:00:00Z')});await page.clock.pauseAt('2026-10-08T12:00:01Z');await page.goto('/');await expect(page.getByRole('button',{name:'Explore freely',exact:true})).toBeVisible({timeout:15000})}

test('the journey closes on the dated Starlink crowd, then begins again',async({page})=>{
  await begin(page);const canvas=page.locator('canvas'),arrived=page.waitForResponse(response=>response.url().includes('/crowd-'));await advance(page,17000);await (await arrived).finished()
  await advance(page,64000);await expect(page.locator('main')).toHaveAttribute('data-introduction','crowd');await expect(canvas).toHaveAttribute('data-crowd','10628');await expect(page.getByTestId('study-time')).toContainText('2026-11-02 10:3')
  await expect(page.getByRole('region',{name:'Starlink in orbit'})).toContainText('10,628 satellites');await expect(page.locator('.iss-marker')).toBeHidden()
  await advance(page,70500);await expect(page.locator('main')).toHaveAttribute('data-journey-phase','Orbital shells');await expect(canvas).toHaveAttribute('data-crowd','0');await expect(page.getByTestId('study-time')).toContainText('2026-10-07')
})
test('without the crowd release the journey simply repeats',async({page})=>{
  await page.route('**/crowd-*.json',route=>route.abort());await begin(page);await advance(page,17000);await advance(page,58000);await advance(page,61500);await expect(page.locator('main')).toHaveAttribute('data-journey-phase','Orbital shells');await expect(page.locator('main')).toHaveAttribute('data-introduction','stations')
})
