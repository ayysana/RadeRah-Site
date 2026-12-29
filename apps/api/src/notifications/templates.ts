import { NotificationChannel } from '../generated/prisma/enums.js';

/**
 * Built-in Persian notification templates. Seeded into `notification_templates`
 * on boot (idempotent: existing rows are never overwritten, so administrator
 * edits survive) and editable from the admin panel.
 *
 * `body` uses {{variable}} placeholders; `variables` documents them for the
 * editor. Templates with `storeBody: false` (one-time codes) never persist
 * their rendered body in `notification_logs`.
 */
export interface BuiltinTemplate {
  key: string;
  channel: NotificationChannel;
  title: string | null;
  body: string;
  variables: string[];
  storeBody: boolean;
}

export const BUILTIN_TEMPLATES: BuiltinTemplate[] = [
  {
    key: 'auth.otp',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nکد ورود شما: {{code}}\nاین کد تا {{minutes}} دقیقه معتبر است و را با هیچ‌کس به اشتراک نگذارید.',
    variables: ['code', 'minutes'],
    storeBody: false,
  },
  {
    key: 'enrollment.confirmed',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nثبت‌نام شما در دورهٔ «{{courseTitle}}» تأیید شد.{{expiry}}\nاز بخش «دوره‌های من» وارد شوید.',
    variables: ['courseTitle', 'expiry'],
    storeBody: true,
  },
  {
    key: 'payment.success',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nپرداخت {{amount}} تومان با موفقیت انجام شد.\nسفارش {{orderNumber}} — کد پیگیری {{refId}}\nدسترسی دوره‌ها فعال شد.',
    variables: ['amount', 'orderNumber', 'refId'],
    storeBody: true,
  },
  {
    key: 'payment.failed',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nپرداخت سفارش {{orderNumber}} تکمیل نشد. مبلغی از حساب شما کسر نشده است؛ برای پرداخت دوباره از بخش «دوره‌های من» اقدام کنید.',
    variables: ['orderNumber'],
    storeBody: true,
  },
  {
    key: 'payment.refunded',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nمبلغ {{amount}} تومان بابت سفارش {{orderNumber}} به حساب شما بازگردانده شد. انعکاس آن در حساب ممکن است ۲ تا ۵ روز کاری طول بکشد.',
    variables: ['amount', 'orderNumber'],
    storeBody: true,
  },
  {
    key: 'course.access',
    channel: NotificationChannel.EMAIL,
    title: 'دسترسی شما به دورهٔ {{courseTitle}} فعال شد',
    body: 'سلام {{name}} عزیز،\n\nدسترسی شما به دورهٔ «{{courseTitle}}» فعال شد.{{expiry}}\n\nبرای تماشای ویدیوها، از منوی «دوره‌های من» وارد شوید. ویدیوها با واترمارک شمارهٔ موبایل شما و محدود به {{deviceLimit}} دستگاه پخش می‌شوند؛ لایسنس شما شخصی است و نباید در اختیار دیگران قرار بگیرد.\n\nموفق باشید،\nتیم رَدِ راه',
    variables: ['name', 'courseTitle', 'expiry', 'deviceLimit'],
    storeBody: true,
  },
  {
    key: 'security.staff_created',
    channel: NotificationChannel.EMAIL,
    title: 'حساب کارکنانی شما در رَدِ راه ساخته شد',
    body: 'سلام {{name}} عزیز،\n\nیک حساب کارکنانی با نقش «{{role}}» برای این ایمیل در پنل رَدِ راه ساخته شد. رمز عبور موقت و کلید تأیید دو مرحله‌ای را از مدیر سیستم دریافت کنید و پس از اولین ورود، آن‌ها را تغییر دهید.\n\nتیم رَدِ راه',
    variables: ['name', 'role'],
    storeBody: true,
  },
  {
    key: 'security.credentials_rotated',
    channel: NotificationChannel.EMAIL,
    title: 'اعتبارنامهٔ حساب کارکنانی شما تجدید شد',
    body: 'سلام {{name}} عزیز,\n\nرمز عبور و/یا کد تأیید دو مرحله‌ای حساب شما در {{time}} تجدید شد و همهٔ نشست‌های قبلی بسته شدند. اگر این کار را انجام نداده‌اید، فوراً با مدیر سیستم تماس بگیرید.\n\nتیم رَدِ راه',
    variables: ['name', 'time'],
    storeBody: true,
  },
  {
    key: 'security.recovery_used',
    channel: NotificationChannel.EMAIL,
    title: 'ورود با کد بازیابی به حساب شما',
    body: 'سلام {{name}} عزیز،\n\nدر {{time}} با یک کد بازیابی وارد حساب کارکنانی شما شد. اگر این ورود توسط شما نبوده، فوراً با مدیر سیستم تماس بگیرید.\n\nتیم رَدِ راه',
    variables: ['name', 'time'],
    storeBody: true,
  },
  {
    key: 'contact.message',
    channel: NotificationChannel.EMAIL,
    title: 'پیام تازه از فرم تماس: {{subject}}',
    body: 'پیام تازه از سایت رَدِ راه\n\nنام: {{name}}\nراه تماس: {{contact}}\nموضوع: {{subject}}\nزمان: {{time}}\n\n{{body}}\n\nبرای پاسخ، به فرستنده پیام بدهید و وضعیت پیام را در پنل مدیریت به «خوانده‌شده» تغییر دهید.',
    variables: ['name', 'contact', 'subject', 'body', 'time'],
    storeBody: true,
  },
  {
    key: 'seminar.request',
    channel: NotificationChannel.EMAIL,
    title: 'درخواست شرکت در سمینار: {{seminar}}',
    body: 'درخواست شرکت در سمینار از سایت رَدِ راه\n\nسمینار: {{seminar}}\nنام: {{name}}\nراه تماس: {{contact}}\nزمان درخواست: {{time}}\n\n{{body}}\n\nظرفیت و هزینه را به درخواست‌کننده اطلاع دهید و وضعیت درخواست را در پنل مدیریت به‌روز کنید.',
    variables: ['seminar', 'name', 'contact', 'body', 'time'],
    storeBody: true,
  },
  {
    key: 'consultation.requested',
    channel: NotificationChannel.EMAIL,
    title: 'درخواست مشاورهٔ تازه: {{counselor}} ({{grade}})',
    body: 'درخواست مشاورهٔ کنکور از سایت رَدِ راه\n\nدانش‌آموز: {{name}}\nراه تماس: {{contact}}\nمشاور: {{counselor}}\nپایه: {{grade}}\nزمان پیشنهادی: {{date}} ساعت {{time}}\nنحوهٔ برگزاری: {{format}}\nتوضیح دانش‌آموز: {{note}}\nزمان درخواست: {{createdAt}}\n\nپس از هماهنگی، وضعیت را در پنل مدیریت به «پاسخ داده شد» تغییر دهید و پاسخ را بنویسید؛ پاسخ در داشبورد دانش‌آموز نمایش داده می‌شود.',
    variables: ['name', 'contact', 'counselor', 'grade', 'date', 'time', 'format', 'note', 'createdAt'],
    storeBody: true,
  },
  {
    key: 'consultation.received',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nدرخواست مشاوره‌ات با {{counselor}} ثبت شد. نتیجه را از بخش «مشاوره» در داشبورد دنبال کن.',
    variables: ['counselor'],
    storeBody: true,
  },
  {
    key: 'consultation.answered',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nپاسخ درخواست مشاوره‌ات آماده است؛ از بخش «مشاوره» در داشبورد بخوانش.',
    variables: [],
    storeBody: true,
  },
  {
    key: 'consultation.booked',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nجلسهٔ مشاوره‌ات رزرو شد.\nجزئیات: {{session}}\nلغو تا پیش از شروع جلسه از داشبورد ممکن است.',
    variables: ['session'],
    storeBody: true,
  },
  {
    key: 'seminar.registered',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nثبت‌نامت در سمینار «{{seminarTitle}}» نهایی شد.\nزمان: {{seminarTime}}\nلینک ورود پیش از شروع در داشبورد قرار می‌گیرد.',
    variables: ['seminarTitle', 'seminarTime'],
    storeBody: true,
  },
  {
    key: 'security.account_disabled',
    channel: NotificationChannel.SMS,
    title: null,
    body: 'رَدِ راه\nحساب شما مسدود شده است. برای پیگیری با پشتیبانی تماس بگیرید.',
    variables: [],
    storeBody: true,
  },
];

export const TEMPLATE_KEYS = new Set(BUILTIN_TEMPLATES.map((t) => t.key));
