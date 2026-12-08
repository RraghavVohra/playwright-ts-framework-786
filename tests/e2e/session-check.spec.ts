import { test, expect, type Page } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────
// LEARNING SPEC — Q34: where does the 24-hour session actually live?
//
// Test 1 reads the logged-in session (cookies + localStorage) and writes
// each expiry into the report. Token VALUES are never printed — only
// names, expiry times, and the JWT's lifetime (exp - iat).
//
// Test 2 moves the BROWSER clock 24 hours ahead and records whether the
// frontend logs the user out on its own.
//
// Run only this file in CI: Actions → Playwright Tests → grep = @session
// Read the results in the HTML report → each test's annotations.
// ─────────────────────────────────────────────────────────────────────

const HOME = '/home/AssetLibrary';
const JWT_PATTERN = /eyJ[\w-]+\.[\w-]+\.[\w-]+/;

// Decodes the middle part of a JWT (the claims). The signature is not checked —
// we only want to read iat (issued at) and exp (expires at).
function readJwtClaims(jwt: string): { iat?: number; exp?: number } {
  const payload = jwt.split('.')[1];
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
}

// Turns one cookie into a readable line: name, time left, httpOnly
function describeCookie(
  c: { name: string; expires: number; httpOnly: boolean },
  nowSec: number,
): string {
  const life =
    c.expires === -1
      ? 'session cookie (ends when browser closes)'
      : `${((c.expires - nowSec) / 3600).toFixed(1)} h left`;
  return `${c.name} | ${life} | httpOnly: ${c.httpOnly}`;
}

// Returns a readable line if the value holds a JWT, otherwise null
function describeJwt(key: string, value: string, nowSec: number): string | null {
  const match = value.match(JWT_PATTERN);
  if (!match) return null;
  const { iat, exp } = readJwtClaims(match[0]);
  const lifetime = iat && exp ? `${((exp - iat) / 3600).toFixed(1)} h` : 'no iat/exp claims';
  const left = exp ? `${((exp - nowSec) / 3600).toFixed(1)} h left` : '-';
  return `${key} | lifetime: ${lifetime} | ${left}`;
}

const note = (type: string, description: string) =>
  test.info().annotations.push({ type, description });

// Records where the page ended up, so we can tell "still logged in" from "sent to login"
async function recordState(page: Page, label: string) {
  const onLoginPage = await page.locator('#username').isVisible();
  note(label, `url: ${page.url()} | login form visible: ${onLoginPage}`);
}

test.describe('Session check', { tag: '@session' }, () => {
  test('SES_01 - read where the session expiry is stored', async ({ page, context }) => {
    await page.goto(HOME);
    await expect(page).toHaveURL(/AssetLibrary/);

    // 1. Cookies — the browser deletes these itself when 'expires' passes
    const nowSec = Date.now() / 1000;
    const cookies = await context.cookies();
    cookies.forEach((c) => note('cookie', describeCookie(c, nowSec)));

    // 2. localStorage + cookies — look for a JWT and read its lifetime
    const storage = await page.evaluate(() => Object.entries({ ...localStorage }));
    const pairs: [string, string][] = [
      ...storage,
      ...cookies.map((c) => [c.name, c.value] as [string, string]),
    ];
    const jwtLines = pairs
      .map(([k, v]) => describeJwt(k, String(v), nowSec))
      .filter((l): l is string => l !== null);

    note('jwt', jwtLines.join(' || ') || 'no JWT found in cookies or localStorage');
    note('localStorage keys', storage.map(([k]) => k).join(', ') || '(empty)');
  });

  test('SES_02 - move the browser clock 24h ahead', async ({ page }) => {
    // install() must come before navigation and before any other clock call
    await page.clock.install();
    await page.goto(HOME);
    await expect(page).toHaveURL(/AssetLibrary/);
    await recordState(page, 'before');

    // Jump 24 hours ahead in the browser only (server + cookie jar keep real time)
    await page.clock.fastForward('24:00:00');
    await page.clock.runFor(5000); // let any frontend session-check timers fire
    await recordState(page, 'after 24h (no reload)');

    // A real user would click around; a reload makes the app re-check the session
    await page.reload();
    await page.waitForLoadState('domcontentloaded');
    await recordState(page, 'after 24h + reload');
  });
});