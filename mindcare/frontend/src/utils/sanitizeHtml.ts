const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'H1',
  'H2',
  'H3',
  'H4',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'A',
  'IMG',
  'DIV',
  'SPAN',
  'HR',
  'PRE',
  'CODE'
]);

function isSafeUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function cleanElement(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const fragment = doc.createDocumentFragment();
    Array.from(el.childNodes).forEach((child) => {
      const cleaned = cleanElement(child, doc);
      if (cleaned) fragment.appendChild(cleaned);
    });
    return fragment;
  }

  const out = doc.createElement(tag.toLowerCase());

  if (tag === 'A') {
    const href = el.getAttribute('href') || '';
    if (isSafeUrl(href)) {
      out.setAttribute('href', href);
      out.setAttribute('target', '_blank');
      out.setAttribute('rel', 'noopener noreferrer');
    }
  } else if (tag === 'IMG') {
    const src = el.getAttribute('src') || '';
    if (!isSafeUrl(src)) return null;
    out.setAttribute('src', src);
    out.setAttribute('alt', el.getAttribute('alt') || 'Minh họa bài viết');
    out.setAttribute('loading', 'lazy');
  } else if (tag === 'DIV') {
    const cls = el.getAttribute('class') || '';
    if (cls.includes('info-box')) {
      out.setAttribute('class', 'info-box');
    } else if (cls.includes('important-box')) {
      out.setAttribute('class', 'important-box');
    }
  }

  Array.from(el.childNodes).forEach((child) => {
    const cleaned = cleanElement(child, doc);
    if (cleaned) out.appendChild(cleaned);
  });

  return out;
}

export function sanitizePostHtml(rawHtml: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<[^>]+>/g, ' ').trim();
  }
  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, 'text/html');
  const outDoc = document.implementation.createHTMLDocument('');
  const wrapper = outDoc.createElement('div');

  Array.from(parsed.body.childNodes).forEach((child) => {
    const cleaned = cleanElement(child, outDoc);
    if (cleaned) wrapper.appendChild(cleaned);
  });

  return wrapper.innerHTML;
}
