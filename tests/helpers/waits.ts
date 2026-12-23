/**
 * Room for a loaded machine. GitHub's CI runs `vitest run` with its defaults: 5 s a test, and
 * Testing Library's 1 s for every `findBy…` and `waitFor`. The local gates pass
 * `--testTimeout=30000`, so a test that fits those defaults only on an idle machine passes here
 * and can fail on a runner. A wait returns the moment what it waits for holds, so these bounds
 * only guard a hang: RTL's 1 s was passed at load 20 (the lazy play view, 1.6 s), and a test's
 * 5 s by the first render of a whole App or a big dialog (6-11 s at load 20). 15 s a step, 30 s
 * a test. Not a test file itself (no `.test.` in the name).
 */

/** For `waitFor(…, WAIT)` and a query's `findBy…(…, …, WAIT)`. */
export const WAIT = { timeout: 15_000 };

/**
 * A test's own budget: `it(name, fn, TEST_TIMEOUT)`, or a whole file's when its tests render a
 * big tree: `vi.setConfig({ testTimeout: TEST_TIMEOUT })` at its top.
 */
export const TEST_TIMEOUT = 30_000;
