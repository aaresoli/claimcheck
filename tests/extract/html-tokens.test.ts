import { describe, expect, it } from "vitest";
import { canonicalizeHtmlEmail } from "@/lib/extract/html";
import { htmlTokens } from "@/lib/extract/html-tokens";
import { cpuTimed, random } from "../helpers";

/** What counts as a tag, a comment and text. Exact, but exponential on tags that never close, so only for short input. */
const PATTERN =
  /<!--[\s\S]*?-->|<!DOCTYPE[\s\S]*?>|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^>\s/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*\s*\/?>|[^<]+|<+/gi;

const PIECES = ["<", "<a", "</a", "<b1:x-", ">", "/>", "/", " ", "  ", "\n", "\t", "\u00a0", "=", " = ", '"', "'", "x", " href", " c=1", ' d="v"', " e='w'", ' f="a > b"', '="', "='", "<!--", "-->", "--", "<!DOCTYPE", "<!doctype html>", "<!", "<![endif]", "é", "$1"];

describe("htmlTokens", () => {
  it("gives the tokens of the pattern on random pieces of HTML", () => {
    const rand = random(7);
    let tags = 0;
    for (let i = 0; i < 60_000; i++) {
      const html = Array.from({ length: 1 + Math.floor(rand() * 16) }, () => PIECES[Math.floor(rand() * PIECES.length)]).join("");
      const tokens = htmlTokens(html);
      const expected = html.match(PATTERN) ?? [];
      if (tokens.join("\u0000") !== expected.join("\u0000")) expect(tokens, JSON.stringify(html)).toEqual(expected);
      tags += tokens.filter((t) => /^<\/?[a-z][\s\S]*>$/i.test(t)).length;
    }
    expect(tags).toBeGreaterThan(5_000);
  });

  it("loses no text", () => {
    const html = `<p class=a"b title='x > y'>Rooms from $159 <b>per night</b> < $200</p`;
    expect(htmlTokens(html).join("")).toBe(html);
  });
});

/** Inputs of the largest size the importer accepts that took seconds, or would never have finished. */
describe("importing HTML that is broken on purpose", () => {
  const SIZE = 65_536;
  const fill = (piece: string, before = "", after = "") => before + piece.repeat(Math.floor((SIZE - before.length - after.length) / piece.length)) + after;
  const cases: Record<string, string> = {
    "a tag that never closes, quoted attributes": fill(' a="b"', "<a"),
    "a tag that never closes, single-quoted attributes": fill(" a='b'", "<a"),
    "a quote that never closes": fill(' a="b', "<a"),
    "tags that never close": fill("<a "),
    "tags with a quote that never closes": fill('<a b="c '),
    "one tag and many spaces": fill(" ", "<a", "b"),
    "comments that never close": fill("<!-- "),
    "doctypes that never close": fill("<!DOCTYPE "),
    "only <": fill("<"),
    "Outlook conditions that never close": fill("<!--[if "),
    "Outlook conditions with spaces": fill(" ", "<!--[if", "]"),
    "links that never close": fill('<a href="x">'),
    "list items": fill("<li>"),
    "nested blocks": fill("<div>"),
    "hidden blocks": fill("<p hidden>"),
    "blank text between tags": fill("<b> </b>"),
    "text between tags": fill("a<b> "),
    "entities": fill("&amp;"),
    "ampersands": fill("&"),
    "spaces in text": fill(" ", "a", "b"),
    "line breaks in text": fill("\n ", "a", "b"),
  };
  for (const [name, html] of Object.entries(cases)) {
    it(`finishes in time: ${name}`, () => {
      expect(cpuTimed(() => canonicalizeHtmlEmail({ subject: "x", html })).ms).toBeLessThan(3_000);
    });
  }
});
