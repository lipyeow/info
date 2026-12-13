import { LitElement, html, nothing } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { repeat } from 'lit/directives/repeat.js';
import {
  TableController,
  FlexRender,
  flexRender,
  tableFeatures,
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  columnGroupingFeature,
  rowAggregationFeature,
  rowExpandingFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createSortedRowModel,
  createGroupedRowModel,
  filterFn_includesString,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  aggregationFn_max,
  type Cell,
  type ColumnDef,
  type SortingState,
  type GroupingState,
} from '@tanstack/lit-table';

type Row = Record<string, unknown>;

// The table features this component uses. TanStack Table v9 only provides the
// APIs of registered features, and string names (e.g. 'max') resolve only to
// registered functions. The sort functions are the ones 'auto' picks from.
const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  columnGroupingFeature,
  rowAggregationFeature,
  rowExpandingFeature,
  columnVisibilityFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  groupedRowModel: createGroupedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
    text: sortFn_text,
  },
  aggregationFns: { max: aggregationFn_max },
});

export interface ColSpec {
  title: string;
  field: string;
  cellStyle?: Record<string, string>;
  defaultSort?: 'asc' | 'desc';
  defaultGroupOrder?: number;
  link?: {
    prefix?: string;
    text?: string;
  };
}

export interface TableOptions {
  search?: boolean;
  paging?: boolean;
  filtering?: boolean;
  exportButton?: boolean;
  maxBodyHeight?: string;
  padding?: 'dense' | 'normal';
  grouping?: boolean;
  headerStyle?: Record<string, string>;
  tableLayout?: string;
}

/**
 * Turn a style object into an inline CSS string. Keys may be camelCase
 * (`minWidth`) or CSS names (`min-width`); camelCase is converted.
 */
export function toStyleString(style?: Record<string, string>): string {
  if (!style) return '';
  return Object.entries(style)
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}:${v}`)
    .join(';');
}

// Render a body cell with its column's cell template. Unlike FlexRender({ cell }),
// this also renders "placeholder" cells (the grouped column in rows inside a
// group), so each row still shows its own value in that column.
function renderCell(cell: Cell<typeof features, Row>) {
  return flexRender(cell.column.columnDef.cell, cell.getContext());
}

@customElement('data-table')
export class DataTable extends LitElement {
  @property({ type: String, attribute: 'data-url' })
  dataUrl = '';

  @property({ type: String })
  label = '';

  @property({ type: Array })
  colspecs: ColSpec[] = [];

  @property({ type: Object })
  options: TableOptions = {};

  @state()
  private _data: Row[] = [];

  @state()
  private _sorting: SortingState = [];

  @state()
  private _globalFilter = '';

  @state()
  private _grouping: GroupingState = [];

  // Ids of collapsed groups. Group ids (e.g. "title:Database Systems I") don't
  // change when searching or sorting, so collapsed groups stay collapsed and all
  // others stay expanded.
  @state()
  private _collapsed = new Set<string>();

  @state()
  private _loading = true;

  private tableController = new TableController<typeof features, Row>(this);

  // Use light DOM for global CSS
  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.dataUrl) {
      this._fetchData();
    }
  }

  private async _fetchData() {
    try {
      const resp = await fetch(this.dataUrl);
      this._data = await resp.json();

      // Set initial sorting from colspec defaultSort
      const sortCol = this.colspecs.find((c) => c.defaultSort);
      if (sortCol) {
        this._sorting = [{ id: sortCol.field, desc: sortCol.defaultSort === 'desc' }];
      }

      // Set initial grouping from colspec defaultGroupOrder
      if (this.options.grouping) {
        const groupCols = this.colspecs
          .filter((c) => c.defaultGroupOrder !== undefined)
          .sort((a, b) => (a.defaultGroupOrder ?? 0) - (b.defaultGroupOrder ?? 0));
        // One grouping column only: group headers render their rows directly,
        // so nested groups aren't supported. The spec checks enforce this.
        if (groupCols.length > 0) {
          this._grouping = [groupCols[0].field];
        }
      }
    } catch (err) {
      console.error('DataTable fetch error:', err);
      this._data = [];
    } finally {
      this._loading = false;
    }
  }

  private _buildColumns(): ColumnDef<typeof features, Row>[] {
    return this.colspecs.map((cs) => {
      const col: ColumnDef<typeof features, Row> = {
        accessorKey: cs.field,
        header: cs.title,
        enableGrouping: this.options.grouping ?? false,
        // A group's value in each column is its largest value. Sorting by year
        // therefore orders groups by their most recent year (not the sum).
        aggregationFn: 'max',
      };

      if (cs.link) {
        const prefix = cs.link.prefix ?? '';
        const linkText = cs.link.text ?? '';
        col.cell = (info) => {
          const val = info.getValue() as string;
          if (!val) return '';
          const href = prefix + val;
          const display = linkText.length === 0 ? val : linkText;
          return html`<a href="${href}" target="_blank" rel="noopener">${display}</a>`;
        };
      }

      if (cs.cellStyle) {
        col.meta = { cellStyle: cs.cellStyle };
      }

      return col;
    });
  }

  private _handleSortingChange = (
    updaterOrValue: SortingState | ((old: SortingState) => SortingState),
  ) => {
    if (typeof updaterOrValue === 'function') {
      this._sorting = updaterOrValue(this._sorting);
    } else {
      this._sorting = updaterOrValue;
    }
  };

  private _handleSearchInput(e: InputEvent) {
    this._globalFilter = (e.target as HTMLInputElement).value;
  }

  private _toggleGroup(id: string) {
    const collapsed = new Set(this._collapsed);
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    this._collapsed = collapsed;
  }

  private _exportCsv() {
    // Export the data rows directly, in file order. (Building a table here would
    // reuse the controller's grouped row model and repeat grouped rows.)
    const headers = this.colspecs.map((c) => c.title);
    const fields = this.colspecs.map((c) => c.field);
    const rows = this._data.map((record) =>
      fields.map((f) => {
        const val = record[f];
        const str = String(val ?? '');
        return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      }),
    );

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'export.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  render() {
    if (this._loading) {
      return html`<div class="data-table-container"><p>Loading...</p></div>`;
    }

    const columns = this._buildColumns();
    const isDense = this.options.padding === 'dense';
    const maxHeight = this.options.maxBodyHeight ?? 'none';

    const table = this.tableController.table({
      features,
      columns,
      data: this._data,
      state: {
        sorting: this._sorting,
        globalFilter: this._globalFilter,
        grouping: this._grouping,
      },
      onSortingChange: this._handleSortingChange,
      getIsRowExpanded: (row) => !this._collapsed.has(row.id),
      globalFilterFn: 'includesString',
      // Search every column. TanStack's default skips a column whose first
      // row's value isn't a string or number (e.g. null).
      getColumnCanGlobalFilter: () => true,
    });
    // Count data rows after search but before grouping, so group headers
    // aren't counted as records.
    const rowCount = table.getPreGroupedRowModel().rows.length;
    // Top-level rows: data rows, or group rows when grouped. Group headers render
    // their own rows below them (there is no expanded row model), so each data
    // row appears once.
    const topLevelRows = table.getRowModel().rows;

    return html`
      <div class="data-table-container">
        <div class="data-table-toolbar">
          <div class="data-table-title">${unsafeHTML(this.label)}</div>
          <div class="data-table-toolbar-right">
            ${
              this.options.search
                ? html`<input
                    class="data-table-search"
                    type="text"
                    placeholder="Search..."
                    .value=${this._globalFilter}
                    @input=${this._handleSearchInput}
                  />`
                : nothing
            }
            ${
              this.options.exportButton
                ? html`<button class="data-table-export" @click=${this._exportCsv}>
                    Export CSV
                  </button>`
                : nothing
            }
          </div>
        </div>

        <div class="data-table-scroll" style="max-height: ${maxHeight}">
          <table class="data-table-table ${isDense ? 'dense' : ''}">
            <thead>
              ${repeat(
                table.getHeaderGroups(),
                (hg) => hg.id,
                (hg) => html`
                  <tr>
                    ${hg.headers.map(
                      (header) => html`
                        <th
                          colspan="${header.colSpan}"
                          @click=${header.column.getToggleSortingHandler()}
                          style="cursor: ${header.column.getCanSort() ? 'pointer' : 'default'}"
                        >
                          ${
                            header.isPlaceholder
                              ? null
                              : html`${FlexRender({ header })}${
                                  header.column.getIsSorted() === 'asc'
                                    ? html`<span class="sort-indicator">▲</span>`
                                    : header.column.getIsSorted() === 'desc'
                                      ? html`<span class="sort-indicator">▼</span>`
                                      : nothing
                                }`
                          }
                        </th>
                      `,
                    )}
                  </tr>
                `,
              )}
            </thead>
            <tbody>
              ${repeat(
                topLevelRows,
                (row) => row.id,
                (row) => {
                  if (row.getIsGrouped()) {
                    // Group header row
                    const groupCol = row.groupingColumnId!;
                    const groupValue = row.getValue(groupCol);
                    return html`
                      <tr class="group-header" @click=${() => this._toggleGroup(row.id)}>
                        <td colspan="${columns.length}">
                          ${row.getIsExpanded() ? '\u25BC' : '\u25B6'} ${String(groupValue)}
                          (${row.subRows.length})
                        </td>
                      </tr>
                      ${
                        row.getIsExpanded()
                          ? row.subRows.map(
                              (subRow) => html`
                                <tr>
                                  ${subRow.getVisibleCells().map((cell) => {
                                    const meta = cell.column.columnDef.meta as
                                      { cellStyle?: Record<string, string> } | undefined;
                                    const style = toStyleString(meta?.cellStyle);
                                    return html`<td style="${style}">${renderCell(cell)}</td>`;
                                  })}
                                </tr>
                              `,
                            )
                          : nothing
                      }
                    `;
                  }
                  return html`
                    <tr>
                      ${row.getVisibleCells().map((cell) => {
                        const meta = cell.column.columnDef.meta as
                          { cellStyle?: Record<string, string> } | undefined;
                        const style = toStyleString(meta?.cellStyle);
                        return html`<td style="${style}">${renderCell(cell)}</td>`;
                      })}
                    </tr>
                  `;
                },
              )}
            </tbody>
          </table>
        </div>

        <div class="data-table-footer">${rowCount} record${rowCount !== 1 ? 's' : ''}</div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'data-table': DataTable;
  }
}
