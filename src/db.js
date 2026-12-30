// Storage layer. Supports two backends:
//   - SQLite (Bun built-in) when DATABASE_URL is not set (local dev / tests).
//   - PostgreSQL when DATABASE_URL is set (e.g. Render + Neon free tier).
// All exported functions are async so callers can `await` them regardless of backend.

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { CORE_MARKETS, CORE_IDS } from './core/markets.js';

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const usePg = !!DATABASE_URL;

let pool = null;
let sqliteDb = null;

if (usePg) {
  const { Pool } = await import('pg');
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: DATABASE_URL.includes('sslmode=disable') ? false : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
} else {
  const { Database } = await import('bun:sqlite');
  const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
  mkdirSync(DATA_DIR, { recursive: true });
  sqliteDb = new Database(path.join(DATA_DIR, 'app.db'));
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
}

const parseJson = (text, fallback = null) => {
  if (!text) return fallback;
  try { return JSON.parse(text); } catch { return fallback; }
};

// ---------- schema init ----------
async function initSchema() {
  if (usePg) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS markets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'custom',
        risk_level INTEGER NOT NULL DEFAULT 5,
        max_weight INTEGER NOT NULL DEFAULT 10,
        description TEXT NOT NULL DEFAULT '',
        enabled_default INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS submissions (
        id SERIAL PRIMARY KEY,
        ref TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        name TEXT NOT NULL,
        job TEXT NOT NULL,
        job_other TEXT NOT NULL DEFAULT '',
        birth_year INTEGER NOT NULL,
        birth_month INTEGER NOT NULL,
        birth_day INTEGER NOT NULL,
        total_capital INTEGER NOT NULL,
        is_homeowner INTEGER NOT NULL,
        invest_amount INTEGER NOT NULL,
        goal TEXT NOT NULL,
        goal_desc TEXT NOT NULL DEFAULT '',
        horizon TEXT NOT NULL,
        max_loss INTEGER NOT NULL,
        gl_answers TEXT NOT NULL,
        dospert_answers TEXT NOT NULL DEFAULT '{}',
        contact_phone TEXT NOT NULL DEFAULT '',
        contact_email TEXT NOT NULL DEFAULT '',
        assessment TEXT NOT NULL,
        test_version TEXT NOT NULL,
        risk_score INTEGER NOT NULL,
        consent INTEGER NOT NULL,
        consent_at TEXT NOT NULL,
        locked INTEGER NOT NULL DEFAULT 0,
        invite_id INTEGER,
        invite_label TEXT NOT NULL DEFAULT '',
        portfolio_state TEXT,
        ai_analysis TEXT,
        ai_status TEXT NOT NULL DEFAULT 'pending',
        ai_error TEXT,
        ai_context_hash TEXT,
        ai_updated_at TEXT,
        report_emailed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at DESC);
      CREATE TABLE IF NOT EXISTS invites (
        id SERIAL PRIMARY KEY,
        token TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        device_hash TEXT
      );
      CREATE TABLE IF NOT EXISTS submission_history (
        id SERIAL PRIMARY KEY,
        submission_id INTEGER NOT NULL,
        at TEXT NOT NULL,
        type TEXT NOT NULL,
        summary TEXT NOT NULL,
        data TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_history_submission ON submission_history(submission_id, id DESC);
      CREATE TABLE IF NOT EXISTS password_resets (
        id SERIAL PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      );
    `);
    // Ensure columns exist for older DBs (idempotent).
    const cols = [
      ['submissions','dospert_answers',"TEXT NOT NULL DEFAULT '{}'"],
      ['submissions','contact_phone',"TEXT NOT NULL DEFAULT ''"],
      ['submissions','contact_email',"TEXT NOT NULL DEFAULT ''"],
      ['submissions','locked','INTEGER NOT NULL DEFAULT 0'],
      ['submissions','invite_id','INTEGER'],
      ['submissions','invite_label',"TEXT NOT NULL DEFAULT ''"],
      ['submissions','report_emailed_at','TEXT'],
      ['invites','device_hash','TEXT'],
    ];
    for (const [t,c,ddl] of cols) {
      await pool.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${c} ${ddl}`);
    }
  } else {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS markets (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'custom',
        risk_level INTEGER NOT NULL DEFAULT 5, max_weight INTEGER NOT NULL DEFAULT 10,
        description TEXT NOT NULL DEFAULT '', enabled_default INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL,
        name TEXT NOT NULL, job TEXT NOT NULL, job_other TEXT NOT NULL DEFAULT '',
        birth_year INTEGER NOT NULL, birth_month INTEGER NOT NULL, birth_day INTEGER NOT NULL,
        total_capital INTEGER NOT NULL, is_homeowner INTEGER NOT NULL, invest_amount INTEGER NOT NULL,
        goal TEXT NOT NULL, goal_desc TEXT NOT NULL DEFAULT '', horizon TEXT NOT NULL, max_loss INTEGER NOT NULL,
        gl_answers TEXT NOT NULL, assessment TEXT NOT NULL, test_version TEXT NOT NULL,
        risk_score INTEGER NOT NULL, consent INTEGER NOT NULL, consent_at TEXT NOT NULL,
        portfolio_state TEXT, ai_analysis TEXT, ai_status TEXT NOT NULL DEFAULT 'pending',
        ai_error TEXT, ai_context_hash TEXT, ai_updated_at TEXT);
      CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at DESC);
      CREATE TABLE IF NOT EXISTS invites (
        id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, label TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL, revoked_at TEXT, created_at TEXT NOT NULL, last_used_at TEXT);
      CREATE TABLE IF NOT EXISTS submission_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT, submission_id INTEGER NOT NULL, at TEXT NOT NULL,
        type TEXT NOT NULL, summary TEXT NOT NULL, data TEXT);
      CREATE INDEX IF NOT EXISTS idx_history_submission ON submission_history(submission_id, id DESC);
      CREATE TABLE IF NOT EXISTS password_resets (
        id INTEGER PRIMARY KEY AUTOINCREMENT, token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL,
        used_at TEXT, created_at TEXT NOT NULL);
    `);
    function ensureColumn(table, column, ddl) {
      const cols = sqliteDb.query(`PRAGMA table_info(${table})`).all().map((r) => r.name);
      if (!cols.includes(column)) sqliteDb.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    }
    ensureColumn('submissions', 'dospert_answers', "dospert_answers TEXT NOT NULL DEFAULT '{}'");
    ensureColumn('submissions', 'contact_phone', "contact_phone TEXT NOT NULL DEFAULT ''");
    ensureColumn('submissions', 'contact_email', "contact_email TEXT NOT NULL DEFAULT ''");
    ensureColumn('submissions', 'locked', 'locked INTEGER NOT NULL DEFAULT 0');
    ensureColumn('submissions', 'invite_id', 'invite_id INTEGER');
    ensureColumn('submissions', 'invite_label', "invite_label TEXT NOT NULL DEFAULT ''");
    ensureColumn('submissions', 'report_emailed_at', 'report_emailed_at TEXT');
    ensureColumn('invites', 'device_hash', 'device_hash TEXT');
  }
  // Seed core markets (idempotent). Core market rows follow the code definitions:
  // when a core market's name/risk/description changes in code, the stored row is updated on boot.
  const now = new Date().toISOString();
  for (const m of CORE_MARKETS) {
    const maxWeight = m.id === 'crypto' ? 10 : m.id === 'metals' ? 15 : 100;
    if (usePg) {
      await pool.query(
        `INSERT INTO markets (id, name, kind, risk_level, max_weight, description, enabled_default, created_at)
         VALUES ($1,$2,'core',$3,$4,$5,1,$6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, risk_level = EXCLUDED.risk_level, description = EXCLUDED.description
         WHERE markets.kind = 'core'`,
        [m.id, m.name, m.riskLevel, maxWeight, m.description, now],
      );
    } else {
      sqliteDb.query(`INSERT INTO markets (id, name, kind, risk_level, max_weight, description, enabled_default, created_at)
        VALUES (?, ?, 'core', ?, ?, ?, 1, ?)
        ON CONFLICT (id) DO UPDATE SET name = excluded.name, risk_level = excluded.risk_level, description = excluded.description
        WHERE markets.kind = 'core'`).run(m.id, m.name, m.riskLevel, maxWeight, m.description, now);
    }
  }
}
await initSchema();

// ---------- settings ----------
export async function getSetting(key) {
  if (usePg) {
    const r = await pool.query('SELECT value FROM settings WHERE key = $1', [key]);
    return r.rows[0] ? r.rows[0].value : null;
  }
  const row = sqliteDb.query('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}
export async function setSetting(key, value) {
  if (usePg) {
    await pool.query(
      'INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [key, String(value)],
    );
  } else {
    sqliteDb.query('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
  }
}
export async function deleteSetting(key) {
  if (usePg) {
    await pool.query('DELETE FROM settings WHERE key = $1', [key]);
  } else {
    sqliteDb.query('DELETE FROM settings WHERE key = ?').run(key);
  }
}

// ---------- markets ----------
function mapMarket(row) {
  return {
    id: row.id, name: row.name, kind: row.kind, riskLevel: row.risk_level,
    maxWeight: row.max_weight, description: row.description,
    enabledDefault: Boolean(row.enabled_default), createdAt: row.created_at,
  };
}
export async function listMarkets() {
  if (usePg) {
    const r = await pool.query(`SELECT * FROM markets ORDER BY CASE kind WHEN 'core' THEN 0 ELSE 1 END, created_at ASC`);
    const list = r.rows.map(mapMarket);
    const coreOrder = (id) => { const i = CORE_IDS.indexOf(id); return i < 0 ? CORE_IDS.length : i; };
    return list.sort((a, b) => {
      if (a.kind === 'core' && b.kind === 'core') return coreOrder(a.id) - coreOrder(b.id);
      return 0;
    });
  }
  const rows = sqliteDb.query(`SELECT * FROM markets ORDER BY CASE kind WHEN 'core' THEN 0 ELSE 1 END, created_at ASC`).all();
  const list = rows.map(mapMarket);
  const coreOrder = (id) => { const i = CORE_IDS.indexOf(id); return i < 0 ? CORE_IDS.length : i; };
  return list.sort((a, b) => {
    if (a.kind === 'core' && b.kind === 'core') return coreOrder(a.id) - coreOrder(b.id);
    return 0;
  });
}
export async function getMarket(id) {
  if (usePg) {
    const r = await pool.query('SELECT * FROM markets WHERE id = $1', [id]);
    return r.rows[0] ? mapMarket(r.rows[0]) : null;
  }
  const row = sqliteDb.query('SELECT * FROM markets WHERE id = ?').get(id);
  return row ? mapMarket(row) : null;
}
export async function countCustomMarkets() {
  if (usePg) {
    const r = await pool.query(`SELECT COUNT(*) AS n FROM markets WHERE kind = 'custom'`);
    return Number(r.rows[0].n);
  }
  return sqliteDb.query(`SELECT COUNT(*) AS n FROM markets WHERE kind = 'custom'`).get().n;
}
export async function addCustomMarket({ id, name, riskLevel, maxWeight, description }) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query(
      `INSERT INTO markets (id, name, kind, risk_level, max_weight, description, enabled_default, created_at) VALUES ($1,$2,'custom',$3,$4,$5,1,$6)`,
      [id, name, riskLevel, maxWeight, description, now],
    );
  } else {
    sqliteDb.query(`INSERT INTO markets (id, name, kind, risk_level, max_weight, description, enabled_default, created_at) VALUES (?, ?, 'custom', ?, ?, ?, 1, ?)`)
      .run(id, name, riskLevel, maxWeight, description, now);
  }
  return getMarket(id);
}
export async function updateCustomMarket(id, { name, riskLevel, maxWeight, description }) {
  if (usePg) {
    await pool.query(`UPDATE markets SET name = $1, risk_level = $2, max_weight = $3, description = $4 WHERE id = $5 AND kind = 'custom'`,
      [name, riskLevel, maxWeight, description, id]);
  } else {
    sqliteDb.query(`UPDATE markets SET name = ?, risk_level = ?, max_weight = ?, description = ? WHERE id = ? AND kind = 'custom'`)
      .run(name, riskLevel, maxWeight, description, id);
  }
  return getMarket(id);
}
export async function deleteCustomMarket(id) {
  if (usePg) {
    const r = await pool.query(`DELETE FROM markets WHERE id = $1 AND kind = 'custom'`, [id]);
    return r.rowCount > 0;
  }
  return sqliteDb.query(`DELETE FROM markets WHERE id = ? AND kind = 'custom'`).run(id).changes > 0;
}

// ---------- invites ----------
function mapInvite(row) {
  return {
    id: row.id, token: row.token, label: row.label, expiresAt: row.expires_at,
    revokedAt: row.revoked_at, createdAt: row.created_at, lastUsedAt: row.last_used_at,
    deviceHash: row.device_hash || null,
  };
}
export async function createInvite({ token, label, expiresAt }) {
  const now = new Date().toISOString();
  if (usePg) {
    const r = await pool.query(
      `INSERT INTO invites (token, label, expires_at, created_at) VALUES ($1,$2,$3,$4) RETURNING id`,
      [token, label, expiresAt, now],
    );
    return getInvite(r.rows[0].id);
  }
  const result = sqliteDb.query(`INSERT INTO invites (token, label, expires_at, created_at) VALUES (?, ?, ?, ?)`).run(token, label, expiresAt, now);
  return getInvite(Number(result.lastInsertRowid));
}
export async function getInvite(id) {
  if (usePg) {
    const r = await pool.query('SELECT * FROM invites WHERE id = $1', [id]);
    return r.rows[0] ? mapInvite(r.rows[0]) : null;
  }
  const row = sqliteDb.query('SELECT * FROM invites WHERE id = ?').get(id);
  return row ? mapInvite(row) : null;
}
export async function getInviteByToken(token) {
  const t = String(token || '');
  if (usePg) {
    const r = await pool.query('SELECT * FROM invites WHERE token = $1', [t]);
    return r.rows[0] ? mapInvite(r.rows[0]) : null;
  }
  const row = sqliteDb.query('SELECT * FROM invites WHERE token = ?').get(t);
  return row ? mapInvite(row) : null;
}
export async function listInvites() {
  if (usePg) {
    const r = await pool.query('SELECT * FROM invites ORDER BY id DESC LIMIT 100');
    return r.rows.map(mapInvite);
  }
  return sqliteDb.query('SELECT * FROM invites ORDER BY id DESC LIMIT 100').all().map(mapInvite);
}
export async function revokeInvite(id) {
  const now = new Date().toISOString();
  if (usePg) {
    const r = await pool.query('UPDATE invites SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL', [now, id]);
    return r.rowCount > 0;
  }
  return sqliteDb.query('UPDATE invites SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(now, id).changes > 0;
}
export async function touchInvite(id) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query('UPDATE invites SET last_used_at = $1 WHERE id = $2', [now, id]);
  } else {
    sqliteDb.query('UPDATE invites SET last_used_at = ? WHERE id = ?').run(now, id);
  }
}
export async function bindInviteDevice(id, deviceHash) {
  if (usePg) {
    const r = await pool.query('UPDATE invites SET device_hash = $1 WHERE id = $2 AND (device_hash IS NULL OR device_hash = \'\')', [deviceHash, id]);
    return r.rowCount > 0;
  }
  const res = sqliteDb.query('UPDATE invites SET device_hash = ? WHERE id = ? AND (device_hash IS NULL OR device_hash = \'\')').run(deviceHash, id);
  return res.changes > 0;
}

// ---------- submissions ----------
function mapSubmission(row) {
  return {
    id: row.id, ref: row.ref, createdAt: row.created_at, name: row.name, job: row.job,
    jobOther: row.job_other, birthYear: row.birth_year, birthMonth: row.birth_month,
    birthDay: row.birth_day, totalCapital: row.total_capital, isHomeowner: Boolean(row.is_homeowner),
    investAmount: row.invest_amount, goal: row.goal, goalDesc: row.goal_desc, horizon: row.horizon,
    maxLoss: row.max_loss, glAnswers: parseJson(row.gl_answers, {}),
    dospertAnswers: parseJson(row.dospert_answers, {}),
    contactPhone: row.contact_phone || '', contactEmail: row.contact_email || '',
    assessment: parseJson(row.assessment, {}), testVersion: row.test_version,
    riskScore: row.risk_score, consent: Boolean(row.consent), consentAt: row.consent_at,
    locked: Boolean(row.locked), inviteId: row.invite_id ?? null, inviteLabel: row.invite_label || '',
    portfolioState: parseJson(row.portfolio_state, null), aiAnalysis: parseJson(row.ai_analysis, null),
    aiStatus: row.ai_status, aiError: row.ai_error, aiContextHash: row.ai_context_hash,
    aiUpdatedAt: row.ai_updated_at, reportEmailedAt: row.report_emailed_at || null,
  };
}
export async function insertSubmission(s) {
  const now = s.createdAt;
  const params = [
    s.ref, now, s.name, s.job, s.jobOther, s.birthYear, s.birthMonth, s.birthDay,
    s.totalCapital, s.isHomeowner ? 1 : 0, s.investAmount, s.goal, s.goalDesc, s.horizon, s.maxLoss,
    JSON.stringify(s.glAnswers || {}), JSON.stringify(s.dospertAnswers || {}),
    s.contactPhone || '', s.contactEmail || '',
    JSON.stringify(s.assessment), s.testVersion, s.riskScore, s.consent ? 1 : 0, s.consentAt,
    s.inviteId ?? null, s.inviteLabel || '',
  ];
  if (usePg) {
    const r = await pool.query(
      `INSERT INTO submissions (
        ref, created_at, name, job, job_other, birth_year, birth_month, birth_day,
        total_capital, is_homeowner, invest_amount, goal, goal_desc, horizon, max_loss,
        gl_answers, dospert_answers, contact_phone, contact_email, assessment, test_version,
        risk_score, consent, consent_at, invite_id, invite_label, ai_status
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,'pending') RETURNING id`,
      params,
    );
    return Number(r.rows[0].id);
  }
  const result = sqliteDb.query(`INSERT INTO submissions (
      ref, created_at, name, job, job_other, birth_year, birth_month, birth_day,
      total_capital, is_homeowner, invest_amount, goal, goal_desc, horizon, max_loss,
      gl_answers, dospert_answers, contact_phone, contact_email, assessment, test_version,
      risk_score, consent, consent_at, invite_id, invite_label, ai_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`)
    .run(...params);
  return Number(result.lastInsertRowid);
}
export async function listSubmissionSummaries() {
  if (usePg) {
    const r = await pool.query(`SELECT id, ref, name, created_at, invest_amount, risk_score, ai_status, assessment, contact_email, contact_phone, invite_label, locked
      FROM submissions ORDER BY created_at DESC, id DESC LIMIT 1000`);
    return r.rows.map((row) => {
      const a = parseJson(row.assessment, {});
      return {
        id: row.id, ref: row.ref, name: row.name, createdAt: row.created_at,
        investAmount: row.invest_amount, riskScore: row.risk_score,
        bandLabel: a?.band?.label || '', bandKey: a?.band?.key || '',
        horizonLabel: a?.inputs?.horizonLabel || '', aiStatus: row.ai_status,
        contactEmail: row.contact_email || '', contactPhone: row.contact_phone || '',
        inviteLabel: row.invite_label || '', locked: Boolean(row.locked),
      };
    });
  }
  const rows = sqliteDb.query(`SELECT id, ref, name, created_at, invest_amount, risk_score, ai_status, assessment, contact_email, contact_phone, invite_label, locked
    FROM submissions ORDER BY created_at DESC, id DESC LIMIT 1000`).all();
  return rows.map((row) => {
    const a = parseJson(row.assessment, {});
    return {
      id: row.id, ref: row.ref, name: row.name, createdAt: row.created_at,
      investAmount: row.invest_amount, riskScore: row.risk_score,
      bandLabel: a?.band?.label || '', bandKey: a?.band?.key || '',
      horizonLabel: a?.inputs?.horizonLabel || '', aiStatus: row.ai_status,
      contactEmail: row.contact_email || '', contactPhone: row.contact_phone || '',
      inviteLabel: row.invite_label || '', locked: Boolean(row.locked),
    };
  });
}
export async function getSubmission(id) {
  if (usePg) {
    const r = await pool.query('SELECT * FROM submissions WHERE id = $1', [id]);
    return r.rows[0] ? mapSubmission(r.rows[0]) : null;
  }
  const row = sqliteDb.query('SELECT * FROM submissions WHERE id = ?').get(id);
  return row ? mapSubmission(row) : null;
}
export async function updatePortfolioState(id, state) {
  const v = state ? JSON.stringify(state) : null;
  if (usePg) {
    await pool.query('UPDATE submissions SET portfolio_state = $1 WHERE id = $2', [v, id]);
  } else {
    sqliteDb.query('UPDATE submissions SET portfolio_state = ? WHERE id = ?').run(v, id);
  }
}
export async function updateAiResult(id, { analysis, status, error, hash }) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query(
      `UPDATE submissions SET ai_analysis = $1, ai_status = $2, ai_error = $3, ai_context_hash = $4, ai_updated_at = $5 WHERE id = $6`,
      [analysis ? JSON.stringify(analysis) : null, status, error || null, hash || null, now, id],
    );
  } else {
    sqliteDb.query(`UPDATE submissions SET ai_analysis = ?, ai_status = ?, ai_error = ?, ai_context_hash = ?, ai_updated_at = ? WHERE id = ?`)
      .run(analysis ? JSON.stringify(analysis) : null, status, error || null, hash || null, now, id);
  }
}
export async function setSubmissionLocked(id, locked) {
  if (usePg) {
    await pool.query('UPDATE submissions SET locked = $1 WHERE id = $2', [locked ? 1 : 0, id]);
  } else {
    sqliteDb.query('UPDATE submissions SET locked = ? WHERE id = ?').run(locked ? 1 : 0, id);
  }
}
export async function markReportEmailed(id) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query('UPDATE submissions SET report_emailed_at = $1 WHERE id = $2', [now, id]);
  } else {
    sqliteDb.query('UPDATE submissions SET report_emailed_at = ? WHERE id = ?').run(now, id);
  }
}
export async function deleteSubmission(id) {
  if (usePg) {
    await pool.query('DELETE FROM submission_history WHERE submission_id = $1', [id]);
    const r = await pool.query('DELETE FROM submissions WHERE id = $1', [id]);
    return r.rowCount > 0;
  }
  sqliteDb.query('DELETE FROM submission_history WHERE submission_id = ?').run(id);
  return sqliteDb.query('DELETE FROM submissions WHERE id = ?').run(id).changes > 0;
}
export async function pendingAiIds() {
  if (usePg) {
    const r = await pool.query(`SELECT id FROM submissions WHERE ai_status = 'pending' ORDER BY id ASC`);
    return r.rows.map((row) => row.id);
  }
  return sqliteDb.query(`SELECT id FROM submissions WHERE ai_status = 'pending' ORDER BY id ASC`).all().map((r) => r.id);
}

// ---------- password reset tokens ----------
export async function clearPasswordResets() {
  if (usePg) {
    await pool.query('DELETE FROM password_resets');
  } else {
    sqliteDb.query('DELETE FROM password_resets').run();
  }
}
export async function createPasswordReset({ tokenHash, expiresAt }) {
  await clearPasswordResets();
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query('INSERT INTO password_resets (token_hash, expires_at, created_at) VALUES ($1,$2,$3)', [tokenHash, expiresAt, now]);
  } else {
    sqliteDb.query('INSERT INTO password_resets (token_hash, expires_at, created_at) VALUES (?, ?, ?)').run(tokenHash, expiresAt, now);
  }
}
export async function findPasswordReset(tokenHash) {
  if (usePg) {
    const r = await pool.query('SELECT * FROM password_resets WHERE token_hash = $1', [tokenHash]);
    return r.rows[0] || null;
  }
  return sqliteDb.query('SELECT * FROM password_resets WHERE token_hash = ?').get(tokenHash) || null;
}
export async function consumePasswordReset(id) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query('UPDATE password_resets SET used_at = $1 WHERE id = $2', [now, id]);
  } else {
    sqliteDb.query('UPDATE password_resets SET used_at = ? WHERE id = ?').run(now, id);
  }
}

// ---------- submission history ----------
export async function addHistory(submissionId, { type, summary, data }) {
  const now = new Date().toISOString();
  if (usePg) {
    await pool.query('INSERT INTO submission_history (submission_id, at, type, summary, data) VALUES ($1,$2,$3,$4,$5)',
      [submissionId, now, type, summary, data ? JSON.stringify(data) : null]);
  } else {
    sqliteDb.query('INSERT INTO submission_history (submission_id, at, type, summary, data) VALUES (?, ?, ?, ?, ?)')
      .run(submissionId, now, type, summary, data ? JSON.stringify(data) : null);
  }
}
export async function listHistory(submissionId) {
  if (usePg) {
    const r = await pool.query('SELECT * FROM submission_history WHERE submission_id = $1 ORDER BY id DESC LIMIT 60', [submissionId]);
    return r.rows.map((row) => ({
      id: row.id, at: row.at, type: row.type, summary: row.summary,
      data: parseJson(row.data, null),
    }));
  }
  return sqliteDb.query('SELECT * FROM submission_history WHERE submission_id = ? ORDER BY id DESC LIMIT 60').all(submissionId)
    .map((row) => ({
      id: row.id, at: row.at, type: row.type, summary: row.summary,
      data: parseJson(row.data, null),
    }));
}

// Export pool/db for advanced use (optional).
export const db = usePg ? pool : sqliteDb;