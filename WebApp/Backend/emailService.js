const net = require('net');
const tls = require('tls');

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || process.env.GMAIL_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const from = (process.env.SMTP_FROM || user || 'no-reply@civiclens.local').trim();
  return { host, port, user, pass, from };
}

function isSmtpConfigured() {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass);
}

function createSmtpReader(socket) {
  let buffer = '';
  const waiters = [];

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    while (waiters.length > 0) {
      const lines = buffer.split(/\r?\n/);
      let completeIdx = -1;
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3}\s/.test(lines[i])) {
          completeIdx = i;
          break;
        }
      }
      if (completeIdx === -1) break;
      const responseLines = lines.slice(0, completeIdx + 1);
      buffer = lines.slice(completeIdx + 1).join('\r\n');
      const code = Number(responseLines[responseLines.length - 1].slice(0, 3));
      const text = responseLines.join('\n');
      const { resolve } = waiters.shift();
      resolve({ code, text });
    }
  });

  return function readResponse() {
    return new Promise((resolve, reject) => {
      const lines = buffer.split(/\r?\n/);
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3}\s/.test(lines[i])) {
          const responseLines = lines.slice(0, i + 1);
          buffer = lines.slice(i + 1).join('\r\n');
          const code = Number(responseLines[responseLines.length - 1].slice(0, 3));
          return resolve({ code, text: responseLines.join('\n') });
        }
      }
      const onErr = (err) => reject(err);
      socket.once('error', onErr);
      waiters.push({
        resolve: (res) => {
          socket.removeListener('error', onErr);
          resolve(res);
        }
      });
    });
  };
}

function connectSmtpSocket(host, port) {
  return new Promise((resolve, reject) => {
    if (port === 465) {
      const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: true }, () => resolve(sock));
      sock.once('error', reject);
    } else {
      const sock = net.connect({ host, port }, () => resolve(sock));
      sock.once('error', reject);
    }
  });
}

function upgradeToTls(rawSocket, host) {
  return new Promise((resolve, reject) => {
    const tlsSock = tls.connect({ socket: rawSocket, servername: host, rejectUnauthorized: true }, () => resolve(tlsSock));
    tlsSock.once('error', reject);
  });
}

async function sendSmtpEmail({ to, subject, html, text }) {
  const cfg = getSmtpConfig();
  if (!cfg.user || !cfg.pass) {
    const err = new Error('SMTP email credentials are not configured. Set SMTP_USER and SMTP_PASS (Gmail App Password) in .env.');
    err.code = 'SMTP_NOT_CONFIGURED';
    throw err;
  }

  let socket = await connectSmtpSocket(cfg.host, cfg.port);
  socket.setTimeout(15000);
  socket.once('timeout', () => socket.destroy(new Error('SMTP connection timed out')));

  let read = createSmtpReader(socket);
  const sendCmd = async (cmd, expectedCodes) => {
    socket.write(cmd + '\r\n');
    const res = await read();
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.text}`);
    }
    return res;
  };

  try {
    const greeting = await read();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting error (${greeting.code}): ${greeting.text}`);
    }

    await sendCmd('EHLO civiclens.local', [250]);

    if (cfg.port !== 465) {
      await sendCmd('STARTTLS', [220]);
      socket = await upgradeToTls(socket, cfg.host);
      read = createSmtpReader(socket);
      await sendCmd('EHLO civiclens.local', [250]);
    }

    await sendCmd('AUTH LOGIN', [334]);
    await sendCmd(Buffer.from(cfg.user, 'utf8').toString('base64'), [334]);
    await sendCmd(Buffer.from(cfg.pass, 'utf8').toString('base64'), [235]);

    await sendCmd(`MAIL FROM:<${cfg.from}>`, [250]);
    await sendCmd(`RCPT TO:<${to}>`, [250, 251]);
    await sendCmd('DATA', [354]);

    const boundary = 'cl_boundary_' + Date.now();
    const safeSubject = String(subject || 'CivicLens Verification').replace(/[\r\n]/g, ' ');
    const bodyLines = [
      `From: "CivicLens Security" <${cfg.from}>`,
      `To: <${to}>`,
      `Subject: ${safeSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@civiclens.local>`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      '',
      text || 'Your CivicLens verification code.',
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      '',
      html || `<p>${text || ''}</p>`,
      '',
      `--${boundary}--`,
      '.'
    ];

    socket.write(bodyLines.join('\r\n') + '\r\n');
    const dataRes = await read();
    if (dataRes.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataRes.code}): ${dataRes.text}`);
    }
    try { await sendCmd('QUIT', [221]); } catch {}
    socket.end();
    return { delivered: true, to };
  } catch (err) {
    try { socket.destroy(); } catch {}
    throw err;
  }
}

async function sendPasswordResetCodeEmail({ to, code, portalLabel, recipientName }) {
  const safeName = recipientName || 'User';
  const subject = `CivicLens ${portalLabel} Password Reset Code: ${code}`;
  const text = [
    `Hello ${safeName},`,
    '',
    `Your 6-digit password reset verification code for CivicLens (${portalLabel}) is: ${code}`,
    '',
    'This code expires in 10 minutes. If you did not request a password reset, please ignore this email.'
  ].join('\n');
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #0f172a; color: #f8fafc; padding: 24px; border-radius: 14px; border: 1px solid #334155;">
      <h2 style="margin: 0 0 8px; color: #38bdf8;">🔍 CivicLens Security</h2>
      <p style="margin: 0 0 16px; color: #cbd5e1; font-size: 14px;">Hello ${safeName},</p>
      <p style="margin: 0 0 14px; color: #cbd5e1; font-size: 14px;">
        Use this 6-digit verification code to reset your <strong>${portalLabel}</strong> password:
      </p>
      <div style="background: #1e293b; border: 1px solid #38bdf8; border-radius: 10px; padding: 14px; text-align: center; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #ffffff; margin: 16px 0;">
        ${code}
      </div>
      <p style="margin: 0; color: #94a3b8; font-size: 12px;">
        This code expires in 10 minutes. Do not share it with anyone.
      </p>
    </div>
  `;
  return sendSmtpEmail({ to, subject, html, text });
}

module.exports = {
  isSmtpConfigured,
  sendSmtpEmail,
  sendPasswordResetCodeEmail
};
