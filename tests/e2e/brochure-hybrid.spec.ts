import { test, expect } from '@playwright/test';
// Helper from Step 2: builds the full saveContent body (template + PDF + thumbnail as base64)
import { brochurePayload, envFromBaseURL } from '../../utils/brochure-payload';

test.describe('Hybrid - API + UI @hybrid', () => {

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
    const created = await page.request.post('/framework/api/saveContent', {
      headers: { Authorization: `Bearer ${token}` },
      data: brochurePayload(title, baseURL),
      timeout: 60_000,
    });

    // 4. Check the API really succeeded (HTTP status + app status).
    expect(created.ok(), `saveContent returned HTTP ${created.status()}`).toBeTruthy();
    const body = await created.json();
    expect(body.status).toBe('Success');

    // 5. Take the new ID from the response. This is the ONLY ID we will ever delete.
    const [id] = body.inserted_ids;
    expect(id, 'inserted_ids was empty').toBeTruthy();

    // 6. Print the ID: in the CI log, and on the test in the HTML report.
    console.log(`[${env}] Created brochure: ${title} -> id ${id}`);
    test.info().annotations.push({ type: 'created', description: `${title} (id ${id})` });
  });
});
