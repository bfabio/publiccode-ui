// Phone keyboards add a space after a picked word suggestion, and the
// search text joins its fields with spaces, so a query matched as typed
// misses every item where the word ends a field.
export function normalizeQuery(input: string): string {
  return input.trim().toLowerCase();
}

// Searches match every word anywhere in the text, so "gis open source"
// finds software that says "open source desktop GIS".
export function queryWords(input: string): string[] {
  const q = normalizeQuery(input);
  return q ? q.split(/\s+/) : [];
}

export function matchesAllWords(text: string, words: string[]): boolean {
  return words.every((w) => text.includes(w));
}

// Spans of text to mark for the query words, sorted and merged.
export function matchRanges(text: string, words: string[]): Array<[number, number]> {
  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const w of words) {
    for (let i = lower.indexOf(w); i !== -1; i = lower.indexOf(w, i + w.length)) {
      ranges.push([i, i + w.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  return merged;
}
