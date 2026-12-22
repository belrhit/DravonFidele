import { ActionForm } from './action-form';
import {
  adminHref,
  label,
  timestamp,
  type AuditEvent,
  type Page,
  type StatusEvent,
  type Tenant,
} from './contracts';
import { Pager, Panel, Status, Table } from './ui';

export function Enterprises({
  page,
  recent,
  status,
}: {
  page: Page<Tenant>;
  recent?: boolean;
  status?: string;
}) {
  return (
    <Panel
      title={recent ? 'Entreprises récentes' : 'Entreprises enregistrées'}
      action={
        recent ? (
          <a href="/admin?view=tenants">Voir les entreprises</a>
        ) : (
          <form action="/admin" className="admin-actions">
            <input type="hidden" name="view" value="tenants" />
            <label>
              Statut administratif{' '}
              <select name="status" defaultValue={status ?? ''}>
                <option value="">Tous</option>
                <option value="active">Actives</option>
                <option value="inactive">Inactives</option>
                <option value="suspended">Suspendues</option>
              </select>
            </label>
            <button type="submit" className="admin-button admin-secondary">
              Filtrer
            </button>
          </form>
        )
      }
    >
      <Table
        title="Entreprises"
        columns={['Entreprise', 'Statut administratif', 'Inscription']}
        rows={page.items.map((tenant) => ({
          id: tenant.id,
          cells: [
            <a href={adminHref({ tenant: tenant.id })}>{tenant.legalName}</a>,
            <Status value={tenant.status} />,
            timestamp(tenant.createdAt),
          ],
        }))}
        empty="Aucune entreprise à afficher."
      />
      {!recent && (
        <Pager
          title="Pages des entreprises"
          page={page}
          query={{ view: 'tenants', status }}
        />
      )}
    </Panel>
  );
}

export function TenantHeading({
  tenant,
  origin,
  tab,
}: {
  tenant: Tenant;
  origin: string;
  tab: string;
}) {
  const transition =
    tenant.status === 'active'
      ? {
          value: 'suspend',
          name: 'Suspendre',
          effect:
            'L’entreprise disparaîtra de la liste des entreprises actives du commerçant.',
        }
      : tenant.status === 'suspended'
        ? {
            value: 'reactivate',
            name: 'Réactiver',
            effect:
              'L’entreprise redeviendra accessible aux commerçants habilités.',
          }
        : tenant.status === 'inactive'
          ? {
              value: 'activate',
              name: 'Activer',
              effect:
                'L’entreprise deviendra accessible aux commerçants habilités.',
            }
          : undefined;
  return (
    <>
      <a href="/admin?view=tenants">Entreprises</a>
      <div className="admin-page-heading">
        <div>
          <h1>{tenant.legalName}</h1>
          <p>
            Statut administratif <Status value={tenant.status} />
          </p>
        </div>
        {transition && (
          <ActionForm
            origin={origin}
            path={`tenants/${tenant.id}/status`}
            title={transition.name}
            target={tenant.legalName}
            effect={transition.effect}
            fixed={{ operation: transition.value }}
            danger={transition.value === 'suspend'}
            fields={
              transition.value === 'suspend'
                ? [
                    {
                      name: 'reason',
                      label: 'Motif',
                      kind: 'textarea',
                      max: 500,
                    },
                  ]
                : []
            }
          />
        )}
      </div>
      <dl className="admin-facts">
        <div>
          <dt>Identifiant</dt>
          <dd>{tenant.id}</dd>
        </div>
        <div>
          <dt>Référence</dt>
          <dd>{tenant.slug}</dd>
        </div>
        <div>
          <dt>Fuseau</dt>
          <dd>{tenant.timezone}</dd>
        </div>
        <div>
          <dt>Langue</dt>
          <dd>{tenant.defaultLocale}</dd>
        </div>
        <div>
          <dt>Inscription</dt>
          <dd>{timestamp(tenant.createdAt)}</dd>
        </div>
      </dl>
      <nav className="admin-tabs" aria-label="Fiche entreprise">
        {[
          ['subscriptions', 'Abonnements'],
          ['history', 'Historique'],
          ['audit', 'Audit'],
        ].map(([key, name]) => (
          <a
            key={key}
            href={adminHref({ tenant: tenant.id, tab: key })}
            aria-current={key === tab ? 'page' : undefined}
          >
            {name}
          </a>
        ))}
      </nav>
    </>
  );
}

export function History({
  tenant,
  page,
}: {
  tenant: Tenant;
  page: Page<StatusEvent>;
}) {
  return (
    <Panel title="Historique administratif">
      <Table
        title="Historique administratif"
        columns={['Date', 'État précédent', 'Nouvel état', 'Motif', 'Acteur']}
        rows={page.items.map((event) => ({
          id: event.id,
          cells: [
            timestamp(event.createdAt),
            label(event.previousStatus),
            label(event.status),
            event.reason ?? '—',
            event.actorId,
          ],
        }))}
        empty="Aucun changement de statut enregistré."
      />
      <Pager
        title="Pages de l’historique"
        page={page}
        query={{ tenant: tenant.id, tab: 'history' }}
      />
    </Panel>
  );
}

export function Audit({
  tenant,
  page,
}: {
  tenant: Tenant;
  page: Page<AuditEvent>;
}) {
  return (
    <Panel title="Journal d’audit">
      <Table
        title="Événements d’audit"
        columns={['Date', 'Action', 'Résultat', 'Acteur', 'Cible']}
        rows={page.items.map((event) => ({
          id: event.id,
          cells: [
            timestamp(event.createdAt),
            label(event.action),
            label(event.result),
            event.actorId ?? '—',
            event.resourceId ?? '—',
          ],
        }))}
        empty="Aucun événement d’audit disponible."
      />
      <Pager
        title="Pages de l’audit"
        page={page}
        query={{ tenant: tenant.id, tab: 'audit' }}
      />
    </Panel>
  );
}
