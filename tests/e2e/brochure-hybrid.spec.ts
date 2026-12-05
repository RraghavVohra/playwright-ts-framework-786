import { test, expect, APIResponse } from '@playwright/test';
// Helpers: build the saveContent / publishContent bodies for the server we run against
import { brochurePayload, publishPayload, envFromBaseURL } from '../../utils/brochure-payload';

// If an API call failed, save what the server said into the report (debug help).
// Only the response is attached - never our request headers or token.
async function attachIfFailed(name: string, res: APIResponse) {
  if (res.ok()) return;
  await test.info().attach(`${name} response`, {
    body: `HTTP ${res.status()}\ncontent-type: ${res.headers()['content-type']}\n\n${(await res.text()).slice(0, 3000)}`,
    contentType: 'text/plain',
  });
}

test.describe('Hybrid - API + UI @hybrid', () => {

  // This test CREATES data. A retry would create a second brochure,
  // so no retries here: one run = at most one record.
  test.describe.configure({ retries: 0 });

  // Step 3 + 3b: API only. Create one brochure, publish it, print its ID.
  // No UI check and no delete yet. Delete it manually after verifying.
  test('HYB_01 - create + publish brochure via API', async ({ page, baseURL }) => {

    // 0. Which server are we on? (decides the IDs in the payloads)
    const env = envFromBaseURL(baseURL);
    test.info().annotations.push({ type: 'server', description: `${env} (${baseURL})` });

    // 1. Read the session token from the logged-in browser (storageState cookies).
    //    In SalesPanda the Bearer token is the same as the SPSESSTKN cookie value.
    const cookies = await page.context().cookies();
    const token = cookies.find(c => c.name === 'SPSESSTKN')?.value;
    expect(token, 'SPSESSTKN cookie missing - is storageState loaded?').toBeTruthy();

    // 2. Headers the browser sends with every API call.
    //    Playwright's API request does NOT add Origin/Referer by itself and the
    //    server returns 404 without them, so we copy them from DevTools.
    //    Referer = the page the button is on, so it changes per API.
    const origin = new URL(baseURL!).origin;
    const apiHeaders = (pagePath: string) => ({
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      Origin: origin,
      Referer: `${origin}${pagePath}`,
    });

    // 3. Unique, safe title. The API_Seed_ prefix marks it as test data.
    const title = `API_Seed_${Date.now()}`;

    // 4. CREATE the brochure (Draft). Body is ~1.2 MB (base64 PDF), so a longer timeout.
    const created = await page.request.post('/framework/api/saveContent', {
      headers: apiHeaders('/home/new-asset/base-asset-details'),
      data: brochurePayload(title, baseURL),
      timeout: 60_000,
    });
    await attachIfFailed('saveContent', created);
    expect(created.ok(), `saveContent returned HTTP ${created.status()}`).toBeTruthy();
    const createdBody = await created.json();
    expect(createdBody.status).toBe('Success');

    // 5. Take the new ID from the response. This is the ONLY ID we will ever delete.
    const [id] = createdBody.inserted_ids;
    expect(id, 'inserted_ids was empty').toBeTruthy();
    console.log(`[${env}] Created brochure: ${title} -> id ${id}`);
    test.info().annotations.push({ type: 'created', description: `${title} (id ${id})` });

    // 6. PUBLISH the same brochure, using the ID we just got.
    const published = await page.request.post('/framework/api/publishContent', {
      headers: apiHeaders('/home/new-asset/publish-asset'),
      data: publishPayload(id, baseURL),
    });
    await attachIfFailed('publishContent', published);
    expect(published.ok(), `publishContent returned HTTP ${published.status()}`).toBeTruthy();
    const publishedBody = await published.json();
    expect(publishedBody.status).toBe('Success');

    console.log(`[${env}] Published brochure id ${id}: ${publishedBody.message}`);
    test.info().annotations.push({ type: 'published', description: `id ${id} - ${publishedBody.message}` });
  });
});