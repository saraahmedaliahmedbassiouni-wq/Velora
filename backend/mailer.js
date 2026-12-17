const nodemailer = require('nodemailer');

const gmailPassword = () => (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
const hasScript = () => Boolean(process.env.EMAIL_SCRIPT_URL && process.env.EMAIL_SCRIPT_SECRET);
const isConfigured = () => hasScript() || Boolean(process.env.EMAIL_FROM && (gmailPassword() || process.env.BREVO_API_KEY));

async function sendWithScript(email, code) {
  const response = await fetch(process.env.EMAIL_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: process.env.EMAIL_SCRIPT_SECRET, email, code }),
    signal: AbortSignal.timeout(30000)
  });
  const text = await response.text();
  let result;
  try {
    result = JSON.parse(text);
  } catch {
    throw new Error(`Google script responded with ${response.status} and no JSON. Check that it is deployed with access for Anyone.`);
  }
  if (!result.ok) throw new Error(`Google script refused: ${result.error}`);
}

async function sendWithGmail(message) {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.EMAIL_FROM, pass: gmailPassword() },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 15000
  });

  await transporter.sendMail({
    from: { name: 'VÉLORA', address: process.env.EMAIL_FROM },
    to: { name: '', address: message.email },
    subject: message.subject,
    text: message.text,
    html: message.html
  });
}

async function sendWithBrevo(message) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      sender: { name: 'VÉLORA', email: process.env.EMAIL_FROM },
      to: [{ email: message.email }],
      subject: message.subject,
      textContent: message.text,
      htmlContent: message.html
    }),
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Brevo responded with ${response.status}: ${details.slice(0, 300)}`);
  }
}

async function sendVerificationCode(email, code) {
  if (hasScript()) return sendWithScript(email, code);

  const message = {
    email,
    subject: 'Your VÉLORA verification code',
    text: `Your VÉLORA verification code is ${code}. It expires in 10 minutes. If you did not request it, ignore this email.`,
    html: `<div style="font-family:Georgia,serif;max-width:480px;margin:auto;padding:32px;color:#181818"><h1 style="letter-spacing:6px;font-weight:400">VÉLORA</h1><p>Your verification code is:</p><p style="font-size:34px;letter-spacing:8px;font-weight:bold">${code}</p><p>It expires in 10 minutes. If you did not request it, ignore this email.</p></div>`
  };

  return gmailPassword() ? sendWithGmail(message) : sendWithBrevo(message);
}

module.exports = { isConfigured, sendVerificationCode };
