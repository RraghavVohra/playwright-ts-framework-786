import { test, expect, APIResponse } from '@playwright/test';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { getAuthData } from './helpers/auth.helper';
import { getBrochureIds } from './helpers/brochure-ids.helper';
import { SaveContentSchema } from './schemas/saveContent.schema';

dotenv.config();

// Load the CONFIRMED-WORKING PDF (Brochure) payload — captured from DevTools on
// technochimes. Same { "data": [ { "Base": {...} } ] } wrapper as the image payload.
// Server-specific IDs (content type, category, hashtag) are overwritten in the test.
// Differences from the image payload: content_name "Brochure", article_id 16,
// and the PDF goes in "document" (base64) instead of "post_image".
const rawFixture = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'saveContent-pdf-payload.json'),
  'utf-8'
);
const capturedPayload = JSON.parse(rawFixture);

// Some negative tests below hit open bugs where the server CREATES a record.
// A retry would create a second junk record, so retries are off for this file.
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

// Fresh valid payload with a unique title and the IDs of the server we're on.
// Each negative test starts from this and breaks exactly ONE thing.
function validPayload(titlePrefix: string) {
  const payload = JSON.parse(JSON.stringify(capturedPayload));
  const ids = getBrochureIds(process.env.BASE_URL);
  payload.data[0].Base.title = `${titlePrefix}_${Date.now()}`;
  payload.data[0].Base.article_id = ids.article_id;
  payload.data[0].Base.multi_cateSolutions = ids.categories;
  payload.data[0].Base.intrltags = ids.hashtags;
  return payload;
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

// IDs the server created, if any. A negative test should always get [] here.
function insertedIds(body: { inserted_ids?: number[] }): number[] {
  return body.inserted_ids ?? [];
}

// Puts the server's answer in the report, so the first (discovery) run shows
// exactly what each invalid input returns. If a record was created by mistake,
// its ID is listed so it can be deleted from the Asset Library.
async function logResult(name: string, response: APIResponse, body: object) {
  console.log(`${name} status:`, response.status());
  console.log(`${name} body:`, body);
  await test.info().attach(`${name} response`, {
    body: `HTTP ${response.status()}\n\n${JSON.stringify(body, null, 2)}`,
    contentType: 'text/plain',
  });
  const created = insertedIds(body);
  createdIds.push(...created);               // afterEach deletes these
  test.info().annotations.push({
    type: 'created by mistake',
    description: created.length ? `IDs ${created.join(', ')} - delete these` : 'none',
  });
}

// Cleanup: delete anything a test created. Runs even when the test failed,
// so the open-bug tests (TC_PDF_04, TC_PDF_06) don't leave junk on every run.
// No expect here on purpose — the result goes into the report instead, so a
// cleanup problem never changes the test's own pass/fail result.
test.afterEach(async ({ request }) => {
  for (const id of createdIds) {
    const origin = new URL(process.env.BASE_URL!).origin;
    const res = await request.post(`${process.env.BASE_URL}/framework/api/deleteContent`, {
      headers: { ...headers(), 'Origin': origin, 'Referer': `${origin}/home/AssetLibrary` },
      data: { action: 'delete', content: { Brochure: [String(id)] } }   // the app sends the ID as a string
    });
    test.info().annotations.push({ type: 'cleanup', description: `id ${id} -> HTTP ${res.status()}` });
  }
  createdIds = [];
});

test('TC_PDF_01 - saveContent Happy Path (Brochure PDF)', async ({ request }) => {
  // Deep clone so mutating title doesn't affect the original fixture object
  const payload = JSON.parse(JSON.stringify(capturedPayload));
  payload.data[0].Base.title = `QA_PDF_Test_${Date.now()}`;

  // Categories and hashtags differ per server — use the IDs of the server we're on
  const ids = getBrochureIds(process.env.BASE_URL);
  payload.data[0].Base.article_id = ids.article_id;
  payload.data[0].Base.multi_cateSolutions = ids.categories;
  payload.data[0].Base.intrltags = ids.hashtags;

  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: {
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Cookie': cookies,
      'Accept': 'application/json'
    },
    data: payload,      // payload ALREADY has the {data: [...]} wrapper baked in
    timeout: 60_000     // body is ~880 KB (base64 PDF + thumbnail)
  });

  console.log('TC_PDF_01 status:', response.status());
  console.log('TC_PDF_01 status text:', response.statusText());

  const rawText = await response.text();
  console.log('TC_PDF_01 raw response (first 1000 chars):', rawText.substring(0, 1000));

  const body = JSON.parse(rawText);
  console.log('TC_PDF_01 parsed body:', body);

  expect(response.status()).toBe(200);
  expect(body.statusCode).toBe('200');
  expect(body.status).toBe('Success');
  expect(Array.isArray(body.inserted_ids)).toBe(true);
  expect(body.inserted_ids.length).toBeGreaterThan(0);
  createdIds.push(...body.inserted_ids);     // afterEach deletes it

  // ===== SCHEMA VALIDATION (Zod) =====
  // Same contract as the image saveContent — the response shape does not
  // depend on the content type.
  const schemaResult = SaveContentSchema.safeParse(body);
  console.log('Schema valid?', schemaResult.success);
  if (!schemaResult.success) {
    console.log('Schema errors:', schemaResult.error.format());
  }
  expect(schemaResult.success).toBe(true);
});
// ===================== NEGATIVE TESTS =====================
// Pinned after the discovery run on digipulse (14 Dec 2026):
//   TC_PDF_02 -> 404 (known app-wide bug: 404 instead of 401)
//   TC_PDF_03 -> 500 crash, nothing saved (bug: should be a 4xx validation error)
//   TC_PDF_04 -> 200 Success, record saved  -> OPEN BUG, marked test.fail()
//   TC_PDF_05 -> 500 crash, nothing saved (bug: should be a 4xx validation error)
//   TC_PDF_06 -> 200 Success, record saved  -> OPEN BUG, marked test.fail()
//
// test.fail() = "this test is EXPECTED to fail because the bug is still open".
// The suite stays green, and the day the bug is fixed Playwright reports the test
// as "unexpectedly passed" — that is the signal to remove test.fail().

test('TC_PDF_02 - No Auth Token: Unauthorized', async ({ request }) => {
  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
      // Authorization + Cookie deliberately omitted
    },
    data: validPayload('QA_PDF_NoAuth'),
    timeout: 60_000
  });

  const body = await readBody(response);
  await logResult('TC_PDF_02', response, body);

  // Known app-wide bug: 404 instead of 401 (same as TC_API_04, TC_API_24, TC_05)
  expect(response.status()).toBe(404);
  expect(insertedIds(body)).toHaveLength(0);
});

test('TC_PDF_03 - Missing title: Validation error', async ({ request }) => {
  const payload = validPayload('QA_PDF_NoTitle');
  delete payload.data[0].Base.title;          // title is mandatory in the UI

  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: headers(),
    data: payload,
    timeout: 60_000
  });

  const body = await readBody(response);
  await logResult('TC_PDF_03', response, body);

  // Bug note: a missing title crashes the server (500) instead of a 4xx validation error.
  // Nothing is saved, so data stays safe. Pinning the 500 — that is the actual bug.
  expect(response.status()).toBe(500);
  expect(body.message).toBe('Server Error');
  expect(insertedIds(body)).toHaveLength(0);
});

test('TC_PDF_04 - Invalid content type (article_id): Validation error', async ({ request }) => {
  // OPEN BUG: saveContent accepts an article_id that does not exist and saves the
  // record (200 "Records Saved Successfully"). Remove this line once it's fixed.
  test.fail();

  const payload = validPayload('QA_PDF_BadType');
  payload.data[0].Base.article_id = 999999;   // no content type has this ID

  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: headers(),
    data: payload,
    timeout: 60_000
  });

  const body = await readBody(response);
  await logResult('TC_PDF_04', response, body);

  expect(body.status, 'unknown content type should NOT be saved').not.toBe('Success');
  expect(insertedIds(body)).toHaveLength(0);
});

test('TC_PDF_05 - Wrong file type (text file instead of PDF): Validation error', async ({ request }) => {
  const payload = validPayload('QA_PDF_WrongFile');
  const fakeFile = Buffer.from('This is a plain text file, not a PDF.');
  payload.data[0].Base.document = {
    base64: `data:text/plain;base64,${fakeFile.toString('base64')}`,
    file: { name: 'not-a-pdf.txt', size: fakeFile.length, type: 'text/plain' }
  };

  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: headers(),
    data: payload,
    timeout: 60_000
  });

  const body = await readBody(response);
  await logResult('TC_PDF_05', response, body);

  // The UI blocks .txt files on the client side (the API is never called).
  // Called directly, the API rejects it with a crash (500) instead of a 4xx
  // validation error. Nothing is saved. Pinning the 500 — that is the actual bug.
  expect(response.status()).toBe(500);
  expect(body.message).toBe('Server Error');
  expect(insertedIds(body)).toHaveLength(0);
});

test('TC_PDF_06 - Missing document (no PDF attached): Validation error', async ({ request }) => {
  // OPEN BUG (low severity): the UI won't let you continue without a PDF, but the
  // API saves a Brochure with no document (200 Success). Missing server-side
  // validation. Remove this line once it's fixed.
  test.fail();

  const payload = validPayload('QA_PDF_NoFile');
  delete payload.data[0].Base.document;       // a Brochure without its PDF

  const response = await request.post(`${process.env.BASE_URL}/framework/api/saveContent`, {
    headers: headers(),
    data: payload,
    timeout: 60_000
  });

  const body = await readBody(response);
  await logResult('TC_PDF_06', response, body);

  expect(body.status, 'a Brochure without a PDF should NOT be saved').not.toBe('Success');
  expect(insertedIds(body)).toHaveLength(0);
});