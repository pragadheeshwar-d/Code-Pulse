/**
 * Cloudflare Worker Transactional Email Service (Brevo HTTP API)
 */

interface SendEmailResult {
  success: boolean;
  id?: string;
  error?: string;
}

interface BrevoSender {
  name: string;
  email: string;
}

function parseSender(rawFrom?: string, fallbackName = 'CodePulse'): BrevoSender {
  const trimmed = rawFrom?.trim();
  if (!trimmed) {
    return { name: fallbackName, email: 'noreply@codepulse.dev' };
  }

  const match = trimmed.match(/^"?([^"<]+?)"?\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim() || fallbackName,
      email: match[2].trim()
    };
  }

  return { name: fallbackName, email: trimmed };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderEmailLayout(title: string, greeting: string, bodyText: string, ctaLabel: string, ctaUrl: string, footerNote: string): string {
  const safeGreeting = escapeHtml(greeting);
  const safeUrl = escapeHtml(ctaUrl);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color:#09090b;">
    <tr>
      <td align="center" style="padding:40px 16px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width:520px;background-color:#121215;border:1px solid #27272a;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #1f1f23;">
              <span style="display:inline-block;width:28px;height:28px;background-color:#10b981;border-radius:6px;text-align:center;line-height:28px;color:#09090b;font-weight:800;font-family:monospace;font-size:14px;vertical-align:middle;">CP</span>
              <span style="font-size:17px;font-weight:700;color:#fafafa;margin-left:10px;vertical-align:middle;">CodePulse</span>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:20px;font-weight:600;color:#fafafa;">${escapeHtml(title)}</h1>
              <p style="margin:0 0 12px 0;font-size:14px;line-height:22px;color:#a1a1aa;">${safeGreeting}</p>
              <p style="margin:0 0 24px 0;font-size:14px;line-height:22px;color:#a1a1aa;">${escapeHtml(bodyText)}</p>
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin:28px 0;">
                <tr>
                  <td>
                    <a href="${safeUrl}" target="_blank" style="display:inline-block;padding:12px 24px;background-color:#10b981;color:#09090b;text-decoration:none;font-size:14px;font-weight:700;border-radius:8px;">${escapeHtml(ctaLabel)}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 8px 0;font-size:12px;line-height:18px;color:#71717a;">Or copy and paste this link into your browser:</p>
              <p style="margin:0 0 20px 0;font-size:12px;line-height:18px;color:#a1a1aa;word-break:break-all;">${safeUrl}</p>
              <p style="margin:0;font-size:12px;line-height:18px;color:#71717a;">${escapeHtml(footerNote)}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendViaBrevo(params: {
  apiKey?: string;
  from?: string;
  fromName?: string;
  to: string;
  toName?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendEmailResult> {
  const apiKey = params.apiKey?.trim();
  const sender = parseSender(params.from, params.fromName?.trim() || 'CodePulse');

  if (!apiKey) {
    console.warn(`[Brevo] Missing BREVO_API_KEY. Skipping delivery for "${params.subject}" to ${params.to}`);
    return { success: false, error: 'BREVO_API_KEY is not configured' };
  }

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender,
        to: [{ email: params.to, ...(params.toName ? { name: params.toName } : {}) }],
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text
      })
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.message || data?.error || `HTTP ${res.status}`;
      console.error(`[Brevo API Error] (${res.status}):`, msg);
      return { success: false, error: msg };
    }

    return { success: true, id: data?.messageId };
  } catch (err: any) {
    console.error('[Brevo Exception]:', err?.message || err);
    return { success: false, error: err?.message || 'Network error' };
  }
}

export async function sendWorkerVerificationEmail(opts: {
  apiKey?: string;
  from?: string;
  fromName?: string;
  email: string;
  name?: string;
  url: string;
}): Promise<SendEmailResult> {
  const greeting = opts.name ? `Hi ${opts.name},` : 'Hello,';
  const subject = 'Verify your CodePulse account';
  const html = renderEmailLayout(
    subject,
    greeting,
    'Thanks for creating your CodePulse account. Please verify your email address to activate your coding analytics dashboard.',
    'Verify Email Address',
    opts.url,
    'This verification link expires in 24 hours. If you did not create an account, you can safely ignore this email.'
  );
  const text = `${greeting}\n\nVerify your CodePulse account by visiting:\n${opts.url}\n\nThis link expires in 24 hours.`;

  return sendViaBrevo({
    apiKey: opts.apiKey,
    from: opts.from,
    fromName: opts.fromName,
    to: opts.email,
    toName: opts.name,
    subject,
    html,
    text
  });
}

export async function sendWorkerInstitutionInviteEmail(opts: {
  apiKey?: string;
  from?: string;
  fromName?: string;
  email: string;
  institutionName: string;
  invitedByName: string;
  url: string;
}): Promise<SendEmailResult> {
  const subject = `You're invited to join ${opts.institutionName} on CodePulse`;
  const html = renderEmailLayout(
    subject,
    `Hello,`,
    `${opts.invitedByName} invited you to join ${opts.institutionName} on CodePulse. Create your account or sign in with this email to link your campus workspace and coding assignments.`,
    'Accept Campus Invitation',
    opts.url,
    'This invitation link expires in 7 days. Your personal coding stats remain yours even if you leave the institution later.'
  );
  const text = `You're invited to join ${opts.institutionName} on CodePulse by ${opts.invitedByName}.\n\nAccept here:\n${opts.url}\n\nExpires in 7 days.`;

  return sendViaBrevo({
    apiKey: opts.apiKey,
    from: opts.from,
    fromName: opts.fromName,
    to: opts.email,
    subject,
    html,
    text
  });
}

export async function sendWorkerPasswordResetEmail(opts: {
  apiKey?: string;
  from?: string;
  fromName?: string;
  email: string;
  name?: string;
  url: string;
}): Promise<SendEmailResult> {
  const greeting = opts.name ? `Hi ${opts.name},` : 'Hello,';
  const subject = 'Reset your CodePulse password';
  const html = renderEmailLayout(
    subject,
    greeting,
    'We received a request to reset your CodePulse password. Click the button below to choose a new password.',
    'Reset Password',
    opts.url,
    'This reset link expires in 1 hour. If you did not request a password reset, you can safely ignore this email.'
  );
  const text = `${greeting}\n\nReset your CodePulse password by visiting:\n${opts.url}\n\nThis link expires in 1 hour.`;

  return sendViaBrevo({
    apiKey: opts.apiKey,
    from: opts.from,
    fromName: opts.fromName,
    to: opts.email,
    toName: opts.name,
    subject,
    html,
    text
  });
}
