/**
 * One system prompt at a time (notifications, Apple Health / Health Connect, ad consent).
 * Right after sign-in several used to start together; on iPad two permission sheets at
 * once can leave an empty sheet covering the app, so it looked frozen (App Review 2.1).
 * Each prompt waits for the one before it, with a short gap, and a prompt that never
 * answers stops blocking the next after a while.
 */
let tail = Promise.resolve();
let pending = 0;

/** No system prompt showing or waiting (the app's own popups wait for this). */
export const promptsIdle = () => pending === 0;

/** Resolves once no prompt is showing or waiting. */
export async function whenPromptsIdle() {
  while (pending > 0) await tail;
}
const GAP_MS = 700;
const MAX_WAIT_MS = 45000;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export function runPrompt(fn) {
  pending += 1;
  const run = tail.then(async () => {
    let timer;
    try {
      return await Promise.race([
        Promise.resolve().then(fn),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('prompt timed out')), MAX_WAIT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  });
  // The next prompt waits for this one (answered, failed or timed out) plus a gap.
  tail = run
    .catch(() => {})
    .then(() => pause(GAP_MS))
    .then(() => {
      pending -= 1;
    });
  return run;
}
