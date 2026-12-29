import { NotificationChannel } from '../generated/prisma/enums.js';

export interface NotificationTemplateSeed {
  key: string;
  channel: NotificationChannel;
  subject: string | null;
  body: string;
  description: string;
}

/**
 * Default Persian notification templates. They are seeded idempotently at
 * boot (missing keys only) so administrators can edit them in the dashboard
 * without edits being overwritten on restart.
 */
export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplateSeed[] = [
  {
    key: 'enrollment_confirmed',
    channel: NotificationChannel.SMS,
    subject: null,
    body: '{{name}} عزیز، ثبت‌نام شما در دورهٔ «{{course}}» با موفقیت انجام شد. رَدِ راه',
    description: 'تأیید ثبت‌نام در دوره',
  },
  {
    key: 'course_access_granted',
    channel: NotificationChannel.SMS,
    subject: null,
    body: '{{name}} عزیز، دسترسی شما به دورهٔ «{{course}}» فعال شد. از پنل کاربری وارد شوید. رَدِ راه',
    description: 'اعلام فعال شدن دسترسی به دوره',
  },
  {
    key: 'payment_success',
    channel: NotificationChannel.SMS,
    subject: null,
    body: '{{name}} عزیز، پرداخت شما به مبلغ {{amount}} تومان برای سفارش {{orderNumber}} تأیید شد. کد پیگیری: {{refId}} — رَدِ راه',
    description: 'تأیید موفق پرداخت',
  },
  {
    key: 'payment_failed',
    channel: NotificationChannel.SMS,
    subject: null,
    body: '{{name}} عزیز، پرداخت سفارش {{orderNumber}} ناموفق بود. می‌توانید دوباره تلاش کنید. رَدِ راه',
    description: 'اعلام ناموفق بودن پرداخت',
  },
  {
    key: 'payment_receipt',
    channel: NotificationChannel.EMAIL,
    subject: 'رسید پرداخت سفارش {{orderNumber}} — رَدِ راه',
    body: '{{name}} عزیز،\n\nپرداخت شما به مبلغ {{amount}} تومان برای سفارش {{orderNumber}} با موفقیت تأیید شد.\nکد پیگیری: {{refId}}\n\nبا تشکر، تیم رَدِ راه',
    description: 'رسید پرداخت ایمیلی',
  },
  {
    key: 'license_expiring',
    channel: NotificationChannel.SMS,
    subject: null,
    body: '{{name}} عزیز، اعتبار دسترسی ویدیویی شما به دورهٔ «{{course}}» تا {{expiresAt}} است. رَدِ راه',
    description: 'هشدار پایان اعتبار لایسنس ویدیو',
  },
  {
    key: 'security_alert',
    channel: NotificationChannel.SMS,
    subject: null,
    body: 'رَدِ راه: {{message}} اگر این تغییر کار شما نبوده، با پشتیبانی تماس بگیرید.',
    description: 'هشدار امنیتی حساب (پیامک)',
  },
  {
    key: 'security_alert_email',
    channel: NotificationChannel.EMAIL,
    subject: 'هشدار امنیتی حساب رَدِ راه',
    body: '{{name}} عزیز،\n\n{{message}}\n\nاگر این تغییر کار شما نبوده، با پشتیبانی تماس بگیرید.\n\nبا تشکر، تیم رَدِ راه',
    description: 'هشدار امنیتی حساب (ایمیل)',
  },
  {
    key: 'welcome',
    channel: NotificationChannel.EMAIL,
    subject: 'به رَدِ راه خوش آمدید',
    body: '{{name}} عزیز،\n\nحساب شما در رَدِ راه ساخته شد. اطلاعات ورود را در جای امن نگهداری کنید.\n\nبا تشکر، تیم رَدِ راه',
    description: 'خوش‌آمدگویی به کارکنان جدید',
  },
];

/** Removes control characters and collapses whitespace in a template value. */
export function cleanTemplateValue(value: string): string {
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code === 10 || code === 13 || code === 9) {
      out += ' ';
    } else if (code >= 32 && code !== 127) {
      out += ch;
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 300);
}

/**
 * Keeps only string/number/boolean variables with safe keys, normalizing
 * values so a variable can never inject extra lines or unbounded text.
 */
export function sanitizeTemplateVars(
  vars: Record<string, unknown> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!vars) return out;
  for (const [key, value] of Object.entries(vars)) {
    if (!/^[a-zA-Z0-9_.]{1,40}$/.test(key)) continue;
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      out[key] = cleanTemplateValue(value);
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value);
    }
  }
  return out;
}

/**
 * Replaces `{{placeholder}}` tokens with sanitized variable values.
 * Unknown placeholders render as an empty string. Pure and synchronous so
 * it can be unit-tested without a database.
 */
export function renderTemplate(
  template: string,
  vars: Record<string, unknown> = {},
): string {
  return template.replace(
    /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g,
    (_match: string, key: string) => {
      const value = vars[key];
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return cleanTemplateValue(value);
      if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }
      return '';
    },
  );
}
