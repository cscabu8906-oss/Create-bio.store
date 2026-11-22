import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      throw new Error('Invalid Base32 secret character.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(crypto.randomBytes(byteLength));
}

export function generateHotpCode(secretBase32: string, counter: number, digits = 6): string {
  const key = base32Decode(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(Math.floor(counter)), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const mod = 10 ** digits;
  return String(binary % mod).padStart(digits, '0');
}

export function generateTotpCode(
  secretBase32: string,
  timestampMs = Date.now(),
  periodSeconds = 30
): string {
  const counter = Math.floor(timestampMs / 1000 / periodSeconds);
  return generateHotpCode(secretBase32, counter, 6);
}

export function verifyTotpCode(
  secretBase32: string,
  candidateCode: string,
  window = 1,
  timestampMs = Date.now(),
  periodSeconds = 30
): boolean {
  const cleaned = String(candidateCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) {
    return false;
  }

  let baseCounter: number;
  try {
    base2Check(secretBase32);
    baseCounter = Math.floor(timestampMs / 1000 / periodSeconds);
  } catch {
    return false;
  }

  const candidateBuf = Buffer.from(cleaned, 'utf8');
  for (let offset = -window; offset <= window; offset += 1) {
    const step = baseCounter + offset;
    if (step < 0) continue;
    const expected = generateHotpCode(secretBase32, step, 6);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (
      expectedBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      return true;
    }
  }
  return false;
}

function base2Check(secretBase32: string): void {
  const key = base32Decode(secretBase32);
  if (key.length < 10) {
    throw new Error('TOTP secret too short.');
  }
}

export function buildOtpAuthUri(
  accountEmail: string,
  secretBase32: string,
  issuer = 'CreateBio Admin'
): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const label = encodeURIComponent(`${issuer}:${accountEmail}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateRecoveryCodes(count = 8): { plaintext: string[]; hashes: string[] } {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plaintext: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j += 1) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    plaintext.push(formatted);
    hashes.push(hashRecoveryCode(formatted));
  }
  return { plaintext, hashes };
}

export function normalizeRecoveryCode(code: string): string {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(code: string): string {
  const normalized = normalizeRecoveryCode(code);
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function parseRecoveryHashes(storedJson: string | null | undefined): string[] {
  if (!storedJson) return [];
  try {
    const parsed = JSON.parse(storedJson);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function verifyAndConsumeRecoveryCode(
  storedJson: string | null | undefined,
  candidateCode: string
): { valid: boolean; remainingHashesJson: string; remainingCount: number } {
  const hashes = parseRecoveryHashes(storedJson);
  const normalized = normalizeRecoveryCode(candidateCode);
  if (normalized.length < 6 || hashes.length === 0) {
    return {
      valid: false,
      remainingHashesJson: JSON.stringify(hashes),
      remainingCount: hashes.length,
    };
  }

  const candidateHash = hashRecoveryCode(normalized);
  const candidateBuf = Buffer.from(candidateHash, 'utf8');
  let matchedIndex = -1;

  for (let i = 0; i < hashes.length; i += 1) {
    const targetBuf = Buffer.from(hashes[i], 'utf8');
    if (
      targetBuf.length === candidateBuf.length &&
      crypto.timingSafeEqual(targetBuf, candidateBuf)
    ) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return {
      valid: false,
      remainingHashesJson: JSON.stringify(hashes),
      remainingCount: hashes.length,
    };
  }

  const updated = hashes.filter((_, idx) => idx !== matchedIndex);
  return {
    valid: true,
    remainingHashesJson: JSON.stringify(updated),
    remainingCount: updated.length,
  };
}
