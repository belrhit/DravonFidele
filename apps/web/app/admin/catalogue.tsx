import { ActionForm } from './action-form';
import { money, type Page, type Plan } from './contracts';
import { Panel, Pager, Status, Table } from './ui';

function OfferForm({ origin, plan }: { origin: string; plan?: Plan }) {
  return (
    <ActionForm
      origin={origin}
      path={plan ? `plans/${plan.id}/update` : 'plans'}
      title={plan ? 'Modifier' : 'Créer une offre'}
      primary={!plan}
      target={plan?.name ?? 'Catalogue des offres'}
      effect="Le tarif s’applique aux nouvelles souscriptions. Les prix des contrats existants sont conservés."
      fixed={{ currency: 'MAD' }}
      fields={[
        ...(plan
          ? []
          : [
              {
                name: 'code',
                label: 'Code (minuscules, chiffres, tiret ou tiret bas)',
                max: 32,
              },
            ]),
        { name: 'name', label: 'Nom', max: 120, initial: plan?.name },
        {
          name: 'description',
          label: 'Description',
          kind: 'textarea',
          max: 500,
          initial: plan?.description,
        },
        {
          name: 'annualPriceMinor',
          label: 'Prix annuel (MAD)',
          kind: 'money',
          initial: plan
            ? (plan.annualPriceMinor / 100).toFixed(2).replace('.', ',')
            : undefined,
        },
      ]}
    />
  );
}

export function Catalogue({
  page,
  origin,
}: {
  page: Page<Plan>;
  origin?: string;
}) {
  return (
    <Panel
      title={origin ? 'Offres du catalogue' : 'Offres récentes'}
      action={
        origin ? (
          <OfferForm origin={origin} />
        ) : (
          <a href="/admin?view=plans">Voir le catalogue</a>
        )
      }
    >
      <Table
        title="Offres"
        columns={[
          'Offre',
          'Description',
          'Prix annuel',
          'Statut',
          ...(origin ? ['Actions'] : []),
        ]}
        empty="Aucune offre à afficher."
        rows={page.items.map((plan) => ({
          id: plan.id,
          cells: [
            <>
              {plan.name}
              <small>{plan.code}</small>
            </>,
            plan.description,
            money(plan.annualPriceMinor, plan.currency),
            <Status value={plan.archivedAt ? 'Archivé' : 'active'} />,
            ...(origin
              ? [
                  plan.archivedAt ? (
                    '—'
                  ) : (
                    <div className="admin-actions">
                      <OfferForm origin={origin} plan={plan} />
                      <ActionForm
                        origin={origin}
                        path={`plans/${plan.id}/archive`}
                        title="Archiver"
                        target={plan.name}
                        effect="Cette offre ne sera plus disponible pour de nouvelles souscriptions."
                        danger
                      />
                    </div>
                  ),
                ]
              : []),
          ],
        }))}
      />
      {origin && (
        <Pager
          page={page}
          title="Pages du catalogue"
          query={{ view: 'plans' }}
        />
      )}
    </Panel>
  );
}
