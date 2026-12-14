import { APIRequestContext } from '@playwright/test';

// Deletes a Brochure created by a test, and returns a one-line result for the report.
//
// Why the body status is included: this server often answers HTTP 200 even when
// something failed (e.g. manageHashtags returns 200 with statusCode "403" in the body),
// so "HTTP 200" alone does not prove the record was deleted.
export async function deleteBrochure(
  request: APIRequestContext,
  baseUrl: string,
  authHeaders: Record<string, string>,
  id: number
): Promise<string> {
  const origin = new URL(baseUrl).origin;
  const res = await request.post(`${baseUrl}/framework/api/deleteContent`, {
    headers: { ...authHeaders, 'Origin': origin, 'Referer': `${origin}/home/AssetLibrary` },
    data: { action: 'delete', content: { Brochure: [String(id)] } }   // the app sends the ID as a string
  });

  // A crash may return HTML instead of JSON, so read it safely
  let serverStatus = 'no JSON body';
  try {
    const body = await res.json();
    serverStatus = `${body.status} (${body.message})`;
  } catch {
    // keep 'no JSON body'
  }
  return `id ${id} -> HTTP ${res.status()}, ${serverStatus}`;
}