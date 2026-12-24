import {test,expect} from '@playwright/test'
test('a named place has its skyline and quieter distant satellites on the ground, and neither from orbit',async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/');const canvas=page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-orbital-count','616');await expect(canvas).toHaveAttribute('data-skyline','none');await expect(canvas).toHaveAttribute('data-faint-families','1.000')
  await page.getByRole('button',{name:'Watch Sydney pass',exact:true}).click();await expect(canvas).toHaveAttribute('data-skyline','sydney');await expect(canvas).toHaveAttribute('data-faint-families','0.250')
  await page.getByRole('button',{name:'Show panels',exact:true}).click();await page.getByLabel('Observing place').selectOption('cape-town');await expect(canvas).toHaveAttribute('data-skyline','cape-town')
  await expect(page.getByRole('link',{name:/Skylines/})).toHaveAttribute('href','./licences/skylines.txt')
})
