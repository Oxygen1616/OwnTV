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
  let controller = null;

  const listen = async () => {
    while (!stopped) {
      try {
        controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const res = await fetch(`https://ppng.io/${encodeURIComponent(session.topic)}`, {
          cache: 'no-store',
          signal: controller ? controller.signal : undefined
        });
        if (stopped) return;
        if (res.ok) {
          const msg = (await res.text()).trim();
          if (msg.startsWith('OWNTV1:')) {
            const jsonStr = xorDecryptFromBase64(msg.slice(7), session.key);
            const data = JSON.parse(jsonStr);
            if (String(data.pin) === String(session.pin)) {
              stopped = true;
              onPayload(data);
              return;
            }
          }
        }
      } catch {
        if (stopped) return;
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  };

  listen();
  return () => {
    stopped = true;
    try { controller?.abort(); } catch {}
  };
}
