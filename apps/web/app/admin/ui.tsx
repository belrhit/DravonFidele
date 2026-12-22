import type { ReactNode } from 'react';
import { adminHref, label, type Page } from './contracts';

export function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Table({
  title,
  columns,
  rows,
  empty,
}: {
  title: string;
  columns: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty: string;
}) {
  if (!rows.length) return <p className="admin-empty">{empty}</p>;
  return (
    <div
      className="admin-table-scroll"
      role="region"
      aria-label={title}
      tabIndex={0}
    >
      <table className="admin-table" aria-label={title}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, cells }) => (
            <tr key={id}>
              {cells.map((cell, index) =>
                index === 0 ? (
                  <th scope="row" key={columns[index]}>
                    {cell}
                  </th>
                ) : (
                  <td key={columns[index]}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({
  page,
  query,
  parameter = 'offset',
  title,
}: {
  page: Page<unknown>;
  query: Record<string, string | number | undefined>;
  parameter?: string;
  title: string;
}) {
  if (page.offset === 0 && page.nextOffset === null) return null;
  const previous = Math.max(0, page.offset - page.limit);
  return (
    <nav aria-label={title} className="admin-pagination">
      {page.offset > 0 && (
        <a href={adminHref({ ...query, [parameter]: previous })}>Précédent</a>
      )}
      <span>Page {Math.floor(page.offset / page.limit) + 1}</span>
      {page.nextOffset !== null && (
        <a href={adminHref({ ...query, [parameter]: page.nextOffset })}>
          Suivant
        </a>
      )}
    </nav>
  );
}

export function Status({ value }: { value: string }) {
  return (
    <span className="admin-status" data-status={value}>
      {label(value)}
    </span>
  );
}
