'use strict';
// Contact email through Resend (https://resend.com/docs/api-reference/emails/send-email).
// The key is read from the server environment and never leaves this module.
function makeMailer(env) {
  const key = env.RESEND_API_KEY || '';
  const from = env.CONTACT_FROM_EMAIL || 'Portfolio contact <onboarding@resend.dev>';
  const base = (env.RESEND_API_BASE || 'https://api.resend.com').replace(/\/+$/, '');
  return {
    configured: !!key,
    // Resolves with the provider's message id. Anything other than a confirmed acceptance throws.
    async send({ to, name, email, subject, message, studioUrl }) {
      const preview = message.length > 600 ? message.slice(0, 600).toWellFormed() + '…' : message;
      const r = await fetch(base + '/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], reply_to: email, subject: 'NEW PORTFOLIO MESSAGE — CP', text: `From: ${name}\nEmail: ${email}\nSubject: ${subject || '(none)'}\n\n${preview}\n\nOpen your inbox: ${studioUrl}\nReplying to this email answers ${name} directly.\n` }),
        signal: AbortSignal.timeout(10000)
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data || !data.id) throw new Error(`email provider -> ${r.status}${data && data.name ? ` (${data.name})` : ''}`);
      return data.id;
    }
  };
}
module.exports = { makeMailer };
