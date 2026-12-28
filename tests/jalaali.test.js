import { describe, expect, test } from 'bun:test';
import {
  ageFromJalali,
  isValidJalaliDate,
  jalaliMonthLength,
  isLeapJalaliYear,
  toGregorian,
  toJalali,
} from '../src/core/jalaali.js';

describe('Jalaali calendar', () => {
  test('known conversions', () => {
    expect(toJalali(new Date(2000, 0, 1))).toEqual({ jy: 1378, jm: 10, jd: 11 });
    expect(toJalali(new Date(2024, 2, 20))).toEqual({ jy: 1403, jm: 1, jd: 1 });
    expect(toJalali(new Date(2025, 2, 21))).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(toJalali(new Date(2026, 2, 21))).toEqual({ jy: 1405, jm: 1, jd: 1 });
    expect(toGregorian(1403, 1, 1)).toEqual({ gy: 2024, gm: 3, gd: 20 });
    expect(toGregorian(1405, 12, 29)).toEqual({ gy: 2027, gm: 3, gd: 20 });
  });

  test('round-trips every day for 1370..1420', () => {
    let checked = 0;
    for (let jy = 1370; jy <= 1420; jy += 1) {
      for (let jm = 1; jm <= 12; jm += 1) {
        const len = jalaliMonthLength(jy, jm);
        for (let jd = 1; jd <= len; jd += 1) {
          const g = toGregorian(jy, jm, jd);
          const back = toJalali(new Date(g.gy, g.gm - 1, g.gd));
          expect(back).toEqual({ jy, jm, jd });
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(18000);
  });

  test('leap years and month lengths', () => {
    expect(isLeapJalaliYear(1403)).toBe(true);
    expect(jalaliMonthLength(1403, 12)).toBe(30);
    expect(jalaliMonthLength(1404, 12)).toBe(29);
    expect(isLeapJalaliYear(1405)).toBe(false);
    expect(jalaliMonthLength(1405, 6)).toBe(31);
    expect(jalaliMonthLength(1405, 7)).toBe(30);
  });

  test('date validation', () => {
    expect(isValidJalaliDate(1405, 12, 30)).toBe(false);
    expect(isValidJalaliDate(1403, 12, 30)).toBe(true);
    expect(isValidJalaliDate(1405, 7, 31)).toBe(false);
    expect(isValidJalaliDate(1405, 0, 10)).toBe(false);
  });

  test('age computation', () => {
    const now = new Date(2026, 8, 15); // 1405/06/24
    expect(ageFromJalali(1374, 1, 15, now)).toBe(31);
    expect(ageFromJalali(1374, 6, 24, now)).toBe(31);
    expect(ageFromJalali(1374, 6, 25, now)).toBe(30);
  });
});
