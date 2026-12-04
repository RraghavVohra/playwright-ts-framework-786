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

    // MOCK_02 — empty list shows the "No Data" empty state
  test('MOCK_02 - empty list shows No Data', async ({ page }) => {
    await page.route(LIST_API, route => route.fulfill({
      status: 200,
      json: { statusCode: '200', status: 'Success', response: { listing_data: [], total_data: 0 } },
    }));
    await page.goto('/home/AssetLibrary');
    await expect(page.getByText('No Data', { exact: true })).toBeVisible();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  // MOCK_03 — a 500 should show an error, not "No Data".
  // KNOWN BUG: today the page shows "No Data" and stuck skeleton loaders.
  // test.fail() = "this is expected to fail until the bug is fixed".
  test('MOCK_03 - server error shows an error message', async ({ page }) => {
    test.fail(true, 'Bug: on 500, Asset Library shows "No Data" + stuck loaders instead of an error');
    await page.route(LIST_API, route => route.fulfill({
      status: 500,
      json: { statusCode: '500', status: 'Error', message: 'Internal Server Error' },
    }));
    await page.goto('/home/AssetLibrary');
    await expect(page.getByText('No Data', { exact: true })).toBeHidden();   // must NOT claim it's empty
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

    // MOCK_04 — modify the REQUEST, not the response.
  // Inject a search term into the contentList call only; the real server filters,
  // and the page shows the filtered results without anyone typing in the search box.
   test('MOCK_04 - search term injected into the request', async ({ page }) => {
    await page.route(LIST_API, async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'contentList') {
        body.global_search = 'AutoBrochure';
        await route.continue({ postData: JSON.stringify(body) });
        return;
      }
      await route.continue();
    });

    // Catch the contentList RESPONSE while the page loads
    const [listResponse] = await Promise.all([
      page.waitForResponse(r =>
        r.url().includes('assetLibraryList') && r.request().postDataJSON()?.action === 'contentList'),
      page.goto('/home/AssetLibrary'),
    ]);

    const titles: string[] = (await listResponse.json()).response.listing_data
      .map((item: { content_title: string }) => item.content_title);

    // Proof the filter worked: results exist, and EVERY one matches the injected term
    expect(titles.length).toBeGreaterThan(0);
    for (const title of titles) {
      expect(title, 'every result should match the injected search').toMatch(/AutoBrochure/i);
    }

    // And the user never typed anything
    await expect(page.getByPlaceholder('Search library')).toHaveValue('');

    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

});