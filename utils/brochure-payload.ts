import * as fs from 'fs';
import * as path from 'path';
import template from '../test-data/brochure-payload.template.json';

// ─────────────────────────────────────────────────────────────────────
// BROCHURE PAYLOAD BUILDER — for API-seeded (hybrid) tests
//
// The app's Save button sends this body to POST /framework/api/saveContent
// (captured from DevTools → Network → Payload).
//
// The real payload carries the PDF and the thumbnail as base64 strings
// inside the JSON (~1.2 MB). Instead of committing that huge JSON, we keep:
//   - a small template with every field EXCEPT the base64 data
//   - the real files in test-data/files/
// and build the base64 here at runtime.
// ─────────────────────────────────────────────────────────────────────

// IDs that differ per server (captured from each server's saveContent payload).
// article_id = content type, multi_cateSolutions = category, intrltags = tag.
const ENV_IDS = {
  digipulse: { article_id: 73, multi_cateSolutions: [58], intrltags: [491] },
  prod: { article_id: 16, multi_cateSolutions: [501], intrltags: [1130] },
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