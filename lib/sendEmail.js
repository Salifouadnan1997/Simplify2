// npm install axios
import axios from 'axios';

const ENDPOINT = 'https://api.turbo-smtp.com/api/v2/mail/send';
// UE : 'https://api.eu.turbo-smtp.com/api/v2/mail/send'
const EU_ENDPOINT = 'https://api.eu.turbo-smtp.com/api/v2/mail/send';

function cleanEnvValue(raw) {
  return String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
}

export function getTurboSmtpRegion() {
  return cleanEnvValue(process.env.TURBOSMTP_REGION).toLowerCase() === 'eu'
    ? 'eu'
    : 'global';
}

export function getTurboSmtpEndpoint() {
  return getTurboSmtpRegion() === 'eu' ? EU_ENDPOINT : ENDPOINT;
}

export async function sendEmail({
  to,
  subject,
  text,
  html,
  cc,
  bcc,
  reference_id,
  attachments,
}) {
  if (typeof window !== 'undefined') {
    throw new Error('sendEmail must only be called on the server.');
  }

  const from = cleanEnvValue(process.env.TURBOSMTP_FROM);
  const consumerKey = cleanEnvValue(process.env.TURBOSMTP_CONSUMER_KEY);
  const consumerSecret = cleanEnvValue(process.env.TURBOSMTP_CONSUMER_SECRET);

  const payload = {
    from,
    to,
    subject,
    content: text,
    html_content: html,
  };

  if (cc) payload.cc = cc;
  if (bcc) payload.bcc = bcc;
  if (reference_id) payload.reference_id = reference_id;
  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments;
  }

  const headers = {
    consumerKey,
    consumerSecret,
    'Content-Type': 'application/json',
  };

  const primaryEndpoint = getTurboSmtpEndpoint();
  const fallbackEndpoint = primaryEndpoint === EU_ENDPOINT ? ENDPOINT : EU_ENDPOINT;

  try {
    const res = await axios.post(primaryEndpoint, payload, { headers });
    return res.data;
  } catch (primaryErr) {
    if (primaryErr?.response?.status === 401) {
      try {
        const fallbackRes = await axios.post(fallbackEndpoint, payload, { headers });
        return fallbackRes.data;
      } catch (_fallbackErr) {
        // Fall through and throw primaryErr so emailService records the audit log cleanly
      }
    }
    throw primaryErr;
  }
}

export default { sendEmail, getTurboSmtpRegion, getTurboSmtpEndpoint };
