// Brochure (PDF) IDs that DIFFER per server.
// Categories and hashtags are separate records on every server, so the same
// "Savings" category has one ID on digipulse and another on technochimes.
// The test picks the right set automatically from BASE_URL.
//
// Captured from DevTools → Network → Payload on each server:
//   article_id      = Brochure content type ID           (saveContent)
//   categories      = multi_cateSolutions                (saveContent)
//   hashtags        = intrltags                          (saveContent)
//   publishCategory = category                           (publishContent)
//   publishArticleId= what publishContent sends as article_id. Both servers' UI now
//                     send the Brochure content type ID (digipulse 73, technochimes 16).
//                     (An older digipulse capture on 5 Dec sent the content ID "757";
//                     the UI payload captured on 14 Dec sends 73.)

type BrochureIds = {
  article_id: number;
  categories: number[];
  hashtags: number[];
  publishCategory: number;
  publishArticleId: (contentId: number) => number | string;
};

const BROCHURE_IDS: Record<string, BrochureIds> = {
  digipulse: {
    article_id: 73,
    categories: [58],
    hashtags: [491],
    publishCategory: 261,
    publishArticleId: () => 73,
  },
  technochimes: {
    article_id: 16,
    categories: [501],
    hashtags: [1130],
    publishCategory: 584,
    publishArticleId: () => 16,
  },
};

// Returns the IDs for the server BASE_URL points to.
// A server with no captured IDs fails loudly instead of sending wrong IDs.
export function getBrochureIds(baseURL: string | undefined): BrochureIds {
  const server = Object.keys(BROCHURE_IDS).find((name) => baseURL?.includes(name));
  if (!server) {
    throw new Error(`No Brochure IDs captured for "${baseURL}" — add them to brochure-ids.helper.ts`);
  }
  return BROCHURE_IDS[server];
}