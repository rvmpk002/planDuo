import { expect, test } from 'playwright/test'

function dateOffset(days: number) {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

async function expectNoHorizontalOverflow(page: import('playwright/test').Page) {
  const viewport = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.width)
}

test('demo registra y edita movimientos y evalúa una compra', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Explorar demo' }).click()
  await expect(page.getByText('Modo demostración:')).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.getByRole('link', { name: 'Movimientos' }).first().click()
  await page.getByLabel('Importe en MXN').fill('123.45')
  await page.getByLabel('Categoría', { exact: true }).fill('Prueba E2E')
  await page.getByRole('button', { name: 'Guardar movimiento' }).click()
  await expect(page.getByText('Prueba E2E', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Editar Prueba E2E' }).click()
  await page.getByLabel('Importe en MXN').fill('200.00')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('−$200.00')).toBeVisible()
  await page.reload()
  await expect(page.getByText('−$200.00')).toBeVisible()

  await page.getByLabel('Importe recurrente en MXN').fill('12.34')
  await page.getByLabel('Categoría recurrente').fill('Pago recurrente E2E')
  await page.getByLabel('Primera fecha').fill(dateOffset(20))
  await page.getByRole('button', { name: 'Programar recurrencia' }).click()
  await expect(page.getByText('Pago recurrente E2E · Mensual')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Pago recurrente E2E · Mensual')).toBeVisible()
  await page.getByRole('link', { name: 'Calendario' }).first().click()
  await expect(page.getByText('Pago recurrente E2E', { exact: true }).first()).toBeVisible()

  await page.getByRole('link', { name: 'Planificar' }).first().click()
  await page.getByLabel('Importe de la compra en MXN').fill('30000')
  await page.getByLabel('Fecha deseada').fill(dateOffset(15))
  await page.getByRole('button', { name: 'Evaluar compra' }).click()
  await expect(page.getByRole('heading', { name: 'Parece viable según los datos registrados' })).toBeVisible()

  await page.getByRole('link', { name: 'Metas' }).first().click()
  await expectNoHorizontalOverflow(page)
  await page.getByLabel('Nombre').fill('Fondo de viaje')
  await page.getByLabel('Importe objetivo en MXN').fill('20000')
  await page.getByLabel('Ahorro acumulado en MXN').fill('2500')
  await page.getByRole('button', { name: 'Agregar registro' }).click()
  await expect(page.getByText('Ahorrado $2,500.00 de $20,000.00')).toBeVisible()
  await page.getByRole('button', { name: 'Editar Fondo de viaje' }).click()
  await page.getByLabel('Ahorro acumulado en MXN').fill('3000')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('Ahorrado $3,000.00 de $20,000.00')).toBeVisible()

  await page.getByLabel('Tipo de registro').selectOption('debt')
  await page.getByLabel('Nombre').fill('Tarjeta de crédito')
  await page.getByLabel('Saldo pendiente en MXN').fill('50000')
  await page.getByLabel('Tasa anual en % (opcional)').fill('18.50')
  await page.getByLabel('Pago mínimo en MXN (opcional)').fill('2000')
  await page.getByLabel('Día de pago (opcional)').fill('15')
  await page.getByRole('button', { name: 'Agregar registro' }).click()
  await expect(page.getByText('Saldo pendiente $50,000.00')).toBeVisible()
  await expect(page.getByText('Tasa anual 18.5% · Pago mínimo $2,000.00 · Día 15')).toBeVisible()
  await page.getByText('Estimar liquidación').click()
  await page.getByLabel('Pago mensual del escenario en MXN').fill('5000')
  await page.getByRole('button', { name: 'Calcular escenario' }).click()
  await expect(page.getByRole('heading', { name: 'Liquidación estimada' })).toBeVisible()
  await expect(page.getByText(/Interés estimado del escenario/)).toBeVisible()
  await page.reload()
  await expect(page.getByText('Fondo de viaje', { exact: true })).toBeVisible()
  await expect(page.getByText('Tarjeta de crédito', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Configuración' }).click()
  const downloadStarted = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar JSON' }).click()
  const download = await downloadStarted
  expect(download.suggestedFilename()).toMatch(/planduo-export-.*\.json/)
})
