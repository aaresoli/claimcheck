/**
 * Splits HTML into comments, doctypes, tags, text and stray "<", in one pass whose time grows with the length of the input.
 *
 * It gives exactly the tokens of this pattern, which says what counts as a tag:
 *
 *   <!--[\s\S]*?-->|<!DOCTYPE[\s\S]*?>|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^>\s/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>|[^<]+|<+
 *
 * The pattern itself can't be used: a quoted value can also be read as an unquoted one, so on a tag that never closes the
 * engine tries every combination, and each further attribute doubles the time (22 attributes took 0.3 s, 40 would take a
 * day). Whether the rest of a tag can be read from some position doesn't depend on how that position was reached, so each
 * position is tried once here. tests/extract/html-tokens.test.ts compares the two on random input.
 */
const TAG_START = /<\/?[a-zA-Z][a-zA-Z0-9:-]*/y;
const ATTRIBUTE_NAME = /\s+[^>\s/=]+/y;
const EQUALS = /\s*=\s*/y;
const UNQUOTED = /[^\s>]+/y;
const TAG_END = /\s*\/?>/y;
const DOCTYPE = /<!DOCTYPE/iy;

export function htmlTokens(html: string): string[] {
  /** Where `re` stops matching when it starts at `at`, or -1. */
  const after = (re: RegExp, at: number) => {
    re.lastIndex = at;
    return re.test(html) ? re.lastIndex : -1;
  };
  /** `html.indexOf`, without a search to the end of the input when `what` isn't there: many tags may ask for it. */
  const lastAt = new Map<string, number>();
  const find = (what: string, at: number) => {
    let last = lastAt.get(what);
    if (last === undefined) lastAt.set(what, (last = html.lastIndexOf(what)));
    return last < at ? -1 : html.indexOf(what, at);
  };

  /** Positions from which the rest of a tag was already looked for: every one that is met again had failed. */
  const tried = new Set<number>();
  /** The end of the tag whose name ends at `from`, or -1. Reads as many attributes as it can, quoted values first. */
  const tagEnd = (from: number): number => {
    const next = [from];
    while (next.length) {
      const at = next.pop()!;
      if (at < 0) {
        // Every way to read one more attribute here failed: the tag has to end.
        const end = after(TAG_END, -at);
        if (end >= 0) return end;
        continue;
      }
      if (tried.has(at)) continue;
      tried.add(at);
      next.push(-at);
      const name = after(ATTRIBUTE_NAME, at);
      if (name < 0) continue;
      const value = after(EQUALS, name);
      if (value < 0) {
        next.push(name);
        continue;
      }
      const unquoted = after(UNQUOTED, value);
      if (unquoted >= 0) next.push(unquoted);
      const quote = html[value];
      if (quote === '"' || quote === "'") {
        const close = find(quote, value + 1);
        if (close >= 0) next.push(close + 1);
      }
    }
    return -1;
  };

  const tokens: string[] = [];
  let at = 0;
  while (at < html.length) {
    let end = -1;
    if (html[at] !== "<") {
      const open = html.indexOf("<", at);
      end = open < 0 ? html.length : open;
    } else {
      if (html.startsWith("<!--", at)) {
        const close = find("-->", at + 4);
        if (close >= 0) end = close + 3;
      } else if (after(DOCTYPE, at) >= 0) {
        const close = find(">", at + 9);
        if (close >= 0) end = close + 1;
      } else {
        const name = after(TAG_START, at);
        if (name >= 0) end = tagEnd(name);
      }
      if (end < 0) {
        end = at;
        while (html[end] === "<") end++;
      }
    }
    tokens.push(html.slice(at, end));
    at = end;
  }
  return tokens;
}
