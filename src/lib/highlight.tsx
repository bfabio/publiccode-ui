import React from "react";
import { matchRanges, queryWords } from "./searchQuery";

export function highlight(text: string, query: string): React.ReactNode {
  const ranges = matchRanges(text, queryWords(query));
  if (ranges.length === 0) return text;
  const parts: React.ReactNode[] = [];
  let pos = 0;
  for (const [start, end] of ranges) {
    if (start > pos) parts.push(text.slice(pos, start));
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    pos = end;
  }
  if (pos < text.length) parts.push(text.slice(pos));
  return <>{parts}</>;
}
