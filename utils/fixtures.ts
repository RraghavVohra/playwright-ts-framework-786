import { test as base, expect } from '@playwright/test';
import { PushNotificationPage } from '../pages/PushNotificationPage';
import { DocumentLibraryPage } from '../pages/DocumentLibraryPage';
import { SocialAutoPostPage } from '../pages/SocialAutoPostPage';
import { TestimonialsPage } from '../pages/TestimonialsPage';
import { BannersPage } from '../pages/BannersPage';
import { SocialPostAssetPage } from '../pages/SocialPostAssetPage';
import { BrochurePage } from '../pages/BrochurePage';
import { VideoAssetPage } from '../pages/VideoAssetPage';
import { createBrochure, publishBrochure, deleteBrochure } from './brochure-api';
import { envFromBaseURL } from './brochure-payload';
// ─────────────────────────────────────────────────────────────────────
// WHY FIXTURES?
//
// Without fixtures, every test would have to do this manually:
//   const pushNotificationPage = new PushNotificationPage(page);
//
// With fixtures, you just declare it as a parameter in your test:
//   test('my test', async ({ pushNotificationPage }) => { ... })
//
// Playwright sees the parameter name, creates the page object automatically,
// and injects it — just like how it injects 'page' and 'browser' already.
//
// Adding a new page object here means EVERY test file gets access to it
// just by declaring it as a parameter — no manual instantiation needed.
// ─────────────────────────────────────────────────────────────────────

// This type tells TypeScript what custom fixtures we are adding
// Each key is the parameter name you will use in your test functions
// When you add a new page object, add its type here first
type MyFixtures = {
  pushNotificationPage: PushNotificationPage;
  documentLibraryPage:  DocumentLibraryPage;
  socialAutoPostPage:   SocialAutoPostPage;
  testimonialsPage: TestimonialsPage;
  bannersPage: BannersPage;
  socialPostAssetPage: SocialPostAssetPage;
  brochurePage: BrochurePage;
  videoAssetPage: VideoAssetPage;
  seededBrochure: SeededBrochure;
};

// What the seededBrochure fixture hands to the test
type SeededBrochure = { id: number; title: string };

// base.extend() takes the standard Playwright 'test' and adds our custom fixtures to it
// We export this as 'test' so test files import from here instead of '@playwright/test'
export const test = base.extend<MyFixtures>({

  // This function runs automatically before each test that uses 'pushNotificationPage'
  // Playwright injects 'page' (the browser tab) — we use it to create our page object
  // 'use' is a callback — we pass our page object to it and Playwright injects it into the test
  pushNotificationPage: async ({ page }, use) => {
    const pushNotificationPage = new PushNotificationPage(page);
    // 'use' hands the page object to the test — the test runs at this point
    await use(pushNotificationPage);
    // After the test completes, any cleanup code would go here (currently none needed)
  },

  // Same pattern as pushNotificationPage above
  // Any test that declares 'documentLibraryPage' as a parameter gets this injected automatically
  documentLibraryPage: async ({ page }, use) => {
    const documentLibraryPage = new DocumentLibraryPage(page);
    // Playwright runs the test at this 'use' call — setup above, teardown below
    await use(documentLibraryPage);
  },

  // Same pattern — any test declaring 'socialAutoPostPage' gets this injected automatically
  socialAutoPostPage: async ({ page }, use) => {
    const socialAutoPostPage = new SocialAutoPostPage(page);
    await use(socialAutoPostPage);
  },

// Same pattern — any test declaring 'testimonialsPage' gets this injected automatically
  testimonialsPage: async ({ page },use) => {
    const testimonialsPage = new TestimonialsPage(page);
    await use(testimonialsPage);
  },

  bannersPage: async ({ page }, use) => {
    const bannersPage = new BannersPage(page);
    await use(bannersPage);
  },

  socialPostAssetPage: async ({ page }, use) => {
    const socialPostAssetPage = new SocialPostAssetPage(page);
    await use(socialPostAssetPage);
  },

  brochurePage: async ({ page }, use) => {
    const brochurePage = new BrochurePage(page);
    await use(brochurePage);
  },

  videoAssetPage: async ({ page }, use) => {
    const videoAssetPage = new VideoAssetPage(page);
    await use(videoAssetPage);
  },

// ───────────────────────────────────────────────────────────────────
  // DATA FIXTURE (not a page object) — a published brochure, created via API
  //
  // Any test that declares 'seededBrochure' gets { id, title } of a brochure
  // that was created + published through the API before the test, and is
  // deleted through the API after the test — pass or fail.
  // Tests that don't declare it never create anything.
  // ───────────────────────────────────────────────────────────────────
  seededBrochure: async ({ page, baseURL }, use, testInfo) => {
    // SETUP — runs before the test
    testInfo.annotations.push({ type: 'server', description: `${envFromBaseURL(baseURL)} (${baseURL})` });
    const title = `API_Seed_${Date.now()}`; // unique + marked as test data
    const id = await createBrochure(page, baseURL, title);
    testInfo.annotations.push({ type: 'created', description: `${title} (id ${id})` });

    // try/finally: the record EXISTS from here on. If publish fails, the test
    // never starts, but the brochure must still be deleted.
    try {
      await publishBrochure(page, baseURL, id);
      // 'use' hands { id, title } to the test — the test runs at this point
      await use({ id, title });
    } finally {
      // TEARDOWN — runs after the test, even if the test (or publish) failed
      await deleteBrochure(page, baseURL, id);
      testInfo.annotations.push({ type: 'deleted', description: `id ${id}` });
    }
  }

});

// Re-export 'expect' from here so test files only need ONE import line:
//   import { test, expect } from '../utils/fixtures';
// instead of importing from two different places
export { expect };
