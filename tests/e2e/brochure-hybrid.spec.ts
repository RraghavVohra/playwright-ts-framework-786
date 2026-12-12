// Import test + expect from our fixtures file (not '@playwright/test'),
// so the test can ask for 'seededBrochure'
import { test, expect } from '../../utils/fixtures';
import { countInLibrarySearch } from '../../utils/brochure-api';

test.describe('Hybrid - API + UI @hybrid', () => {
  // Setup (create + publish via API) and cleanup (delete via API) live in the
  // seededBrochure fixture. This test only does what it is testing: the UI.
  test('HYB_01 - API-created brochure is visible in Asset Library', async ({
    page,
    baseURL,
    seededBrochure,
  }) => {
    // expect.poll: keep asking the list API until the new brochure is searchable.
    // Proves the backend is ready BEFORE the UI check, so a UI failure means a UI problem.
    let polls = 0;
    const started = Date.now();
    await expect
      .poll(
        async () => {
          polls++;
          return countInLibrarySearch(page, baseURL, seededBrochure.title);
        },
        { message: 'new brochure should appear in the library search API', timeout: 20_000 },
      )
      .toBeGreaterThan(0);
    test.info().annotations.push({
      type: 'expect.poll',
      description: `searchable after ${polls} poll(s), ${Date.now() - started} ms`,
    });

    await page.goto('/home/AssetLibrary');
    const search = page.getByPlaceholder('Search library');
    await search.fill(seededBrochure.title);
    await search.press('Enter');
    // .first(): the card may show the title in more than one element
    await expect(
      page.getByText(seededBrochure.title).first(),
      'brochure created via API should be visible in Asset Library',
    ).toBeVisible({ timeout: 15_000 });
    // PROOF: wrong title on purpose, so the test fails. Remove '_WRONG' after the run.
    // await expect(page.getByText(seededBrochure.title + '_WRONG').first(), 'brochure created via API should be visible in Asset Library')
    //.toBeVisible({ timeout: 15_000 });
  });
});

// ═════════════════════════════════════════════════════════════════════
// OLD APPROACH (before the seededBrochure fixture) — kept for reference
//
// What changed:
//   BEFORE: every hybrid test did its own setup + cleanup inline:
//           token + headers → create → publish → UI check → delete in try/finally
//           (~100 lines; a second test needing a brochure would copy all of it,
//           and it needed retries: 0 so a retry would not leave a duplicate).
//   AFTER:  the seededBrochure fixture (utils/fixtures.ts) does setup + teardown.
//           The API calls live in utils/brochure-api.ts.
//           The test only does the UI part, and retries are safe because every
//           attempt deletes its own brochure.
//
// The code below is commented out on purpose. Do not uncomment it:
// it would run as a second test with the same name.
// ═════════════════════════════════════════════════════════════════════
//
// import { test, expect, APIResponse } from '@playwright/test';
// // Helpers: build the saveContent / publishContent bodies for the server we run against
// import { brochurePayload, publishPayload, envFromBaseURL } from '../../utils/brochure-payload';
//
// // If an API call failed, save what the server said into the report (debug help).
// // Only the response is attached - never our request headers or token.
// async function attachIfFailed(name: string, res: APIResponse) {
//   if (res.ok()) return;
//   await test.info().attach(`${name} response`, {
//     body: `HTTP ${res.status()}\ncontent-type: ${res.headers()['content-type']}\n\n${(await res.text()).slice(0, 3000)}`,
//     contentType: 'text/plain',
//   });
// }
//
// test.describe('Hybrid - API + UI @hybrid', () => {
//
//   // This test CREATES data. A retry would create a second brochure,
//   // so no retries here: one run = at most one record.
//   test.describe.configure({ retries: 0 });
//
//   // Hybrid flow: create + publish via API (fast setup), check in the UI,
//   // delete via API (cleanup). Only step 7 uses the browser.
//   test('HYB_01 - API-created brochure is visible in Asset Library', async ({ page, baseURL }) => {
//
//     // 0. Which server are we on? (decides the IDs in the payloads)
//     const env = envFromBaseURL(baseURL);
//     test.info().annotations.push({ type: 'server', description: `${env} (${baseURL})` });
//
//     // 1. Read the session token from the logged-in browser (storageState cookies).
//     //    In SalesPanda the Bearer token is the same as the SPSESSTKN cookie value.
//     const cookies = await page.context().cookies();
//     const token = cookies.find(c => c.name === 'SPSESSTKN')?.value;
//     expect(token, 'SPSESSTKN cookie missing - is storageState loaded?').toBeTruthy();
//
//     // 2. Headers the browser sends with every API call.
//     //    Playwright's API request does NOT add Origin/Referer by itself and the
//     //    server returns 404 without them, so we copy them from DevTools.
//     //    Referer = the page the button is on, so it changes per API.
//     const origin = new URL(baseURL!).origin;
//     const apiHeaders = (pagePath: string) => ({
//       Authorization: `Bearer ${token}`,
//       Accept: 'application/json',
//       Origin: origin,
//       Referer: `${origin}${pagePath}`,
//     });
//
//     // 3. Unique, safe title. The API_Seed_ prefix marks it as test data.
//     const title = `API_Seed_${Date.now()}`;
//
//     // 4. CREATE the brochure (Draft). Body is ~1.2 MB (base64 PDF), so a longer timeout.
//     const created = await page.request.post('/framework/api/saveContent', {
//       headers: apiHeaders('/home/new-asset/base-asset-details'),
//       data: brochurePayload(title, baseURL),
//       timeout: 60_000,
//     });
//     await attachIfFailed('saveContent', created);
//     expect(created.ok(), `saveContent returned HTTP ${created.status()}`).toBeTruthy();
//     const createdBody = await created.json();
//     expect(createdBody.status).toBe('Success');
//
//     // 5. Take the new ID from the response. This is the ONLY ID we will ever delete.
//     const [id] = createdBody.inserted_ids;
//     expect(id, 'inserted_ids was empty').toBeTruthy();
//     console.log(`[${env}] Created brochure: ${title} -> id ${id}`);
//     test.info().annotations.push({ type: 'created', description: `${title} (id ${id})` });
//
//     // From here on a brochure EXISTS on the server. Everything below is inside
//     // try/finally so the delete in "finally" runs even if publish or the UI check fails.
//     try {
//       // 6. PUBLISH the same brochure, using the ID we just got.
//       const published = await page.request.post('/framework/api/publishContent', {
//         headers: apiHeaders('/home/new-asset/publish-asset'),
//         data: publishPayload(id, baseURL),
//       });
//       await attachIfFailed('publishContent', published);
//       expect(published.ok(), `publishContent returned HTTP ${published.status()}`).toBeTruthy();
//       const publishedBody = await published.json();
//       expect(publishedBody.status).toBe('Success');
//       test.info().annotations.push({ type: 'published', description: `id ${id} - ${publishedBody.message}` });
//
//       // 7. UI CHECK - the only part of this test that uses the browser.
//       //    Same session as the API calls, so the user sees what the API just created.
//       await page.goto('/home/AssetLibrary');
//       const search = page.getByPlaceholder('Search library');
//       await search.fill(title);
//       await search.press('Enter');
//       // .first(): the card may show the title in more than one element
//       await expect(page.getByText(title).first(), 'brochure created via API should be visible in Asset Library')
//         .toBeVisible({ timeout: 15_000 });
//
//     } finally {
//       // 8. CLEANUP via API - delete ONLY the ID this test created.
//       //    expect.soft: if the UI check already failed, a delete failure is reported
//       //    too, without hiding the original error.
//       const deleted = await page.request.post('/framework/api/deleteContent', {
//         headers: apiHeaders('/home/AssetLibrary'),
//         data: { action: 'delete', content: { Brochure: [String(id)] } },
//       });
//       await attachIfFailed('deleteContent', deleted);
//       expect.soft(deleted.ok(), `deleteContent returned HTTP ${deleted.status()}`).toBeTruthy();
//       if (deleted.ok()) expect.soft((await deleted.json()).status).toBe('Success');
//       test.info().annotations.push({ type: 'deleted', description: `id ${id}` });
//     }
//   });
// });