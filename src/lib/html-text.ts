/** Decoding and tag stripping for text that comes from news feeds. */

export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&yen;/g, "¥")
    .replace(/&euro;/g, "€")
    .replace(/&pound;/g, "£")
    .replace(/&copy;/g, "©")
    .replace(/&reg;/g, "®")
    .replace(/&trade;/g, "™")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&lsquo;/g, "'")
    .replace(/&rsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function stripTags(str: string): string {
  return str
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    // Block-level tags separate words; inline ones (strong, a, em) don't
    .replace(/<\/?(p|div|br|h[1-6]|li|ul|ol|tr|td|table|blockquote|figure)\b[^>]*>/gi, " ")
    .replace(/<!--[\s\S]*?-->|<\/?[a-z][^>]*>/gi, "");
}

/**
 * Convert feed HTML to plain text. Feeds often escape their markup
 * (&lt;p&gt;), so tags have to be stripped after decoding, not only before.
 */
export function htmlToText(html: string): string {
  const text = stripTags(decodeHtmlEntities(stripTags(html)));
  // Second decode handles double-escaped text such as S&amp;amp;P
  return decodeHtmlEntities(text).replace(/\s+/g, " ").trim();
}

/** Shorten text to at most `max` characters, ending on a whole word. */
export function excerpt(text: string, max = 400): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 0 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:]+$/, "") + "…";
}
