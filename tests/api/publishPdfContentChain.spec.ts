import { test, expect, APIRequestContext, APIResponse } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { getAuthData } from './helpers/auth.helper';
import { getBrochureIds } from './helpers/brochure-ids.helper';
import { deleteBrochure } from './helpers/content-cleanup.helper';

dotenv.config();

// Reuse the confirmed-working PDF saveContent payload as the source for chaining
const rawFixture = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'saveContent-pdf-payload.json'),
  'utf-8'
);
const saveContentPayload = JSON.parse(rawFixture);

// Every test here creates real data. A retry would create a second record,
// so retries are off for this file.
test.describe.configure({ retries: 0 });

let token: string;
let cookies: string;

// IDs created by the current test that must be deleted afterwards (see afterEach)
let createdIds: number[] = [];

test.beforeAll(() => {
  const auth = getAuthData();
  token = auth.token;
  cookies = auth.cookies;
});

function headers() {
  return {
    'Authorization': `Bearer ${token}`,
    'Content-Type': 'application/json',
    'Cookie': cookies,
    'Accept': 'application/json'
  };
}

// publishContent's start_date needs "YYYY-MM-DD HH:mm:ss" format — building
// this dynamically so the test always sends a valid "now" timestamp instead
// of a hardcoded date that goes stale
function formatDateTime(date: Date): string {
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

// saveContent body: fixture + unique title + the IDs of the server we're on
function buildSavePayload(titlePrefix: string) {
  const payload = JSON.parse(JSON.stringify(saveContentPayload));
  const ids = getBrochureIds(process.env.BASE_URL);
  payload.data[0].Base.title = `${titlePrefix}_${Date.now()}`;
  payload.data[0].Base.article_id = ids.article_id;
  payload.data[0].Base.multi_cateSolutions = ids.categories;
  payload.data[0].Base.intrltags = ids.hashtags;
  return payload;
}

// publishContent body, captured from DevTools when publishing a Brochure.
// Negative tests start from this and break exactly ONE thing.
function buildPublishPayload(contentId: number) {
  const ids = getBrochureIds(process.env.BASE_URL);
  return {
    data: [
      {
        Base: {
          content_id: contentId,
          content_name: 'Brochure',
          article_id: ids.publishArticleId(contentId),   // differs per server — see brochure-ids.helper.ts
          selected_assets: [1],
          CTA: 0,
          category: [ids.publishCategory],                // partner_category id of the server we're on
          option: 1,
          schedule: 0,
          schedule_date: 0,
          cobranding: 1,
          push_notification: 0,    // UI sent 1 — kept 0 so test runs don't notify real users
          email_notification: 0,
          start_date: formatDateTime(new Date()),
          expired_date: ''
        } as Record<string, unknown>
      }
    ]
  };
}

// Creates a Draft brochure (setup for the negative tests) and returns its ID + title
async function saveDraft(request: APIRequestContext, titlePrefix: string) {
  const payload = buildSavePayload(titlePrefix);
  const res = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: headers(),
    data: payload,
    timeout: 60_000     // body is ~880 KB (base64 PDF + thumbnail)
  });
  expect(res.status(), 'setup: saveContent should work').toBe(200);
  const body = await res.json();
  const id: number = body.inserted_ids[0];
  createdIds.push(id);                       // afterEach deletes it
  return { id, title: payload.data[0].Base.title as string };
}

function publish(request: APIRequestContext, data: object, withAuth = true) {
  return request.post(`${process.env.BASE_URL}/framework/api/publishContent`, {
    headers: withAuth ? headers() : { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    data
  });
}

// Reads the body safely — a server crash (500) may return HTML instead of JSON
async function readBody(response: APIResponse) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.substring(0, 500) };
  }
}

// Puts the server's answer in the report, so the first (discovery) run shows
// exactly what each invalid input returns
async function logResult(name: string, response: APIResponse, body: object) {
  console.log(`${name} status:`, response.status());
  console.log(`${name} body:`, body);
  await test.info().attach(`${name} response`, {
    body: `HTTP ${response.status()}\n\n${JSON.stringify(body, null, 2)}`,
    contentType: 'text/plain',
  });
}

// Finds OUR records in the Asset Library by exact title.
// Matching by content_title (not content_id) for the same reason as the image
// chain: assetLibraryList returns content_id as a STRING.
async function findInLibrary(request: APIRequestContext, title: string) {
  const res = await request.post(`${process.env.BASE_URL}/framework/api/assetLibraryList`, {
    headers: headers(),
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
      endlimit: 20
    }
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  return (body.response.listing_data as { content_title: string; status: string }[])
    .filter((item) => item.content_title === title);
}

// Cleanup: delete every brochure the test created, even when the test failed
test.afterEach(async ({ request }) => {
  for (const id of createdIds) {
    const result = await deleteBrochure(request, process.env.BASE_URL!, headers(), id);
    test.info().annotations.push({ type: 'cleanup', description: result });
  }
  createdIds = [];
});

test('TC_PDF_CHAIN_01 - saveContent then publishContent (Brochure PDF)', async ({ request }) => {

  // ===== STEP 1 — saveContent =====
  const { id: contentId, title } = await saveDraft(request, 'QA_PDF_Chain_Test');
  console.log('Chained content_id:', contentId);

  // ===== STEP 2 — publishContent =====
  // This is the chain link — the ID saveContent just created becomes
  // publishContent's content_id
  const publishResponse = await publish(request, buildPublishPayload(contentId));

  console.log('publishContent status:', publishResponse.status());
  const publishBody = await readBody(publishResponse);
  console.log('publishContent parsed body:', publishBody);

  expect(publishResponse.status()).toBe(200);
  expect(publishBody.statusCode).toBe('200');
  expect(publishBody.status).toBe('Success');
  expect(publishBody.message).toContain('Published');

  // ===== STEP 3 — assetLibraryList (verification) =====
  // publishContent's response only gives a generic success message — this step
  // is the real assertion: confirm OUR record now shows status "Published".
  const ourContent = await findInLibrary(request, title);
  console.log('Found in assetLibraryList:', ourContent);

  expect(ourContent).toHaveLength(1);
  expect(ourContent[0].status).toBe('Published');
});

// ===================== NEGATIVE TESTS =====================
// Pinned after the discovery run on digipulse (14 Dec 2026):
//   TC_PDF_CHAIN_02 -> 404 (known app-wide bug: 404 instead of 401)
//   TC_PDF_CHAIN_03 -> 500 crash for a content ID that doesn't exist (bug: should be 404/4xx)
//   TC_PDF_CHAIN_04 -> 200 "Contents Published Successfully", BUT the brochure stays Draft
//                      -> OPEN BUG, low severity (API-only: the UI always sends a default
//                         category), marked test.fail()
//   TC_PDF_CHAIN_05 -> 500 crash when content_id is missing (bug: should be a 4xx validation error)
//   TC_PDF_CHAIN_06 -> second publish is REJECTED (HTTP 200, statusCode "403", "already published"),
//                      and no duplicate record is created. (With the old article_id = content ID
//                      it wrongly answered Success — the UI-matching payload shows the real behaviour.)

test('TC_PDF_CHAIN_02 - No Auth Token: Unauthorized', async ({ request }) => {
  // No draft needed: the request must be blocked before the ID even matters
  const response = await publish(request, buildPublishPayload(99999999), false);

  const body = await readBody(response);
  await logResult('TC_PDF_CHAIN_02', response, body);

  // Known app-wide bug: 404 instead of 401 (same as TC_API_04, TC_PDF_02)
  expect(response.status()).toBe(404);
});

test('TC_PDF_CHAIN_03 - Non-existent content_id: Validation error', async ({ request }) => {
  // No content has this ID — there is nothing to publish
  const response = await publish(request, buildPublishPayload(99999999));

  const body = await readBody(response);
  await logResult('TC_PDF_CHAIN_03', response, body);

  // Bug note: an unknown content ID crashes the server (500) instead of a 404/4xx.
  // Nothing gets published, so data stays safe. Pinning the 500 — that is the actual bug.
  expect(response.status()).toBe(500);
  expect(body.message).toBe('Server Error');
});

test('TC_PDF_CHAIN_04 - Empty category: API says Success but must really publish', async ({ request }) => {
  // The UI never sends an empty category: if the user picks none, it sends a
  // default one (category [261] on digipulse, captured 14 Dec). Only a direct API
  // call can send category: [].
  // OPEN BUG (low severity, API-only): with category: [] the API answers
  // "Contents Published Successfully" but the brochure stays Draft — a false success
  // response. It should either reject the request or publish it.
  // Found only because we verify the state via assetLibraryList, not just the response.
  // Remove this line once it's fixed.
  test.fail();

  const { id, title } = await saveDraft(request, 'QA_PDF_Pub_NoCategory');
  const payload = buildPublishPayload(id);
  payload.data[0].Base.category = [];

  const response = await publish(request, payload);
  const body = await readBody(response);
  await logResult('TC_PDF_CHAIN_04', response, body);

  expect(response.status()).toBe(200);
  expect(body.status).toBe('Success');
  expect(body.message).toContain('Published');

  // The real proof: the brochure is actually Published, not just "Success" in the response
  const ourContent = await findInLibrary(request, title);
  expect(ourContent).toHaveLength(1);
  expect(ourContent[0].status).toBe('Published');
});

test('TC_PDF_CHAIN_05 - Missing content_id: Validation error', async ({ request }) => {
  const payload = buildPublishPayload(99999999);
  delete payload.data[0].Base.content_id;     // which content? the request doesn't say

  const response = await publish(request, payload);
  const body = await readBody(response);
  await logResult('TC_PDF_CHAIN_05', response, body);

  // Bug note: a missing content_id crashes the server (500) instead of a 4xx
  // validation error. Nothing gets published. Pinning the 500 — that is the actual bug.
  expect(response.status()).toBe(500);
  expect(body.message).toBe('Server Error');
});

test('TC_PDF_CHAIN_06 - Publish the same content twice: no duplicate', async ({ request }) => {
  const { id, title } = await saveDraft(request, 'QA_PDF_Pub_Twice');

  // First publish — normal flow
  const first = await publish(request, buildPublishPayload(id));
  expect((await readBody(first)).status).toBe('Success');

  // Second publish of the SAME content must be rejected — it is already published.
  // Same error style as the rest of the app: HTTP 200 with the real code in the body.
  const second = await publish(request, buildPublishPayload(id));
  const secondBody = await readBody(second);
  await logResult('TC_PDF_CHAIN_06 (second publish)', second, secondBody);
  expect(second.status()).toBe(200);
  expect(secondBody.statusCode).toBe('403');
  expect(secondBody.status).toBe('Failed');
  expect(secondBody.message).toContain('already published');

  // And the first publish is untouched: still exactly one record, still Published

  const ourContent = await findInLibrary(request, title);
  console.log('Records with this title:', ourContent);
  expect(ourContent, 'publishing twice must not create a second record').toHaveLength(1);
  expect(ourContent[0].status).toBe('Published');
});