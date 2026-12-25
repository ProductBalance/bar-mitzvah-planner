// Sends through Resend. Locally, with no key, messages go to an outbox instead.
export const outbox = globalThis.__bmOutbox ||= [];
export const siteUrl = () =>
  (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).replace(/\/+$/, '');

export async function sendMail({ to, subject, html, text, key }) {
  const { RESEND_API_KEY, EMAIL_FROM } = process.env;
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    if (process.env.VERCEL) throw new Error('Email is not set up. Add RESEND_API_KEY and EMAIL_FROM in Vercel, then redeploy.');
    outbox.push({ to, subject, html, text });
    console.log(`[email, not sent locally] to ${to}: ${subject}\n${text}\n`);
    return;
  }
  let last;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1000 * i));
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        // The key stops a retry from sending the same email twice.
        headers: { authorization: `Bearer ${RESEND_API_KEY}`, 'content-type': 'application/json', 'idempotency-key': key },
        body: JSON.stringify({ from: EMAIL_FROM, to: [to], subject, html, text }),
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) return;
      last = new Error(`Resend answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { last = e; }
  }
  throw last;
}
