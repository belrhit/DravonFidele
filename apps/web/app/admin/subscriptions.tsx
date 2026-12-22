import { ActionForm } from './action-form';
import {
  adminHref,
  civilDate,
  label,
  money,
  timestamp,
  type Page,
  type Payment,
  type Plan,
  type Subscription,
  type Tenant,
} from './contracts';
import { Pager, Panel, Status, Table } from './ui';

const reason = {
  name: 'reason',
  label: 'Motif',
  kind: 'textarea',
  max: 500,
} as const;
const period = (subscription: Subscription) =>
  `${civilDate(subscription.startsOn)} – ${civilDate(subscription.endsOn)}`;

function Subscribe({
  origin,
  tenant,
  plans,
  subscription,
  offset,
}: {
  origin: string;
  tenant: Tenant;
  plans: Page<Plan>;
  subscription?: Subscription;
  offset: number;
}) {
  const options = plans.items
    .filter((plan) => !plan.archivedAt)
    .map((plan) => ({
      value: plan.id,
      label: `${plan.name} · ${money(plan.annualPriceMinor, plan.currency)}`,
    }));
  return (
    <div>
      {options.length ? (
        <ActionForm
          origin={origin}
          path={`tenants/${tenant.id}/subscriptions${subscription ? `/${subscription.id}/renew` : ''}`}
          title={subscription ? 'Renouveler' : 'Souscrire'}
          primary
          target={
            subscription
              ? `${tenant.legalName} · ${period(subscription)}`
              : tenant.legalName
          }
          effect={
            subscription
              ? 'Une nouvelle période liée sera créée, au tarif actuel de l’offre sélectionnée.'
              : 'La période sera créée en attente de règlement.'
          }
          fields={[
            {
              name: 'planId',
              label: 'Offre et tarif annuel',
              kind: 'select',
              options,
            },
            {
              name: 'startsOn',
              label: 'Date de début',
              kind: 'date',
              initial: subscription?.endsOn,
            },
          ]}
          idempotent
        />
      ) : (
        <p>
          Aucune offre active sur cette page.{' '}
          <a href="/admin?view=plans">Ouvrir le catalogue</a>
        </p>
      )}
      <Pager
        title="Pages des offres de souscription"
        page={plans}
        parameter="planOffset"
        query={{ tenant: tenant.id, subscription: subscription?.id, offset }}
      />
    </div>
  );
}

export function SubscriptionList({
  page,
  tenant,
  plans,
  origin,
  planOffset,
}: {
  page: Page<Subscription>;
  tenant: Tenant;
  plans: Page<Plan>;
  origin: string;
  planOffset: number;
}) {
  const names = new Map(plans.items.map((plan) => [plan.id, plan.name]));
  return (
    <Panel
      title="Abonnements"
      action={
        <Subscribe
          origin={origin}
          tenant={tenant}
          plans={plans}
          offset={page.offset}
        />
      }
    >
      <Table
        title="Abonnements"
        columns={[
          'Période (fin exclue)',
          'Offre',
          'État commercial',
          'Règlement',
          'Montant',
          'Solde',
        ]}
        rows={page.items.map((row) => ({
          id: row.id,
          cells: [
            <a href={adminHref({ tenant: tenant.id, subscription: row.id })}>
              {period(row)}
            </a>,
            names.get(row.planId) ?? row.planId,
            <Status value={row.status} />,
            <Status value={row.paymentStatus} />,
            money(row.amountMinor, row.currency),
            money(row.balanceMinor, row.currency),
          ],
        }))}
        empty="Aucun abonnement pour cette entreprise."
      />
      <Pager
        title="Pages des abonnements"
        page={page}
        query={{ tenant: tenant.id, planOffset }}
      />
    </Panel>
  );
}

export function SubscriptionDetail({
  tenant,
  subscription,
  payments,
  plans,
  origin,
  planOffset,
}: {
  tenant: Tenant;
  subscription: Subscription;
  payments: Page<Payment>;
  plans: Page<Plan>;
  origin: string;
  planOffset: number;
}) {
  const base = `tenants/${tenant.id}/subscriptions/${subscription.id}`;
  const target = `${tenant.legalName} · ${period(subscription)}`;
  const currency = subscription.currency;
  const open = subscription.status !== 'cancelled';
  const currentPlan = plans.items.find(
    (plan) => plan.id === subscription.planId,
  );
  return (
    <>
      <a href={adminHref({ tenant: tenant.id })}>Tous les abonnements</a>
      <Panel
        title="Abonnement"
        action={
          open && (
            <div className="admin-actions">
              <Subscribe
                origin={origin}
                tenant={tenant}
                plans={plans}
                subscription={subscription}
                offset={payments.offset}
              />
              <ActionForm
                origin={origin}
                path={`${base}/cancel`}
                title="Annuler l’abonnement"
                target={target}
                effect="La période sera annulée. Les règlements restent dans l’historique et aucun remboursement n’est déclenché."
                fields={[reason]}
                idempotent
                danger
              />
            </div>
          )
        }
      >
        <dl className="admin-facts">
          <div>
            <dt>Période (fin exclue)</dt>
            <dd>{period(subscription)}</dd>
          </div>
          <div>
            <dt>Offre</dt>
            <dd>{currentPlan?.name ?? subscription.planId}</dd>
          </div>
          <div>
            <dt>État commercial</dt>
            <dd>
              <Status value={subscription.status} />
            </dd>
          </div>
          <div>
            <dt>État du règlement</dt>
            <dd>
              <Status value={subscription.paymentStatus} />
            </dd>
          </div>
          <div>
            <dt>Montant contractuel</dt>
            <dd>{money(subscription.amountMinor, currency)}</dd>
          </div>
          <div>
            <dt>Total réglé</dt>
            <dd>{money(subscription.paidMinor, currency)}</dd>
          </div>
          <div>
            <dt>Solde</dt>
            <dd>{money(subscription.balanceMinor, currency)}</dd>
          </div>
          {subscription.previousId && (
            <div>
              <dt>Renouvellement</dt>
              <dd>
                <a
                  href={adminHref({
                    tenant: tenant.id,
                    subscription: subscription.previousId,
                  })}
                >
                  Période précédente
                </a>
              </dd>
            </div>
          )}
          {subscription.cancellationReason && (
            <div>
              <dt>Motif d’annulation</dt>
              <dd>{subscription.cancellationReason}</dd>
            </div>
          )}
        </dl>
      </Panel>
      <Panel
        title="Règlements manuels"
        action={
          open &&
          subscription.balanceMinor > 0 && (
            <ActionForm
              origin={origin}
              path={`${base}/payments`}
              title="Enregistrer un règlement"
              primary
              target={target}
              effect={`Confirmez un règlement effectivement reçu. Solde affiché : ${money(subscription.balanceMinor, currency)}.`}
              fixed={{ currency }}
              idempotent
              fields={[
                {
                  name: 'amountMinor',
                  label: `Montant (${currency})`,
                  kind: 'money',
                },
                {
                  name: 'paidOn',
                  label: 'Date réelle du règlement',
                  kind: 'date',
                },
                {
                  name: 'method',
                  label: 'Moyen de règlement',
                  kind: 'select',
                  options: ['bank_transfer', 'cash', 'other'].map((value) => ({
                    value,
                    label: label(value),
                  })),
                },
                {
                  name: 'methodDetail',
                  label: 'Précision sur le moyen',
                  max: 120,
                  when: { name: 'method', value: 'other' },
                },
                {
                  name: 'externalReference',
                  label: 'Référence externe',
                  max: 120,
                  optional: true,
                },
                {
                  name: 'note',
                  label: 'Note',
                  kind: 'textarea',
                  max: 500,
                  optional: true,
                },
              ]}
            />
          )
        }
      >
        <Table
          title="Règlements manuels"
          columns={[
            'Date du règlement',
            'Moyen',
            'Montant',
            'État',
            'Détails',
            'Actions',
          ]}
          empty="Aucun règlement enregistré."
          rows={payments.items.map((payment) => ({
            id: payment.id,
            cells: [
              civilDate(payment.paidOn),
              payment.methodDetail
                ? `${label(payment.method)} · ${payment.methodDetail}`
                : label(payment.method),
              money(payment.amountMinor, payment.currency),
              <Status value={payment.voidedAt ? 'cancelled' : 'Valide'} />,
              <details>
                <summary>Consulter</summary>
                <dl>
                  <div>
                    <dt>Référence</dt>
                    <dd>{payment.externalReference ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Note</dt>
                    <dd>{payment.note ?? '—'}</dd>
                  </div>
                  <div>
                    <dt>Saisie</dt>
                    <dd>
                      {timestamp(payment.createdAt)} · {payment.recordedById}
                    </dd>
                  </div>
                  {payment.voidedAt && (
                    <div>
                      <dt>Annulation</dt>
                      <dd>
                        {timestamp(payment.voidedAt)} · {payment.voidedById}
                      </dd>
                      <dd>{payment.voidReason}</dd>
                    </div>
                  )}
                </dl>
              </details>,
              payment.voidedAt ? (
                '—'
              ) : (
                <ActionForm
                  origin={origin}
                  path={`${base}/payments/${payment.id}/void`}
                  title="Annuler le règlement"
                  target={`${target} · ${money(payment.amountMinor, payment.currency)} · ${civilDate(payment.paidOn)} · ${payment.externalReference ?? payment.id}`}
                  effect="Le règlement restera visible et sera retiré du total réglé."
                  fields={[reason]}
                  idempotent
                  danger
                />
              ),
            ],
          }))}
        />
        <Pager
          title="Pages des règlements"
          page={payments}
          query={{
            tenant: tenant.id,
            subscription: subscription.id,
            planOffset,
          }}
        />
      </Panel>
    </>
  );
}
