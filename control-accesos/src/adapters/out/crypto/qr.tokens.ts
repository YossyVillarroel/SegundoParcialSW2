import { randomBytes, createHash } from 'node:crypto';
import type { QrTokens } from '../../../application/ports.js';
export class CryptoQrTokens implements QrTokens {
  generate() {
    const code = randomBytes(32).toString('base64url');
    return { code, hash: this.hash(code) };
  }
  hash(code: string): string { return createHash('sha256').update(code, 'utf8').digest('hex'); }
}
