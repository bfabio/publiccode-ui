import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleInfo, faDownload, faFilter, faGavel, faHourglassHalf, faList, faPencil, faRotateLeft, faSort, faSortDown, faSortUp, faTable, faXmark } from "@fortawesome/free-solid-svg-icons";
import { faCalendar } from "@fortawesome/free-regular-svg-icons";
import { formatDate, relativeDate } from "../lib/date.js";
import { computeActivityScore, DIMENSION_ORDER, type DimensionKey } from "../lib/activityScore";
import { sortByScores, sortItems, type SortBy, type SortDirection } from "../lib/sortSoftware";
import { toCsv } from "../lib/csv";
import { useActivityConfigs, useActivityDebugVisibility } from "../lib/useActivityConfig";
import { withActivityConfig } from "../lib/activityStore";
import type { SoftwareActivity, CatalogStats } from "../types/analysis";
import { LABELS as ACTIVITY_LABELS } from "../lib/activityLabels";
import { ActivityWeightsWidget } from "./ActivityWeightsWidget";
import { catalogFlag } from "../lib/catalogFlags";
import { catalogSearchText } from "../lib/catalogSearch";
import { normalizeQuery } from "../lib/searchQuery";
import { filterOptions } from "../lib/filterOptions";
import { hasTextSelection, ROW_NAVIGATION_DELAY_MS, rowClickAction } from "../lib/rowClick";
import { viewportShift } from "../lib/viewportClamp";

function highlight(text: string, query: string) {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return <>{text.slice(0, idx)}<mark>{text.slice(idx, idx + query.length)}</mark>{text.slice(idx + query.length)}</>;
}

// Layout effects warn during the server render; on the client they
// apply the URL before the first paint, so a filtered link shows no
// flash of the unfiltered list after hydration
const useClientLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const writeParams = (params: Record<string, string>) => {
  const url = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) url.set(k, v);
  }
  const qs = url.toString();
  history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
};

interface SoftwareItem {
  id: string;
  name: string;
  shortDescription: string;
  lang?: string;
  categories: string[];
  releaseDate: string;
  license: { id: string; url: string | null; parts?: { text: string; url: string | null }[] } | null;
  logo: string | null;
  logoFallback: string | null;
  developmentStatus: string;
  softwareType: string;
  intendedAudience: string[];
  catalogSlug: string | null;
  catalogName: string | null;
  catalogId: string;
  activity: SoftwareActivity | null;
}

interface CatalogInfo {
  id: string;
  name: string;
  slug: string;
}

interface Labels {
  allCategories: string;
  allStatuses: string;
  allAudiences: string;
  allCatalogs?: string;
  sortNameAsc: string;
  sortNameDesc: string;
  sortReleaseDesc: string;
  sortReleaseAsc: string;
  sortActivityDesc?: string;
  sortActivityAsc?: string;
  sortRelevance?: string;
  results: string;
  noResults: string;
  clearFilters: string;
  allTypes: string;
  searchPlaceholder: string;
  clearSearch?: string;
  filters: string;
  sortBy: string;
  showMore: string;
  hasActivityData?: string;
  activityScore?: string;
  activityScorePending?: string;
  activityScoreUnsupported?: string;
  activityScoreScope?: string;
  activityCapDisabled?: string;
  activityCustomWeights?: string;
  activityDataCompleteness?: string;
  viewList?: string;
  viewTable?: string;
  colName?: string;
  colCatalog?: string;
  colPage?: string;
  exportCsv?: string;
  statuses?: Record<string, string>;
  types?: Record<string, string>;
}

const INITIAL_VISIBLE_ITEMS = 80;

type ListSortBy = SortBy | `dim_${DimensionKey}_${SortDirection}`;
type TableColumn = "name" | "total" | DimensionKey;

const tableSortsFor = (col: TableColumn): [ListSortBy, ListSortBy] => {
  if (col === "name") return ["name_asc", "name_desc"];
  if (col === "total") return ["activity_desc", "activity_asc"];
  return [`dim_${col}_desc`, `dim_${col}_asc`];
};

export const SoftwareList: React.FC<{ items: SoftwareItem[]; base: string; labels?: Labels; locale?: string; catalogs?: CatalogInfo[]; statsByCatalog?: Record<string, CatalogStats>; globalStats?: CatalogStats | null; title?: string }> = ({ items, base, labels, locale = 'en', catalogs, statsByCatalog = {}, globalStats, title }) => {
  const { configFor, hasOverride, ready: activityConfigReady, setWeightFor, setSplitFor, setIssueModeFor, setXmaxModeFor, resetFor } = useActivityConfigs();
  const { enabled: debugEnabled } = useActivityDebugVisibility();
  const l = labels ?? { allCategories: "All categories", allStatuses: "All statuses", allAudiences: "All audiences", sortNameAsc: "Name A-Z", sortNameDesc: "Name Z-A", sortReleaseDesc: "Newest release", sortReleaseAsc: "Oldest release", results: "results", noResults: "No software found", clearFilters: "Clear filters", allTypes: "All types", searchPlaceholder: "Search software...", filters: "Filters", sortBy: "Sort by", showMore: "Show more" };
  const weightLabels = ACTIVITY_LABELS[locale === "it" ? "it" : "en"];
  // The static page is built without a query string, so every filter
  // starts empty to hydrate the server HTML; the URL is applied below
  const [inputValue, setInputValue] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<ListSortBy | "">("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [softwareType, setSoftwareType] = useState("");
  const [audience, setAudience] = useState("");
  const [catalog, setCatalog] = useState("");
  const [onlyActivity, setOnlyActivity] = useState(false);
  const [view, setView] = useState<"list" | "table">("list");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [urlApplied, setUrlApplied] = useState(false);
  useClientLayoutEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const param = (key: string) => params.get(key) ?? "";
    // Text typed into the static field before hydration wins over the URL
    const q = searchRef.current?.value || param("q");
    setInputValue(q);
    setQuery(q);
    setSortBy(param("sort_by") as ListSortBy | "");
    setCategory(param("category"));
    setStatus(param("status"));
    setSoftwareType(param("type"));
    setAudience(param("audience"));
    setCatalog(param("catalog"));
    setOnlyActivity(param("activity") === "1");
    setView(param("view") === "table" ? "table" : "list");
    setFiltersOpen(["category", "status", "type", "audience", "catalog"].some((key) => param(key)) || param("activity") === "1");
    setUrlApplied(true);
  }, []);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_ITEMS);
  const [openScoreId, setOpenScoreId] = useState<string | null>(null);
  const [dataInfoOpen, setDataInfoOpen] = useState(false);
  // SSG bakes absolute dates; relative wording renders only after
  // hydration so the first client render matches the server HTML
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const pendingRowNavigation = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pendingRowNavigation.current), []);
  const searchQuery = query.trim();
  const deferredQuery = useDeferredValue(searchQuery);
  const defaultSort: ListSortBy = view === "table" ? "activity_desc" : "release_date_desc";
  const effectiveSort: ListSortBy = sortBy || defaultSort;
  // While a query is active, relevance leads and the picked order only
  // breaks ties, so every option advertises the pair
  const sortOption = (label: string) => deferredQuery ? `${l.sortRelevance ?? "Relevance"}, ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;

  useEffect(() => {
    const id = setTimeout(() => setQuery(inputValue), 150);
    return () => clearTimeout(id);
  }, [inputValue]);

  useEffect(() => {
    if (!urlApplied) return;
    writeParams({ q: searchQuery, category, status, type: softwareType, audience, catalog, activity: onlyActivity ? "1" : "", sort_by: sortBy && sortBy !== defaultSort ? sortBy : "", view: view === "table" ? "table" : "" });
  }, [urlApplied, searchQuery, category, status, softwareType, audience, catalog, onlyActivity, sortBy, defaultSort, view]);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_ITEMS);
  }, [deferredQuery, category, status, softwareType, audience, catalog, onlyActivity, effectiveSort]);

  // Each theme anchors the panel to the score differently, so move it
  // back inside the viewport when it opens or the window is resized. The
  // pointer moves the other way to keep pointing at the score.
  useClientLayoutEffect(() => {
    if (!openScoreId) return;
    const place = () => {
      const panel = document.getElementById(`activity-score-${openScoreId}`);
      if (!panel) return;
      const pointer = panel.querySelector<SVGElement>(".activity-score-pointer");
      panel.style.translate = "";
      if (pointer) pointer.style.translate = "";
      const rect = panel.getBoundingClientRect();
      const shift = viewportShift(rect.left, rect.width, document.documentElement.clientWidth);
      if (shift === 0) return;
      panel.style.translate = `${shift}px 0`;
      if (pointer) pointer.style.translate = `${-shift}px 0`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [openScoreId]);

  useEffect(() => {
    if (!openScoreId) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".activity-score-panel, .activity-custom-toggle")) setOpenScoreId(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenScoreId(null);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [openScoreId]);

  useEffect(() => {
    if (!urlApplied) return;
    document.documentElement.dataset.catalogView = view;
    document.documentElement.dataset.catalogHydrated = "1";
  }, [urlApplied, view]);

  useEffect(() => {
    if (!dataInfoOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest(".catalog-data-completeness-panel, .catalog-data-completeness-toggle")) setDataInfoOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDataInfoOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [dataInfoOpen]);

  const allCategories = useMemo(() => [...new Set(items.flatMap((i) => i.categories))].sort(), [items]);
  const allStatuses = useMemo(() => filterOptions([...new Set(items.map((i) => i.developmentStatus).filter(Boolean))], l.statuses, locale), [items, l.statuses, locale]);
  const allTypes = useMemo(() => filterOptions([...new Set(items.map((i) => i.softwareType).filter(Boolean))], l.types, locale), [items, l.types, locale]);
  const allAudiences = useMemo(() => [...new Set(items.flatMap((i) => i.intendedAudience))].sort(), [items]);
  const incompleteDataCount = useMemo(() => items.filter((item) => {
    if (!item.activity) return true;
    const result = computeActivityScore(item.activity, globalStats ?? statsByCatalog[item.catalogId] ?? null, configFor(item.id));
    return result.score100 === null;
  }).length, [items, globalStats, statsByCatalog, configFor]);
  const incompleteDataPercentage = items.length === 0 ? 0 : Math.round((incompleteDataCount / items.length) * 100);
  const incompleteDataSummary = (l.activityDataCompleteness ?? "{total} total - {missing} have missing data = {percentage}%")
    .replace("{total}", items.length.toLocaleString(locale))
    .replace("{missing}", incompleteDataCount.toLocaleString(locale))
    .replace("{percentage}", String(incompleteDataPercentage));

  const searchTexts = useMemo(() => new Map(items.map((i) => [i, catalogSearchText(i)])), [items]);

  const filtered = useMemo(() => {
    let result = items;
    if (deferredQuery) {
      const q = normalizeQuery(deferredQuery);
      result = result.filter((i) => searchTexts.get(i)?.includes(q));
    }
    if (category) result = result.filter((i) => i.categories.includes(category));
    if (status) result = result.filter((i) => i.developmentStatus === status);
    if (softwareType) result = result.filter((i) => i.softwareType === softwareType);
    if (audience) result = result.filter((i) => i.intendedAudience.includes(audience));
    if (catalog) result = result.filter((i) => i.catalogSlug === catalog);
    if (onlyActivity) result = result.filter((i) => i.activity != null);
    return result;
  }, [items, searchTexts, deferredQuery, category, status, softwareType, audience, catalog, onlyActivity]);

  const anyActivity = useMemo(() => items.some((i) => i.activity != null), [items]);

  const activityScores = useMemo(() => {
    if (effectiveSort !== "activity_desc" && effectiveSort !== "activity_asc") return undefined;
    const scores = new Map<string, number | null>();
    for (const i of items) {
      if (i.activity) {
        scores.set(i.id, computeActivityScore(i.activity, globalStats ?? statsByCatalog[i.catalogId] ?? null, configFor(i.id)).score100);
      }
    }
    return scores;
  }, [effectiveSort, items, statsByCatalog, globalStats, configFor]);

  const dimensionScores = useMemo(() => {
    if (!effectiveSort.startsWith("dim_")) return undefined;
    const key = effectiveSort.slice(4, effectiveSort.lastIndexOf("_")) as DimensionKey;
    const scores = new Map<string, number | null>();
    for (const i of items) {
      if (i.activity) {
        const dim = computeActivityScore(i.activity, globalStats ?? statsByCatalog[i.catalogId] ?? null, configFor(i.id))
          .dimensions.find((d) => d.key === key);
        scores.set(i.id, dim && dim.present && dim.normalized !== null ? dim.contribution : null);
      }
    }
    return scores;
  }, [effectiveSort, items, statsByCatalog, globalStats, configFor]);

  const sorted = useMemo(() => {
    if (effectiveSort.startsWith("dim_")) {
      return dimensionScores ? sortByScores(filtered, dimensionScores, effectiveSort.endsWith("_asc") ? "asc" : "desc", deferredQuery) : filtered;
    }
    return sortItems(filtered, effectiveSort as SortBy, activityScores, deferredQuery, view === "list");
  }, [filtered, effectiveSort, deferredQuery, activityScores, dimensionScores, view]);

  const visibleItems = useMemo(() => sorted.slice(0, visibleCount), [sorted, visibleCount]);

  const tableSortDirection = (col: TableColumn): "ascending" | "descending" | undefined => {
    const [primary, secondary] = tableSortsFor(col);
    if (effectiveSort !== primary && effectiveSort !== secondary) return undefined;
    return effectiveSort.endsWith("_asc") ? "ascending" : "descending";
  };
  const toggleTableSort = (col: TableColumn) => {
    const [primary, secondary] = tableSortsFor(col);
    setSortBy(effectiveSort === primary ? secondary : primary);
  };
  const switchView = (next: "list" | "table") => {
    if (next === "list" && sortBy.startsWith("dim_")) setSortBy("");
    if (next === "table" && sortBy.startsWith("release_date")) setSortBy("");
    setView(next);
  };
  const activeFilterCount =
    [category, status, softwareType, audience, catalog].filter(Boolean).length + (onlyActivity ? 1 : 0);
  const hasActiveCriteria = Boolean(searchQuery) || activeFilterCount > 0;
  const clearAll = () => {
    setInputValue(""); setQuery(""); setCategory(""); setStatus(""); setSoftwareType(""); setAudience(""); setCatalog(""); setOnlyActivity(false);
  };
  const noResults = (
    <p className="no-results">
      {l.noResults}
      {hasActiveCriteria && <button type="button" className="clear-filters" onClick={clearAll}>{l.clearFilters}</button>}
    </p>
  );
  const exportTableCsv = () => {
    // Names are not unique, so every row carries the page it stands for
    // and, when the list spans several catalogs, the catalog it comes from.
    const withCatalog = Boolean(catalogs);
    const header = [
      l.colName ?? "Name",
      ...(withCatalog ? [l.colCatalog ?? "Catalog"] : []),
      l.colPage ?? "Page",
      l.activityScore ?? "Activity score",
      ...DIMENSION_ORDER.map((key) => weightLabels.dim[key]),
    ];
    const rows = sorted.map((item) => {
      const v = item.activity
        ? computeActivityScore(item.activity, globalStats ?? statsByCatalog[item.catalogId] ?? null, configFor(item.id))
        : null;
      const customConfig = activityConfigReady && hasOverride(item.id) ? configFor(item.id) : null;
      const page = new URL(withActivityConfig(`${base}/software/${item.id}/`, customConfig), window.location.href).href;
      return [
        item.name,
        ...(withCatalog ? [item.catalogName] : []),
        page,
        v && v.score100 !== null ? Math.round(v.score100) : null,
        ...DIMENSION_ORDER.map((key) => {
          const dim = v?.dimensions.find((d) => d.key === key);
          return dim && dim.present && dim.normalized !== null ? Math.round(dim.contribution) : null;
        }),
      ];
    });
    const blob = new Blob([toCsv([header, ...rows])], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "software-catalog.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const handleRowClick = (e: React.MouseEvent<HTMLTableRowElement>, href: string) => {
    window.clearTimeout(pendingRowNavigation.current);
    const action = rowClickAction({
      button: e.button,
      detail: e.detail,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      insideLink: (e.target as Element).closest("a") !== null,
      hasSelection: hasTextSelection(window.getSelection()),
    });
    if (action === "new-tab") {
      window.open(href, "_blank", "noopener");
    } else if (action === "same-tab") {
      pendingRowNavigation.current = window.setTimeout(() => {
        if (!hasTextSelection(window.getSelection())) window.location.assign(href);
      }, ROW_NAVIGATION_DELAY_MS);
    }
  };
  const sortableHeader = (col: TableColumn, label: string) => {
    const direction = tableSortDirection(col);
    return (
      <th aria-sort={direction} className={col === "name" ? undefined : "catalog-table-score"}>
        <button type="button" onClick={() => toggleTableSort(col)}>
          {label}
          <FontAwesomeIcon icon={direction === "ascending" ? faSortUp : direction === "descending" ? faSortDown : faSort} aria-hidden="true" />
        </button>
      </th>
    );
  };

  const viewToggle = (
    <div className="view-toggle" role="group" aria-label={`${l.viewList ?? "List view"} / ${l.viewTable ?? "Table view"}`}>
      <button type="button" className={view === "list" ? "is-active" : undefined} onClick={() => switchView("list")} aria-pressed={view === "list"} aria-label={l.viewList ?? "List view"} title={l.viewList ?? "List view"}>
        <FontAwesomeIcon icon={faList} />
      </button>
      <button type="button" className={view === "table" ? "is-active" : undefined} onClick={() => switchView("table")} aria-pressed={view === "table"} aria-label={l.viewTable ?? "Table view"} title={l.viewTable ?? "Table view"}>
        <FontAwesomeIcon icon={faTable} />
      </button>
    </div>
  );

  return (
    <>
      <div className="catalog-header">
        {title && <h1>{title}</h1>}
        {viewToggle}
      </div>
      <div className="catalog-search">
        <input
          ref={searchRef}
          type="search"
          name="q"
          autoComplete="off"
          value={inputValue}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the catalog page exists to be searched, so the field takes focus on load
          autoFocus
          onChange={(e) => setInputValue(e.target.value)}
          placeholder={l.searchPlaceholder}
          aria-label={l.searchPlaceholder}
        />
        {inputValue && (
          <button
            type="button"
            className="search-clear"
            aria-label={l.clearSearch ?? "Clear search"}
            onClick={() => { setInputValue(""); searchRef.current?.focus(); }}
          >
            <FontAwesomeIcon icon={faXmark} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="catalog-toolbar">
        {view === "list" && (
          <label className="sort-control">
            <span>{l.sortBy}</span>
            <select name="sort_by" value={effectiveSort} onChange={(e) => setSortBy(e.target.value as ListSortBy)}>
              <option value="release_date_desc">{sortOption(l.sortReleaseDesc)}</option>
              <option value="release_date_asc">{sortOption(l.sortReleaseAsc)}</option>
              <option value="name_asc">{sortOption(l.sortNameAsc)}</option>
              <option value="name_desc">{sortOption(l.sortNameDesc)}</option>
              {anyActivity && <option value="activity_desc">{sortOption(l.sortActivityDesc ?? "Highest activity score")}</option>}
              {anyActivity && <option value="activity_asc">{sortOption(l.sortActivityAsc ?? "Lowest activity score")}</option>}
            </select>
          </label>
        )}
        <button
          type="button"
          className="filters-toggle"
          onClick={() => setFiltersOpen((open) => !open)}
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
        >
          <FontAwesomeIcon icon={faFilter} aria-hidden="true" /> {l.filters}
          {activeFilterCount > 0 && <span className="filters-active-count">{activeFilterCount}</span>}
        </button>
        <output className="catalog-result-count" aria-label={`${sorted.length} ${l.results}`}>
          {sorted.length} {l.results}
          <button
            type="button"
            className="catalog-data-completeness-toggle"
            onClick={() => setDataInfoOpen((open) => !open)}
            aria-expanded={dataInfoOpen}
            aria-controls="catalog-data-completeness-panel"
            aria-label={incompleteDataSummary}
          >
            <FontAwesomeIcon className="catalog-data-completeness" icon={faCircleInfo} aria-hidden="true" />
          </button>
          {dataInfoOpen && (
            <span className="catalog-data-completeness-panel" id="catalog-data-completeness-panel">
              {incompleteDataSummary}
            </span>
          )}
        </output>
      </div>

      {filtersOpen && (
      <div className="catalog-filters" id="catalog-filters" role="group" aria-label={l.filters}>
        {catalogs && (
          <select name="catalog" aria-label={l.allCatalogs ?? "All catalogs"} value={catalog} onChange={(e) => setCatalog(e.target.value)}>
            <option value="">{l.allCatalogs ?? "All catalogs"}</option>
            {catalogs.map((c) => <option key={c.id} value={c.slug}>{[catalogFlag(c.slug), c.name].filter(Boolean).join(" ")}</option>)}
          </select>
        )}
        <select name="category" aria-label={l.allCategories} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">{l.allCategories}</option>
          {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select name="status" aria-label={l.allStatuses} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">{l.allStatuses}</option>
          {allStatuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select name="type" aria-label={l.allTypes} value={softwareType} onChange={(e) => setSoftwareType(e.target.value)}>
          <option value="">{l.allTypes}</option>
          {allTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <select name="audience" aria-label={l.allAudiences} value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="">{l.allAudiences}</option>
          {allAudiences.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        {anyActivity && (
          <label className="filter-check">
            <input type="checkbox" name="activity" checked={onlyActivity} onChange={(e) => setOnlyActivity(e.target.checked)} />
            {l.hasActivityData ?? "With activity data"}
          </label>
        )}
        {hasActiveCriteria && (
          <button type="button" className="clear-filters" onClick={clearAll}>{l.clearFilters}</button>
        )}
      </div>
      )}

      {view === "table" ? (
        <div className="catalog-table-wrap">
          {sorted.length === 0 ? noResults : (
            <>
            <div className="catalog-table-toolbar">
              <button type="button" className="catalog-table-export" onClick={exportTableCsv}>
                <FontAwesomeIcon icon={faDownload} aria-hidden="true" /> {l.exportCsv ?? "Export CSV"}
              </button>
            </div>
            <table className="catalog-table">
              <thead>
                <tr>
                  {sortableHeader("name", l.colName ?? "Name")}
                  {sortableHeader("total", l.activityScore ?? "Activity score")}
                  {DIMENSION_ORDER.map((key) => (
                    <React.Fragment key={key}>
                      {sortableHeader(key, weightLabels.dim[key])}
                    </React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((item) => {
                  const customConfig = activityConfigReady && hasOverride(item.id) ? configFor(item.id) : null;
                  const detailHref = withActivityConfig(`${base}/software/${item.id}/`, customConfig);
                  const v = item.activity
                    ? computeActivityScore(item.activity, globalStats ?? statsByCatalog[item.catalogId] ?? null, configFor(item.id))
                    : null;
                  return (
                    <tr
                      key={item.id}
                      onMouseDown={(e) => {
                        if (e.detail > 1) window.clearTimeout(pendingRowNavigation.current);
                      }}
                      onClick={(e) => handleRowClick(e, detailHref)}
                      onAuxClick={(e) => handleRowClick(e, detailHref)}
                    >
                      <td><a href={detailHref}>{highlight(item.name, searchQuery)}</a></td>
                      <td className="catalog-table-score">
                        {v && (
                          v.overAllocated
                            ? <span className="activity-badge is-over-allocated" title={weightLabels.overAllocatedTitle}><span aria-hidden="true">?</span><span className="visually-hidden">{weightLabels.overAllocatedTitle}</span></span>
                            : v.forgeUnsupported
                              ? <span className="activity-badge is-na" title={weightLabels.scoreUnsupported}>{weightLabels.stateDisabled}<span className="visually-hidden">{weightLabels.scoreUnsupported}</span></span>
                            : v.score100 === null
                              ? <span className="activity-badge is-na" title={weightLabels.scorePendingTitle}><FontAwesomeIcon icon={faHourglassHalf} /><span className="visually-hidden">{weightLabels.scorePendingTitle}</span></span>
                              : <span className="activity-badge">{Math.round(v.score100)}</span>
                        )}
                      </td>
                      {DIMENSION_ORDER.map((key) => {
                        const dim = v?.dimensions.find((d) => d.key === key);
                        const points = dim && dim.present && dim.normalized !== null ? Math.round(dim.contribution) : null;
                        const state = dim?.state ?? "unknown";
                        const token = state === "failed" ? weightLabels.stateFailed
                          : state === "disabled" || state === "unsupported" ? weightLabels.stateDisabled
                          : weightLabels.stateUnknown;
                        const stateTitle = state === "failed" ? weightLabels.stateFailedTitle
                          : state === "disabled" ? undefined
                          : state === "unsupported" ? weightLabels.rowUnsupported
                          : weightLabels.stateUnknownTitle;
                        return (
                          <td key={key} className={`catalog-table-score${points === null ? " is-na" : ""}`} title={points === null ? stateTitle : undefined}>
                            {points !== null ? points : (v ? token : "-")}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </>
          )}
        </div>
      ) : (
      <section className="catalog-results">
        {sorted.length === 0 && noResults}
        {visibleItems.map((item) => {
          const itemActivityConfig = configFor(item.id);
          const customConfig = activityConfigReady && hasOverride(item.id) ? configFor(item.id) : null;
          const detailHref = withActivityConfig(`${base}/software/${item.id}/`, customConfig);
          const flag = catalogFlag(item.catalogSlug);
          return (
          <article key={item.id} className={openScoreId === item.id ? "is-score-open" : undefined}>
            {catalogs && item.catalogName && (
              <span className="catalog-badge">{flag && <span className="catalog-flag" aria-hidden="true">{flag}</span>}{item.catalogName}</span>
            )}
            <figure className={`software-thumb image-shell ${item.logo ? 'image-loading' : ''}`} suppressHydrationWarning>
              <span className="logo-placeholder" aria-hidden="true" suppressHydrationWarning>{item.name.charAt(0).toUpperCase()}</span>
              {item.logo && (
                <img className="image-fallback" src={item.logo} data-fallback={item.logoFallback ?? undefined} alt="" loading="lazy" suppressHydrationWarning />
              )}
            </figure>
            <header>
              <h2><a href={detailHref}>{highlight(item.name, searchQuery)}</a></h2>
              <p lang={item.lang}>{highlight(item.shortDescription, searchQuery)}</p>
            </header>
            <footer>
              <ul className="categories" aria-label="Categories">
                {item.categories.slice(0, 3).map((cat) => (
                  <li key={cat}>
                    <button type="button" onClick={() => setCategory(cat)}>{cat}</button>
                  </li>
                ))}
              </ul>
              {item.releaseDate && (() => {
                const d = formatDate(item.releaseDate, locale);
                return d ? <span className="card-date"><FontAwesomeIcon icon={faCalendar} /> <time dateTime={d.datetime} title={hydrated ? d.formatted : undefined}>{hydrated ? relativeDate(item.releaseDate, locale) : d.formatted}</time></span> : null;
              })()}
              {item.license && (
                item.license.url
                  ? <a href={item.license.url} className="license" target="_blank" rel="noopener noreferrer"><FontAwesomeIcon icon={faGavel} /> {item.license.id}</a>
                  : <span className="license"><FontAwesomeIcon icon={faGavel} /> {item.license.parts
                      ? item.license.parts.map((p, i) => p.url
                        ? <a key={i} href={p.url} target="_blank" rel="noopener noreferrer">{p.text}</a>
                        : p.text)
                      : item.license.id}</span>
              )}
            </footer>
            {item.activity && (() => {
              const activityConfig = itemActivityConfig;
              const v = computeActivityScore(item.activity, globalStats ?? statsByCatalog[item.catalogId] ?? null, activityConfig);
              if (!activityConfigReady) {
                return (
                  <div className="activity-index is-loading" aria-busy="true" aria-label={l.activityScore ?? "Activity score"}>
                    <span className="activity-index-skeleton-label" aria-hidden="true" />
                    <span className="activity-index-skeleton-value" aria-hidden="true" />
                  </div>
                );
              }
              const custom = customConfig !== null;
              const capped = v.score100 !== null && v.cap !== null && v.score100 === v.cap.limit;
              const customNote = custom
                ? ` (${l.activityCustomWeights ?? "Custom weights for this software"})`
                : "";
              const expanded = custom && openScoreId === item.id;
              const scorePanelId = `activity-score-${item.id}`;
              const toggleScorePanel = () => {
                setOpenScoreId((open) => open === item.id ? null : item.id);
              };
              const resetScorePanel = () => {
                if (window.confirm(weightLabels.resetGlobalConfirmation)) {
                  resetFor(item.id);
                  setOpenScoreId(null);
                }
              };
              const customWeightTrigger = !debugEnabled ? null : custom ? (
                <button type="button" className="activity-custom-toggle" onClick={toggleScorePanel} aria-expanded={expanded} aria-controls={scorePanelId} aria-label={l.activityCustomWeights ?? "Custom weights for this software"} title={l.activityCustomWeights ?? "Custom weights for this software"}>
                  <FontAwesomeIcon icon={faPencil} />
                </button>
              ) : (
                <span className="activity-custom-toggle-placeholder" aria-hidden="true" />
              );
              const scorePanel = expanded && debugEnabled ? (
                <div className="activity-score-panel" id={scorePanelId}>
                  <svg className="activity-score-pointer" viewBox="0 0 14 8" aria-hidden="true" focusable="false">
                    <path d="M7 0.5 13.5 7.5h-13Z" />
                  </svg>
                  <div className="activity-score-panel-header">
                    <span>{weightLabels.weights}</span>
                    <div className="activity-score-panel-tools">
                      <button type="button" className="activity-score-reset" onClick={resetScorePanel} title={weightLabels.resetGlobal}>
                        <FontAwesomeIcon icon={faRotateLeft} />
                        <span>{weightLabels.resetGlobal}</span>
                      </button>
                      <button type="button" className="activity-score-close" onClick={toggleScorePanel} aria-label={weightLabels.popoverClose} title={weightLabels.popoverClose}>
                        <FontAwesomeIcon icon={faXmark} />
                      </button>
                    </div>
                  </div>
                  {v.score100 === null && !v.overAllocated && <p>{v.forgeUnsupported ? weightLabels.scoreUnsupported : weightLabels.scorePending}</p>}
                  <ActivityWeightsWidget
                    result={v}
                    config={activityConfig}
                    labels={weightLabels}
                    locale={locale}
                    onWeight={(key, value) => setWeightFor(item.id, key, value)}
                    onSplit={(edited, other, value) => setSplitFor(item.id, edited, other, value)}
                    onIssueMode={(mode) => setIssueModeFor(item.id, mode)}
                    onXmaxMode={(mode) => setXmaxModeFor(item.id, mode)}
                  />
                  <div className="activity-score-actions">
                    <button type="button" onClick={toggleScorePanel}>{weightLabels.popoverConfirm}</button>
                  </div>
                </div>
              ) : null;
              if (v.score100 === null) {
                const pendingText = v.overAllocated ? weightLabels.overAllocatedTitle : v.forgeUnsupported ? l.activityScoreUnsupported ?? weightLabels.scoreUnsupported : l.activityScorePending ?? "Activity score on its way";
                return (
                  <div className="activity-index">
                    <div className="activity-index-label">
                      <span className="activity-index-label-text">{l.activityScore ?? "Activity score"}</span>
                    </div>
                    <div className="activity-index-value">
                      <span className={`activity-badge ${v.overAllocated ? "is-over-allocated" : "is-na"}${activityConfigReady ? "" : " is-loading"}`} title={`${pendingText}${customNote}`}>
                        {v.overAllocated ? <span aria-hidden="true">?</span> : v.forgeUnsupported ? <span aria-hidden="true">{weightLabels.stateDisabled}</span> : <FontAwesomeIcon icon={faHourglassHalf} />}
                        <span className="visually-hidden">{`${pendingText}${customNote}`}</span>
                      </span>
                      {customWeightTrigger}
                    </div>
                    {scorePanel}
                  </div>
                );
              }
              const scope = v.covered < v.total
                ? ` (${(l.activityScoreScope ?? "based on {covered} of {total} metrics")
                    .replace("{covered}", String(v.covered))
                    .replace("{total}", String(v.total))})`
                : "";
              const capNote = v.cap && v.score100 === v.cap.limit
                ? ` (${l.activityCapDisabled ?? "capped at 89: a forge feature is disabled"})`
                : "";
              return (
                  <div className={`activity-index${capped ? " is-capped-unknown" : ""}`}>
                    <div className="activity-index-label">
                      <span className="activity-index-label-text">{l.activityScore ?? "Activity score"}</span>
                    </div>
                    <div className="activity-index-value">
                      <span className={`activity-badge${custom ? " is-custom" : ""}${capped ? " is-capped-unknown" : ""}${activityConfigReady ? "" : " is-loading"}`} title={`${l.activityScore ?? "Activity score"}${scope}${capNote}${customNote}`}>
                        {Math.round(v.score100)}
                        {(scope || capNote || customNote) && <span className="visually-hidden">{`${scope}${capNote}${customNote}`}</span>}
                      </span>
                      {customWeightTrigger}
                    </div>
                    {scorePanel}
                  </div>
              );
            })()}
          </article>
          );
        })}
      </section>
      )}
      {view !== "table" && visibleCount < sorted.length && (
        <div className="catalog-more">
          <button type="button" onClick={() => setVisibleCount((count) => count + INITIAL_VISIBLE_ITEMS)}>
            {l.showMore}
          </button>
        </div>
      )}
    </>
  );
};
