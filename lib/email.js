'use strict';
// Contact alerts through Resend (https://resend.com/docs/api-reference/emails/send-email).
// The key is read from the server environment and never leaves this module.
const crypto = require('crypto');
class EmailError extends Error { constructor(reason, detail, wait = 0) { super(`${reason}: ${detail}`); this.reason = reason; this.wait = wait; } }
// reason: invalid_key | domain | rate_limited | quota | rejected | unavailable
function explain(status, data, retryAfter) {
  const name = String(data?.name || ''), text = String(data?.message || ''), detail = `status ${status}${name ? ` (${name})` : ''}`;
  if (status === 429) return /quota/.test(name) ? new EmailError('quota', detail) : new EmailError('rate_limited', detail, Math.min(2000, (Number(retryAfter) || 1) * 1000));
  if (/api_key/.test(name) || status === 401) return new EmailError('invalid_key', detail);
  if (/domain|testing emails|verify/i.test(text)) return new EmailError('domain', detail);
  if (status === 403) return new EmailError('invalid_key', detail);
  if (status >= 500) return new EmailError('unavailable', detail, 800);
  return new EmailError('rejected', detail);
}
function makeMailer(env) {
  const key = env.RESEND_API_KEY || '';
  const from = env.CONTACT_FROM_EMAIL || 'Portfolio contact <onboarding@resend.dev>';
  const base = (env.RESEND_API_BASE || 'https://api.resend.com').replace(/\/+$/, '');
  async function once({ id, to, name, email, subject, category, message, studioUrl }) {
    const preview = message.length > 600 ? message.slice(0, 600).toWellFormed() + '…' : message;
    const payload = JSON.stringify({ from, to: [to], reply_to: email, subject: 'NEW PORTFOLIO MESSAGE — CP', text: `From: ${name}\nEmail: ${email}\nSubject: ${subject || '(none)'}\n${category ? `Category: ${category}\n` : ''}\n${preview}\n\nOpen your inbox: ${studioUrl}\nReplying to this email answers ${name} directly.\n` });
    let r, data;
    try {
      // The provider accepts one request per key, so a repeated attempt cannot send the same alert twice.
      r = await fetch(base + '/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': `${id}-${crypto.createHash('sha256').update(payload).digest('hex').slice(0, 16)}` }, body: payload, signal: AbortSignal.timeout(8000) });
      data = await r.json().catch(() => null);
    } catch (e) { throw new EmailError('unavailable', e.name, 800); }
    if (!r.ok) throw explain(r.status, data, r.headers.get('retry-after'));
    if (!data?.id) throw new EmailError('unavailable', 'the provider did not confirm the email');
    return data.id;
  }
  return {
    configured: !!key,
    // Resolves with the provider's message id. Anything other than a confirmed acceptance throws an EmailError. Temporary faults are tried once more.
    async send(mail) { try { return await once(mail); } catch (e) { if (!e.wait) throw e; await new Promise(r => setTimeout(r, e.wait)); return once(mail); } }
  };
}
module.exports = { makeMailer };
