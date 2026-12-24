import { test as base, expect, type Page } from '@playwright/test'

/** Every test fails on a console error, not only the ones that look for one. */
export const test = base.extend<{ clean: void }>({
  clean: [async ({ page }, use) => {
    const problems: string[] = []
    /* The browser itself reports a refused key as a failed request, which is what that test is about. */
    page.on('console', (m) => { if (m.location().url.startsWith('https://api.anthropic.com')) return; if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()) })
    page.on('pageerror', (e) => problems.push(e.message))
    await use()
    expect(problems).toEqual([])
  }, { auto: true }],
})
export { expect }
export const go = (page: Page, route: string) => page.goto(`/#/${route}`)
export const toast = (page: Page, text: string | RegExp) => expect(page.locator('.toast').filter({ hasText: text }).first()).toBeVisible()
export const side = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).first().getByRole('link', { name: new RegExp(`^${name}`) })
