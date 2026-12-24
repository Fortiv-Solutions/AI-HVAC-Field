import AxeBuilder from '@axe-core/playwright'
import { expect, go, test } from './helpers'

const ROUTES: [string, RegExp][] = [
  ['today', /\$34,483 is waiting/], ['pipeline', /31 jobs, worth \$87,124/], ['schedule', /Ten jobs today/], ['schedule?view=week', /this week/],
  ['quotes', /\$38,470 is out/], ['invoices', /\$13,613 is unpaid/], ['customers', /Priya Raman/], ['plans', /customers pay/], ['reports', /came in during December/],
  ['technician', /Two jobs to go, Marcus/], ['settings/company', /Settings/], ['settings/team', /Settings/], ['settings/prices', /Settings/], ['settings/appearance', /Settings/], ['settings/data', /Settings/], ['settings/assistant', /Settings/],
  ['settings/branches', /Settings/], ['settings/access', /Settings/], ['settings/approvals', /Settings/],
  ['approvals', /Three requests need a decision/], ['stock', /of parts on hand/], ['stock/orders', /of parts on hand/], ['activity', /changes today/],
]
for (const theme of ['dark', 'light']) for (const width of [1440, 1024, 390]) {
  for (const [route, heading] of ROUTES) {
    test(`${route} at ${width} in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.addInitScript((t) => localStorage.setItem('callout-prefs', JSON.stringify({ state: { theme: t, collapsed: false }, version: 1 })), theme)
      await go(page, route)
      if (route === 'customers' && width === 390) await expect(page.getByRole('button', { name: /Harlow Dental/ })).toBeVisible()
      else await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible()
      const over = await page.evaluate(() => { const m = document.querySelector('.main')!; return Math.max(document.documentElement.scrollWidth - innerWidth, m.scrollWidth - m.clientWidth) })
      expect(over).toBeLessThanOrEqual(0)
      if (width !== 1024) {
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
        expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([])
      }
    })
  }
}
