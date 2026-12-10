import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { readSoftwareConfig, withActivityConfig } from "../lib/activityStore";
import { loadSearchIndex, type SearchItem } from "../lib/searchIndex";
import { highlight } from "../lib/highlight";
import { matchesAllWords, normalizeQuery, queryWords } from "../lib/searchQuery";

function rankMatch(item: SearchItem, q: string): number {
  if (item.nameLower === q) return 3;
  if (item.nameLower.startsWith(q)) return 2;
  if (item.nameLower.includes(q)) return 1;
  return 0;
}

interface SearchBoxProps {
  indexUrl: string;
  base: string;
  placeholder?: string;
  clearLabel?: string;
  loadingLabel?: string;
  value?: string;
  onChange?: (value: string) => void;
}

const MAX_SUGGESTIONS = 7;

const suggestionId = (index: number) => `search-suggestion-${index}`;

const isPlainPress = (e: React.MouseEvent) =>
  e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;

export const SearchBox: React.FC<SearchBoxProps> = ({ indexUrl, base, placeholder = "Search...", clearLabel = "Clear search", loadingLabel = "Loading", value, onChange }) => {
  const [internalValue, setInternalValue] = useState("");
  const inputValue = value ?? internalValue;
  const update = useCallback((v: string) => {
    if (onChange) onChange(v);
    else setInternalValue(v);
  }, [onChange]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [navigating, setNavigating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<SearchItem[]>([]);
  const requested = useRef(false);
  // The index is fetched on first focus or input rather than shipped
  // in the page, so the box hydrates before the catalog arrives.
  const loadItems = useCallback(() => {
    if (requested.current) return;
    requested.current = true;
    loadSearchIndex(indexUrl).then((loaded) => {
      if (loaded) setItems(loaded);
      else requested.current = false;
    });
  }, [indexUrl]);
  // Hydration preserves the DOM value, but a later render uses React state.
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    if (value === undefined) update(input.value);
    // A field focused before hydration fires no focus event.
    if (document.activeElement === input) {
      loadItems();
      setShowSuggestions(true);
    }
  }, [loadItems, update, value]);

  // Going back restores the page from the back/forward cache with the state
  // it had while leaving, so the field would stay disabled behind the spinner.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setNavigating(false);
      setShowSuggestions(false);
      setSelectedIdx(-1);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const softwareHref = useCallback((id: string) =>
    withActivityConfig(`${base}/software/${id}/`, readSoftwareConfig(id)),
  [base]);

  const suggestions = useMemo(() => {
    const q = normalizeQuery(inputValue);
    if (q.length < 2) return [];
    const words = queryWords(q);
    const top: Array<{ item: SearchItem; rank: number }> = [];

    for (const item of items) {
      if (!matchesAllWords(item.searchText, words)) continue;

      const match = { item, rank: rankMatch(item, q) };
      const index = top.findIndex((entry) =>
        match.rank > entry.rank ||
        (match.rank === entry.rank && item.name.localeCompare(entry.item.name) < 0)
      );

      if (index === -1) top.push(match);
      else top.splice(index, 0, match);
      if (top.length > MAX_SUGGESTIONS) top.length = MAX_SUGGESTIONS;
    }

    return top.map((entry) => entry.item);
  }, [inputValue, items]);

  const listOpen = showSuggestions && suggestions.length > 0;

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Keys pressed while an input method composes text belong to it.
    // Safari reports the confirming Enter after compositionend, with keyCode 229.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Escape") {
      // The first Escape only closes the list, so the browser must not clear the field.
      if (listOpen) {
        e.preventDefault();
        setShowSuggestions(false);
        setSelectedIdx(-1);
      } else {
        update("");
      }
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (selectedIdx >= 0 && suggestions.length > 0) {
        setNavigating(true);
        window.location.href = softwareHref(suggestions[selectedIdx].id);
      } else if (inputValue.trim()) {
        setNavigating(true);
        window.location.href = `${base}/software/?q=${encodeURIComponent(inputValue.trim())}`;
      }
      return;
    }
    if (suggestions.length === 0) return;
    // The arrows reopen a list closed with Escape.
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setShowSuggestions(true);
      setSelectedIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setShowSuggestions(true);
      setSelectedIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
    }
  }, [listOpen, suggestions, selectedIdx, base, inputValue, update, softwareHref]);

  const activeOption = listOpen && selectedIdx >= 0 && selectedIdx < suggestions.length
    ? suggestionId(selectedIdx)
    : undefined;

  return (
    <search className="catalog-search">
      <input
        ref={inputRef}
        type="search"
        name="q"
        autoComplete="off"
        value={inputValue}
        disabled={navigating}
        // eslint-disable-next-line jsx-a11y/no-autofocus -- the home page exists to be searched, so the field takes focus on load
        autoFocus
        onChange={(e) => { loadItems(); update(e.target.value); setShowSuggestions(true); setSelectedIdx(-1); }}
        onKeyDown={handleKeyDown}
        onFocus={() => { loadItems(); setShowSuggestions(true); }}
        onClick={() => setShowSuggestions(true)}
        onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={listOpen}
        aria-autocomplete="list"
        aria-controls="search-suggestions"
        aria-activedescendant={activeOption}
        style={navigating ? { opacity: 0.6, cursor: "wait" } : undefined}
      />
      {inputValue && !navigating && (
        <button
          type="button"
          className="search-clear"
          aria-label={clearLabel}
          onClick={() => { update(""); setSelectedIdx(-1); inputRef.current?.focus(); }}
        >
          <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
        </button>
      )}
      {navigating && (
        <>
          <style>{"@keyframes search-spin { to { transform: rotate(360deg) } }"}</style>
          <span
            aria-label={loadingLabel}
            style={{
              position: "absolute",
              right: 12,
              top: "50%",
              marginTop: -8,
              width: 16,
              height: 16,
              border: "2px solid currentColor",
              borderRightColor: "transparent",
              borderRadius: "50%",
              animation: "search-spin 0.6s linear infinite",
            }}
          />
        </>
      )}
      {listOpen && (
        <ul id="search-suggestions" role="listbox" className="suggestions">
          {suggestions.map((s, i) => (
            <li
              key={s.id}
              id={suggestionId(i)}
              role="option"
              aria-selected={i === selectedIdx}
              className={i === selectedIdx ? "selected" : ""}
              // Keep focus in the field so the list stays open for the other gestures.
              onMouseDown={(e) => {
                e.preventDefault();
                if (isPlainPress(e)) window.location.href = softwareHref(s.id);
              }}
              onMouseEnter={() => setSelectedIdx(i)}
            >
              <a
                href={softwareHref(s.id)}
                tabIndex={-1}
                style={{ display: "contents", color: "inherit", textDecoration: "none" }}
                onClick={(e) => { if (isPlainPress(e)) e.preventDefault(); }}
              >
                <span className={`suggestion-thumb image-shell ${s.logo ? 'image-loading' : ''}`}>
                  <span className="logo-placeholder" aria-hidden="true">{s.name.charAt(0).toUpperCase()}</span>
                  {s.logo && <img className="image-fallback" src={s.logo} data-fallback={s.logoFallback ?? undefined} alt="" />}
                </span>
                <span className="suggestion-text">
                  <strong>{highlight(s.name, inputValue.trim())}</strong>{" "}
                  <span className="suggestion-desc" lang={s.lang}>{s.shortDescription}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </search>
  );
};
