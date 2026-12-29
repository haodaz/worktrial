// Text helpers shared by the checks. Kept tiny and free of model calls so they are easy to test.

// Make two pieces of text comparable: same case, same quote marks and dashes, no Markdown
// emphasis marks, single spaces. Nothing else is forgiven: words and numbers must match.
export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[‘’‚′`]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/ /g, ' ')
    .replace(/[*_#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export const contains = (haystack, needle) => {
  const n = normalize(needle);
  return n.length > 0 && normalize(haystack).includes(n);
};
