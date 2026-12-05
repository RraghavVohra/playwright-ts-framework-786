import * as fs from 'fs';
import * as path from 'path';
import template from '../test-data/brochure-payload.template.json';

// ─────────────────────────────────────────────────────────────────────
// BROCHURE PAYLOAD BUILDERS — for API-seeded (hybrid) tests
//
// saveContent    → creates the brochure as Draft (returns inserted_ids)
// publishContent → publishes that brochure
// Both bodies were captured from DevTools → Network → Payload.
//
// The real saveContent payload carries the PDF and the thumbnail as base64
// strings inside the JSON (~1.2 MB). Instead of committing that huge JSON,
// we keep a small template + the real files in test-data/files/
// and build the base64 here at runtime.
// ─────────────────────────────────────────────────────────────────────

// IDs that differ per server (captured from each server's payloads).
// article_id = content type, multi_cateSolutions = category, intrltags = tag,
// publishCategory = "category" sent by publishContent.
// null = not captured yet for that server.
const ENV_IDS = {
  digipulse: { article_id: 73, multi_cateSolutions: [58], intrltags: [491], publishCategory: 261 },
  prod: { article_id: 16, multi_cateSolutions: [501], intrltags: [1130], publishCategory: null },
};

// Pick the server from the baseURL the test is running against
export function envFromBaseURL(baseURL: string | undefined): keyof typeof ENV_IDS {
  if (!baseURL) throw new Error('baseURL is not set - cannot decide which server IDs to use');
  return baseURL.includes('digipulse') ? 'digipulse' : 'prod';
}

// Read a file and turn it into the "data:<mime>;base64,..." string the app sends
function toDataUri(fileName: string, mime: string): { base64: string; size: number } {
  const filePath = path.join(__dirname, '..', 'test-data', 'files', fileName);
  const bytes = fs.readFileSync(filePath);
  return {
    base64: `data:${mime};base64,${bytes.toString('base64')}`,
    size: bytes.length,
  };
}

// Current time in India, formatted the way the app sends it: "YYYY-MM-DD HH:mm:ss".
// CI runners are on UTC, so we set the time zone explicitly.
// ('sv-SE' is just a locale whose date format is exactly YYYY-MM-DD HH:mm:ss)
function nowIST(): string {
  return new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });
}

// Returns a fresh saveContent body for one brochure with the given title,
// using the IDs of the server we are running against
export function brochurePayload(title: string, baseURL: string | undefined) {
  // Deep copy — the imported template is shared by every test in the run,
  // so we must never edit it directly
  const payload = JSON.parse(JSON.stringify(template));
  const base = payload.data[0].Base;

  // Server-specific IDs (overwrite whatever the template has)
  const ids = ENV_IDS[envFromBaseURL(baseURL)];
  base.article_id = ids.article_id;
  base.multi_cateSolutions = [...ids.multi_cateSolutions];
  base.intrltags = [...ids.intrltags];

  const pdf = toDataUri('sample-brochure.pdf', 'application/pdf');
  const thumb = toDataUri('sample-thumb.jpg', 'image/jpeg');

  base.title = title;
  base.document.base64 = pdf.base64;
  base.document.file.size = pdf.size;
  base.thumbImg.base64 = thumb.base64;
  base.thumbImg.file.size = thumb.size;

  return payload;
}

// Returns the publishContent body for the brochure we just created
export function publishPayload(contentId: number, baseURL: string | undefined) {
  const { publishCategory } = ENV_IDS[envFromBaseURL(baseURL)];
  if (publishCategory === null) {
    throw new Error('publishCategory not captured for this server yet - capture publishContent payload first');
  }

  return {
    data: [{
      Base: {
        content_id: contentId,
        content_name: 'Brochure',
        article_id: String(contentId), // the app sends the content ID again here, as a string
        selected_assets: [1],
        CTA: 0,
        category: [publishCategory],
        option: 1,
        schedule: 0,                   // 0 = publish now (not scheduled)
        schedule_date: 0,
        cobranding: 1,
        push_notification: 0,          // UI sent 1 - we keep 0 so test runs don't push notifications to users
        email_notification: 0,
        start_date: nowIST(),
        expired_date: '',
      },
    }],
  };
}