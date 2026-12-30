import { describe, expect, test } from 'bun:test';
import {
  GL_MAX, GL_MIN, GL_QUESTIONS,
  DOSPERT_MIN, DOSPERT_MAX, DOSPERT_QUESTIONS,
  ARAB_MIN, ARAB_MAX, ARAB_QUESTIONS,
  scoreGl, scoreDospert, scoreArab,
} from '../src/core/riskTest.js';
import { CAPACITY_WEIGHTS, PSY_WEIGHTS, computeRiskAssessment, bandForScore } from '../src/core/risk.js';

const lowest = Object.fromEntries(GL_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => a.points - b.points)[0].key]));
const highest = Object.fromEntries(GL_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => b.points - a.points)[0].key]));
const dospertLowest = Object.fromEntries(DOSPERT_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => a.points - b.points)[0].key]));
const dospertHighest = Object.fromEntries(DOSPERT_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => b.points - a.points)[0].key]));
const dospertMid = { 1: 'c', 2: 'c', 3: 'c', 4: 'c', 5: 'c', 6: 'c' };
const arabLowest = Object.fromEntries(ARAB_QUESTIONS.map((q) => [String(q.id), 'a']));
const arabHighest = Object.fromEntries(ARAB_QUESTIONS.map((q) => [String(q.id), 'd']));
const arabMid = Object.fromEntries(ARAB_QUESTIONS.map((q) => [String(q.id), 'c']));

describe('Grable & Lytton scoring', () => {
  test('minimum answers -> raw 13, band low, normalized 1', () => {
    const r = scoreGl(lowest);
    expect(r.raw).toBe(GL_MIN);
    expect(r.bandKey).toBe('low');
    expect(r.normalized).toBe(1);
  });

  test('maximum answers -> raw 47, band high, normalized 10', () => {
    const r = scoreGl(highest);
    expect(r.raw).toBe(GL_MAX);
    expect(r.bandKey).toBe('high');
    expect(r.normalized).toBe(10);
  });

  test('known answer key (all middle/average)', () => {
    const answers = { 1: 'a', 2: 'b', 3: 'b', 4: 'b', 5: 'b', 6: 'b', 7: 'a', 8: 'b', 9: 'a', 10: 'a', 11: 'b', 12: 'a', 13: 'a' };
    const r = scoreGl(answers);
    expect(r.raw).toBe(23);
    expect(r.bandKey).toBe('average');
    expect(r.bandLabel).toBe('متوسط');
  });

  test('band boundaries', () => {
    const at18 = scoreGl({ ...lowest, 2: 'b', 3: 'b', 4: 'b', 6: 'c' });
    expect(at18.raw).toBe(18);
    expect(at18.bandKey).toBe('low');
    const at19 = scoreGl({ ...lowest, 2: 'b', 3: 'b', 4: 'b', 5: 'b', 6: 'c' });
    expect(at19.raw).toBe(19);
    expect(at19.bandKey).toBe('below_average');
  });

  test('invalid or missing answers throw', () => {
    expect(() => scoreGl({ ...lowest, 5: 'z' })).toThrow();
    const missing = { ...lowest };
    delete missing['13'];
    expect(() => scoreGl(missing)).toThrow();
  });

  test('domain scores are normalized within their max', () => {
    const r = scoreGl(lowest);
    expect(r.domains.map((d) => d.key).sort()).toEqual(['comfort', 'speculation', 'willingness']);
    expect(r.domains.reduce((s, d) => s + d.max, 0)).toBe(GL_MAX);
    for (const d of r.domains) {
      expect(d.pct).toBe(Math.round((d.earned / d.max) * 100));
      expect(d.earned).toBeGreaterThan(0);
    }
  });
});

describe('DOSPERT financial scoring', () => {
  test('minimum answers -> raw 6, normalized 1', () => {
    const r = scoreDospert(dospertLowest);
    expect(r.raw).toBe(DOSPERT_MIN);
    expect(r.normalized).toBe(1);
    expect(r.bandKey).toBe('low');
  });

  test('maximum answers -> raw 30, normalized 10', () => {
    const r = scoreDospert(dospertHighest);
    expect(r.raw).toBe(DOSPERT_MAX);
    expect(r.normalized).toBe(10);
    expect(r.bandKey).toBe('high');
  });

  test('mid answers -> raw 18, average band', () => {
    const r = scoreDospert(dospertMid);
    expect(r.raw).toBe(18);
    expect(r.bandKey).toBe('average');
    expect(r.normalized).toBeCloseTo(1 + ((18 - 6) / 24) * 9, 1);
  });

  test('domain percentages: investment / gambling', () => {
    const r = scoreDospert({ 1: 'e', 2: 'e', 3: 'e', 4: 'a', 5: 'a', 6: 'a' });
    const inv = r.domains.find((d) => d.key === 'investment');
    const gam = r.domains.find((d) => d.key === 'gambling');
    expect(inv.pct).toBe(100);
    expect(gam.pct).toBe(20);
  });

  test('invalid or missing answers throw', () => {
    expect(() => scoreDospert({ ...dospertLowest, 2: 'z' })).toThrow();
    const missing = { ...dospertLowest };
    delete missing['6'];
    expect(() => scoreDospert(missing)).toThrow();
  });
});

describe('ARAB deep behavioral scoring', () => {
  test('minimum answers -> raw 12, normalized 1', () => {
    const r = scoreArab(arabLowest);
    expect(r.raw).toBe(ARAB_MIN);
    expect(r.normalized).toBe(1);
    expect(r.bandKey).toBe('low');
  });

  test('maximum answers -> raw 48, normalized 10', () => {
    const r = scoreArab(arabHighest);
    expect(r.raw).toBe(ARAB_MAX);
    expect(r.normalized).toBe(10);
    expect(r.bandKey).toBe('high');
  });

  test('mid answers -> raw 36, normalized 7.0, above-average band', () => {
    const r = scoreArab(arabMid);
    expect(r.raw).toBe(36);
    expect(r.normalized).toBe(7);
    expect(r.bandKey).toBe('above_average');
  });

  test('domain percentages: loss aversion 100 / overconfidence 25', () => {
    const answers = {};
    for (const q of ARAB_QUESTIONS) answers[String(q.id)] = q.id <= 3 ? 'd' : 'a';
    const r = scoreArab(answers);
    const loss = r.domains.find((d) => d.key === 'loss_aversion');
    const over = r.domains.find((d) => d.key === 'overconfidence');
    expect(loss.pct).toBe(100);
    expect(over.pct).toBe(25);
    expect(r.domains.length).toBe(4);
  });

  test('invalid or missing answers throw', () => {
    expect(() => scoreArab({ ...arabLowest, 4: 'z' })).toThrow();
    const missing = { ...arabLowest };
    delete missing['12'];
    expect(() => scoreArab(missing)).toThrow();
  });
});

describe('two-stage risk assessment (three psychological tests)', () => {
  const baseInput = {
    job: 'employee',
    jobOther: '',
    birthYear: 1374,
    birthMonth: 1,
    birthDay: 15,
    totalCapital: 1_000_000_000,
    isHomeowner: true,
    investAmount: 200_000_000,
    goal: 'growth',
    goalDesc: '',
    horizon: 'long',
    maxLoss: 30,
    glAnswers: lowest,
    dospertAnswers: dospertLowest,
    arabAnswers: arabLowest,
  };
  const now = new Date(2026, 8, 15);

  test('capacity weights sum to 1', () => {
    const sum = Object.values(CAPACITY_WEIGHTS).reduce((s, v) => s + v, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  test('risk score is always an integer between 1 and 10', () => {
    for (const horizon of ['short', 'mid', 'long']) {
      for (const maxLoss of [10, 20, 30, 50, 100]) {
        for (const glAnswers of [lowest, highest]) {
          const high = glAnswers === highest;
          const res = computeRiskAssessment({
            ...baseInput,
            horizon,
            maxLoss,
            glAnswers,
            dospertAnswers: high ? dospertHighest : dospertLowest,
            arabAnswers: high ? arabHighest : arabLowest,
          }, { now });
          expect(Number.isInteger(res.riskScore)).toBe(true);
          expect(res.riskScore).toBeGreaterThanOrEqual(1);
          expect(res.riskScore).toBeLessThanOrEqual(10);
          expect(res.age).toBe(31);
        }
      }
    }
  });

  test('psychology composite weights sum to 1', () => {
    const sum = PSY_WEIGHTS.gl + PSY_WEIGHTS.dospert + PSY_WEIGHTS.arab;
    expect(sum).toBeCloseTo(1, 10);
    expect(PSY_WEIGHTS.gl).toBe(0.35);
    expect(PSY_WEIGHTS.dospert).toBe(0.25);
    expect(PSY_WEIGHTS.arab).toBe(0.4);
  });

  test('short horizon is capped at 4 and mid horizon at 7', () => {
    const high = { glAnswers: highest, dospertAnswers: dospertHighest, arabAnswers: arabHighest };
    const short = computeRiskAssessment({ ...baseInput, ...high, horizon: 'short', maxLoss: 100 }, { now });
    expect(short.riskScore).toBeLessThanOrEqual(4);
    expect(short.combine.cappedByHorizon).toBe(true);
    const mid = computeRiskAssessment({ ...baseInput, ...high, horizon: 'mid', maxLoss: 100 }, { now });
    expect(mid.riskScore).toBeLessThanOrEqual(7);
  });

  test('low psychological tolerance pulls the score down even with strong capacity', () => {
    const res = computeRiskAssessment({ ...baseInput, glAnswers: lowest }, { now });
    expect(res.stage1.score).toBeGreaterThan(7.5);
    expect(res.stage2.normalized).toBe(1);
    expect(res.combine.diff).toBeGreaterThan(2);
    expect(res.combine.finalRaw).toBeCloseTo(0.7 + 0.3 * res.stage1.score, 0);
    expect(res.riskScore).toBeLessThanOrEqual(4);
    expect(res.flags.some((f) => f.text.includes('ظرفیت مالی بالاتر'))).toBe(true);
  });

  test('high tolerance with low capacity is anchored to capacity', () => {
    const res = computeRiskAssessment({
      ...baseInput,
      job: 'other',
      birthYear: 1335,
      horizon: 'mid',
      maxLoss: 10,
      investAmount: 900_000_000,
      isHomeowner: false,
      glAnswers: highest,
      dospertAnswers: dospertHighest,
      arabAnswers: arabHighest,
    }, { now });
    expect(res.stage2.normalized).toBe(10);
    expect(res.stage1.score).toBeLessThan(5);
    expect(res.riskScore).toBeLessThanOrEqual(6);
    expect(res.flags.some((f) => f.text.includes('تحمل ریسک روان‌شناختی بالاتر'))).toBe(true);
  });

  test('profile has 7 capacity factors, 7 traits and all three psychological tests', () => {
    const res = computeRiskAssessment(baseInput, { now });
    expect(res.stage1.factors.length).toBe(7);
    expect(res.stage1.factors.reduce((s, f) => s + f.weight, 0)).toBeCloseTo(1, 10);
    expect(res.traits.length).toBe(7);
    expect(res.birthLabel).toContain('فروردین');
    expect(res.stage2.gl.raw).toBe(13);
    expect(res.stage2.dospert.raw).toBe(6);
    expect(res.stage2.dospert.normalized).toBe(1);
    expect(res.stage2.arab.raw).toBe(12);
    expect(res.stage2.arab.normalized).toBe(1);
    expect(res.stage2.agreement.weights).toEqual({ gl: 0.35, dospert: 0.25, arab: 0.4 });
  });

  test('three coherent psychological tests combine 35/25/40', () => {
    const dospertNearHigh = { 1: 'e', 2: 'e', 3: 'e', 4: 'c', 5: 'c', 6: 'c' }; // raw 24 -> 7.8
    const arabCoherent = Object.fromEntries(ARAB_QUESTIONS.map((q) => [String(q.id), q.id <= 9 ? 'd' : 'c'])); // raw 45 -> 9.3
    const res = computeRiskAssessment({
      ...baseInput,
      glAnswers: highest,
      dospertAnswers: dospertNearHigh,
      arabAnswers: arabCoherent,
    }, { now });
    const expected = 0.35 * res.stage2.gl.normalized + 0.25 * res.stage2.dospert.normalized + 0.4 * res.stage2.arab.normalized;
    expect(res.stage2.agreement.coherent).toBe(true);
    expect(Math.abs(res.stage2.normalized - expected)).toBeLessThanOrEqual(0.06);
  });

  test('incoherent psychological tests flag and weight the lowest more', () => {
    const res = computeRiskAssessment({
      ...baseInput,
      glAnswers: highest,
      dospertAnswers: dospertLowest,
      arabAnswers: arabLowest,
    }, { now });
    expect(res.stage2.agreement.coherent).toBe(false);
    const expected = 0.6 * 1 + 0.4 * ((10 + 1) / 2); // 2.8
    expect(res.stage2.normalized).toBeCloseTo(expected, 1);
    expect(res.flags.some((f) => f.text.includes('آزمون‌های روان‌شناختی'))).toBe(true);
  });

  test('bands cover 1..10 without gaps', () => {
    for (let s = 1; s <= 10; s += 1) {
      const b = bandForScore(s);
      expect(s).toBeGreaterThanOrEqual(b.min);
      expect(s).toBeLessThanOrEqual(b.max);
    }
  });
});
