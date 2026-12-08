import { test as base, expect } from '@playwright/test';

// ─────────────────────────────────────────────────────────────────────
// LEARNING SPEC — Q31: hooks execution order + beforeAll pitfalls
//
// No app calls here. Every hook / fixture just records an event in a
// per-worker list, and the tests attach that list as an annotation.
// Open the HTML report → click a test → read the "order" annotation.
//
// Run only this file in CI: Actions → Playwright Tests → grep = @hooks
// ─────────────────────────────────────────────────────────────────────

// One list per worker PROCESS. A new worker = a fresh, empty list.
const events: string[] = [];
const workerIdx = () => process.env.TEST_WORKER_INDEX ?? '?';
const log = (event: string) => events.push(event);

// Records the current list on the test, so it shows up in the HTML report
const annotateOrder = (label: string) =>
  test.info().annotations.push({ type: label, description: events.join(' → ') });

// Two tracing fixtures: one worker-scoped, one test-scoped.
// They only log their setup and teardown so we can see WHERE they sit in the order.
const test = base.extend<{ traced: string }, { workerTrace: string }>({
  workerTrace: [
    async ({}, use) => {
      log('workerFixture SETUP');
      await use('worker');
      log('workerFixture TEARDOWN'); // only at worker shutdown — no test can see this line
    },
    { scope: 'worker' },
  ],
  traced: async ({}, use) => {
    log('testFixture SETUP');
    await use('test');
    log('testFixture TEARDOWN');
  },
});

// ─────────────────────────────────────────────────────────────────────
// PART 1 — The order, including nested describe blocks
// Hooks do NOT request 'traced'; only the tests do. The report shows
// whether the test's fixture is set up before or after beforeEach.
// ─────────────────────────────────────────────────────────────────────
test.describe('Part 1 - hooks order', { tag: '@hooks' }, () => {
  test.beforeAll(async ({ workerTrace }) => {
    log(`outer beforeAll (${workerTrace}, worker ${workerIdx()})`);
  });

  test.beforeEach(async () => log('outer beforeEach'));

  test.afterEach(async () => log('outer afterEach'));

  test.afterAll(async () => log('outer afterAll'));

  test.describe('inner group', () => {
    test.beforeAll(async () => log('inner beforeAll'));

    test.beforeEach(async () => log('inner beforeEach'));

    test.afterEach(async () => log('inner afterEach'));

    test.afterAll(async () => log('inner afterAll'));

    test('P1-T1 first test in inner group', async ({ traced }) => {
      log(`P1-T1 BODY (${traced})`);
      annotateOrder('order so far');
      expect(events.indexOf('inner beforeEach')).toBeGreaterThan(
        events.indexOf('outer beforeEach'),
      );
    });

    // By now T1 has fully finished, so its afterEach + fixture teardown are in the list
    test('P1-T2 sees T1 teardown', async ({ traced }) => {
      log(`P1-T2 BODY (${traced})`);
      annotateOrder('order so far');
      expect(events).toContain('testFixture TEARDOWN');
    });
  });

  // Runs after the inner group is done, so 'inner afterAll' is already in the list
  test('P1-T3 outer test after inner group', async ({ traced }) => {
    log(`P1-T3 BODY (${traced})`);
    annotateOrder('order so far');
    expect(events).toContain('inner afterAll');
  });
});

// ─────────────────────────────────────────────────────────────────────
// PART 2 — PITFALL: beforeAll is "once per WORKER", not "once per run"
// Parallel mode spreads these tests over several workers. Each worker
// runs its own beforeAll, so the "one-time" setup happens several times.
// ─────────────────────────────────────────────────────────────────────
test.describe('Part 2 - beforeAll runs per worker', { tag: '@hooks' }, () => {
  test.describe.configure({ mode: 'parallel' });

  let beforeAllRuns = 0; // counter lives in THIS worker's memory only

  test.beforeAll(async () => {
    beforeAllRuns++;
    log(`P2 beforeAll on worker ${workerIdx()}`);
  });

  for (const n of [1, 2, 3, 4]) {
    test(`P2-T${n} which worker am I on`, async () => {
      test.info().annotations.push({
        type: 'worker',
        description: `worker ${workerIdx()} | beforeAll runs in this worker: ${beforeAllRuns}`,
      });
      expect(beforeAllRuns).toBeGreaterThan(0);
    });
  }
});

// ─────────────────────────────────────────────────────────────────────
// PART 3 — PITFALL: a failure restarts the worker, and beforeAll runs AGAIN
// P3-T1 fails on its first attempt on purpose (CI has retries: 1).
// The retry runs in a NEW worker → beforeAll runs again → a new seedId.
// In a real suite that means duplicate seed data on the server.
// NOTE: this makes the run show 1 "flaky" test. Delete Part 3 after the demo.
// ─────────────────────────────────────────────────────────────────────
test.describe('Part 3 - worker restart re-runs beforeAll', { tag: '@hooks' }, () => {
  let seedId = '';

  test.beforeAll(async () => {
    // Stand-in for "create test data once" — e.g. a brochure via API
    seedId = `SEED_${Date.now()}`;
    log(`P3 beforeAll created ${seedId} on worker ${workerIdx()}`);
  });

  test('P3-T1 fails on first attempt', async () => {
    const { retry } = test.info();
    test.info().annotations.push({
      type: 'attempt',
      description: `retry ${retry} | worker ${workerIdx()} | seedId ${seedId}`,
    });
    // Intentional failure on attempt 0 only, to force a worker restart
    expect(retry, 'intentional first-attempt failure (hooks demo)').toBeGreaterThan(0);
  });

  test('P3-T2 runs in the new worker', async () => {
    test.info().annotations.push({
      type: 'attempt',
      description: `worker ${workerIdx()} | seedId ${seedId}`,
    });
    annotateOrder('events in this worker');
    expect(seedId).toMatch(/^SEED_/);
  });
});