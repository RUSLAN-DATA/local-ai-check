const INVALID_XML_CHAR = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;
const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";

export interface XmlValidation {
  ok: boolean;
  root: string | null;
  error?: string;
}

function localName(name: string): string {
  const colon = name.indexOf(":");
  return colon === -1 ? name : name.slice(colon + 1);
}

function readName(source: string, start: number): { name: string; next: number } | null {
  const match = source.slice(start).match(/^[:A-Z_a-z\u00C0-\uFFFD][:A-Z_a-z0-9.\u00C0-\uFFFD-]*/);
  if (!match) {
    return null;
  }
  return { name: match[0], next: start + match[0].length };
}

export function validateXml(source: string): XmlValidation {
  if (INVALID_XML_CHAR.test(source)) {
    return { ok: false, root: null, error: "invalid XML character" };
  }

  let i = 0;
  const stack: string[] = [];
  let root: string | null = null;
  let seenRoot = false;

  const skipSpace = () => {
    while (i < source.length && /\s/.test(source[i] ?? "")) {
      i += 1;
    }
  };

  if (source.startsWith("<?xml")) {
    const end = source.indexOf("?>");
    if (end === -1) {
      return { ok: false, root: null, error: "unclosed XML declaration" };
    }
    i = end + 2;
  }

  while (i < source.length) {
    if (source.startsWith("<!--", i)) {
      const end = source.indexOf("-->", i + 4);
      if (end === -1) {
        return { ok: false, root: null, error: "unclosed comment" };
      }
      i = end + 3;
      continue;
    }
    if (source.startsWith("<![CDATA[", i)) {
      if (stack.length === 0) {
        return { ok: false, root: null, error: "CDATA outside root" };
      }
      const end = source.indexOf("]]>", i + 9);
      if (end === -1) {
        return { ok: false, root: null, error: "unclosed CDATA" };
      }
      i = end + 3;
      continue;
    }
    if (source.startsWith("<?", i)) {
      const end = source.indexOf("?>", i + 2);
      if (end === -1) {
        return { ok: false, root: null, error: "unclosed processing instruction" };
      }
      i = end + 2;
      continue;
    }
    if (source[i] !== "<") {
      if (stack.length === 0 && source[i]?.trim()) {
        return { ok: false, root: null, error: "text outside root" };
      }
      i += 1;
      continue;
    }

    if (source.startsWith("</", i)) {
      i += 2;
      const parsed = readName(source, i);
      if (!parsed) {
        return { ok: false, root: null, error: "invalid closing tag" };
      }
      i = parsed.next;
      skipSpace();
      if (source[i] !== ">") {
        return { ok: false, root: null, error: "invalid closing tag" };
      }
      i += 1;
      const expected = stack.pop();
      if (!expected || localName(expected) !== localName(parsed.name)) {
        return { ok: false, root: null, error: "wrong nesting" };
      }
      continue;
    }

    i += 1;
    const parsed = readName(source, i);
    if (!parsed) {
      return { ok: false, root: null, error: "invalid opening tag" };
    }
    i = parsed.next;
    let selfClosing = false;
    let xmlns: string | null = null;

    while (i < source.length) {
      skipSpace();
      if (source.startsWith("/>", i)) {
        selfClosing = true;
        i += 2;
        break;
      }
      if (source[i] === ">") {
        i += 1;
        break;
      }
      const attr = readName(source, i);
      if (!attr) {
        return { ok: false, root: null, error: "invalid attribute" };
      }
      i = attr.next;
      skipSpace();
      if (source[i] !== "=") {
        return { ok: false, root: null, error: "invalid attribute" };
      }
      i += 1;
      skipSpace();
      const quote = source[i];
      if (quote !== '"' && quote !== "'") {
        return { ok: false, root: null, error: "unquoted attribute" };
      }
      i += 1;
      const end = source.indexOf(quote, i);
      if (end === -1) {
        return { ok: false, root: null, error: "unclosed attribute" };
      }
      if (attr.name === "xmlns" || attr.name.endsWith(":xmlns") || attr.name === "xmlns:xsi") {
        if (attr.name === "xmlns") {
          xmlns = source.slice(i, end);
        }
      }
      i = end + 1;
      if (i >= source.length) {
        return { ok: false, root: null, error: "unclosed element" };
      }
    }

    if (stack.length === 0) {
      if (seenRoot) {
        return { ok: false, root: null, error: "multiple root elements" };
      }
      seenRoot = true;
      root = localName(parsed.name);
      if (xmlns && xmlns !== SITEMAP_NS) {
        return { ok: false, root, error: "unexpected sitemap namespace" };
      }
    }

    if (!selfClosing) {
      stack.push(parsed.name);
    }
  }

  if (stack.length > 0) {
    return { ok: false, root, error: "unclosed element" };
  }
  if (!root) {
    return { ok: false, root: null, error: "missing root element" };
  }
  return { ok: true, root };
}

export function isSitemapRoot(root: string | null): boolean {
  return root === "urlset" || root === "sitemapindex";
}
