import nodemailer from 'nodemailer';

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const pass = (process.env.SMTP_PASS || process.env.SMTP_KEY)?.trim();
  return { host, port, user, pass };
}

function createTransporter() {
  const { host, port, user, pass } = getSmtpConfig();

  if (host && user && pass) {
    const isGmail = host.includes('gmail');

    if (isGmail) {
      return nodemailer.createTransport({
        service: 'gmail',
        auth: { user, pass },
      });
    }

    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // true for 465 (SMTPS), false for 587 (STARTTLS)
      requireTLS: port === 587,
      auth: { user, pass },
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

export async function verifyMailer(): Promise<boolean> {
  const mailer = getTransporter();
  if (!mailer) {
    console.log('📧 SMTP not configured — emails will be logged to console');
    return false;
  }

  const { host, port } = getSmtpConfig();
  try {
    await mailer.verify();
    console.log(`📧 SMTP ready (${host}:${port})`);
    return true;
  } catch (error) {
    console.error(`⚠️ SMTP verification failed (${host}:${port}):`, error);
    return false;
  }
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  const mailer = getTransporter();
  if (mailer) {
    await mailer.sendMail({
      from: process.env.SMTP_FROM || 'Café POS <noreply@cafepos.local>',
      ...options,
    });
    console.log(`📧 Email sent to ${options.to}`);
  } else {
    // Extract link for clearer dev fallback display
    const linkMatch = options.html.match(/href="([^"]+)"/);
    const inviteUrl = linkMatch ? linkMatch[1] : 'No link found';

    // Dev fallback — log to console
    console.log('\n' + '='.repeat(60));
    console.log('📧 EMAIL (dev mode — no SMTP configured)');
    console.log(`   To: ${options.to}`);
    console.log(`   Subject: ${options.subject}`);
    console.log(`\n   >>> ACTION REQUIRED: Invite Link <<<`);
    console.log(`   ${inviteUrl}\n`);
    console.log('   Body (HTML stripped):');
    console.log(`   ${options.html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()}`);
    console.log('='.repeat(60) + '\n');
  }
}
