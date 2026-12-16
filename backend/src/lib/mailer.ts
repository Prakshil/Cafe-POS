import nodemailer from 'nodemailer';

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const pass = (process.env.SMTP_PASS || process.env.SMTP_KEY)?.trim();
  return { host, port, user, pass };
}

function getFromAddress() {
  return process.env.SMTP_FROM?.trim() || process.env.EMAIL_FROM?.trim() || 'Cafe POS <noreply@cafepos.local>';
}

function getResendFromAddress() {
  return (
    process.env.RESEND_FROM?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    'Cafe POS <onboarding@resend.dev>'
  );
}

function getResendApiKey() {
  return process.env.RESEND_API_KEY?.trim() || '';
}

function getBrevoApiKey() {
  return process.env.BREVO_API_KEY?.trim() || '';
}

function getBrevoSmtpUser() {
  return (
    process.env.BREVO_SMTP_USER?.trim() ||
    process.env.SMTP_USER?.trim() ||
    parseFromAddress(getFromAddress()).email
  );
}

function isBrevoSmtpKey(key: string) {
  return key.startsWith('xsmtpsib-');
}

function createBrevoSmtpTransport() {
  const key = getBrevoApiKey();
  return nodemailer.createTransport({
    host: process.env.BREVO_SMTP_HOST?.trim() || 'smtp-relay.brevo.com',
    port: Number(process.env.BREVO_SMTP_PORT || 587),
    secure: Number(process.env.BREVO_SMTP_PORT || 587) === 465,
    requireTLS: Number(process.env.BREVO_SMTP_PORT || 587) === 587,
    auth: { user: getBrevoSmtpUser(), pass: key },
    connectionTimeout: getSendTimeoutMs(),
    greetingTimeout: getSendTimeoutMs(),
    socketTimeout: getSendTimeoutMs(),
  });
}

function parseFromAddress(value: string): { email: string; name?: string } {
  const match = value.match(/^(.*)<([^>]+)>\s*$/);
  if (match) {
    const name = match[1].trim().replace(/^"|"$/g, '');
    const email = match[2].trim();
    return name ? { email, name } : { email };
  }
  return { email: value.trim() };
}

function getSendTimeoutMs() {
  const raw = Number(process.env.EMAIL_SEND_TIMEOUT_MS || 15000);
  return Number.isFinite(raw) && raw > 0 ? raw : 15000;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function createTransporter() {
  const { host, port, user, pass } = getSmtpConfig();

  if (host && user && pass) {
    const isGmail = host.includes('gmail');

    if (isGmail) {
      return nodemailer.createTransport({
        service: 'gmail',
        auth: { user, pass },
        connectionTimeout: getSendTimeoutMs(),
        greetingTimeout: getSendTimeoutMs(),
        socketTimeout: getSendTimeoutMs(),
      });
    }

    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // true for 465 (SMTPS), false for 587 (STARTTLS)
      requireTLS: port === 587,
      auth: { user, pass },
      connectionTimeout: getSendTimeoutMs(),
      greetingTimeout: getSendTimeoutMs(),
      socketTimeout: getSendTimeoutMs(),
    });
  }
  return null;
}

let transporter: ReturnType<typeof createTransporter> | undefined;

function getTransporter() {
  if (transporter === undefined) {
    transporter = createTransporter();
  }
  return transporter;
}

async function sendViaResend(options: { to: string; subject: string; html: string }): Promise<void> {
  const apiKey = getResendApiKey();
  const response = await withTimeout(
    fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: getResendFromAddress(),
        to: [options.to],
        subject: options.subject,
        html: options.html,
      }),
    }),
    getSendTimeoutMs(),
    'Resend email send',
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Resend email failed (${response.status}): ${body.slice(0, 300)}`);
  }
}

async function sendViaBrevo(options: { to: string; subject: string; html: string }): Promise<void> {
  const apiKey = getBrevoApiKey();

  // Brevo "SMTP key" (xsmtpsib-...) is not valid for the v3 API key header.
  // Use Brevo SMTP relay automatically when that key type is provided.
  if (isBrevoSmtpKey(apiKey)) {
    const transport = createBrevoSmtpTransport();
    await withTimeout(
      transport.sendMail({ from: getFromAddress(), ...options }),
      getSendTimeoutMs(),
      'Brevo SMTP email send',
    );
    return;
  }

  const from = parseFromAddress(getFromAddress());
  const response = await withTimeout(
    fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: from,
        to: [{ email: options.to }],
        subject: options.subject,
        htmlContent: options.html,
      }),
    }),
    getSendTimeoutMs(),
    'Brevo email send',
  );

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Brevo email failed (${response.status}): ${body.slice(0, 300)}`);
  }
}

export async function verifyMailer(): Promise<boolean> {
  if (getBrevoApiKey()) {
    const key = getBrevoApiKey();
    if (isBrevoSmtpKey(key)) {
      try {
        await withTimeout(createBrevoSmtpTransport().verify(), getSendTimeoutMs(), 'Brevo SMTP verification');
        console.log('EMAIL: Brevo SMTP configured');
        return true;
      } catch (error) {
        console.error('EMAIL: Brevo SMTP verification failed:', error);
        return false;
      }
    }
    console.log('EMAIL: Brevo API configured');
    return true;
  }

  if (getResendApiKey()) {
    console.log('EMAIL: Resend API configured');
    return true;
  }

  const mailer = getTransporter();
  if (!mailer) {
    console.log('EMAIL: no mail provider configured - emails will be logged to console');
    return false;
  }

  const { host, port } = getSmtpConfig();
  try {
    await withTimeout(mailer.verify(), getSendTimeoutMs(), 'SMTP verification');
    console.log(`EMAIL: SMTP ready (${host}:${port})`);
    return true;
  } catch (error) {
    console.error(`EMAIL: SMTP verification failed (${host}:${port}):`, error);
    return false;
  }
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  if (getBrevoApiKey()) {
    await sendViaBrevo(options);
    console.log(`EMAIL: sent via Brevo to ${options.to}`);
    return;
  }

  if (getResendApiKey()) {
    await sendViaResend(options);
    console.log(`EMAIL: sent via Resend to ${options.to}`);
    return;
  }

  const mailer = getTransporter();
  if (mailer) {
    await withTimeout(
      mailer.sendMail({
        from: getFromAddress(),
        ...options,
      }),
      getSendTimeoutMs(),
      'SMTP email send',
    );
    console.log(`EMAIL: sent via SMTP to ${options.to}`);
  } else {
    // Extract link for clearer dev fallback display
    const linkMatch = options.html.match(/href="([^"]+)"/);
    const inviteUrl = linkMatch ? linkMatch[1] : 'No link found';

    // Dev fallback - log to console
    console.log('\n' + '='.repeat(60));
    console.log('EMAIL (dev mode - no mail provider configured)');
    console.log(`   To: ${options.to}`);
    console.log(`   Subject: ${options.subject}`);
    console.log(`\n   >>> ACTION REQUIRED: Invite Link <<<`);
    console.log(`   ${inviteUrl}\n`);
    console.log('   Body (HTML stripped):');
    console.log(`   ${options.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`);
    console.log('='.repeat(60) + '\n');
  }
}
