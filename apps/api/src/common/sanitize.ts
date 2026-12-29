/**
 * Conservative HTML sanitizer for article bodies.
 *
 * Article content is authored by staff and rendered on the public site, so
 * it is sanitized on write (and again on read) with a strict tag/attribute
 * allowlist. Script-capable elements and event handlers are removed, and
 * links/images must use safe URL schemes.
 */

const ALLOWED_TAGS = new Set([
  'p',
  'br',
  'h2',
  'h3',
  'h4',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'img',
  'figure',
  'figcaption',
  'code',
  'pre',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
  'div',
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'title', 'target', 'rel'],
  img: ['src', 'alt', 'title', 'width', 'height'],
  td: ['colspan', 'rowspan'],
  th: ['colspan', 'rowspan'],
};

const NUMERIC_ATTRS = new Set(['width', 'height', 'colspan', 'rowspan']);

const DANGEROUS_ELEMENTS =
  'script|style|iframe|object|embed|form|noscript|template|svg|math';

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeUrl(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized.startsWith('http://') ||
    normalized.startsWith('https://') ||
    normalized.startsWith('mailto:') ||
    normalized.startsWith('/') ||
    normalized.startsWith('#')
  );
}

export function sanitizeHtml(input: string): string {
  if (!input) return '';

  // 1. Drop dangerous elements together with their content.
  let html = input.replace(
    new RegExp(`<(${DANGEROUS_ELEMENTS})\\b[\\s\\S]*?<\\/\\1\\s*>`, 'gi'),
    '',
  );
  // 2. Drop any remaining dangerous/void tags (unclosed, self-closing, …).
  html = html.replace(
    new RegExp(
      `<\\/?(${DANGEROUS_ELEMENTS}|link|meta|base|input|button|textarea|select)\\b[^>]*>`,
      'gi',
    ),
    '',
  );

  // 3. Rebuild the remaining tags from the allowlist.
  return html.replace(
    /<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (match, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return '';
      if (match.startsWith('</')) return `</${tag}>`;

      const allowed = ALLOWED_ATTRS[tag] ?? [];
      const attrs: string[] = [];
      const attrRegex =
        /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
        const name = attrMatch[1].toLowerCase();
        const value = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
        if (!allowed.includes(name)) continue;
        if (NUMERIC_ATTRS.has(name)) {
          if (!/^\d{1,4}$/.test(value.trim())) continue;
          attrs.push(`${name}="${value.trim()}"`);
          continue;
        }
        if (name === 'href' || name === 'src') {
          if (!isSafeUrl(value)) continue;
          attrs.push(`${name}="${escapeAttr(value)}"`);
          continue;
        }
        if (name === 'target') {
          if (value !== '_blank') continue;
          attrs.push('target="_blank"');
          continue;
        }
        attrs.push(`${name}="${escapeAttr(value)}"`);
      }

      if (
        tag === 'a' &&
        attrs.includes('target="_blank"') &&
        !attrs.some((attr) => attr.startsWith('rel='))
      ) {
        attrs.push('rel="noopener noreferrer"');
      }

      return `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`;
    },
  );
}
