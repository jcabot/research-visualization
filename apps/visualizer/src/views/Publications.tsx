import { useMemo, useState } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { Search, ArrowUpDown } from "lucide-react";
import type { Publication } from "@research-vis/schema";
import { useAppContext, applyFilters } from "../store";
import { useIncomingCounts } from "../hooks";

const col = createColumnHelper<Publication & { _cites: number }>();

export function Publications() {
  const { data, filters, selectPublication } = useAppContext();
  const pubs = applyFilters(data.dataset.publications, filters);
  const incoming = useIncomingCounts(data.graph.edges);

  const rows = useMemo(
    () => pubs.map((p) => ({ ...p, _cites: incoming.get(p.id) ?? 0 })),
    [pubs, incoming],
  );

  const [globalFilter, setGlobalFilter] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);

  const columns = useMemo(
    () => [
      col.accessor("year", {
        header: "Year",
        cell: (info) => <span className="year-cell">{info.getValue()}</span>,
        size: 70,
      }),
      col.accessor("title", {
        header: "Title & Authors",
        cell: (info) => (
          <div className="publication-cell">
            <strong>{info.getValue()}</strong>
            <span>{info.row.original.authors.join(", ")}</span>
          </div>
        ),
        filterFn: "includesString",
      }),
      col.accessor("type", {
        header: "Type",
        size: 110,
      }),
      col.display({
        id: "keywords",
        header: "Keywords",
        cell: (info) => (
          <div className="keyword-row">
            {info.row.original.keywords.slice(0, 4).map((kw) => (
              <span key={kw.label} className="keyword-chip">{kw.label}</span>
            ))}
            {info.row.original.keywords.length > 4 && (
              <span className="keyword-chip">+{info.row.original.keywords.length - 4}</span>
            )}
          </div>
        ),
        size: 200,
      }),
      col.accessor("_cites", {
        header: "Citations",
        cell: (info) => info.getValue() || "—",
        size: 80,
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: { globalFilter, sorting },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    globalFilterFn: "includesString",
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div>
      <div className="panel-heading">
        <div>
          <h2>Publications</h2>
          <p>{table.getRowModel().rows.length} of {rows.length} shown</p>
        </div>
        <div className="search-box">
          <Search size={16} />
          <input
            placeholder="Search titles, authors…"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    style={{ width: header.getSize(), cursor: header.column.getCanSort() ? "pointer" : undefined }}
                    onClick={header.column.getToggleSortingHandler()}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getCanSort() && <ArrowUpDown size={12} />}
                    </span>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="clickable-row"
                onClick={() => selectPublication(row.original.id)}
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
