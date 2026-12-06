import { test, expect } from '@playwright/test';
// Same helper as the hybrid test: builds the saveContent body for this server
import { brochurePayload } from '../../utils/brochure-payload';

// ─────────────────────────────────────────────────────────────────────
// CONTRACT TEST — keeps our mocks honest
//
// Our mock tests (asset-library-mock.spec.ts) return hand-written JSON for
// assetLibraryList. If the backend renames a field (e.g. content_title → title),
// the real app breaks but the mock tests still pass ("mock drift").
// This test calls the REAL list API and checks the fields our mocks rely on.
// If it fails, the mocks are out of date.
// ─────────────────────────────────────────────────────────────────────

test.describe('Contract - assetLibraryList @contract', () => {

  // This test CREATES data, so no retries (one run = at most one record)
  test.describe.configure({ retries: 0 });

  test('CON_01 - list API still returns the fields our mocks use', async ({ page, baseURL }) => {

    // 1. Session token + browser headers (same as the hybrid test)
    const cookies = await page.context().cookies();
    const token = cookies.find(c => c.name === 'SPSESSTKN')?.value;
    expect(token, 'SPSESSTKN cookie should be present').toBeTruthy();
    const origin = new URL(baseURL!).origin;
    const apiHeaders = (pagePath: string) => ({
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      Origin: origin,
      Referer: `${origin}${pagePath}`,
    });

    // 2. Seed ONE known brochure, so the list is never empty and we know what to expect
    const title = `API_Seed_${Date.now()}`;
    const created = await page.request.post('/framework/api/saveContent', {
      headers: apiHeaders('/home/new-asset/base-asset-details'),
      data: brochurePayload(title, baseURL),
      timeout: 60_000,
    });
    expect(created.ok(), `saveContent returned HTTP ${created.status()}`).toBeTruthy();
    const [id] = (await created.json()).inserted_ids;

    try {
      // 3. Call the REAL list API, searching for our brochure
      //    (body copied from DevTools; only global_search changes)
      const list = await page.request.post('/framework/api/assetLibraryList', {
        headers: apiHeaders('/home/AssetLibrary'),
        data: {
          action: 'contentList',
          global_search: title,
          sub_category_filter: null,
          quick_filter_value: null,
          category_filter: null,
          status_filter: null,
          sort_value: null,
          sort_order: null,
          folder_id: null,
          smart_folder: null,
          startlimit: 0,
          endlimit: 20,
        },
      });
      expect(list.ok(), `assetLibraryList returned HTTP ${list.status()}`).toBeTruthy();
      const body = await list.json();

      // 4. THE CONTRACT, part 1: the outer shape our mocks copy
      //    toMatchObject = these fields must exist; extra fields are allowed
      expect(body).toMatchObject({
        status: 'Success',
        response: {
          folders: expect.any(Array),
          total_data: expect.anything(),
          listing_data: expect.any(Array),
        },
      });

      // 5. THE CONTRACT, part 2: the item field our mocks and UI checks use
      const item = body.response.listing_data[0];
      expect(item, 'search should return the brochure we just created').toBeTruthy();
      expect(item).toHaveProperty('content_title', title);
      // BELOW LINE OF CODE IS WRITTEN JUST TO TEST IF WE GIVE A WRONG FIELD
      // expect(item).toHaveProperty('content_titlex', title);

      // 6. Save the real item into the report, so we can compare it with our mock JSON
      await test.info().attach('real listing_data item', {
        body: JSON.stringify(item, null, 2),
        contentType: 'application/json',
      });

    } finally {
      // 7. CLEANUP via API: delete ONLY the brochure this test created
      const deleted = await page.request.post('/framework/api/deleteContent', {
        headers: apiHeaders('/home/AssetLibrary'),
        data: { action: 'delete', content: { Brochure: [String(id)] } },
      });
      expect.soft(deleted.ok(), `deleteContent returned HTTP ${deleted.status()}`).toBeTruthy();
    }
  });
});