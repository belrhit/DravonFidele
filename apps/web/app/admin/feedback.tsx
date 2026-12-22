'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

const AdminNotice = createContext<(message: string) => void>(() => undefined);

export function AdminFeedback({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState('');
  return (
    <AdminNotice.Provider value={setNotice}>
      <p className="admin-notice" role="status">
        {notice}
      </p>
      {children}
    </AdminNotice.Provider>
  );
}

export function useAdminNotice() {
  return useContext(AdminNotice);
}
