import { test, expect } from '@playwright/test';
import * as fs from 'fs';

const APP_URL = 'http://localhost:5173/';

test.describe('Mobile usability', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test('input page fits viewport with Paste & Parse above the fold and no overflow', async ({ page }) => {
        await page.goto(APP_URL);

        const pasteBtn = page.getByRole('button', { name: 'Paste & Parse' });
        await expect(pasteBtn).toBeVisible();

        const metrics = await page.evaluate(() => ({
            docScrollWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
            headerHeight: document.querySelector('header')?.getBoundingClientRect().height ?? 0,
            zoomButtonsCount: document.querySelectorAll('button[aria-label*="font size"]').length,
        }));

        expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth);
        expect(metrics.headerHeight).toBeLessThanOrEqual(64);
        expect(metrics.zoomButtonsCount).toBe(0);

        const pasteBox = await pasteBtn.boundingBox();
        expect(pasteBox).not.toBeNull();
        expect((pasteBox?.y ?? 0) + (pasteBox?.height ?? 0)).toBeLessThan(844);
    });

    test('reader header fits cleanly and footnotes open in a bottom sheet with preserved links and scaling', async ({ page }) => {
        const emailContent = fs.readFileSync('tests/test_email.html', 'utf-8');
        await page.goto(APP_URL);

        await page.locator('textarea[placeholder="Paste your Matt Levine Money Stuff email here..."]').fill(emailContent);
        await page.getByRole('button', { name: 'Parse Email' }).click();

        await expect(page.getByText('Are index funds illegal?')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();

        const readerMetrics = await page.evaluate(() => ({
            docScrollWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
            scrollY: window.scrollY,
            headerHeight: document.querySelector('header')?.getBoundingClientRect().height ?? 0,
        }));

        expect(readerMetrics.docScrollWidth).toBeLessThanOrEqual(readerMetrics.viewportWidth);
        expect(readerMetrics.scrollY).toBe(0);
        expect(readerMetrics.headerHeight).toBeLessThanOrEqual(64);

        // Open footnote [1] -> bottom sheet appears without detaching anchor
        const fn1 = page.locator('.footnote-ref[data-footnote-id="1"], .footnote-link[data-footnote-id="1"]').first();
        await fn1.scrollIntoViewIfNeeded();
        await fn1.click();

        const sheet = page.locator('.MuiDrawer-paperAnchorBottom');
        await expect(sheet).toBeVisible();
        await expect(sheet).toContainText('Footnote [1]');
        await expect(sheet).toContainText('Also possibly to a retaliatory company-specific tariff');

        // Step to footnote [2] and verify links are preserved
        await page.getByLabel('Next footnote').click();
        await expect(sheet).toContainText('Footnote [2]');
        const link = sheet.locator('a[href]').first();
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('target', '_blank');

        await page.getByLabel('Close footnote').click();
        await expect(sheet).not.toBeVisible();

        // Back keeps email resumable
        await page.getByRole('button', { name: 'Back' }).click();
        await expect(page.getByText(/Resume previous email/i)).toBeVisible();
        await page.getByRole('button', { name: 'Resume' }).click();
        await expect(page.getByText('Are index funds illegal?')).toBeVisible();
    });

    test('header Paste & Parse replaces the active email directly without going back', async ({ page }) => {
        const firstEmail = fs.readFileSync('tests/test_email.html', 'utf-8');
        const secondEmail = fs.readFileSync('tests/sample_money_stuff_2026.html', 'utf-8');

        await page.addInitScript((html) => {
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: {
                    read: async () => [{
                        types: ['text/html'],
                        getType: async () => new Blob([html], { type: 'text/html' }),
                    }],
                    readText: async () => html,
                },
            });
        }, secondEmail);

        await page.goto(APP_URL);
        await page.locator('textarea[placeholder="Paste your Matt Levine Money Stuff email here..."]').fill(firstEmail);
        await page.getByRole('button', { name: 'Parse Email' }).click();
        await expect(page.getByText('Are index funds illegal?')).toBeVisible();

        const headerPasteBtn = page.getByRole('button', { name: 'Paste & Parse' });
        await expect(headerPasteBtn).toBeVisible();

        const overflowCheck = await page.evaluate(() => ({
            docScrollWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
        }));
        expect(overflowCheck.docScrollWidth).toBeLessThanOrEqual(overflowCheck.viewportWidth);

        await headerPasteBtn.click();
        await expect(page.getByText('Oh Jensen')).toBeVisible();
        await expect(page.getByRole('button', { name: '3 footnotes' })).toBeVisible();
        await expect(page.getByText('Loaded new email (3 footnotes)')).toBeVisible();
    });
});

test.describe('Desktop popover anchoring', () => {
    test.use({ viewport: { width: 1280, height: 800 } });

    test('footnote popover stays anchored near the clicked reference instead of jumping to (16, 16)', async ({ page }) => {
        const emailContent = fs.readFileSync('tests/test_email.html', 'utf-8');
        await page.goto(APP_URL);

        await page.locator('textarea[placeholder="Paste your Matt Levine Money Stuff email here..."]').fill(emailContent);
        await page.getByRole('button', { name: 'Parse Email' }).click();
        await expect(page.getByText('Are index funds illegal?')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Paste & Parse' })).toBeVisible();

        const fn1 = page.locator('.footnote-ref[data-footnote-id="1"], .footnote-link[data-footnote-id="1"]').first();
        await fn1.scrollIntoViewIfNeeded();
        await fn1.click();

        const popover = page.locator('.MuiPopover-paper');
        await expect(popover).toBeVisible();

        const [fnBox, popBox] = await Promise.all([fn1.boundingBox(), popover.boundingBox()]);
        expect(fnBox).not.toBeNull();
        expect(popBox).not.toBeNull();
        expect(popBox!.x).toBeGreaterThan(100);
        expect(Math.abs((popBox!.x + popBox!.width / 2) - (fnBox!.x + fnBox!.width / 2))).toBeLessThan(150);
    });
});
