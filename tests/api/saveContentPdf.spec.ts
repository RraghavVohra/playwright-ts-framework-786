import { test, expect } from '@playwright/test';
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

let token: string;
let cookies: string;

test.beforeAll(() => {
  const auth = getAuthData();
  token = auth.token;
  cookies = auth.cookies;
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