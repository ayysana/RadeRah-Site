import { BadRequestException } from '@nestjs/common';
import { normalizeIranianMobile } from '../common/phone.js';

export type SettingType = 'string' | 'email' | 'phone' | 'integer' | 'boolean';

export type SettingValue = string | number | boolean;

export interface SettingDefinition {
  key: string;
  type: SettingType;
  default: SettingValue;
  /** Persian label shown in the admin panel. */
  label: string;
  /** Persian helper text shown in the admin panel. */
  description: string;
  /** Exposed (read-only) to the public website through GET /settings/public. */
  public: boolean;
  /** Only SUPERADMIN may change this setting. */
  superadminOnly?: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
}

/**
 * Registry of operator-editable settings. Every key that may be stored in
 * `system_settings` is declared here with its type and bounds — unknown
 * keys are rejected, so the table can never become an untyped dumping
 * ground. Secrets (API keys, SMTP passwords, ...) are NOT settings: they
 * come exclusively from the environment.
 */
export const SETTINGS: Record<string, SettingDefinition> = {
  'site.supportPhone': {
    key: 'site.supportPhone',
    type: 'phone',
    default: '',
    label: 'تلفن پشتیبانی',
    description: 'در صفحهٔ تماس با ما و پاورقی سایت نمایش داده می‌شود. خالی = نمایش داده نشود.',
    public: true,
  },
  'site.supportEmail': {
    key: 'site.supportEmail',
    type: 'email',
    default: '',
    label: 'ایمیل پشتیبانی',
    description: 'آدرس ایمینی که دانشجوها برای پرسش استفاده می‌کنند.',
    public: true,
  },
  'site.supportHours': {
    key: 'site.supportHours',
    type: 'string',
    default: '',
    label: 'ساعات پاسخگویی',
    description: 'مثال: شنبه تا چهارشنبه، ۹ تا ۱۷',
    public: true,
    maxLength: 120,
  },
  'site.address': {
    key: 'site.address',
    type: 'string',
    default: '',
    label: 'نشانی',
    description: 'نشانی حضوری مرکز (اختیاری).',
    public: true,
    maxLength: 300,
  },
  'enrollment.defaultExpiryDays': {
    key: 'enrollment.defaultExpiryDays',
    type: 'integer',
    default: 0,
    label: 'اعتبار پیش‌فرض ثبت‌نام (روز)',
    description: 'ثبت‌نام‌های جدید بدون تاریخ انقضای صریح، پس از این تعداد روز منقضی می‌شوند. ۰ = بدون انقضا.',
    public: false,
    min: 0,
    max: 3650,
  },
  'enrollment.allowFreeSelfEnrollment': {
    key: 'enrollment.allowFreeSelfEnrollment',
    type: 'boolean',
    default: true,
    label: 'ثبت‌نام خودکار در دوره‌های رایگان',
    description: 'وقتی خاموش است، دانشجوها نمی‌توانند بدون اقدام مدیر در دوره‌های رایگان ثبت‌نام کنند.',
    public: false,
  },
  'platform.maintenanceMode': {
    key: 'platform.maintenanceMode',
    type: 'boolean',
    default: false,
    label: 'حالت نگهداری سایت',
    description: 'درخواست‌های عمومی (به‌جز صفحهٔ ورود و سلامت سرویس) با پیام نگهداری پاسخ می‌دهند؛ مدیران همچنان دسترسی دارند.',
    public: false,
    superadminOnly: true,
  },
};

export const PUBLIC_SETTING_KEYS = Object.values(SETTINGS)
  .filter((definition) => definition.public)
  .map((definition) => definition.key);

/**
 * Validates and normalizes a value against its definition. Throws a
 * Persian BadRequestException that is safe to show to administrators.
 */
export function validateSettingValue(
  definition: SettingDefinition,
  raw: unknown,
): SettingValue {
  const { key, type } = definition;
  switch (type) {
    case 'boolean': {
      if (typeof raw === 'boolean') return raw;
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      throw new BadRequestException(`مقدار «${definition.label}» باید true یا false باشد.`);
    }
    case 'integer': {
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isInteger(n)) {
        throw new BadRequestException(`مقدار «${definition.label}» باید عدد صحیح باشد.`);
      }
      if (definition.min !== undefined && n < definition.min) {
        throw new BadRequestException(`مقدار «${definition.label}» نباید کمتر از ${definition.min} باشد.`);
      }
      if (definition.max !== undefined && n > definition.max) {
        throw new BadRequestException(`مقدار «${definition.label}» نباید بیشتر از ${definition.max} باشد.`);
      }
      return n;
    }
    case 'phone': {
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (text === '') return '';
      const normalized = normalizeIranianMobile(text);
      if (!normalized) {
        throw new BadRequestException(`مقدار «${definition.label}» باید یک شماره موبایل ایرانی معتبر باشد.`);
      }
      return normalized;
    }
    case 'email': {
      const text = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (text === '') return '';
      if (text.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
        throw new BadRequestException(`مقدار «${definition.label}» باید یک ایمیل معتبر باشد.`);
      }
      return text;
    }
    case 'string': {
      if (typeof raw !== 'string') {
        throw new BadRequestException(`مقدار «${definition.label}» باید متن باشد.`);
      }
      const text = raw.trim();
      if (definition.maxLength !== undefined && text.length > definition.maxLength) {
        throw new BadRequestException(
          `مقدار «${definition.label}» نباید بیشتر از ${definition.maxLength} نویسه باشد.`,
        );
      }
      // Settings are rendered as text; strip control characters.
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(text)) {
        throw new BadRequestException(`مقدار «${definition.label}» شامل نویسه‌های مجاز نیست.`);
      }
      return text;
    }
    default: {
      throw new BadRequestException(`نوع تنظیمات ناشناخته: ${key}`);
    }
  }
}
