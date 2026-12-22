export type Page<T> = {
  items: T[];
  limit: number;
  offset: number;
  nextOffset: number | null;
};

export type Tenant = {
  id: string;
  legalName: string;
  slug: string;
  status: string;
  timezone: string;
  defaultLocale: string;
  createdAt: string;
};

export type Plan = {
  id: string;
  code: string;
  name: string;
  description: string;
  annualPriceMinor: number;
  currency: string;
  archivedAt: string | null;
};

export type Subscription = {
  id: string;
  planId: string;
  startsOn: string;
  endsOn: string;
  amountMinor: number;
  paidMinor: number;
  balanceMinor: number;
  currency: string;
  status: string;
  paymentStatus: string;
  previousId: string | null;
  cancellationReason: string | null;
};

export type Payment = {
  id: string;
  amountMinor: number;
  currency: string;
  method: string;
  methodDetail: string | null;
  externalReference: string | null;
  paidOn: string;
  createdAt: string;
  recordedById: string;
  note: string | null;
  voidedAt: string | null;
  voidedById: string | null;
  voidReason: string | null;
};

export type StatusEvent = {
  id: string;
  actorId: string;
  createdAt: string;
  previousStatus: string;
  status: string;
  reason: string | null;
};

export type AuditEvent = {
  id: string;
  actorId: string | null;
  createdAt: string;
  action: string;
  resourceId: string | null;
  result: string;
};

export type AdminQuery = Record<string, string | string[] | undefined>;

export function adminHref(
  query: Record<string, string | number | undefined> = {},
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) params.set(key, String(value));
  const suffix = params.toString();
  return suffix ? `/admin?${suffix}` : '/admin';
}

export function adminId(value: AdminQuery[string]) {
  return typeof value === 'string' &&
    /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value)
    ? value.toLowerCase()
    : undefined;
}

export function adminOffset(value: AdminQuery[string]) {
  return typeof value === 'string' &&
    /^(0|[1-9]\d{0,4})$/.test(value) &&
    Number(value) <= 10_000
    ? Number(value)
    : 0;
}

export function money(minor: number, currency: string) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

export function minorUnits(input: string) {
  const parts = /^(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!parts?.[1])
    throw new Error('Saisissez un montant avec deux décimales au maximum.');
  const minor =
    Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  if (minor < 1 || minor > 2_147_483_647)
    throw new Error('Le montant est hors des limites autorisées.');
  return minor;
}

export function civilDate(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(value));
}

export function timestamp(value: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Casablanca',
  }).format(new Date(value));
}

const labels: Record<string, string> = {
  active: 'Actif',
  inactive: 'Inactif',
  suspended: 'Suspendu',
  pending_payment: 'En attente de règlement',
  scheduled: 'Planifié',
  expired: 'Expiré',
  cancelled: 'Annulé',
  unpaid: 'Non réglé',
  partial: 'Partiellement réglé',
  paid: 'Réglé',
  bank_transfer: 'Virement',
  cash: 'Espèces',
  other: 'Autre',
  success: 'Réussi',
  unchanged: 'Sans changement',
  denied: 'Refusé',
  error: 'Erreur',
  read_tenant: 'Consultation de l’entreprise',
  list_tenant_status: 'Consultation des statuts',
  change_tenant_status: 'Changement de statut',
  list_subscriptions: 'Liste des abonnements',
  read_subscription: 'Consultation de l’abonnement',
  create_subscription: 'Souscription',
  renew_subscription: 'Renouvellement',
  cancel_subscription: 'Annulation d’abonnement',
  list_payments: 'Liste des règlements',
  record_payment: 'Enregistrement de règlement',
  void_payment: 'Annulation comptable',
  list_tenant_audit: 'Consultation de l’audit',
  create_loyalty_program: 'Création d’un programme de fidélité',
  edit_loyalty_draft: 'Modification d’un brouillon de fidélité',
  derive_loyalty_draft: 'Création d’un brouillon de fidélité',
  publish_loyalty_version: 'Publication d’une version de fidélité',
};

export function label(value: string) {
  return Object.hasOwn(labels, value) ? (labels[value] ?? value) : value;
}
