import { test, expect } from '../../utils/fixtures';

// ─────────────────────────────────────────────────────────────────────
// NETWORK MOCKING — LEARNING SPEC
//
// The Asset Library page loads its list from:
//   POST /framework/api/assetLibraryList
// (confirmed in DevTools → Network, and tested directly in assetLibraryList.spec.ts)
//
// These tests sit BETWEEN the page and the server using page.route(),
// and change what the page receives — without touching the backend.
// ─────────────────────────────────────────────────────────────────────

test.describe('Asset Library — network mocking', { tag: '@mock' }, () => {

  // MOCK_01 — Let the real request go through, but edit ONE field in the response.
  // If the edited title shows up on screen, it proves the page rendered OUR data.
  test('MOCK_01 - real list with first title changed by Playwright', async ({ page }) => {

    // Register the route BEFORE goto — the page calls this API as soon as it loads
    await page.route('**/framework/api/assetLibraryList', async (route) => {

      // 1. Send the request to the REAL server and get the real response
      const response = await route.fetch();
      const body = await response.json();

      // 2. Change one field — only if the list exists (this URL may serve other actions too)
      if (body?.response?.listing_data?.length) {
        body.response.listing_data[0].content_title = 'MOCKED BY PLAYWRIGHT';
      }

      // 3. Hand the edited response to the page instead of the original
      await route.fulfill({ response, json: body });
    });

    await page.goto('/home/AssetLibrary');

    // If this is visible, the page is showing data that only exists in our edited response
    await expect(page.getByText('MOCKED BY PLAYWRIGHT')).toBeVisible();

    // The page calls assetLibraryList more than once. A later call may still be inside our
    // route handler (waiting on route.fetch) when the test ends and the page closes —
    // that raised "Target page... has been closed". Remove the route and ignore calls in flight.
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

    // Same URL pattern for all mock tests
  const LIST_API = '**/framework/api/assetLibraryList';

  // MOCK_02 (observe) — server returns an EMPTY list. Screenshot shows what the UI does.
  test('MOCK_02 - empty list (observe)', async ({ page }) => {
    await page.route(LIST_API, route => route.fulfill({
      status: 200,
      json: { statusCode: '200', status: 'Success', response: { listing_data: [], total_data: 0 } },
    }));
    await page.goto('/home/AssetLibrary');
    await page.waitForTimeout(3000); // eslint-disable-line playwright/no-wait-for-timeout -- observe-only, temporary
    await test.info().attach('empty-state', { body: await page.screenshot(), contentType: 'image/png' });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  // MOCK_03 (observe) — server FAILS with 500. Screenshot shows what the UI does.
  test('MOCK_03 - server error 500 (observe)', async ({ page }) => {
    await page.route(LIST_API, route => route.fulfill({
      status: 500,
      json: { statusCode: '500', status: 'Error', message: 'Internal Server Error' },
    }));
    await page.goto('/home/AssetLibrary');
    await page.waitForTimeout(3000); // eslint-disable-line playwright/no-wait-for-timeout -- observe-only, temporary
    await test.info().attach('error-state', { body: await page.screenshot(), contentType: 'image/png' });
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });


});