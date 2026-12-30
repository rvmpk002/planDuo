import { expect, test } from 'playwright/test'

test('the app does not expose demo data or store demo records in the browser', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('link', { name: 'Crear cuenta' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Explorar demo' })).toHaveCount(0)

  await page.goto('/demo')
  await expect(page).toHaveURL('/')
  await expect(page.getByText('Modo demostración:')).toHaveCount(0)

  const demoStorage = await page.evaluate(() => ({
    transactions: localStorage.getItem('planduo.demo.transactions.v1'),
    mode: sessionStorage.getItem('planduo.demo.enabled'),
  }))
  expect(demoStorage).toEqual({ transactions: null, mode: null })
})
