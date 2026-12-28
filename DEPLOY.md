# استقرار (Deployment) — گزینه‌های رایگان

این برنامه از SQLite استفاده می‌کند. برای **ذخیرهٔ دائمی داده‌ها** در استقرار رایگان، باید یا از هاستی با **Volume رایگان** استفاده کنید، یا به PostgreSQL مهاجرت کنید.

## گزینهٔ ۱ — Fly.io (رایگان، با Volume دائمی) — پیشنهادی

Fly.io در پلن رایگان ۳ ماشین مشترک و ۳ گیگابایت Volume می‌دهد.

```bash
# یک‌بار: نصب flyctl
# https://fly.io/docs/hands-on/install-flyctl/
fly auth signup
fly launch --dockerfile Dockerfile --name mrcapitali --region fra
fly volumes create mrcapitali_data --size 1 --region fra
fly secrets set ADMIN_PASSWORD=... ADMIN_RECOVERY_EMAIL=... ADMIN_PUBLIC_URL=https://mrcapitali.fly.dev
fly deploy
```

در `fly.toml` (که `fly launch` می‌سازد) بخش `[mounts]` را اضافه کنید:
```toml
[mounts]
  source = "mrcapitali_data"
  destination = "/data"
```

## گزینهٔ ۲ — Railway (۵ دلار اعتبار رایگان در ماه)

1. حساب در railway.app بسازید.
2. New Project → Deploy from GitHub (یا Docker image).
3. Variables: `HOST=0.0.0.0`, `PORT=3000`, `DATA_DIR=/data`, `ADMIN_PASSWORD=...`, `ADMIN_RECOVERY_EMAIL=...`, `ADMIN_PUBLIC_URL=https://<your-app>.up.railway.app`.
4. Add Volume: mount path `/data`.
5. Deploy.

## گزینهٔ ۳ — Render (رایگان، اما بدون Volume رایگان)

Render در پلن رایگان **Volume رایگان ندارد**؛ پس داده‌ها (SQLite) با هر redeploy پاک می‌شوند. فقط برای تست مناسب است. برای ذخیرهٔ دائمی، به PostgreSQL (Neon/Supabase رایگان) مهاجرت کنید (مرحلهٔ بعد).

## متغیرهای محیطی (Environment Variables)

| متغیر | توضیح |
| --- | --- |
| `PORT` | درگاه (پیش‌فرض ۳۰۰۰) |
| `HOST` | `0.0.0.0` برای دسترسی عمومی |
| `DATA_DIR` | پوشهٔ پایگاه داده (پیش‌فرض `data`؛ در Docker `/data`) |
| `ADMIN_PASSWORD` | فقط برای ساخت اولین رمز |
| `ADMIN_RECOVERY_EMAIL` | ایمیل بازیابی |
| `ADMIN_PUBLIC_URL` | نشانی عمومی برنامه (مثل `https://mrcapitali.fly.dev`) — **حتماً تنظیم کنید** تا لینک‌ها درست ساخته شوند |
| `TRUST_PROXY` | اگر پشت پراکسی/HTTPS هستید `1` بگذارید |
| `LLM_API_KEY` / `LLM_MODEL` | اختیاری: هوش مصنوعی |
| `EMAIL_API_KEY` / `EMAIL_FROM` | اختیاری: ایمیل گزارش |

## پایگاه داده: SQLite یا PostgreSQL

کد هر دو را پشتیبانی می‌کند:
- **بدون `DATABASE_URL`**: از SQLite استفاده می‌کند (فایل در `DATA_DIR`، پیش‌فرض `data/app.db`). برای توسعهٔ محلی.
- **با `DATABASE_URL`**: از PostgreSQL استفاده می‌کند (مثلاً Neon/Supabase رایگان). برای استقرار روی Render.

### استفاده از PostgreSQL رایگان (Neon) روی Render
1. در neon.tech با جیمیل ثبت‌نام کنید (بدون کارت) → یک پایگاه PostgreSQL بسازید → connection string را کپی کنید.
2. در Render → سرویس شما → Environment: متغیر `DATABASE_URL` را با آن connection string تنظیم کنید.
3. Redeploy. کد جداول را خودکار می‌سازد.

> توجه: قبل از تغییر، از `data/app.db` پشتیبان بگیرید. دادهٔ SQLite به Postgres منتقل نمی‌شود؛ اگر داده دارید، از پنل مدیر خروجی CSV بگیرید.