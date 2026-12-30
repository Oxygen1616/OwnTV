/**
 * OwnTV webOS — Add from Phone (QR Code) pairing service
 * Generates an offline SVG QR code pointing to GitHub Pages remote.html
 * and polls an ephemeral encrypted relay topic until the phone submits credentials.
 */

import QRCode from 'qrcode';

const REMOTE_PAGE_URL = 'https://oxygen1616.github.io/OwnTV/remote.html';

function randomHex(len) {
  let out = '';
  const chars = '0123456789abcdef';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function xorDecryptFromBase64(b64, secret) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const kbytes = new TextEncoder().encode(secret);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ kbytes[i % kbytes.length] ^ ((i * 31) & 255);
  }
  return new TextDecoder().decode(out);
}

export async function createQrPairingSession() {
  const topic = 'owntv_p_' + randomHex(14);
  const key = randomHex(20);
  const pin = String(Math.floor(100000 + Math.random() * 900000));
  const url = `${REMOTE_PAGE_URL}#t=${topic}&k=${key}&pin=${pin}`;
  const svg = await QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    width: 280,
    color: { dark: '#111813', light: '#ffffff' }
  });
  return { topic, key, pin, url, svg };
}

export function startQrPolling(session, onPayload) {
  let stopped = false;
  let timer = null;

  const poll = async () => {
    if (stopped) return;
    try {
      const res = await fetch(`https://ntfy.sh/${encodeURIComponent(session.topic)}/json?poll=1&since=10m`, {
        cache: 'no-store'
      });
      if (res.ok) {
        const text = await res.text();
        const lines = text.split('\n').filter(Boolean);
        for (const line of lines) {
          try {
            const ev = JSON.parse(line);
            const msg = ev.message || '';
            if (msg.startsWith('OWNTV1:')) {
              const jsonStr = xorDecryptFromBase64(msg.slice(7), session.key);
              const data = JSON.parse(jsonStr);
              if (String(data.pin) === String(session.pin)) {
                stopped = true;
                onPayload(data);
                return;
              }
            }
          } catch {
            // ignore non-matching messages
          }
        }
      }
    } catch {
      // ignore transient network errors
    }
    if (!stopped) {
      timer = setTimeout(poll, 2000);
    }
  };

  timer = setTimeout(poll, 1800);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
