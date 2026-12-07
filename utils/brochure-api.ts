import { Page, APIResponse, expect, test } from '@playwright/test';
import { brochurePayload, publishPayload } from './brochure-payload';

// ─────────────────────────────────────────────────────────────────────
// BROCHURE API HELPERS — create / publish / delete a brochure through the API
//
// Used by the seededBrochure fixture (utils/fixtures.ts), so tests get a
// published brochure without touching the UI, and it is deleted afterwards.
//
// All calls use page.request, so they share the browser's login session
// (cookies from auth.json).
// ─────────────────────────────────────────────────────────────────────

// Headers the browser sends with every API call.
// Bearer token = the SPSESSTKN cookie. Origin + Referer are needed because
// the server returns 404 without them (Playwright's request does not add them).
// Referer = the page the button is on, so it changes per API.
export async function apiHeaders(page: Page, baseURL: string | undefined) {
  const cookies = await page.context().cookies();
  const token = cookies.find(c => c.name === 'SPSESSTKN')?.value;
  expect(token, 'SPSESSTKN cookie should be present (is storageState loaded?)').toBeTruthy();
  const origin = new URL(baseURL!).origin;

  return (pagePath: string) => ({
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    Origin: origin,
    Referer: `${origin}${pagePath}`,
  });
}

// If an API call failed, save what the server said into the report (debug help).
// Only the response is attached - never our request headers or token.
async function attachIfFailed(name: string, res: APIResponse) {
  if (res.ok()) return;
  await test.info().attach(`${name} response`, {
    body: `HTTP ${res.status()}\ncontent-type: ${res.headers()['content-type']}\n\n${(await res.text()).slice(0, 3000)}`,
    contentType: 'text/plain',
  });
}

// CREATE a brochure (Draft) and return its new ID
export async function createBrochure(page: Page, baseURL: string | undefined, title: string): Promise<number> {
  const headers = await apiHeaders(page, baseURL);
  const res = await page.request.post('/framework/api/saveContent', {
    headers: headers('/home/new-asset/base-asset-details'),
    data: brochurePayload(title, baseURL),
    timeout: 60_000, // body is ~1.2 MB (base64 PDF)
  });
  await attachIfFailed('saveContent', res);
  expect(res.ok(), `saveContent returned HTTP ${res.status()}`).toBeTruthy();
  const body = await res.json();
  expect(body.status).toBe('Success');

  const [id] = body.inserted_ids;
  expect(id, 'saveContent should return an inserted ID').toBeTruthy();
  return id;
}

// PUBLISH an existing brochure
export async function publishBrochure(page: Page, baseURL: string | undefined, id: number) {
  const headers = await apiHeaders(page, baseURL);
  const res = await page.request.post('/framework/api/publishContent', {
    headers: headers('/home/new-asset/publish-asset'),
    data: publishPayload(id, baseURL),
  });
  await attachIfFailed('publishContent', res);
  expect(res.ok(), `publishContent returned HTTP ${res.status()}`).toBeTruthy();
  expect((await res.json()).status).toBe('Success');
}

// DELETE a brochure by ID - only ever called with an ID this run created
export async function deleteBrochure(page: Page, baseURL: string | undefined, id: number) {
  const headers = await apiHeaders(page, baseURL);
  const res = await page.request.post('/framework/api/deleteContent', {
    headers: headers('/home/AssetLibrary'),
    data: { action: 'delete', content: { Brochure: [String(id)] } }, // the app sends the ID as a string
  });
  await attachIfFailed('deleteContent', res);
  expect(res.ok(), `deleteContent returned HTTP ${res.status()}`).toBeTruthy();
}