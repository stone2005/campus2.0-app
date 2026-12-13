import { authenticator } from 'otplib';
import QRCode from 'qrcode';

authenticator.options = { window: 1, step: 30, digits: 6, algorithm: 'sha1' };

export function generateTotpSecret() {
  return authenticator.generateSecret();
}

export function totpKeyUri(accountName, secret) {
  return authenticator.keyuri(accountName, '校内网 2.0', secret);
}

export function verifyTotp(token, secret) {
  try {
    return authenticator.check(String(token || ''), secret);
  } catch {
    return false;
  }
}

export function currentTotpStep() {
  return Math.floor(Date.now() / 30000);
}

export async function totpQrDataUrl(accountName, secret) {
  return QRCode.toDataURL(totpKeyUri(accountName, secret), { margin: 1, width: 240 });
}
