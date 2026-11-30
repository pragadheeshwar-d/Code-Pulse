import { Resend } from 'resend';
import {
  renderVerificationEmailHtml,
  renderVerificationEmailText,
  renderPasswordResetEmailHtml,
  renderPasswordResetEmailText
} from './templates.js';

const resendApiKey = process.env.RESEND_API_KEY?.trim();
const resend = resendApiKey ? new Resend(resendApiKey) : null;

const DEFAULT_FROM = process.env.RESEND_FROM_EMAIL || 'CodePulse <onboarding@resend.dev>';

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

/**
 * Sends an email verification link to a newly registered user via Resend.
 */
export async function sendVerificationEmail({ email, name, url }: SendVerificationEmailParams): Promise<{ success: boolean; id?: string }> {
  const subject = 'Verify your CodePulse account';
  const html = renderVerificationEmailHtml({ name, url });
  const text = renderVerificationEmailText({ name, url });

  if (!resend) {
    console.log('\n============================================================');
    console.log('[Resend Mock Mode] No RESEND_API_KEY detected in environment.');
    console.log(`[Verification Email] To: ${email}`);
    console.log(`[Subject] ${subject}`);
    console.log(`[Verification URL] ${url}`);
    console.log('============================================================\n');
    return { success: true, id: 'mock-verification-id' };
  }

  try {
    const result = await resend.emails.send({
      from: DEFAULT_FROM,
      to: [email],
      subject,
      html,
      text
    });

    if (result.error) {
      console.error('[Resend Error] Failed to send verification email:', result.error);
      return { success: false };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    console.error('[Resend Exception] Error sending verification email:', error);
    return { success: false };
  }
}

/**
 * Sends a secure password reset link via Resend.
 */
export async function sendPasswordResetEmail({ email, name, url }: SendPasswordResetParams): Promise<{ success: boolean; id?: string }> {
  const subject = 'Reset your CodePulse password';
  const html = renderPasswordResetEmailHtml({ name, url });
  const text = renderPasswordResetEmailText({ name, url });

  if (!resend) {
    console.log('\n============================================================');
    console.log('[Resend Mock Mode] No RESEND_API_KEY detected in environment.');
    console.log(`[Password Reset Email] To: ${email}`);
    console.log(`[Subject] ${subject}`);
    console.log(`[Reset URL] ${url}`);
    console.log('============================================================\n');
    return { success: true, id: 'mock-reset-id' };
  }

  try {
    const result = await resend.emails.send({
      from: DEFAULT_FROM,
      to: [email],
      subject,
      html,
      text
    });

    if (result.error) {
      console.error('[Resend Error] Failed to send password reset email:', result.error);
      return { success: false };
    }

    return { success: true, id: result.data?.id };
  } catch (error) {
    console.error('[Resend Exception] Error sending password reset email:', error);
    return { success: false };
  }
}
