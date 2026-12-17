/**
 * Takedowns in free text. Announcements and summaries name people, and someone who asked to leave the
 * timeline (overrides.json `people.redact`) leaves those too, at every build, so a sync can't bring
 * them back. It goes line by line, so the rest of an announcement reads as it did:
 * - in a list of names ("Organizan: A \| B \| C") their item goes;
 * - a talk credited to them ("Charla by X", "Charla - X", "Charla por X") keeps its title;
 * - any other line that names them goes, and so does a line with their first name alone (a bio:
 *   "Damián es Developer en…") in a text that names them in full. Empty labels left in the same
 *   paragraph go with it ("GitHub: -"), and so does a short line left between two paragraphs that
 *   were only about them (their title: "Google Developer Expert").
 * A text that doesn't name them comes back untouched.
 */

/** One person: the ways their name is written (accents, case and spacing don't matter), and their first name */
export type Redaction = { names: string[]; firstName?: string };

// Combining accents (U+0300–U+036F), built from char codes so the formatter can't inline them invisibly
const COMBINING_MARKS = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36f)}]`, "g");
const VARIANTS: Record<string, string> = {
  a: "aáàâä",
  e: "eéèêë",
  i: "iíìîï",
  o: "oóòôö",
  u: "uúùûü",
  n: "nñ",
  c: "cç",
};

/**
 * A name as a pattern that matches it in any case, with or without accents. The case is in the
 * pattern, not an `i` flag: with one, `\p{Lu}` would match lowercase letters too.
 */
const pattern = (name: string) =>
  name
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map((word) =>
      word.replace(/./gu, (char) => {
        const variants = VARIANTS[char] ?? (/\p{L}/u.test(char) ? char : "");
        return variants ? `[${variants}${variants.toUpperCase()}]` : char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
    )
    .join("\\s+");

/** A paragraph break: a blank line or a divider ("---", "\-\-\-", "***") */
const BREAK = /^\s*$|^\s*(?:\\?[-_=*—–]\s*){3,}$/;
const DIVIDER = /^\s*(?:\\?[-_=*—–]\s*){3,}$/;
/** A label with nothing after it: "Redes:", "GitHub: -", "**IG**: -" */
const EMPTY_LABEL =
  /^\s*(?:[-*>]\s+)?(?:\*\*|__)?\p{L}[\p{L} .]{0,24}(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*-?\s*(?:\*\*|__)?\s*$/u;
/** "A \| B \| C" (escaped in Meetup's Markdown) or "A | B | C", separators kept */
const LIST = /(\s+\\?\|\s+)/;
/** What comes before a credit: "… by ", "… por ", "… - ", "… \- ", "**By** " */
const CREDIT = /(?:^|\s)(?:\*\*|__)?(?:by|por)(?:\*\*|__)?:?\s*$|\s(?:\\?-|–|—)\s*$/i;
/** Markup and punctuation around a name, a handle's @ */
const TRIM = /[\s*_()[\]@,.;:!¡-]+/g;
/** A line's list marker: "- ", "* ", "3) ", "1. " */
const MARKER = /^\s*(?:[-*>]|\d+[.)])\s+/;
/** Longest line still read as their title when it sits between two paragraphs about them */
const BETWEEN = 60;

export function redactor(rules: Redaction[]) {
  const people = rules.map((rule) => ({
    names: new RegExp(`(?<!\\p{L})(?:${rule.names.map(pattern).join("|")})`, "u"),
    every: new RegExp(`(?<!\\p{L})(?:${rule.names.map(pattern).join("|")})`, "gu"),
    // Their first name alone: not followed by another surname ("Damián Pérez" is someone else)
    first: rule.firstName ? new RegExp(`(?<!\\p{L})${pattern(rule.firstName)}(?!\\p{L})(?!\\s+\\p{Lu})`, "u") : null,
  }));

  /** Whether the text names anyone taken down, in full */
  const names = (text: string) => people.some((person) => person.names.test(text));

  /** The text without the people it names in full; undefined when nothing is left */
  const redact = (text: string | undefined): string | undefined => {
    if (!text) return text;
    const named = people.filter((person) => person.names.test(text));
    if (!named.length) return text;

    const about = (line: string) =>
      named.some((person) => person.names.test(line) || (person.first?.test(line) ?? false));
    /** What's left of a piece once their names come out: nothing, when it was only that */
    const rest = (piece: string) =>
      named.reduce((value, person) => value.replace(person.every, ""), piece).replace(TRIM, "");

    const lines = text.split("\n");
    const dropped = lines.map(() => false);
    const edited = [...lines];
    lines.forEach((line, i) => {
      if (!about(line)) return;

      // A list of names: only their item goes
      const parts = line.split(LIST);
      if (parts.length >= 5) {
        const items = parts.filter((_, j) => j % 2 === 0);
        const label = items[0].match(/^.*:\s*/)?.[0] ?? "";
        const kept = items
          .map((item, j) => (j === 0 ? item.slice(label.length) : item))
          .filter((item) => !(about(item) && !rest(item)));
        if (kept.length && kept.length < items.length) {
          const separator = parts[1];
          const joined = `${label}${kept.join(separator)}`;
          if (!about(joined)) {
            edited[i] = joined;
            return;
          }
        }
      }

      // A talk credited to them: the title stays
      const at = line.search(named.find((person) => person.names.test(line))?.names ?? /$^/);
      if (at > 0) {
        const head = line.slice(0, at);
        const title = head.replace(CREDIT, "").trimEnd();
        if (CREDIT.test(head) && /[\p{L}\p{N}]/u.test(title.replace(MARKER, "")) && !rest(line.slice(at))) {
          edited[i] = title;
          return;
        }
      }

      dropped[i] = true;
    });

    // Paragraphs: runs of lines between blank lines and dividers
    const paragraphs: number[][] = [];
    let current: number[] = [];
    lines.forEach((line, i) => {
      if (BREAK.test(line)) {
        if (current.length) paragraphs.push(current);
        current = [];
      } else current.push(i);
    });
    if (current.length) paragraphs.push(current);

    for (const paragraph of paragraphs)
      if (paragraph.some((i) => dropped[i]))
        for (const i of paragraph) if (EMPTY_LABEL.test(lines[i])) dropped[i] = true;
    const gone = (paragraph: number[] | undefined) => !!paragraph && paragraph.every((i) => dropped[i]);
    paragraphs.forEach((paragraph, k) => {
      const short = paragraph.length === 1 && lines[paragraph[0]].trim().length <= BETWEEN;
      if (short && gone(paragraphs[k - 1]) && gone(paragraphs[k + 1])) dropped[paragraph[0]] = true;
    });

    // Two dividers left next to each other because what was between them went become one: the last
    const out: string[] = [];
    let divider = -1;
    let droppedSince = false;
    edited.forEach((line, i) => {
      if (dropped[i]) {
        droppedSince = true;
        return;
      }
      if (DIVIDER.test(line)) {
        if (divider >= 0 && droppedSince) out.splice(divider);
        out.push(line);
        divider = out.length - 1;
        droppedSince = false;
        return;
      }
      if (line.trim()) divider = -1;
      out.push(line);
    });

    return (
      out
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim() || undefined
    );
  };

  return { names, redact };
}
