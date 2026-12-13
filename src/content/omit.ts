// Content wrapped in <span data-static="omit">…</span> shows on the page but is left out of
// what the build writes for search engines and AI agents (wiki/agents.md). The build removes
// it with a pattern, not an HTML parser, so it accepts only this exact form; the loader
// rejects any other use of data-static, so a slip can't leak what it was meant to hide.

/** The exact form: no other attributes, double quotes, and no <span> inside. */
const OMIT = /<span data-static="omit">(?:(?!<\/?span\b)[\s\S])*?<\/span>/g;

/** `text` without its omitted parts. */
export function omit(text: string): string {
  return text.replace(OMIT, '');
}

/**
 * Where `text` uses data-static other than in the exact form (an index into `text`), or
 * undefined if it doesn't.
 */
export function misusedOmit(text: string): number | undefined {
  const allowed = [...text.matchAll(OMIT)].map((m) => [m.index, m.index + m[0].length]);
  for (const use of text.matchAll(/data-static/gi)) {
    if (!allowed.some(([start, end]) => use.index > start && use.index < end)) return use.index;
  }
  return undefined;
}
