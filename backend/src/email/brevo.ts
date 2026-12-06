import {
  renderVerificationEmailHtml,
  renderVerificationEmailText,
  renderPasswordResetEmailHtml,
  renderPasswordResetEmailText
} from './templates.js';

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

export interface SendVerificationEmailParams {
  email: string;
  name?: string;
  url: string;
  token?: string;
}

export interface SendPasswordResetParams {
  email: string;
  name?: string;
  url: string;
  token?: string;
}

interface BrevoSender {
  name: string;
  email: string;
}

/**
 * Parses a sender string like `"CodePulse <noreply@example.com>"` or `"noreply@example.com"`
 * into Brevo's `{ name, email }` sender object.
 */
export function parseSender(rawFrom?: string, fallbackName = 'CodePulse'): BrevoSender {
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

async function sendViaBrevo(params: {
  email: string;
  name?: string;
  subject: string;
  html: string;
  text: string;
  mockId: string;
  logLabel: string;
  urlForMock: string;
}): Promise<{ success: boolean; id?: string }> {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const sender = parseSender(
    process.env.BREVO_FROM_EMAIL,
    process.env.BREVO_FROM_NAME?.trim() || 'CodePulse'
  );

  if (!apiKey) {
    console.log('\n============================================================');
    console.log('[Brevo Mock Mode] No BREVO_API_KEY detected in environment.');
    console.log(`[${params.logLabel}] To: ${params.email}`);
    console.log(`[Subject] ${params.subject}`);
    console.log(`[URL] ${params.urlForMock}`);
    console.log('============================================================\n');
    return { success: true, id: params.mockId };
  }

  try {
    const res = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        sender,
        to: [{ email: params.email, ...(params.name ? { name: params.name } : {}) }],
        subject: params.subject,
        htmlContent: params.html,
        textContent: params.text
      })
    });

    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error(`[Brevo Error] Failed to send ${params.logLabel.toLowerCase()} (${res.status}):`, data);
      return { success: false };
    }

    return { success: true, id: data?.messageId };
  } catch (error) {
    console.error(`[Brevo Exception] Error sending ${params.logLabel.toLowerCase()}:`, error);
    return { success: false };
  }
}

/**
 * Sends an email verification link to a newly registered user via Brevo.
 */
export async function sendVerificationEmail({ email, name, url }: SendVerificationEmailParams): Promise<{ success: boolean; id?: string }> {
  const subject = 'Verify your CodePulse account';
  const html = renderVerificationEmailHtml({ name, url });
  const text = renderVerificationEmailText({ name, url });

  return sendViaBrevo({
    email,
    name,
    subject,
    html,
    text,
    mockId: 'mock-verification-id',
    logLabel: 'Verification Email',
    urlForMock: url
  });
}

/**
 * Sends a secure password reset link via Brevo.
 */
export async function sendPasswordResetEmail({ email, name, url }: SendPasswordResetParams): Promise<{ success: boolean; id?: string }> {
  const subject = 'Reset your CodePulse password';
  const html = renderPasswordResetEmailHtml({ name, url });
  const text = renderPasswordResetEmailText({ name, url });

  return sendViaBrevo({
    email,
    name,
    subject,
    html,
    text,
    mockId: 'mock-reset-id',
    logLabel: 'Password Reset Email',
    urlForMock: url
  });
}
