import type { ReactNode } from 'react';
import Link from 'next/link';

export function Brand() {
  return (
    <Link className="brand" href="/">
      <span className="brand-mark" aria-hidden="true">
        <span />
      </span>
      Fidélité
      <span className="brand-dot" aria-hidden="true">
        .
      </span>
    </Link>
  );
}

export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Brand />
        <p>L’espace des commerçants.</p>
        <div className="aside-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-content">
          <h1>{title}</h1>
          <p className="lead">{description}</p>
          {children}
          {footer && <div className="auth-footer">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function Feedback({ children }: { children?: ReactNode }) {
  return children ? (
    <p className="feedback error" role="alert">
      {children}
    </p>
  ) : null;
}
