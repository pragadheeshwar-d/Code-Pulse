/**
 * CodePulse Transactional Email Templates
 * Brand: CodePulse (Dark-first, minimal, developer-focused, premium SaaS)
 */

interface VerificationEmailProps {
  name?: string;
  url: string;
}

interface PasswordResetEmailProps {
  name?: string;
  url: string;
}

export function renderVerificationEmailHtml({ name, url }: VerificationEmailProps): string {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verify your CodePulse account</title>
  <!--[if mso]>
  <noscript>
    <xml>
      <o:OfficeDocumentSettings>
        <o:PixelsPerInch>96</o:PixelsPerInch>
      </o:OfficeDocumentSettings>
    </xml>
  </noscript>
  <![endif]-->
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; background-color: #09090b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4f4f5; }
    .btn:hover { background-color: #27272a !important; }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #09090b;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #09090b;">
    <tr>
      <td align="center" style="padding: 40px 16px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; background-color: #121215; border: 1px solid #27272a; border-radius: 12px; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="padding: 32px 32px 24px 32px; border-bottom: 1px solid #1f1f23;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align: middle;">
                    <div style="width: 28px; height: 28px; background-color: #fafafa; border-radius: 6px; display: inline-block; text-align: center; line-height: 28px; color: #09090b; font-weight: 800; font-family: monospace; font-size: 15px;">CP</div>
                  </td>
                  <td style="vertical-align: middle; padding-left: 12px;">
                    <span style="font-size: 17px; font-weight: 700; color: #fafafa; letter-spacing: -0.02em;">CodePulse</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 32px;">
              <h1 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #fafafa; letter-spacing: -0.01em;">
                Verify your CodePulse account
              </h1>
              
              <p style="margin: 0 0 12px 0; font-size: 14px; line-height: 22px; color: #a1a1aa;">
                ${greeting}
              </p>

              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 22px; color: #a1a1aa;">
                Thanks for creating your CodePulse account. Please verify your email address to continue.
              </p>

              <!-- Action Button -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin: 28px 0;">
                <tr>
                  <td align="left">
                    <a href="${url}" target="_blank" style="display: inline-block; background-color: #fafafa; color: #09090b; font-size: 13px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; letter-spacing: -0.01em;">
                      Verify Email
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 24px 0 0 0; font-size: 13px; line-height: 20px; color: #71717a;">
                This verification link expires soon.
              </p>

              <p style="margin: 8px 0 0 0; font-size: 13px; line-height: 20px; color: #71717a;">
                If you didn't create this account, you can safely ignore this email.
              </p>

              <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid #1f1f23;">
                <p style="margin: 0; font-size: 11px; line-height: 18px; color: #52525b; word-break: break-all;">
                  Button not working? Copy and paste this URL into your browser:<br>
                  <a href="${url}" style="color: #a1a1aa; text-decoration: underline;">${url}</a>
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px; background-color: #0e0e11; border-top: 1px solid #1f1f23; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #52525b; font-family: monospace;">
                CodePulse &bull; Developer Progress Intelligence
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderVerificationEmailText({ name, url }: VerificationEmailProps): string {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  return `Verify your CodePulse account

${greeting}

Thanks for creating your CodePulse account. Please verify your email address to continue:

${url}

This verification link expires soon.

If you didn't create this account, you can safely ignore this email.

— The CodePulse Team`;
}

export function renderPasswordResetEmailHtml({ name, url }: PasswordResetEmailProps): string {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset your CodePulse password</title>
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; background-color: #09090b; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4f4f5; }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #09090b;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #09090b;">
    <tr>
      <td align="center" style="padding: 40px 16px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px; background-color: #121215; border: 1px solid #27272a; border-radius: 12px; overflow: hidden;">
          <!-- Header -->
          <tr>
            <td style="padding: 32px 32px 24px 32px; border-bottom: 1px solid #1f1f23;">
              <table role="presentation" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align: middle;">
                    <div style="width: 28px; height: 28px; background-color: #fafafa; border-radius: 6px; display: inline-block; text-align: center; line-height: 28px; color: #09090b; font-weight: 800; font-family: monospace; font-size: 15px;">CP</div>
                  </td>
                  <td style="vertical-align: middle; padding-left: 12px;">
                    <span style="font-size: 17px; font-weight: 700; color: #fafafa; letter-spacing: -0.02em;">CodePulse</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 32px;">
              <h1 style="margin: 0 0 16px 0; font-size: 20px; font-weight: 600; color: #fafafa; letter-spacing: -0.01em;">
                Reset your CodePulse password
              </h1>
              
              <p style="margin: 0 0 12px 0; font-size: 14px; line-height: 22px; color: #a1a1aa;">
                ${greeting}
              </p>

              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 22px; color: #a1a1aa;">
                We received a request to reset your password. Click below to create a new password.
              </p>

              <!-- Action Button -->
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" style="margin: 28px 0;">
                <tr>
                  <td align="left">
                    <a href="${url}" target="_blank" style="display: inline-block; background-color: #fafafa; color: #09090b; font-size: 13px; font-weight: 600; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; letter-spacing: -0.01em;">
                      Reset Password
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 24px 0 0 0; font-size: 13px; line-height: 20px; color: #71717a;">
                This password reset link expires in 1 hour.
              </p>

              <p style="margin: 8px 0 0 0; font-size: 13px; line-height: 20px; color: #71717a;">
                If you didn't request this, you can safely ignore this email. Your password will remain unchanged.
              </p>

              <div style="margin-top: 28px; padding-top: 20px; border-top: 1px solid #1f1f23;">
                <p style="margin: 0; font-size: 11px; line-height: 18px; color: #52525b; word-break: break-all;">
                  Button not working? Copy and paste this URL into your browser:<br>
                  <a href="${url}" style="color: #a1a1aa; text-decoration: underline;">${url}</a>
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 20px 32px; background-color: #0e0e11; border-top: 1px solid #1f1f23; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #52525b; font-family: monospace;">
                CodePulse &bull; Developer Progress Intelligence
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderPasswordResetEmailText({ name, url }: PasswordResetEmailProps): string {
  const greeting = name ? `Hi ${name},` : 'Hello,';
  return `Reset your CodePulse password

${greeting}

We received a request to reset your password. Use the link below to choose a new password:

${url}

This link expires in 1 hour.

If you didn't request this, you can safely ignore this email. Your password will not change.

— The CodePulse Team`;
}
