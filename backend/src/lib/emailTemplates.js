function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeActionUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function wrapEmailLayout({ preheader, heading, bodyHtml, ctaLabel, ctaUrl, fallbackUrl, footerNote }) {
  const safePreheader = escapeHtml(preheader || '');
  const safeHeading = escapeHtml(heading || '');
  const safeUrl = sanitizeActionUrl(ctaUrl);
  const safeFallback = sanitizeActionUrl(fallbackUrl || ctaUrl);
  const safeCtaLabel = escapeHtml(ctaLabel || '');
  const safeFooterNote = escapeHtml(footerNote || '');

  const ctaSection = safeUrl && safeCtaLabel
    ? `
      <tr>
        <td style="padding: 8px 0 24px 0;">
          <a href="${escapeHtml(safeUrl)}"
             style="display:inline-block;background-color:#0F1E3A;color:#FFFFFF;font-size:15px;font-weight:600;line-height:1;text-decoration:none;padding:14px 28px;border-radius:10px;">
            ${safeCtaLabel}
          </a>
        </td>
      </tr>
    `
    : '';

  const fallbackSection = safeFallback
    ? `
      <tr>
        <td style="padding: 16px 0 0 0;border-top:1px solid #E5E7EB;">
          <p style="margin:0 0 6px 0;font-size:12px;color:#64748B;">
            If the button above does not work, copy and paste this link into your browser:
          </p>
          <p style="margin:0;font-size:12px;word-break:break-all;color:#3B5BDB;">
            <a href="${escapeHtml(safeFallback)}" style="color:#3B5BDB;text-decoration:underline;">${escapeHtml(safeFallback)}</a>
          </p>
        </td>
      </tr>
    `
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#F6F7FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">
  <span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;">${safePreheader}</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F6F7FA;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0F1E3A;padding:24px 32px;">
              <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;color:#FFFFFF;">ROOMMY</div>
              <div style="font-size:12px;color:#CBD5E1;margin-top:4px;">Find your compatible roommate.</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding-bottom:16px;">
                    <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:#0F1E3A;">${safeHeading}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="font-size:15px;line-height:1.6;color:#334155;padding-bottom:16px;">
                    ${bodyHtml}
                  </td>
                </tr>
                ${ctaSection}
                ${fallbackSection}
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#F8FAFC;padding:18px 32px;border-top:1px solid #E5E7EB;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748B;">${safeFooterNote}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildEmailContent(template, metadata = {}) {
  switch (template) {
    case 'email_verification': {
      const verificationUrl = sanitizeActionUrl(metadata.verificationUrl);
      if (!verificationUrl) {
        throw new Error('Verification URL is required to build email_verification template.');
      }
      const expiresInMinutes = Number(metadata.expiresInMinutes || 30);
      const subject = 'Verify your Roommy account';
      const text = [
        'Welcome to Roommy!',
        '',
        'Thank you for creating your account.',
        '',
        'Please verify your email address to activate your Roommy account.',
        '',
        'Verify My Email:',
        verificationUrl,
        '',
        `This verification link expires in ${expiresInMinutes} minutes and can only be used once.`,
        '',
        'If you did not create this account, you can ignore this email.',
      ].join('\n');

      const bodyHtml = `
        <p style="margin:0 0 12px 0;">Welcome to Roommy!</p>
        <p style="margin:0 0 12px 0;">Thank you for creating your account.</p>
        <p style="margin:0 0 12px 0;">Please verify your email address to activate your Roommy account.</p>
        <p style="margin:0 0 12px 0;">Click the button below to verify your email address.</p>
        <p style="margin:0;font-size:13px;color:#64748B;">This verification link expires in <strong>${escapeHtml(expiresInMinutes)} minutes</strong> and can only be used once.</p>
      `;

      const html = wrapEmailLayout({
        preheader: 'Please verify your email address to activate your Roommy account.',
        heading: 'Verify your Roommy account',
        bodyHtml,
        ctaLabel: 'Verify My Email',
        ctaUrl: verificationUrl,
        fallbackUrl: verificationUrl,
        footerNote: 'If you did not create this account, you can ignore this email.',
      });

      return { subject, text, html };
    }

    case 'password_reset': {
      const resetUrl = sanitizeActionUrl(metadata.resetUrl);
      if (!resetUrl) {
        throw new Error('Reset URL is required to build password_reset template.');
      }
      const expiresInHours = Number(metadata.expiresInHours || 1);
      const subject = 'Reset your Roommy password';
      const text = [
        'We received a request to reset your Roommy password.',
        '',
        'Reset My Password:',
        resetUrl,
        '',
        `This link expires in ${expiresInHours} hour(s) and can only be used once.`,
        'If you did not request a password reset, you can safely ignore this email.',
      ].join('\n');

      const bodyHtml = `
        <p style="margin:0 0 12px 0;">We received a request to reset the password for your Roommy account.</p>
        <p style="margin:0 0 12px 0;">Click the button below to choose a new password. All existing signed-in sessions will be signed out once your password is updated.</p>
        <p style="margin:0;font-size:13px;color:#64748B;">This link expires in <strong>${escapeHtml(expiresInHours)} hour${expiresInHours === 1 ? '' : 's'}</strong> and can only be used once.</p>
      `;

      const html = wrapEmailLayout({
        preheader: 'Reset your Roommy account password.',
        heading: 'Reset your password',
        bodyHtml,
        ctaLabel: 'Reset My Password',
        ctaUrl: resetUrl,
        fallbackUrl: resetUrl,
        footerNote: 'If you did not request a password reset, you can safely ignore this email.',
      });

      return { subject, text, html };
    }

    case 'welcome': {
      const appUrl = sanitizeActionUrl(metadata.appUrl);
      const onboardingUrl = appUrl ? `${appUrl.replace(/\/+$/, '')}/onboarding` : '';
      const subject = 'Welcome to Roommy';
      const text = [
        'Welcome to Roommy!',
        '',
        'Your email is verified and your account is ready. Complete your roommate profile and preferences to start discovering compatible roommates.',
        onboardingUrl ? `\nComplete your profile: ${onboardingUrl}` : '',
        '',
        'Your contact details stay private unless you explicitly choose to share them with an accepted connection.',
      ].filter(Boolean).join('\n');

      const bodyHtml = `
        <p style="margin:0 0 12px 0;">Your email address is verified and your Roommy account is ready.</p>
        <p style="margin:0 0 12px 0;">Complete your roommate profile, lifestyle preferences, and weekly schedule to start seeing explainable compatibility matches.</p>
        <p style="margin:0;font-size:13px;color:#64748B;">Your contact details stay private unless you explicitly choose to share them with an accepted connection.</p>
      `;

      const html = wrapEmailLayout({
        preheader: 'Your Roommy email is verified. Finish your profile to get started.',
        heading: 'Welcome to Roommy',
        bodyHtml,
        ctaLabel: onboardingUrl ? 'Complete My Profile' : '',
        ctaUrl: onboardingUrl,
        fallbackUrl: onboardingUrl,
        footerNote: 'You are receiving this because you verified your Roommy account.',
      });

      return { subject, text, html };
    }

    case 'test_email': {
      const checkedAt = metadata.checkedAt || new Date().toISOString();
      const subject = 'ROOMMY SMTP Test Email';
      const text = [
        'This is a test email from ROOMMY.',
        '',
        'Your backend SMTP transport connected, authenticated, and submitted this message successfully.',
        '',
        `Timestamp: ${checkedAt}`,
      ].join('\n');

      const bodyHtml = `
        <p style="margin:0 0 12px 0;">This is an administrator-triggered test email from <strong>ROOMMY</strong>.</p>
        <p style="margin:0 0 12px 0;">Your backend SMTP transport connected, authenticated, and submitted this message successfully.</p>
        <p style="margin:0;font-size:13px;color:#64748B;">Timestamp: <strong>${escapeHtml(checkedAt)}</strong></p>
      `;

      const html = wrapEmailLayout({
        preheader: 'Your ROOMMY SMTP test email succeeded.',
        heading: 'SMTP test email successful',
        bodyHtml,
        footerNote: 'Sent by an authorized ROOMMY administrator via the email diagnostics tool.',
      });

      return { subject, text, html };
    }

    default:
      throw new Error(`Unsupported email template: ${template}`);
  }
}

module.exports = {
  buildEmailContent,
  escapeHtml,
  sanitizeActionUrl,
};
