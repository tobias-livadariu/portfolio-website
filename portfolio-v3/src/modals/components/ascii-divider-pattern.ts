import { modalHeaderArt } from "./modal-header-art.generated";

// Adapted from the ASCII Art Archive's chain, chevrons, linked diamonds
// and paired rings. The 13-column repeats share a 17-cell pitch.
// https://www.asciiart.eu/ascii-dividers/gallery/multi
// https://www.asciiart.eu/art-and-design/dividers
const patterns = {
  about: ["    .-=-.    ", "=-={{{O}}}=-=", "    '-=-'    "],
  resume: ["    << >>    ", "---<<-O->>---", "    << >>    "],
  portfolio: ["  /\\     /\\  ", "-/--\\-O-/--\\-", "  \\/     \\/  "],
  contact: ["  .=.   .=.  ", "-( * )-( * )-", "  '='   '='  "],
};

function dividerForTitle(name: keyof typeof patterns) {
  const glyphs = modalHeaderArt[name].wide.join("").replaceAll(" ", "");
  const counts = new Map<string, number>();
  for (const glyph of glyphs) counts.set(glyph, (counts.get(glyph) ?? 0) + 1);
  const ranked = [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([glyph]) => glyph);
  const core = ranked[0];
  const accent = ranked.find((g) => g !== core && "o+8#".includes(g)) ?? core;
  const low = counts.has(".") ? "." : " ";
  const high = counts.has("'") ? "'" : low;
  const ink: Record<string, string> = {
    " ": " ",
    ".": low,
    "'": high,
    "-": low,
    "=": accent,
    "<": accent,
    ">": accent,
    "(": counts.has("d") ? "d" : accent,
    ")": counts.has("b") ? "b" : accent,
    "*": core,
  };
  return patterns[name].map((line) =>
    Array.from(line, (g) => ink[g] ?? core).join(""),
  );
}

export const modalDividers = {
  about: dividerForTitle("about"),
  resume: dividerForTitle("resume"),
  portfolio: dividerForTitle("portfolio"),
  contact: dividerForTitle("contact"),
};
