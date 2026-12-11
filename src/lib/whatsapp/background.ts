import { waitUntil } from '@vercel/functions';

/** Keep work running after the TwiML response on Vercel. Elsewhere the promise still runs. */
export function defer(work: Promise<unknown>): void {
  const pending = work.catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'error';
    console.error('whatsapp background failed', message);
  });
  try {
    waitUntil(pending);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'error';
    console.error('whatsapp waitUntil unavailable', message);
  }
}
