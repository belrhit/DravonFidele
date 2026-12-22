import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import Logout from '../_auth/logout';
import { apiOrigin, serverPlatformAccess } from '../_auth/server';
import { AuthShell, Brand } from '../_auth/shell';
import { Catalogue } from './catalogue';
import {
  adminId,
  adminOffset,
  type AdminQuery,
  type AuditEvent,
  type Page,
  type Payment,
  type Plan,
  type StatusEvent,
  type Subscription,
  type Tenant,
} from './contracts';
import { AdminReadError, readAdmin } from './data';
import { Audit, Enterprises, History, TenantHeading } from './enterprises';
import { AdminFeedback } from './feedback';
import { SubscriptionDetail, SubscriptionList } from './subscriptions';
import './admin.css';

export const metadata: Metadata = { title: 'Espace Tech Admin' };

async function TenantContent({
  query,
  origin,
}: {
  query: AdminQuery;
  origin: string;
}) {
  const id = adminId(query.tenant);
  const subscriptionId = adminId(query.subscription);
  if (!id || (query.subscription !== undefined && !subscriptionId)) notFound();
  const base = `tenants/${id}`;
  const offset = adminOffset(query.offset);
  const planOffset = adminOffset(query.planOffset);
  const tab =
    subscriptionId || (query.tab !== 'history' && query.tab !== 'audit')
      ? 'subscriptions'
      : query.tab;
  const tenant = await readAdmin<Tenant>(base);

  let content;
  if (tab === 'history') {
    content = (
      <History
        tenant={tenant}
        page={await readAdmin<Page<StatusEvent>>(
          `${base}/status-history?offset=${offset}`,
        )}
      />
    );
  } else if (tab === 'audit') {
    content = (
      <Audit
        tenant={tenant}
        page={await readAdmin<Page<AuditEvent>>(
          `${base}/audit?offset=${offset}`,
        )}
      />
    );
  } else if (subscriptionId) {
    const path = `${base}/subscriptions/${subscriptionId}`;
    const [subscription, payments, plans] = await Promise.all([
      readAdmin<Subscription>(path),
      readAdmin<Page<Payment>>(`${path}/payments?offset=${offset}`),
      readAdmin<Page<Plan>>(`plans?offset=${planOffset}`),
    ]);
    content = (
      <SubscriptionDetail
        tenant={tenant}
        subscription={subscription}
        payments={payments}
        plans={plans}
        origin={origin}
        planOffset={planOffset}
      />
    );
  } else {
    const [page, plans] = await Promise.all([
      readAdmin<Page<Subscription>>(`${base}/subscriptions?offset=${offset}`),
      readAdmin<Page<Plan>>(`plans?offset=${planOffset}`),
    ]);
    content = (
      <SubscriptionList
        tenant={tenant}
        page={page}
        plans={plans}
        origin={origin}
        planOffset={planOffset}
      />
    );
  }
  return (
    <>
      <TenantHeading tenant={tenant} origin={origin} tab={tab} />
      {content}
    </>
  );
}

async function AdminContent({
  query,
  origin,
}: {
  query: AdminQuery;
  origin: string;
}) {
  try {
    if (query.tenant !== undefined || query.subscription !== undefined)
      return await TenantContent({ query, origin });
    const offset = adminOffset(query.offset);
    if (query.view === 'plans') {
      const page = await readAdmin<Page<Plan>>(`plans?offset=${offset}`);
      return (
        <>
          <h1>Catalogue</h1>
          <Catalogue page={page} origin={origin} />
        </>
      );
    }
    if (query.view === 'tenants') {
      const status = ['active', 'inactive', 'suspended'].find(
        (value) => value === query.status,
      );
      const page = await readAdmin<Page<Tenant>>(
        `tenants?offset=${offset}${status ? `&status=${status}` : ''}`,
      );
      return (
        <>
          <h1>Entreprises</h1>
          <Enterprises page={page} status={status} />
        </>
      );
    }
    const [tenants, plans] = await Promise.all([
      readAdmin<Page<Tenant>>('tenants?limit=5'),
      readAdmin<Page<Plan>>('plans?limit=5'),
    ]);
    return (
      <>
        <h1>Vue d’ensemble</h1>
        <Enterprises page={tenants} recent />
        <Catalogue page={plans} />
      </>
    );
  } catch (error) {
    if (!(error instanceof AdminReadError)) throw error;
    return (
      <div className="admin-panel" role="alert">
        <h1>Données indisponibles</h1>
        <p>
          {error.status === 429
            ? 'Trop de requêtes. Attendez avant de réessayer.'
            : 'La plateforme n’a pas pu répondre à cette demande.'}
        </p>
        <form>
          <button type="submit" className="admin-button admin-secondary">
            Réessayer
          </button>
          {Object.entries(query).map(
            ([key, value]) =>
              typeof value === 'string' && (
                <input key={key} type="hidden" name={key} value={value} />
              ),
          )}
        </form>
      </div>
    );
  }
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<AdminQuery>;
}) {
  const access = await serverPlatformAccess();
  if (access.kind === 'anonymous') redirect('/connexion?session=required');
  if (access.kind === 'forbidden') notFound();
  if (access.kind === 'unavailable') {
    return (
      <AuthShell
        title="Vérification de l’accès indisponible"
        description="Le serveur n’a pas pu vérifier votre autorisation."
      >
        <a className="button primary" href="/admin">
          Réessayer
        </a>
      </AuthShell>
    );
  }
  const query = await searchParams;
  const origin = apiOrigin();
  const section =
    query.tenant !== undefined || query.view === 'tenants'
      ? 'tenants'
      : query.view === 'plans'
        ? 'plans'
        : 'overview';
  return (
    <div className="admin-shell">
      <a className="admin-skip" href="#admin-main">
        Aller au contenu
      </a>
      <aside className="admin-sidebar">
        <Brand />
        <nav aria-label="Navigation administrative">
          <a
            href="/admin"
            aria-current={section === 'overview' ? 'page' : undefined}
          >
            Vue d’ensemble
          </a>
          <a
            href="/admin?view=tenants"
            aria-current={section === 'tenants' ? 'page' : undefined}
          >
            Entreprises
          </a>
          <a
            href="/admin?view=plans"
            aria-current={section === 'plans' ? 'page' : undefined}
          >
            Catalogue
          </a>
        </nav>
      </aside>
      <header className="admin-header">
        <div>
          <strong>Espace Tech Admin</strong>
          <small>
            {access.identity.user.email} · Administrateur plateforme actif
          </small>
        </div>
        <Logout origin={origin} />
      </header>
      <main id="admin-main" className="admin-main" tabIndex={-1}>
        <AdminFeedback>
          <Suspense
            fallback={
              <p role="status" aria-busy="true">
                Chargement des données…
              </p>
            }
          >
            <AdminContent query={query} origin={origin} />
          </Suspense>
        </AdminFeedback>
      </main>
    </div>
  );
}
