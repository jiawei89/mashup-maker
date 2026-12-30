import { renderCopy } from "./copy";

// The frozen copy's canonical section blocks, shared by every reading page so
// one table shape, one steps list and one data-check date render the same way
// everywhere. A row may carry its own sourceUrl; the renderer links the row's
// second cell (the named work) to it.

export type SectionTableRow = { cells?: string[]; sourceUrl?: string };

export type SectionTableShape = {
  caption?: string;
  columns?: string[];
  rows?: SectionTableRow[];
  lastCheckedAt?: string;
  /** 1-based column to tint (a recommended plan on a pricing comparison). */
  tintColumn?: number;
};

export type SectionStep = { title?: string; body?: string };

export function SectionTable({ table }: { table?: SectionTableShape }) {
  if (!table) return null;
  const columns = table.columns ?? [];
  const rows = table.rows ?? [];
  const tint = table.tintColumn ?? -1;
  return (
    <>
      <div className="ss-scroll">
        <table className="ss-table">
          {table.caption ? <caption>{table.caption}</caption> : null}
          {columns.length ? (
            <thead>
              <tr>
                {columns.map((h, i) => (
                  <th key={i} scope="col" className={i + 1 === tint ? "ss-col-tint" : undefined}>
                    {renderCopy(h)}
                  </th>
                ))}
              </tr>
            </thead>
          ) : null}
          <tbody>
            {rows.map((row, ri) => {
              const cells = row.cells ?? [];
              return (
                <tr key={ri}>
                  {cells.map((cell, ci) =>
                    ci === 0 ? (
                      <th key={ci} scope="row">
                        {renderCopy(cell)}
                      </th>
                    ) : (
                      <td key={ci} className={ci + 1 === tint ? "ss-col-tint" : undefined}>
                        {row.sourceUrl && ci === 1 ? (
                          <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer">
                            {renderCopy(cell)}
                          </a>
                        ) : (
                          renderCopy(cell)
                        )}
                      </td>
                    ),
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {table.lastCheckedAt ? (
        <p className="ss-table-note">
          Sources checked <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>.
        </p>
      ) : null}
    </>
  );
}

export function SectionSteps({ steps }: { steps?: SectionStep[] }) {
  if (!steps?.length) return null;
  return (
    <ol className="ss-stepsdoc">
      {steps.map((step, j) => (
        <li key={j}>
          <strong>{step.title}</strong> {renderCopy(step.body ?? "")}
        </li>
      ))}
    </ol>
  );
}
