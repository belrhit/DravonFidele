import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Brand } from '../_auth/shell';

export const metadata: Metadata = {
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function ConsumerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-shell">
      <aside className="auth-aside">
        <Brand />
        <p>Espace fidélité client</p>
      </aside>
      <main className="auth-main">
        <div className="auth-content">{children}</div>
      </main>
    </div>
  );
}
