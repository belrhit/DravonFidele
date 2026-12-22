import type { Subscription } from '../../generated/prisma';

const contractDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Casablanca',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function commercialToday(now = new Date()) {
  const fields = Object.fromEntries(
    contractDate.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return new Date(`${fields.year}-${fields.month}-${fields.day}`);
}

export function annualEnd(start: Date) {
  const year = start.getUTCFullYear() + 1;
  const month = start.getUTCMonth();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), days)));
}

export function subscriptionView(
  subscription: Subscription,
  paidMinor: number,
  today = commercialToday(),
) {
  const paymentStatus =
    paidMinor === subscription.amountMinor
      ? 'paid'
      : paidMinor
        ? 'partial'
        : 'unpaid';
  const status = subscription.cancelledAt
    ? 'cancelled'
    : today >= subscription.endsOn
      ? 'expired'
      : paymentStatus !== 'paid'
        ? 'pending_payment'
        : today < subscription.startsOn
          ? 'scheduled'
          : 'active';
  return {
    ...subscription,
    startsOn: subscription.startsOn.toISOString().slice(0, 10),
    endsOn: subscription.endsOn.toISOString().slice(0, 10),
    paidMinor,
    balanceMinor: subscription.amountMinor - paidMinor,
    paymentStatus,
    status,
  };
}
