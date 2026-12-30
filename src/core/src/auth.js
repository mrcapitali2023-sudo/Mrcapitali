// Admin authentication: Argon2id password hashes, signed session cookies (with epoch invalidation),
// login rate limiting and the secret investor-form token.

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const COOKIE_NAME = 'pfa_admin';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
export const PASSWORD_MIN_LENGTH = 10;

const ROOT = path.resolve(import.meta.dir, '..');
const ENV_PATH = process.env.ENV_FILE || path.join(ROOT, '.env');

const sha256 = (s) => createHash('sha256').update(String(s)).digest();
const randomToken = (bytes = 24) => randomBytes(bytes).toString('hex');

function safeEqual(a, b) {
  return timingSafeEqual(sha256(a), sha256(b));
}

function generatePassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = randomBytes(24);
  let out = '';
  out += alphabet[bytes[20] % 24];
  out += alphabet[alphabet.length - 8 + (bytes[21] % 8)];
  for (let i = 0; i < 14; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

function passwordProblem(password) {
  if (typeof password !== 'string') return 'رمز عبور جدید را وارد کنید.';
  if (password.length < PASSWORD_MIN_LENGTH) return `رمز عبور جدید باید حداقل ${PASSWORD_MIN_LENGTH} کاراکتر باشد.`;
  if (password.length > 128) return 'رمز عبور جدید بیش از حد طولانی است.';
  if (!/[A-Za-zآ-ی]/.test(password) || !/[0-9۰-۹]/.test(password)) {
    return 'رمز عبور جدید باید هم حرف و هم عدد داشته باشد.';
  }
  if (/^(.)\1+$/.test(password)) return 'رمز عبور جدید بسیار ساده است.';
  return null;
}

export function createAuth({ getSetting, setSetting }) {
  let sessionSecret = '';
  let mode = 'hash';
  let envPassword = '';
  let generatedPassword = null;
  const loginAttempts = new Map();

  function setEnvLine(key, value) {
    try {
      let content = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : '';
      const re = new RegExp(`^${key}=.*$`, 'm');
      if (re.test(content)) {
        content = content.replace(re, `${key}=${value}`);
      } else {
        content += `${content && !content.endsWith('\n') ? '\n' : ''}${key}=${value}\n`;
      }
      writeFileSync(ENV_PATH, content, 'utf8');
    } catch (error) {
      console.error('Could not write .env:', error?.message || error);
    }
  }

  async function currentEpoch() {
    return Number(await getSetting('session_epoch') || 0) || 0;
  }

  function hashPassword(password) {
    return Bun.password.hashSync(password, { algorithm: 'argon2id' });
  }

  async function init() {
    sessionSecret = (process.env.SESSION_SECRET || '').trim();
    if (!sessionSecret) {
      sessionSecret = (await getSetting('session_secret')) || '';
      if (!sessionSecret) {
        sessionSecret = randomToken(32);
        await setSetting('session_secret', sessionSecret);
      }
    }
    const storedHash = await getSetting('admin_password_hash');
    envPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (storedHash) {
      mode = 'hash';
    } else if (envPassword) {
      await setSetting('admin_password_hash', hashPassword(envPassword));
      mode = 'hash';
    } else {
      const pw = generatePassword();
      generatedPassword = pw;
      await setSetting('admin_password_hash', hashPassword(pw));
      process.env.ADMIN_PASSWORD = pw;
      envPassword = pw;
      setEnvLine('ADMIN_PASSWORD', pw);
      mode = 'env-legacy';
    }
    return { generatedPassword };
  }

  async function getFormToken(rotate = false) {
    let token = await getSetting('form_token');
    if (!token || rotate) {
      token = randomToken(16);
      await setSetting('form_token', token);
    }
    return token;
  }

  async function isValidFormToken(candidate) {
    if (!candidate || typeof candidate !== 'string') return false;
    const current = await getSetting('form_token');
    if (!current) return false;
    return safeEqual(candidate, current);
  }

  async function verifyPassword(password) {
    if (typeof password !== 'string' || !password) return false;
    const hash = await getSetting('admin_password_hash');
    if (hash) {
      try {
        return await Bun.password.verify(password, hash);
      } catch {
        return false;
      }
    }
    if (mode === 'env-legacy' && envPassword) return safeEqual(password, envPassword);
    return false;
  }

  async function recoveryEmail() {
    const stored = ((await getSetting('recovery_email')) || '').trim();
    if (stored) return stored.toLowerCase();
    return (process.env.ADMIN_RECOVERY_EMAIL || '').trim().toLowerCase();
  }

  async function setRecoveryEmail(email) {
    const value = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return { ok: false, error: 'نشانی ایمیل بازیابی معتبر نیست.' };
    await setSetting('recovery_email', value);
    return { ok: true, email: value };
  }

  function hashResetToken(token) {
    return createHash('sha256').update(String(token)).digest('hex');
  }

  async function resetPassword(newPassword) {
    const problem = passwordProblem(newPassword);
    if (problem) return { ok: false, error: problem };
    await setSetting('admin_password_hash', hashPassword(newPassword));
    await setSetting('session_epoch', String(await currentEpoch() + 1));
    setEnvLine('ADMIN_PASSWORD', '');
    process.env.ADMIN_PASSWORD = '';
    envPassword = '';
    mode = 'hash';
    loginAttempts.clear();
    return { ok: true };
  }

  async function changePassword(currentPassword, newPassword) {
    const valid = await verifyPassword(currentPassword);
    if (!valid) return { ok: false, status: 401, error: 'رمز عبور فعلی نادرست است.' };
    const problem = passwordProblem(newPassword);
    if (problem) return { ok: false, status: 400, error: problem };
    if (await verifyPassword(newPassword)) {
      return { ok: false, status: 400, error: 'رمز عبور جدید باید با رمز فعلی متفاوت باشد.' };
    }
    await setSetting('admin_password_hash', hashPassword(newPassword));
    await setSetting('session_epoch', String(await currentEpoch() + 1));
    setEnvLine('ADMIN_PASSWORD', '');
    process.env.ADMIN_PASSWORD = '';
    envPassword = '';
    mode = 'hash';
    loginAttempts.clear();
    return { ok: true };
  }

  function isRateLimited(ip, now = Date.now()) {
    const entry = loginAttempts.get(ip);
    if (!entry) return false;
    if (entry.resetAt <= now) {
      loginAttempts.delete(ip);
      return false;
    }
    return entry.count >= LOGIN_MAX_ATTEMPTS;
  }

  function recordFailedLogin(ip, now = Date.now()) {
    const entry = loginAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
      if (loginAttempts.size > 5000) loginAttempts.clear();
      return;
    }
    entry.count += 1;
  }

  async function attemptLogin(ip, password) {
    if (isRateLimited(ip)) {
      return { ok: false, status: 429, error: 'تعداد تلاش‌های ورود بیش از حد مجاز است؛ چند دقیقه دیگر دوباره امتحان کنید.' };
    }
    const valid = await verifyPassword(password);
    if (!valid) {
      recordFailedLogin(ip);
      return { ok: false, status: 401, error: 'رمز عبور نادرست است.' };
    }
    loginAttempts.delete(ip);
    return { ok: true };
  }

  function sign(epoch, exp) {
    return createHmac('sha256', sessionSecret).update(`${epoch}:${exp}`).digest('base64url');
  }

  function isSecureRequest(req) {
    return req.url.startsWith('https://') || req.headers.get('x-forwarded-proto') === 'https';
  }

  async function buildSessionCookie(req) {
    const epoch = await currentEpoch();
    const exp = Date.now() + SESSION_TTL_MS;
    const value = `${epoch}.${exp}.${sign(epoch, exp)}`;
    const secure = isSecureRequest(req);
    return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secure ? '; Secure' : ''}`;
  }

  function buildLogoutCookie(req) {
    const secure = isSecureRequest(req);
    return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
  }

  async function verifySession(cookieValue) {
    if (!cookieValue || typeof cookieValue !== 'string') return false;
    const parts = cookieValue.split('.');
    if (parts.length !== 3) return false;
    const [epochStr, exp, sig] = parts;
    const expNum = Number(exp);
    if (!Number.isFinite(expNum) || expNum < Date.now()) return false;
    if (Number(epochStr) !== await currentEpoch()) return false;
    const expected = sign(epochStr, exp);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  return {
    init, getFormToken, isValidFormToken, attemptLogin, changePassword, verifyPassword,
    recoveryEmail, setRecoveryEmail, hashResetToken, resetPassword,
    buildSessionCookie, buildLogoutCookie, verifySession,
  };
}