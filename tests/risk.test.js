import { describe, expect, test } from 'bun:test';
import {
  GL_MAX, GL_MIN, GL_QUESTIONS, DOSPERT_MIN, DOSPERT_MAX, DOSPERT_QUESTIONS, scoreGl, scoreDospert,
} from '../src/core/riskTest.js';
import { CAPACITY_WEIGHTS, PSY_WEIGHTS, computeRiskAssessment, bandForScore } from '../src/core/risk.js';

const lowest = Object.fromEntries(GL_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => a.points - b.points)[0].key]));
const highest = Object.fromEntries(GL_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => b.points - a.points)[0].key]));
const dospertLowest = Object.fromEntries(DOSPERT_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => a.points - b.points)[0].key]));
const dospertHighest = Object.fromEntries(DOSPERT_QUESTIONS.map((q) => [String(q.id), [...q.options].sort((a, b) => b.points - a.points)[0].key]));
const dospertMid = { 1: 'c', 2: 'c', 3: 'c', 4: 'c', 5: 'c', 6: 'c' };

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
    // Q1 reversed: a=4..d=1. This hand-computed set gives: 1:a(4) 2:b(2) 3:b(2) 4:b(2) 5:b(2) 6:b(2) 7:a(1) 8:b(2) 9:a(1)
    // 10:a(1) 11:b(2) 12:a(1) 13:a(1) = 23 -> average band
    const answers = { 1: 'a', 2: 'b', 3: 'b', 4: 'b', 5: 'b', 6: 'b', 7: 'a', 8: 'b', 9: 'a', 10: 'a', 11: 'b', 12: 'a', 13: 'a' };
    const r = scoreGl(answers);
    expect(r.raw).toBe(23);
    expect(r.bandKey).toBe('average');
    expect(r.bandLabel).toBe('متوسط');
  });

  test('band boundaries', () => {
    const at18 = scoreGl({ ...lowest, 2: 'b', 3: 'b', 4: 'b', 6: 'c' }); // 13 + 1 + 1 + 1 + 2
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

describe('two-stage risk assessment', () => {
  const baseInput = {
    job: 'employee',
    jobOther: '',
    birthYear: 1374, // ~31 years old in 1405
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
  };
  const now = new Date(2026, 8, 15); // 1405/06/24

  test('capacity weights sum to 1', () => {
    const sum = Object.values(CAPACITY_WEIGHTS).reduce((s, v) => s + v, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  test('risk score is always an integer between 1 and 10', () => {
    for (const horizon of ['short', 'mid', 'long']) {
      for (const maxLoss of [10, 20, 30, 50, 100]) {
        for (const glAnswers of [lowest, highest]) {
          const res = computeRiskAssessment({ ...baseInput, horizon, maxLoss, glAnswers, dospertAnswers: glAnswers === lowest ? dospertLowest : dospertHighest }, { now });
          expect(Number.isInteger(res.riskScore)).toBe(true);
          expect(res.riskScore).toBeGreaterThanOrEqual(1);
          expect(res.riskScore).toBeLessThanOrEqual(10);
          expect(res.age).toBe(31);
        }
      }
    }
  });

  test('psychology composite weights sum to 1', () => {
    expect(PSY_WEIGHTS.gl + PSY_WEIGHTS.dospert).toBeCloseTo(1, 10);
    expect(PSY_WEIGHTS.gl).toBe(0.6);
    expect(PSY_WEIGHTS.dospert).toBe(0.4);
  });

  test('short horizon is capped at 4 and mid horizon at 7', () => {
    const short = computeRiskAssessment({ ...baseInput, horizon: 'short', maxLoss: 100, glAnswers: highest, dospertAnswers: dospertHighest }, { now });
    expect(short.riskScore).toBeLessThanOrEqual(4);
    expect(short.combine.cappedByHorizon).toBe(true);
    const mid = computeRiskAssessment({ ...baseInput, horizon: 'mid', maxLoss: 100, glAnswers: highest, dospertAnswers: dospertHighest }, { now });
    expect(mid.riskScore).toBeLessThanOrEqual(7);
  });

  test('low psychological tolerance pulls the score down even with strong capacity', () => {
    const res = computeRiskAssessment({ ...baseInput, glAnswers: lowest }, { now });
    expect(res.stage1.score).toBeGreaterThan(7.5);
    expect(res.stage2.normalized).toBe(1);
    expect(res.combine.diff).toBeGreaterThan(2);
    // 0.7 * 1 + 0.3 * capacity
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
    }, { now });
    expect(res.stage2.normalized).toBe(10);
    expect(res.stage1.score).toBeLessThan(5);
    expect(res.riskScore).toBeLessThanOrEqual(6);
    expect(res.flags.some((f) => f.text.includes('تحمل ریسک روان‌شناختی بالاتر'))).toBe(true);
  });

  test('profile has 7 capacity factors, 6 traits and both psychological tests', () => {
    const res = computeRiskAssessment(baseInput, { now });
    expect(res.stage1.factors.length).toBe(7);
    expect(res.stage1.factors.reduce((s, f) => s + f.weight, 0)).toBeCloseTo(1, 10);
    expect(res.traits.length).toBe(6);
    expect(res.birthLabel).toContain('فروردین');
    expect(res.stage2.gl.raw).toBe(13);
    expect(res.stage2.dospert.raw).toBe(6);
    expect(res.stage2.dospert.normalized).toBe(1);
  });

  test('two coherent psychological tests combine 60/40', () => {
    const dospertNearHigh = { 1: 'e', 2: 'e', 3: 'e', 4: 'c', 5: 'c', 6: 'c' }; // raw 24 -> 7.8
    const res = computeRiskAssessment({ ...baseInput, glAnswers: highest, dospertAnswers: dospertNearHigh }, { now });
    const expected = 0.6 * res.stage2.gl.normalized + 0.4 * res.stage2.dospert.normalized;
    expect(res.stage2.agreement.coherent).toBe(true);
    expect(Math.abs(res.stage2.normalized - expected)).toBeLessThanOrEqual(0.051);
  });

  test('incoherent psychological tests flag and weight the lower score more', () => {
    const res = computeRiskAssessment({ ...baseInput, glAnswers: highest, dospertAnswers: dospertLowest }, { now });
    expect(res.stage2.agreement.coherent).toBe(false);
    const expected = 0.7 * 1 + 0.3 * 10;
    expect(res.stage2.normalized).toBeCloseTo(expected, 1);
    expect(res.flags.some((f) => f.text.includes('دو آزمون روان‌شناختی'))).toBe(true);
  });

  test('bands cover 1..10 without gaps', () => {
    for (let s = 1; s <= 10; s += 1) {
      const b = bandForScore(s);
      expect(s).toBeGreaterThanOrEqual(b.min);
      expect(s).toBeLessThanOrEqual(b.max);
    }
  });
});
