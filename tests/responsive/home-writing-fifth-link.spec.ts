import { test, expect, type Page } from '@playwright/test';
import { FIFTH_WRITING_LINK_VIEWPORTS } from '../helpers/homepage-writing-viewports';

/**
 * The fifth Writing link shows only where it costs the open About panel no
 * hidden text, and where it does not show it is hidden from everyone (#1629;
 * specs/responsive-layout.md requirement 15).
 *
 * "Hidden" text is what sits below the open panel's bottom edge and needs
 * scrolling. It is compared with the same page cut to four links rather than
 * with recorded pixel figures, which every edit to the NOW copy would move.
 *
 * Run: `npm run test:e2e` (see the note in shared-chrome.spec.ts on ports).
 */

const LINKS = '[data-panel="about"] .writing-list a';

const hiddenHeight = (page: Page) =>
  page
    .locator('[data-panel="about"] .content-inner')
    .evaluate((el) => el.scrollHeight - el.clientHeight);

for (const { width, height, layout, fifth } of FIFTH_WRITING_LINK_VIEWPORTS) {
  test.describe(`@${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test(`${layout}: the fifth Writing link is ${fifth ? 'shown' : 'hidden'}`, async ({ page }) => {
      // A returning visitor: the privacy notice would sit over the panels.
      await page.addInitScript(() => {
        localStorage.setItem(
          'np-privacy',
          JSON.stringify({ v: 1, choice: 'unset', noticeDismissed: true }),
        );
      });
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      // Read settled geometry, not a frame of the 460ms grid morph.
      await page.addStyleTag({
        content: '*,*::before,*::after{transition:none!important;animation:none!important}',
      });
      const isStack = await page
        .locator('.mondrian')
        .evaluate(
          (el) => el.getBoundingClientRect().height / el.getBoundingClientRect().width > 1.05,
        );
      expect(isStack ? 'stack' : 'composition').toBe(layout);

      if (layout === 'composition') {
        await page.locator('[data-panel="about"]').hover();
        await expect(page.locator('[data-panel="about"]')).toHaveClass(/is-content-visible/);
      }

      const links = page.locator(LINKS);
      await expect(links).toHaveCount(5);
      const fourthLink = links.nth(3);
      const fifthLink = links.nth(4);
      const title = (await fifthLink.textContent())!.trim();

      // The control: the same queries find the fourth link in every viewport.
      await expect(fourthLink).toBeVisible();
      await expect(fifthLink).toBeVisible({ visible: fifth });
      // getByRole reads the accessibility tree, so it skips a hidden link.
      await expect(
        page.locator('[data-panel="about"]').getByRole('link', { name: title, exact: true }),
      ).toHaveCount(fifth ? 1 : 0);

      await fourthLink.focus();
      await expect(fourthLink).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(
        fifth ? fifthLink : page.locator('[data-panel="about"] .ribbon-exit'),
      ).toBeFocused();
      if (!fifth) {
        await fifthLink.evaluate((el: HTMLElement) => el.focus());
        await expect(fifthLink).not.toBeFocused();
      }

      if (layout === 'composition') {
        const shipped = await hiddenHeight(page);
        await page.addStyleTag({
          content: '.writing-list__posts li:nth-child(n + 5) { display: none !important }',
        });
        expect(shipped, 'the fifth link pushed text out of view').toBeLessThanOrEqual(
          await hiddenHeight(page),
        );
        // Four links fit wherever both axes reach the 1024px width floor.
        if (Math.min(width, height) >= 1024) {
          expect(shipped, 'the open About panel hides text').toBe(0);
        }
      }
    });
  });
}
