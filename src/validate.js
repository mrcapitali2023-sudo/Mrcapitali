// Server-side validation of investor submissions.

import { GL_QUESTIONS, DOSPERT_QUESTIONS, ARAB_QUESTIONS } from './core/riskTest.js';
import { GOAL_OPTIONS, HORIZON_OPTIONS, JOB_OPTIONS, LOSS_OPTIONS } from './core/risk.js';
import { ageFromJalali, isValidJalaliDate, todayJalali } from './core/jalaali.js';

export const MIN_INVEST = 1_000_000;
export const MAX_AMOUNT = 100_000_000_000_000; // 100 trillion Toman

const FA = '۰۱۲۳۴۵۶۷۸۹';

export function toLatinDigits(value) {
  return String(value ?? '').replace(/[۰-۹]/g, (d) => String(FA.indexOf(d)));
}

export function toInt(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'string') {
    const t = toLatinDigits(value).replace(/[,٬\s]/g, '');
    if (/^\d{1,16}$/.test(t)) return Number(t);
  }
  return NaN;
}

const cleanText = (v, max) => (typeof v === 'string' ? v.trim().replace(/[ \t]+/g, ' ').slice(0, max) : '');

export function validateSubmission(body, { now = new Date() } = {}) {
  const errors = [];
  const b = body && typeof body === 'object' ? body : {};

  const name = cleanText(b.name, 120);
  if (name.length < 2 || name.length > 80) errors.push('نام و نام خانوادگی را کامل وارد کنید.');

  const jobKeys = JOB_OPTIONS.map((o) => o.key);
  const job = jobKeys.includes(b.job) ? b.job : null;
  if (!job) errors.push('شغل را انتخاب کنید.');
  let jobOther = cleanText(b.jobOther, 80);
  if (job === 'other' && jobOther.length < 2) errors.push('اگر شغل شما «سایر» است، توضیح کوتاهی بنویسید.');
  if (job !== 'other') jobOther = '';

  const today = todayJalali(now);
  const birthYear = toInt(b.birthYear);
  const birthMonth = toInt(b.birthMonth);
  const birthDay = toInt(b.birthDay);
  let age = null;
  if (!isValidJalaliDate(birthYear, birthMonth, birthDay) || birthYear < 1310 || birthYear > today.jy) {
    errors.push('تاریخ تولد معتبر نیست؛ سال، ماه و روز را از فهرست انتخاب کنید.');
  } else {
    age = ageFromJalali(birthYear, birthMonth, birthDay, now);
    if (age < 18) errors.push('برای سرمایه‌گذاری، سن باید حداقل ۱۸ سال باشد.');
    if (age > 100) errors.push('تاریخ تولد معتبر نیست.');
  }

  const totalCapital = toInt(b.totalCapital);
  if (!Number.isFinite(totalCapital) || totalCapital < MIN_INVEST) {
    errors.push('میزان کل سرمایه را به تومان و حداقل ۱٬۰۰۰٬۰۰۰ تومان وارد کنید.');
  } else if (totalCapital > MAX_AMOUNT) {
    errors.push('میزان کل سرمایه بیش از حد مجاز است.');
  }

  const isHomeowner = b.isHomeowner === true || b.isHomeowner === 'true';
  if (b.isHomeowner !== true && b.isHomeowner !== false && b.isHomeowner !== 'true' && b.isHomeowner !== 'false') {
    errors.push('پاسخ سوال مالکیت مسکن را انتخاب کنید.');
  }

  const investAmount = toInt(b.investAmount);
  if (!Number.isFinite(investAmount) || investAmount < MIN_INVEST) {
    errors.push('مبلغ مورد نظر برای سرمایه‌گذاری را به تومان و حداقل ۱٬۰۰۰٬۰۰۰ تومان وارد کنید.');
  } else if (investAmount > MAX_AMOUNT) {
    errors.push('مبلغ سرمایه‌گذاری بیش از حد مجاز است.');
  } else if (Number.isFinite(totalCapital) && investAmount > totalCapital) {
    errors.push('مبلغ سرمایه‌گذاری نمی‌تواند از میزان کل سرمایه بیشتر باشد.');
  }

  const goalKeys = GOAL_OPTIONS.map((o) => o.key);
  const goal = goalKeys.includes(b.goal) ? b.goal : null;
  if (!goal) errors.push('هدف از سرمایه‌گذاری را انتخاب کنید.');
  const goalDesc = cleanText(b.goalDesc, 600);
  if (goal === 'other' && goalDesc.length < 3) errors.push('برای گزینه «سایر»، هدف سرمایه‌گذاری را کوتاه توضیح دهید.');

  const horizonKeys = HORIZON_OPTIONS.map((o) => o.key);
  const horizon = horizonKeys.includes(b.horizon) ? b.horizon : null;
  if (!horizon) errors.push('دید سرمایه‌گذاری (افق زمانی) را انتخاب کنید.');

  const maxLoss = toInt(b.maxLoss);
  if (!LOSS_OPTIONS.includes(maxLoss)) errors.push('حداکثر درصد تحمل ضرر را از گزینه‌ها انتخاب کنید.');

  const glAnswers = {};
  const rawAnswers = b.glAnswers && typeof b.glAnswers === 'object' ? b.glAnswers : {};
  let missing = 0;
  for (const q of GL_QUESTIONS) {
    const ans = rawAnswers[String(q.id)] ?? rawAnswers[q.id];
    if (q.options.some((o) => o.key === ans)) glAnswers[String(q.id)] = ans;
    else missing += 1;
  }
  if (missing > 0) errors.push(`به همه سوالات تست اول ریسک (گریبل-لیتون) پاسخ دهید (${missing} سوال بی‌پاسخ است).`);

  const dospertAnswers = {};
  const rawDospert = b.dospertAnswers && typeof b.dospertAnswers === 'object' ? b.dospertAnswers : {};
  let missingDospert = 0;
  for (const q of DOSPERT_QUESTIONS) {
    const ans = rawDospert[String(q.id)] ?? rawDospert[q.id];
    if (q.options.some((o) => o.key === ans)) dospertAnswers[String(q.id)] = ans;
    else missingDospert += 1;
  }
  if (missingDospert > 0) errors.push(`به همه سوالات تست دوم ریسک (DOSPERT) پاسخ دهید (${missingDospert} سوال بی‌پاسخ است).`);

  const arabAnswers = {};
  const rawArab = b.arabAnswers && typeof b.arabAnswers === 'object' ? b.arabAnswers : {};
  let missingArab = 0;
  for (const q of ARAB_QUESTIONS) {
    const ans = rawArab[String(q.id)] ?? rawArab[q.id];
    if (q.options.some((o) => o.key === ans)) arabAnswers[String(q.id)] = ans;
    else missingArab += 1;
  }
  if (missingArab > 0) errors.push(`به همه سوالات تست سوم ریسک (ARAB) پاسخ دهید (${missingArab} سوال بی‌پاسخ است).`);

  // Contact phone is required; email is optional.
  const contactPhone = cleanText(toLatinDigits(b.contactPhone ?? ''), 30).replace(/[^\d+\-\s()]/g, '');
  if (!contactPhone) errors.push('شماره تلفن تماس را وارد کنید.');
  else if (!/^[+]?[\d\s()\-]{7,20}$/.test(contactPhone)) errors.push('شماره تلفن تماس معتبر نیست.');
  const contactEmail = cleanText(b.contactEmail ?? '', 120).toLowerCase();
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail)) errors.push('نشانی ایمیل معتبر نیست.');

  if (b.consent !== true) errors.push('برای ثبت فرم، تایید نهایی اطلاعات را علامت بزنید.');

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    errors: [],
    data: {
      name,
      job,
      jobOther,
      birthYear,
      birthMonth,
      birthDay,
      age,
      totalCapital,
      isHomeowner,
      investAmount,
      goal,
      goalDesc,
      horizon,
      maxLoss,
      glAnswers,
      dospertAnswers,
      arabAnswers,
      contactPhone,
      contactEmail,
      consent: true,
    },
  };
}
