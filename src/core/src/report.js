// Server-side plain-text report builder (used for emailing the report to the investor).

import { GL_QUESTIONS, DOSPERT_QUESTIONS, ARAB_QUESTIONS } from './core/riskTest.js';
import { formatPercent, formatToman, formatDecimal, toFaDigits } from './core/format.js';

export function buildReportText(detail) {
  const sub = detail.submission;
  const a = sub.assessment;
  const inp = a.inputs;
  const s2 = a.stage2 || {};
  const gl = s2.gl || s2;
  const dospert = s2.dospert || null;
  const arab = s2.arab || null;
  const alloc = detail.portfolio;
  const ai = detail.ai;
  const lines = [];
  const hr = '──────────────────────────────';

  lines.push('گزارش ریسک‌سنجی و پیشنهاد سبد سرمایه‌گذاری');
  lines.push('Mrcapitali | دستیار مدیریت دارایی');
  lines.push(`نام سرمایه‌گذار: ${sub.name}`);
  lines.push(`کد پیگیری: ${sub.ref} | تاریخ ثبت: ${sub.createdAtFa}`);
  lines.push(hr);
  lines.push('بخش اول: میزان ریسک و خصوصیات ریسک');
  lines.push(`• نمره ریسک نهایی: ${toFaDigits(a.riskScore)} از ۱۰ — ${a.band.label}`);
  lines.push(`• مرحله ۱ ظرفیت مالی: ${formatDecimal(a.stage1.score, 1)} از ۱۰`);
  lines.push(`• مرحله ۲ تحمل روان‌شناختی (ترکیب سه آزمون): ${formatDecimal(s2.normalized, 1)} از ۱۰`);
  lines.push(`  - آزمون اول گریبل-لیتون (۱۳ گویه): خام ${toFaDigits(gl.raw)} از ${toFaDigits(gl.max)} — ${gl.bandLabel} (${formatDecimal(gl.normalized, 1)} از ۱۰)`);
  if (dospert) {
    lines.push(`  - آزمون دوم DOSPERT (۶ گویه مالی): خام ${toFaDigits(dospert.raw)} از ${toFaDigits(dospert.max)} — ${dospert.bandLabel} (${formatDecimal(dospert.normalized, 1)} از ۱۰)`);
  }
  if (arab) {
    lines.push(`  - آزمون سوم ARAB (۱۲ گویه سناریومحور): خام ${toFaDigits(arab.raw)} از ${toFaDigits(arab.max)} — ${arab.bandLabel} (${formatDecimal(arab.normalized, 1)} از ۱۰)`);
  }
  if (s2.compositeRule) lines.push(`• روش ترکیب آزمون‌های روان‌شناختی: ${s2.compositeRule}`);
  lines.push(`• روش ترکیب دو مرحله: ${a.combine.rule}${a.combine.horizonCap !== null ? ` (سقف افق: ${toFaDigits(a.combine.horizonCap)} از ۱۰)` : ''}`);
  lines.push('');
  lines.push('خصوصیات ریسک:');
  for (const t of a.traits) lines.push(`- ${t.label}: ${t.value} — ${t.text}`);
  if (a.flags.length) {
    lines.push('');
    lines.push('ناسازگاری‌ها و نکات کلیدی:');
    for (const f of a.flags) lines.push(`- ${f.text}`);
  }
  lines.push('');
  lines.push('اطلاعات فردی و مالی:');
  lines.push(`- شغل: ${inp.jobLabel} | سن: ${toFaDigits(a.age)} سال | مالک مسکن: ${inp.isHomeowner ? 'بله' : 'خیر'}`);
  lines.push(`- کل سرمایه: ${formatToman(inp.totalCapital)} | مبلغ سرمایه‌گذاری اعلام‌شده: ${formatToman(inp.investAmount)} (${formatPercent(inp.investRatioPct, 0)} از کل سرمایه)`);
  lines.push(`- هدف: ${inp.goalLabel}${inp.goalDesc ? ` (${inp.goalDesc})` : ''} | افق: ${inp.horizonLabel} | سقف تحمل ضرر: ${formatPercent(inp.maxLoss, 0)}`);
  if (sub.contactPhone || sub.contactEmail) {
    lines.push(`- راه تماس: ${[sub.contactPhone, sub.contactEmail].filter(Boolean).join(' | ')}`);
  }
  lines.push('');
  lines.push('پاسخ‌های خام آزمون اول (گریبل-لیتون ۱۳ گویه‌ای):');
  for (const q of GL_QUESTIONS) {
    const det = (gl.detail || []).find((x) => x.id === q.id);
    const opt = q.options.find((o) => o.key === det?.answer);
    lines.push(`${toFaDigits(q.id)}. ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
  }
  if (dospert) {
    lines.push('');
    lines.push('پاسخ‌های خام آزمون دوم (DOSPERT ۶ گویه مالی):');
    for (const q of DOSPERT_QUESTIONS) {
      const det = (dospert.detail || []).find((x) => x.id === q.id);
      const opt = q.options.find((o) => o.key === det?.answer);
      lines.push(`${toFaDigits(q.id)}. ${q.text} → ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
    }
  }
  if (arab) {
    lines.push('');
    lines.push('پاسخ‌های خام آزمون سوم (ARAB ۱۲ گویه سناریومحور):');
    for (const q of ARAB_QUESTIONS) {
      const det = (arab.detail || []).find((x) => x.id === q.id);
      const opt = q.options.find((o) => o.key === det?.answer);
      lines.push(`${toFaDigits(q.id)}. ${q.text} → ${opt?.text || '—'} (${toFaDigits(det?.points ?? 0)} از ${toFaDigits(det?.maxPoints ?? 0)})`);
    }
  }
  lines.push(hr);
  lines.push('بخش دوم: تحلیل ریسک‌پذیری و پیشنهاد چینش سبد');
  if (ai) {
    lines.push(`منبع تحلیل: ${ai.source === 'ai' ? `هوش مصنوعی (${ai.model || ''})` : 'موتور قوانین داخلی'}${detail.aiStale ? ' — توجه: تنظیمات سبد پس از تحلیل تغییر کرده است' : ''}`);
    lines.push('');
    lines.push('تحلیل ریسک‌پذیری:');
    lines.push(ai.risk_analysis || '');
    if (ai.risk_traits?.length) {
      lines.push('');
      lines.push('ویژگی‌های کلیدی ریسک:');
      for (const t of ai.risk_traits) lines.push(`- ${t}`);
    }
    if (ai.behavioral_flags?.length) {
      lines.push('');
      lines.push('نکات رفتاری:');
      for (const t of ai.behavioral_flags) lines.push(`- ${t}`);
    }
    if (ai.recommendations?.length) {
      lines.push('');
      lines.push('توصیه‌های عملی:');
      ai.recommendations.forEach((t, i) => lines.push(`${toFaDigits(i + 1)}. ${t}`));
    }
    if (ai.portfolio_commentary) {
      lines.push('');
      lines.push('تحلیل چینش سبد:');
      lines.push(ai.portfolio_commentary);
    }
    if (ai.allocation_notes?.length) {
      lines.push('');
      lines.push('اقدامات به تفکیک بازار:');
      for (const n of ai.allocation_notes) lines.push(`- ${n.market}: ${n.note}`);
    }
    if (ai.warnings?.length) {
      lines.push('');
      lines.push('هشدارها:');
      for (const w of ai.warnings) lines.push(`- ${w}`);
    }
  } else {
    lines.push('هنوز تحلیلی برای این درخواست ثبت نشده است.');
  }
  lines.push('');
  lines.push(`پیشنهاد چینش سبد — مبلغ سرمایه‌گذاری: ${formatToman(detail.state.investAmount)}`);
  for (const item of alloc.items) {
    if (item.enabled && item.weight > 0) {
      lines.push(`- ${item.name}: ${formatPercent(item.weight)} — ${formatToman(item.amount)}`);
      for (const dd of item.details || []) {
        if (dd.weight > 0) lines.push(`    • ${dd.label}: ${formatPercent(dd.weight)} — ${formatToman(dd.amount)} (${dd.note})`);
        else lines.push(`    • ${dd.label}: حذف‌شده توسط مشاور (۰٪)`);
      }
      if (item.notes?.length) lines.push(`    ${item.notes.join(' ')}`);
    } else if (!item.enabled) {
      lines.push(`- ${item.name}: حذف‌شده توسط مشاور (۰٪)`);
    } else {
      lines.push(`- ${item.name}: فعال اما بدون تخصیص (۰٪)`);
    }
  }
  lines.push(`جمع درصد سبد: ${formatPercent(alloc.totalWeight || 0)} | دارایی‌های ریسکی: ${formatPercent(alloc.riskyWeight || 0, 0)} | صندوق‌ها و فلزات: ${formatPercent(alloc.safeWeight || 0, 0)}`);
  lines.push(`افت برآوردی در سناریوی بحرانی: ${formatPercent(alloc.estDrawdown || 0)} (سقف تحمل ضرر سرمایه‌گذار: ${formatPercent(inp.maxLoss, 0)})`);
  if (alloc.warnings?.length) {
    lines.push('هشدارهای موتور تخصیص:');
    for (const w of alloc.warnings) lines.push(`- ${w}`);
  }
  lines.push(hr);
  lines.push('Mrcapitali — این گزارش صرفاً ابزار تحلیل و مستندسازی است و توصیه قطعی خرید یا فروش نیست. سرمایه‌گذاری ریسک از دست دادن سرمایه دارد و هیچ سبدی تضمین سود نیست.');
  return lines.join('\n');
}
