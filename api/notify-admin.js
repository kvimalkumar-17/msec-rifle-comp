const DEFAULT_ADMIN_RECIPIENTS = [
  'kvimalkumar2006@gmail.com',
  'rajkumaranncc@gmail.com'
];

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveAdminRecipients() {
  const raw = String(process.env.ADMIN_NOTIFY_EMAILS || '').trim();
  if (!raw) return DEFAULT_ADMIN_RECIPIENTS.slice();
  const parsed = raw
    .split(/[,\s;]+/)
    .map((e) => e.trim())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return parsed.length > 0 ? Array.from(new Set(parsed)) : DEFAULT_ADMIN_RECIPIENTS.slice();
}

function buildRegistrationEmailContent(payload) {
  const uid = String(payload.uid || 'N/A').trim().toUpperCase();
  const name = String(payload.name || 'Shooter').trim().toUpperCase();
  const club = String(payload.club || 'Not Provided').trim();
  const district = String(payload.competitionDistrict || payload.district || 'Not Provided').trim();
  const phone = String(payload.phone || 'Not Provided').trim();
  const whatsapp = String(payload.whatsapp || phone || 'Not Provided').trim();
  const email = String(payload.email || 'Not Provided').trim();
  const aadhaarMasked = String(payload.aadhaarMasked || 'XXXX-XXXX-XXXX').trim();
  const disciplines = String(payload.disciplines || 'N/A').trim();
  const disciplineDesc = String(payload.disciplineDesc || '').trim();
  const amount = Number(payload.amount || 0);
  const amountFormatted = `Rs. ${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const feeTierLabel = payload.feeTier === 'late' ? 'Late Entry (Rs. 1,500/event)' : 'Normal Entry (Rs. 500/event)';
  const utr = String(payload.utr || 'Pending Verification').trim();
  const paymentMode = String(payload.paymentMode || 'Bank Transfer (UPI / IMPS / NEFT)').trim();
  const lunchLabel = payload.lunchRequired
    ? `Yes (${Math.max(1, parseInt(payload.lunchCount, 10) || 1)})`
    : 'No';
  const entryBadge = payload.isReturningEntry || Number(payload.entryNumber || 1) > 1
    ? `Entry #${Math.max(2, parseInt(payload.entryNumber, 10) || 2)} (Returning Participant)`
    : '1st Entry (New Registration)';
  const timestamp = String(payload.paymentTimestamp || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })).trim();

  const subject = `[MSEC Rifle 2027] ${entryBadge}: ${name} (${uid}) — ${club}`;

  const text = [
    `MSEC AIR RIFLE CLUB — CHAMPIONSHIP 2027`,
    `${entryBadge} Received`,
    ``,
    `UID: ${uid}`,
    `Participant Name: ${name}`,
    `From Club: ${club}`,
    `Competition District: ${district}`,
    `Events (${disciplines}): ${disciplineDesc || disciplines}`,
    `Fee Paid: ${amountFormatted} (${feeTierLabel})`,
    `Payment Mode: ${paymentMode}`,
    `UTR / Ref: ${utr}`,
    `Mobile / WhatsApp: ${phone} / ${whatsapp}`,
    `Email: ${email}`,
    `Aadhaar (Masked): ${aadhaarMasked}`,
    `Lunch Preference: ${lunchLabel}`,
    `Submitted At: ${timestamp}`,
    ``,
    `Verify & Approve in Admin Dashboard:`,
    `https://msec-rifle-comp.vercel.app/admin-login.html`
  ].join('\n');

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;border:1px solid #d3e4fe;border-radius:12px;overflow:hidden;background:#ffffff;color:#0b1c30;">
      <div style="background:#003f8a;color:#ffffff;padding:18px 22px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#bcd0ff;">MSEC Air Rifle Club • Championship 2027</div>
        <h2 style="margin:6px 0 2px;font-size:18px;line-height:1.3;">New Registration Received</h2>
        <div style="font-size:13px;color:#e5eeff;">${escapeHtml(entryBadge)} &bull; <strong>${escapeHtml(uid)}</strong></div>
      </div>
      <div style="padding:18px 22px;background:#f8f9ff;">
        <div style="padding:10px 14px;border-radius:8px;background:#e5eeff;border:1px solid #b4d0ff;margin-bottom:14px;font-size:14px;font-weight:700;color:#003f8a;">
          From Club: ${escapeHtml(club)} (${escapeHtml(district)})
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;background:#ffffff;border:1px solid #dbe4f3;">
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;width:36%;border-bottom:1px solid #eef2f9;">Participant Name</td><td style="padding:8px 12px;font-weight:700;border-bottom:1px solid #eef2f9;">${escapeHtml(name)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">UID</td><td style="padding:8px 12px;font-family:monospace;font-weight:700;color:#003f8a;border-bottom:1px solid #eef2f9;">${escapeHtml(uid)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">Categories</td><td style="padding:8px 12px;border-bottom:1px solid #eef2f9;"><strong>${escapeHtml(disciplines)}</strong>${disciplineDesc ? `<br><span style="color:#434751;font-size:12px;">${escapeHtml(disciplineDesc)}</span>` : ''}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">Fee &amp; Tier</td><td style="padding:8px 12px;font-weight:700;color:#0b1c30;border-bottom:1px solid #eef2f9;">${escapeHtml(amountFormatted)} (${escapeHtml(feeTierLabel)})</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">UTR / Mode</td><td style="padding:8px 12px;border-bottom:1px solid #eef2f9;">${escapeHtml(utr)} &bull; ${escapeHtml(paymentMode)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">Mobile / WhatsApp</td><td style="padding:8px 12px;border-bottom:1px solid #eef2f9;">${escapeHtml(phone)} / ${escapeHtml(whatsapp)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">Aadhaar (Masked)</td><td style="padding:8px 12px;font-family:monospace;border-bottom:1px solid #eef2f9;">${escapeHtml(aadhaarMasked)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;border-bottom:1px solid #eef2f9;">Lunch Preference</td><td style="padding:8px 12px;border-bottom:1px solid #eef2f9;">${escapeHtml(lunchLabel)}</td></tr>
          <tr><td style="padding:8px 12px;font-weight:700;color:#435f89;">Submitted At</td><td style="padding:8px 12px;">${escapeHtml(timestamp)}</td></tr>
        </table>
        <div style="margin-top:16px;text-align:center;">
          <a href="https://msec-rifle-comp.vercel.app/admin-login.html" style="display:inline-block;padding:10px 20px;border-radius:8px;background:#003f8a;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;">Open Admin Dashboard to Verify &amp; Approve &rarr;</a>
        </div>
      </div>
    </div>
  `;

  return { subject, text, html };
}

function maskEmailHint(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at <= 2) return s ? `***${s.slice(Math.max(0, at))}` : '';
  return `${s.slice(0, 2)}***${s.slice(at)}`;
}

async function sendViaGmailSmtp(recipients, content) {
  const user = String(process.env.ADMIN_SMTP_USER || '').replace(/^["']|["']$/g, '').trim();
  const pass = String(process.env.ADMIN_SMTP_PASS || '').replace(/^["']|["']$/g, '').replace(/\s+/g, '');
  if (!user || !pass) return null;

  let nodemailer;
  try {
    nodemailer = require('nodemailer');
  } catch (e) {
    throw new Error('nodemailer package is not installed.');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass }
  });

  const info = await transporter.sendMail({
    from: `"MSEC Air Rifle Club Portal" <${user}>`,
    to: recipients.join(', '),
    subject: content.subject,
    text: content.text,
    html: content.html
  });

  return { provider: 'gmail_smtp', messageId: info && info.messageId ? info.messageId : '' };
}

async function sendViaAppsScriptWebhook(recipients, payload, content) {
  const webhookUrl = String(process.env.ADMIN_NOTIFY_WEBHOOK_URL || '').trim();
  if (!webhookUrl || !webhookUrl.startsWith('https://')) return null;

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'admin_new_registration',
      to: recipients,
      subject: content.subject,
      text: content.text,
      html: content.html,
      registration: payload
    })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Apps Script webhook HTTP ${res.status}: ${errText || res.statusText}`);
  }
  return { provider: 'apps_script_webhook' };
}

async function sendViaResend(recipients, content) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return null;
  const fromAddr = String(process.env.RESEND_FROM_EMAIL || 'MSEC Air Rifle Club <onboarding@resend.dev>').trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: fromAddr,
      to: recipients,
      subject: content.subject,
      text: content.text,
      html: content.html
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data && (data.message || data.error)) || `Resend HTTP ${res.status}`);
  }
  return { provider: 'resend', messageId: data && data.id ? data.id : '' };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    const uid = String((body && body.uid) || '').trim().toUpperCase();
    const name = String((body && body.name) || '').trim();
    if (!uid || !name) {
      return res.status(400).json({ ok: false, error: 'UID and Participant Name are required.' });
    }

    const recipients = resolveAdminRecipients();
    const content = buildRegistrationEmailContent(body);
    const errors = [];

    try {
      const smtpRes = await sendViaGmailSmtp(recipients, content);
      if (smtpRes) {
        return res.status(200).json({ ok: true, emailSent: true, recipients, ...smtpRes });
      }
    } catch (smtpErr) {
      const rawUser = String(process.env.ADMIN_SMTP_USER || '').replace(/^["']|["']$/g, '').trim();
      const rawPass = String(process.env.ADMIN_SMTP_PASS || '').replace(/^["']|["']$/g, '').replace(/\s+/g, '');
      errors.push(`Gmail SMTP (${maskEmailHint(rawUser)}, passLen=${rawPass.length}): ${(smtpErr && smtpErr.message) || 'failed'}`);
    }

    try {
      const hookRes = await sendViaAppsScriptWebhook(recipients, body, content);
      if (hookRes) {
        return res.status(200).json({ ok: true, emailSent: true, recipients, ...hookRes });
      }
    } catch (hookErr) {
      errors.push(`Apps Script: ${(hookErr && hookErr.message) || 'failed'}`);
    }

    try {
      const resendRes = await sendViaResend(recipients, content);
      if (resendRes) {
        return res.status(200).json({ ok: true, emailSent: true, recipients, ...resendRes });
      }
    } catch (resendErr) {
      errors.push(`Resend: ${(resendErr && resendErr.message) || 'failed'}`);
    }

    if (errors.length > 0) {
      return res.status(500).json({
        ok: false,
        emailSent: false,
        error: errors.join(' | ')
      });
    }

    return res.status(200).json({
      ok: true,
      emailSent: false,
      configured: false,
      recipients,
      message: 'Admin email provider env var (ADMIN_SMTP_USER/PASS or ADMIN_NOTIFY_WEBHOOK_URL or RESEND_API_KEY) is not configured on Vercel yet.'
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      emailSent: false,
      error: (err && err.message) || 'Failed to dispatch admin notification email.'
    });
  }
};

