import * as React from "react";
import { cn } from "../lib/cn";
import { EmptyState } from "./states";
import { SortableTable, type SortablePrimitive } from "./sortable-table";

export interface Column<Row> {
  key: string;
  header: React.ReactNode;
  /** Cell renderer. */
  cell: (row: Row) => React.ReactNode;
  /** Override default right-alignment (numbers) — e.g. "left" for labels. */
  align?: "left" | "right" | "center";
  className?: string;
  /**
   * Opt into click-to-sort for this column. Returns the primitive used to
   * order rows (numbers compare numerically, strings via locale; null/undefined
   * always sort last). Providing this on any column makes the table sortable.
   */
  sortValue?: (row: Row) => SortablePrimitive;
  /**
   * Direction of the first click on this header (default "desc", largest
   * first). A column where smaller is better — a cost, a spread — wants "asc",
   * or its first click puts the worst row on top.
   */
  sortFirst?: "asc" | "desc";
  /** Extra class for one row's cell — e.g. marking the best value in a column. */
  cellClassName?: (row: Row) => string | undefined;
}

/**
 * Dense, institutional table built on the shared `.btst-table` styling
 * (13px, right-aligned numerics, sticky first column, uppercase headers).
 * Every module uses THIS instead of bespoke tables.
 *
 * When one or more columns declare a `sortValue`, the table becomes
 * click-to-sort: cells are rendered here (server-safe) and reordered by a
 * small client island, so no render functions cross the RSC boundary.
 */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  emptyTitle = "No rows",
  className,
  initialSort,
  initialLimit,
  pageSizes,
  searchPlaceholder,
  getSearchText,
}: {
  columns: Column<Row>[];
  rows: Row[];
  getRowKey: (row: Row, index: number) => string | number;
  emptyTitle?: string;
  className?: string;
  /** Default sort applied on first render (only used when a column is sortable). */
  initialSort?: { key: string; dir: "asc" | "desc" };
  /**
   * Rows shown before the footer control. On its own this collapses to the
   * first N (post-sort) with a "show all" toggle; with {@link pageSizes} it is
   * the initial page size instead.
   */
  initialLimit?: number;
  /**
   * Page the table instead of collapsing it: a "Per page" select offering these
   * sizes, plus Prev/Next. Requires a sortable or searchable table, since the
   * controls live in the client island.
   */
  pageSizes?: readonly number[];
  /**
   * Placeholder for a client-side search box above the table. Requires
   * {@link getSearchText}; matching is a case-insensitive substring test.
   */
  searchPlaceholder?: string;
  /** Text a row is matched against when {@link searchPlaceholder} is set. */
  getSearchText?: (row: Row) => string;
}) {
  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} />;
  }

  const searchable = !!searchPlaceholder && !!getSearchText;
  // Search lives in the client island, so a searchable table must route through
  // it even if no column opted into click-to-sort.
  const sortable = columns.some((c) => c.sortValue) || searchable;

  if (sortable) {
    const headers = columns.map((col) => ({
      key: col.key,
      header: col.header,
      align: col.align,
      className: col.className,
      sortable: !!col.sortValue,
      sortFirst: col.sortFirst,
    }));
    const hasCellClasses = columns.some((col) => col.cellClassName);
    const sortRows = rows.map((row, i) => ({
      key: String(getRowKey(row, i)),
      // Keyed fragments: `cells` is an ARRAY of elements crossing the RSC
      // boundary as a prop, and React validates any element array as a keyed
      // collection — unkeyed cells warn on every sortable table in dev.
      cells: columns.map((col) => (
        <React.Fragment key={col.key}>{col.cell(row)}</React.Fragment>
      )),
      sort: columns.map((col) => (col.sortValue ? col.sortValue(row) : null)),
      search: getSearchText ? getSearchText(row).toLowerCase() : undefined,
      cellClasses: hasCellClasses ? columns.map((col) => col.cellClassName?.(row)) : undefined,
    }));
    return (
      <SortableTable
        headers={headers}
        rows={sortRows}
        initialSort={initialSort}
        initialLimit={initialLimit}
        pageSizes={pageSizes}
        searchPlaceholder={searchable ? searchPlaceholder : undefined}
        className={className}
      />
    );
  }

  return (
    <div className={cn("w-full overflow-x-auto", className)}>
      <table className="btst-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                style={col.align ? { textAlign: col.align } : undefined}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={getRowKey(row, i)}>
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={
                    col.cellClassName ? cn(col.className, col.cellClassName(row)) : col.className
                  }
                  style={col.align ? { textAlign: col.align } : undefined}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
