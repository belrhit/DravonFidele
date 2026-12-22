import { BadRequestException } from '@nestjs/common';

function readInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)$/.test(value))
    throw new BadRequestException();
  const number = Number(value);
  if (number < min || number > max) throw new BadRequestException();
  return number;
}

export function tenantListQuery(query: Record<string, unknown>) {
  if (
    Object.keys(query).some(
      (key) => !['limit', 'offset', 'status'].includes(key),
    )
  )
    throw new BadRequestException();
  const { status } = query;
  if (
    status !== undefined &&
    (typeof status !== 'string' || !/^[a-z][a-z0-9_-]{0,31}$/.test(status))
  )
    throw new BadRequestException();
  return {
    limit: readInteger(query.limit, 20, 1, 50),
    offset: readInteger(query.offset, 0, 0, 10_000),
    status,
  };
}
