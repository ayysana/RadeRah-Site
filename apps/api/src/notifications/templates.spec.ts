import {
  DEFAULT_NOTIFICATION_TEMPLATES,
  cleanTemplateValue,
  renderTemplate,
  sanitizeTemplateVars,
} from './templates.js';

describe('notification templates', () => {
  it('renders known placeholders and drops unknown ones', () => {
    const body = '{{name}} عزیز، ثبت‌نام شما در «{{course}}» انجام شد. {{missing}}';
    expect(
      renderTemplate(body, { name: 'سارا', course: 'ریاضی کنکور' }),
    ).toBe('سارا عزیز، ثبت‌نام شما در «ریاضی کنکور» انجام شد. ');
  });

  it('tolerates whitespace inside placeholder braces', () => {
    expect(renderTemplate('مبلغ: {{ amount }}', { amount: 120000 })).toBe(
      'مبلغ: 120000',
    );
  });

  it('strips control characters and collapses whitespace in values', () => {
    expect(cleanTemplateValue('  hello\n\tworld\u0000  ')).toBe('hello world');
  });

  it('caps value length so a variable cannot flood a message', () => {
    expect(cleanTemplateValue('x'.repeat(500)).length).toBe(300);
  });

  it('sanitizes variable maps: safe keys only, primitive values only', () => {
    const vars = sanitizeTemplateVars({
      name: 'سارا',
      amount: 5000,
      ok: true,
      nested: { a: 1 },
      'bad key!': 'x',
      empty: null,
    });
    expect(vars).toEqual({ name: 'سارا', amount: '5000', ok: 'true' });
  });

  it('ships unique Persian templates for every required event', () => {
    const keys = DEFAULT_NOTIFICATION_TEMPLATES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const required of [
      'enrollment_confirmed',
      'course_access_granted',
      'payment_success',
      'payment_failed',
      'payment_receipt',
      'license_expiring',
      'security_alert',
      'welcome',
    ]) {
      expect(keys).toContain(required);
    }
    for (const template of DEFAULT_NOTIFICATION_TEMPLATES) {
      expect(template.body.length).toBeGreaterThan(10);
    }
  });
});
