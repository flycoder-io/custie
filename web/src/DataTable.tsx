import { useState } from 'react';
import {
  type ColumnDef,
  type GroupingState,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getGroupedRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';

interface DataTableProps<T> {
  columns: ColumnDef<T, unknown>[];
  data: T[];
  /** Column ids to group rows by. Grouped columns render as collapsible headers. */
  initialGrouping?: string[];
  initialSorting?: SortingState;
  /** Columns hidden from view (e.g. a synthetic column used only for grouping). */
  hiddenColumns?: string[];
  onRowClick?: (row: T) => void;
  searchPlaceholder?: string;
  getRowId?: (row: T) => string;
}

/**
 * Shared table for the dashboard's list views. Everything (search, sort,
 * grouping, expand/collapse) runs client-side via TanStack Table — the API
 * still returns flat lists. Grouped columns become collapsible section headers;
 * clicking a leaf row fires `onRowClick` (used by the editable automation tables).
 */
export function DataTable<T>({
  columns,
  data,
  initialGrouping = [],
  initialSorting = [],
  hiddenColumns = [],
  onRowClick,
  searchPlaceholder = 'Search…',
  getRowId,
}: DataTableProps<T>) {
  const [globalFilter, setGlobalFilter] = useState('');
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [grouping, setGrouping] = useState<GroupingState>(initialGrouping);
  const [expanded, setExpanded] = useState<Record<string, boolean> | true>(true);
  const columnVisibility: VisibilityState = Object.fromEntries(hiddenColumns.map((id) => [id, false]));

  const table = useReactTable({
    data,
    columns,
    state: { globalFilter, sorting, grouping, expanded, columnVisibility },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onGroupingChange: setGrouping,
    onExpandedChange: setExpanded,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getGroupedRowModel: getGroupedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    autoResetExpanded: false,
  });

  const leafCount = table.getRowModel().rows.filter((r) => !r.getIsGrouped()).length;
  const colSpan = table.getVisibleFlatColumns().length;

  return (
    <div className="dt">
      <input
        className="dt-search"
        value={globalFilter}
        onChange={(e) => setGlobalFilter(e.target.value)}
        placeholder={searchPlaceholder}
      />
      <table>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => {
                const sortDir = header.column.getIsSorted();
                return (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className={header.column.getCanSort() ? 'sortable' : ''}
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {sortDir === 'asc' ? ' ▲' : sortDir === 'desc' ? ' ▼' : ''}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => {
            if (row.getIsGrouped()) {
              const cell = row.getVisibleCells().find((c) => c.column.id === row.groupingColumnId);
              return (
                <tr key={row.id} className="group-row" onClick={row.getToggleExpandedHandler()}>
                  <td colSpan={colSpan}>
                    <span className="dt-caret">{row.getIsExpanded() ? '▾' : '▸'}</span>{' '}
                    {cell
                      ? flexRender(cell.column.columnDef.cell, cell.getContext())
                      : String(row.groupingValue ?? '')}{' '}
                    <span className="muted">({row.subRows.length})</span>
                  </td>
                </tr>
              );
            }
            return (
              <tr
                key={row.id}
                className={onRowClick ? 'clickable' : ''}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            );
          })}
          {leafCount === 0 && (
            <tr>
              <td colSpan={colSpan} className="muted">
                No matches.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Placeholder shown while a view's query loads (notably right after switching
 * profiles, when the new profile's data isn't cached yet). Mirrors the table
 * layout with shimmering bars so the switch reads as "loading", not "empty".
 */
export function TableSkeleton({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <div className="dt">
      <span className="skeleton-bar skeleton-search" />
      <table>
        <tbody>
          {Array.from({ length: rows }).map((_, r) => (
            <tr key={r}>
              {Array.from({ length: cols }).map((_, c) => (
                <td key={c}>
                  <span className="skeleton-bar" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type { ColumnDef };
