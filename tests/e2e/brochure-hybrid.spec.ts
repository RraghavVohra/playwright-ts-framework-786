import { test, expect } from '@playwright/test';
// Helper from Step 2: builds the full saveContent body (template + PDF + thumbnail as base64)
import { brochurePayload, envFromBaseURL } from '../../utils/brochure-payload';

test.describe('Hybrid - API + UI @hybrid', () => {

  // This test CREATES data. A retry would create a second brochure,
  // so no retries here: one run = at most one record.
  test.describe.configure({ retries: 0 });

  // Step 3: API only. Create one brochure and print its ID.
  // No UI check and no delete yet. Delete it manually after verifying.
  test('HYB_01 - create brochure via API', async ({ page, baseURL }) => {

    // 0. Which server are we on? (decides the category/tag IDs in the payload)
    const env = envFromBaseURL(baseURL);
    test.info().annotations.push({ type: 'server', description: `${env} (${baseURL})` });

    // 1. Read the session token from the logged-in browser (storageState cookies).
    //    In SalesPanda the Bearer token is the same as the SPSESSTKN cookie value.
    const cookies = await page.context().cookies();
    const token = cookies.find(c => c.name === 'SPSESSTKN')?.value;
    expect(token, 'SPSESSTKN cookie missing - is storageState loaded?').toBeTruthy();

    // 2. Unique, safe title. The API_Seed_ prefix marks it as test data.
    const title = `API_Seed_${Date.now()}`;

    // 3. Create the brochure through the API.
    //    page.request shares the browser's cookies, so the session is the same as the UI.
    //    Body is ~1.2 MB (base64 PDF), so give it a longer timeout.
    //    The browser also sends Origin + Referer (the page the Save button is on).
    //    Playwright's API request does NOT add these by itself, so we copy them
    //    from the real request (DevTools -> Headers). Without them the server returned 404.
    const origin = new URL(baseURL!).origin;
    const created = await page.request.post('/framework/api/saveContent', {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        Origin: origin,
        Referer: `${origin}/home/new-asset/base-asset-details`,
      },
      data: brochurePayload(title, baseURL),
      timeout: 60_000,
    });

    // 4. If the API failed, save what the server said into the report (debug help).
    //    Only the response body is attached - never our request headers or token.
    if (!created.ok()) {
      const text = await created.text();
      await test.info().attach('saveContent response', {
        body: `HTTP ${created.status()}\ncontent-type: ${created.headers()['content-type']}\n\n${text.slice(0, 3000)}`,
        contentType: 'text/plain',
      });
    }

    // 5. Check the API really succeeded (HTTP status + app status).
    expect(created.ok(), `saveContent returned HTTP ${created.status()}`).toBeTruthy();
    const body = await created.json();
    expect(body.status).toBe('Success');

    // 6. Take the new ID from the response. This is the ONLY ID we will ever delete.
    const [id] = body.inserted_ids;
    expect(id, 'inserted_ids was empty').toBeTruthy();

    // 7. Print the ID: in the CI log, and on the test in the HTML report.
    console.log(`[${env}] Created brochure: ${title} -> id ${id}`);
    test.info().annotations.push({ type: 'created', description: `${title} (id ${id})` });
  });
});
