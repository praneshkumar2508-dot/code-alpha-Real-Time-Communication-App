import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { HttpError } from '../middleware/auth.js';

let cachedTransporter = null;
let cachedTransportKey = '';

function escapeHtmlEmail(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveEmailProvider() {
  if (env.emailProvider === 'resend') {
    return env.resendApiKey && env.emailFrom ? 'resend' : null;
  }
  if (env.emailProvider === 'smtp') {
    return env.smtpHost && env.smtpUser && env.smtpPass && (env.emailFrom || env.smtpUser) ? 'smtp' : null;
  }
  if (env.resendApiKey && env.emailFrom) return 'resend';
  if (env.smtpHost && env.smtpUser && env.smtpPass && (env.emailFrom || env.smtpUser)) return 'smtp';
  return null;
}

export function isEmailServiceConfigured() {
  return Boolean(resolveEmailProvider());
}

function getSmtpTransporter() {
  const key = `${env.smtpHost}:${env.smtpPort}:${env.smtpSecure}:${env.smtpUser}`;
  if (!cachedTransporter || cachedTransportKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass
      }
    });
    cachedTransportKey = key;
  }
  return cachedTransporter;
}

async function sendViaResend({ to, subject, html, text }) {
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        from: env.emailFrom,
        to: [to],
        subject,
        html,
        text
      })
    });
  } catch (err) {
    throw new HttpError(502, 'EMAIL_DELIVERY_FAILED', `Resend API request failed: ${err.message}`);
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '');
    throw new HttpError(
      502,
      'EMAIL_DELIVERY_FAILED',
      `Email provider rejected delivery (${response.status}): ${errBody || 'Unknown error'}`
    );
  }
  return response.json();
}

async function sendViaSmtp({ to, subject, html, text }) {
  const transporter = getSmtpTransporter();
  const fromAddress = env.emailFrom || `VYRA <${env.smtpUser}>`;
  try {
    return await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      html,
      text
    });
  } catch (err) {
    const isTimeout = /timeout|ETIMEDOUT/i.test(err?.message || err?.code || '');
    throw new HttpError(
      502,
      'EMAIL_DELIVERY_FAILED',
      isTimeout
        ? 'SMTP connection timed out (Render Free instances block outbound SMTP ports 465/587). Set EMAIL_PROVIDER=resend with RESEND_API_KEY and EMAIL_FROM in Render Environment.'
        : `SMTP email delivery failed: ${err.message}`
    );
  }
}

export async function sendEmail({ to, subject, html, text }) {
  const provider = resolveEmailProvider();
  if (!provider) {
    throw new HttpError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Email delivery provider is not configured. Set RESEND_API_KEY + EMAIL_FROM, or SMTP_HOST + SMTP_USER + SMTP_PASS + EMAIL_FROM.'
    );
  }

  if (provider === 'resend') {
    return sendViaResend({ to, subject, html, text });
  }
  return sendViaSmtp({ to, subject, html, text });
}

export async function sendPasswordResetEmail({ to, resetUrl, displayName, expiresMinutes }) {
  const safeName = escapeHtmlEmail(displayName || 'there');
  const safeUrl = escapeHtmlEmail(resetUrl);
  const ttl = Number(expiresMinutes || env.passwordResetTokenTtlMinutes || 30);

  const subject = 'Reset your VYRA password';
  const text = [
    `Hi ${displayName || 'there'},`,
    '',
    'We received a request to reset the password for your VYRA account.',
    `Use the single-use link below within ${ttl} minutes to choose a new password:`,
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email — your password will remain unchanged.',
    '',
    '— VYRA Team'
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>${subject}</title></head>
<body style="margin:0;padding:24px;background:#07090f;font-family:Inter,system-ui,-apple-system,sans-serif;color:#f1f5f9;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#0c101a;border:1px solid rgba(148,163,184,0.25);border-radius:14px;overflow:hidden;">
    <tr>
      <td style="padding:28px 28px 18px;border-bottom:1px solid rgba(148,163,184,0.16);">
        <div style="font-size:18px;font-weight:700;letter-spacing:0.04em;color:#38bdf8;">VYRA</div>
        <div style="font-size:12px;color:#8a98b0;margin-top:2px;">Meet. Collaborate. Execute.</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;color:#f1f5f9;">Reset your password</h1>
        <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#b6c2d6;">
          Hi ${safeName}, we received a request to reset the password for your VYRA account.
        </p>
        <p style="margin:0 0 22px;font-size:14px;line-height:1.55;color:#b6c2d6;">
          This link is single-use and expires in <strong style="color:#f1f5f9;">${ttl} minutes</strong>.
        </p>
        <div style="margin:0 0 24px;">
          <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#38bdf8;color:#061018;font-weight:700;font-size:14px;text-decoration:none;border-radius:8px;">
            Reset Password
          </a>
        </div>
        <p style="margin:0 0 8px;font-size:12px;color:#8a98b0;">
          If the button does not work, copy and paste this link into your browser:
        </p>
        <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#7dd3fc;">
          ${safeUrl}
        </p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#8a98b0;border-top:1px solid rgba(148,163,184,0.16);padding-top:16px;">
          If you did not request a password reset, you can safely ignore this message.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();

  return sendEmail({ to, subject, html, text });
}
