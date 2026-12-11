"use client";

import * as React from "react";
import { cn } from "../lib/cn";

export type SortablePrimitive = string | number | null | undefined;

interface Header {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
  sortable?: boolean;
  /** Direction of the first click on this header; "desc" when unset. */
  sortFirst?: "asc" | "desc";
}

interface SortRow {
  key: string;
  /** Pre-rendered cells, one per column (same order as `headers`). */
  cells: React.ReactNode[];
  /** Primitive sort values, one per column. */
  sort: SortablePrimitive[];
  /** Lower-cased text this row is matched against when the table is searchable. */
  search?: string;
  /** Extra per-cell classes, one per column (same order as `headers`). */
  cellClasses?: (string | undefined)[];
}

/**
 * Compare two non-empty primitives (numbers numerically, strings via locale).
 * Empties are handled by the caller so they can be forced last regardless of
 * sort direction — see {@link SortableTable}.
 */
function compare(a: SortablePrimitive, b: SortablePrimitive): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

/**
 * Client island for {@link DataTable}: takes pre-rendered cells + primitive
 * sort values and reorders rows on header click. Keeps render functions on the
 * server — only serialisable nodes/values cross the boundary.
 */
export function SortableTable({
  headers,
  rows,
  initialSort,
  initialLimit,
  pageSizes,
  searchPlaceholder,
  className,
}: {
  headers: Header[];
  rows: SortRow[];
  initialSort?: { key: string; dir: "asc" | "desc" };
  /**
   * Rows shown before the footer control. On its own this collapses to the
   * first N (post-sort) with a "show all" toggle; with {@link pageSizes} it is
   * the initial page size instead.
   */
  initialLimit?: number;
  /**
   * Page the table instead of collapsing it: a "Per page" select offering these
   * sizes, plus Prev/Next. Matches the pagination on the perp table screens.
   * `initialLimit` picks the starting size (falling back to the first option).
   */
  pageSizes?: readonly number[];
  /** When set, renders a search box above the table that filters on `row.search`. */
  searchPlaceholder?: string;
  className?: string;
}) {
  const [sort, setSort] = React.useState<{ key: string; dir: "asc" | "desc" } | null>(
    initialSort ?? null,
  );
  const [expanded, setExpanded] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const paged = pageSizes != null && pageSizes.length > 0;
  const [pageSize, setPageSize] = React.useState(
    () => initialLimit ?? pageSizes?.[0] ?? 10,
  );
  const [page, setPage] = React.useState(1);

  const colIndex = React.useMemo(
    () => new Map(headers.map((h, i) => [h.key, i] as const)),
    [headers],
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.search?.includes(q));
  }, [rows, query]);

  const ordered = React.useMemo(() => {
    if (!sort) return filtered;
    const idx = colIndex.get(sort.key);
    if (idx == null) return filtered;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = a.sort[idx];
      const bv = b.sort[idx];
      const aEmpty = av == null;
      const bEmpty = bv == null;
      // Empties always sort last, whichever direction the column is sorted.
      if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
      return compare(av, bv) * dir;
    });
  }, [filtered, sort, colIndex]);

  const limited =
    !paged && initialLimit != null && initialLimit > 0 && ordered.length > initialLimit;
  const totalPages = paged ? Math.max(1, Math.ceil(ordered.length / pageSize)) : 1;
  // Searching can strand the view past the last page. Correct it during render
  // rather than in an effect, so page state and the rows drawn never disagree —
  // and so the Prev/Next updaters below can trust `p` and stay click-safe.
  const currentPage = Math.min(page, totalPages);
  if (paged && page !== currentPage) setPage(currentPage);
  const visible = paged
    ? ordered.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    : limited && !expanded
      ? ordered.slice(0, initialLimit)
      : ordered;

  const toggle = (key: string) =>
    setSort((s) =>
      s && s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: headers[colIndex.get(key) ?? -1]?.sortFirst ?? "desc" },
    );

  const arrow = (key: string) =>
    sort && sort.key === key ? (sort.dir === "asc" ? " ↑" : " ↓") : "";

  return (
    <div className={cn("w-full", className)}>
      {searchPlaceholder != null ? (
        <div className="mb-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-8 w-full max-w-xs rounded-md border border-border bg-card px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent sm:text-[13px]"
          />
        </div>
      ) : null}
      <div className="w-full overflow-x-auto">
      <table className="btst-table">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h.key} style={h.align ? { textAlign: h.align } : undefined}>
                {h.sortable ? (
                  <button
                    type="button"
                    onClick={() => toggle(h.key)}
                    className="inline-flex items-center gap-0.5 hover:text-foreground"
                  >
                    {h.header}
                    <span className="text-accent">{arrow(h.key)}</span>
                  </button>
                ) : (
                  h.header
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, j) => {
                const h = headers[j]!;
                return (
                  <td
                    key={h.key}
                    className={row.cellClasses?.[j] ? cn(h.className, row.cellClasses[j]) : h.className}
                    style={h.align ? { textAlign: h.align } : undefined}
                  >
                    {cell}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {visible.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">No matches</p>
      ) : null}
      {paged && ordered.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <label className="flex items-center gap-1">
            Per page
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded-md border border-border bg-card px-1 text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
            >
              {pageSizes!.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-border bg-secondary px-2 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="tabular-nums">Page {currentPage} of {totalPages}</span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-border bg-secondary px-2 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      ) : limited ? (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="mt-2 w-full rounded-md border border-border bg-secondary/40 py-1.5 font-mono text-[11px] text-muted-foreground hover:text-foreground"
        >
          {expanded ? `Show top ${initialLimit}` : `Show all ${ordered.length}`}
        </button>
      ) : null}
    </div>
  );
}
