import { sanitizeHtml } from './sanitize.js';

describe('sanitizeHtml', () => {
  it('keeps allowed formatting tags and text', () => {
    const html = '<h2>عنوان</h2><p>متن <strong>مهم</strong></p><ul><li>یک</li></ul>';
    expect(sanitizeHtml(html)).toBe(html);
  });

  it('removes script elements together with their content', () => {
    const html = '<p>سلام</p><script>alert("xss")</script><p>پایان</p>';
    const out = sanitizeHtml(html);
    expect(out).not.toContain('script');
    expect(out).not.toContain('alert');
    expect(out).toContain('<p>سلام</p>');
    expect(out).toContain('<p>پایان</p>');
  });

  it('strips event handlers and javascript: URLs', () => {
    const out = sanitizeHtml(
      '<img src="https://cdn.example/a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a>',
    );
    expect(out).not.toContain('onerror');
    expect(out).not.toContain('javascript:');
    expect(out).toContain('src="https://cdn.example/a.png"');
  });

  it('adds rel=noopener for target=_blank links', () => {
    const out = sanitizeHtml('<a href="https://example.com" target="_blank">link</a>');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
  });

  it('drops disallowed tags but keeps their inner text', () => {
    const out = sanitizeHtml('<iframe src="x"></iframe><custom>متن</custom>');
    expect(out).not.toContain('iframe');
    expect(out).not.toContain('custom');
    expect(out).toContain('متن');
  });

  it('escapes quotes in attribute values', () => {
    const out = sanitizeHtml('<p title=\'a"b\'>x</p>');
    expect(out).not.toContain('title');
    const img = sanitizeHtml('<img src="https://x/y.png" alt=\'say "hi"\'>');
    expect(img).toContain('alt="say &quot;hi&quot;"');
  });
});
