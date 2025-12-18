export class OtpStore {
  constructor({ ttlMs, cooldownMs, maxPerHour }) {
    this.ttlMs = ttlMs;
    this.cooldownMs = cooldownMs;
    this.maxPerHour = maxPerHour;

    /** @type {Map<string, {code:string, expiresAt:number, lastSentAt:number, sendTimestamps:number[]}>} */
    this.byPhone = new Map();
  }

  _now() {
    return Date.now();
  }

  _cleanup(phone, rec) {
    const now = this._now();
    rec.sendTimestamps = rec.sendTimestamps.filter((t) => now - t < 60 * 60 * 1000);
    if (rec.expiresAt <= now && rec.sendTimestamps.length === 0) {
      this.byPhone.delete(phone);
    }
  }

  canSend(phone) {
    const now = this._now();
    const rec = this.byPhone.get(phone);
    if (!rec) return { ok: true };

    this._cleanup(phone, rec);

    if (rec.lastSentAt && now - rec.lastSentAt < this.cooldownMs) {
      const waitMs = this.cooldownMs - (now - rec.lastSentAt);
      return { ok: false, reason: 'cooldown', waitMs };
    }

    if (rec.sendTimestamps.length >= this.maxPerHour) {
      return { ok: false, reason: 'rate_limit' };
    }

    return { ok: true };
  }

  saveCode(phone, code) {
    const now = this._now();
    const rec = this.byPhone.get(phone) || {
      code: '',
      expiresAt: 0,
      lastSentAt: 0,
      sendTimestamps: []
    };

    rec.code = code;
    rec.expiresAt = now + this.ttlMs;
    rec.lastSentAt = now;
    rec.sendTimestamps.push(now);

    this.byPhone.set(phone, rec);
  }

  verify(phone, code) {
    const now = this._now();
    const rec = this.byPhone.get(phone);
    if (!rec) return { ok: false, reason: 'not_found' };

    this._cleanup(phone, rec);

    if (rec.expiresAt <= now) {
      return { ok: false, reason: 'expired' };
    }

    if (String(code) !== String(rec.code)) {
      return { ok: false, reason: 'mismatch' };
    }

    // 一次性验证码：用完即删
    this.byPhone.delete(phone);
    return { ok: true };
  }
}

export function generateNumericCode(len = 6) {
  const n = Math.max(4, Math.min(8, Number(len) || 6));
  let out = '';
  for (let i = 0; i < n; i += 1) {
    out += String(Math.floor(Math.random() * 10));
  }
  return out;
}
