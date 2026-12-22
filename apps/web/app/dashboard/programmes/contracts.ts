export type Engine = 'STAMPS' | 'POINTS';
export type Site = { id: string; name: string };
export type Company = { tenantId: string; legalName: string };

export type Eligibility = {
  minimumMinor?: number;
  maximumMinor?: number;
  conditions?: string;
  exclusions?: string;
};

export type Reward = {
  name: string;
  description?: string;
  type: 'ITEM' | 'FIXED_DISCOUNT' | 'PERCENT_DISCOUNT' | 'CUSTOM';
  cost?: number;
  eligibility?: Eligibility;
  availabilityLimit?: number;
  locationIds?: string[];
  terms?: string;
  enabled?: boolean;
  discountMinor?: number;
  discountBasisPoints?: number;
};

export type Config = {
  name: string;
  description?: string;
  currency?: string;
  earning?: {
    mode?: 'FIXED' | 'PROPORTIONAL' | 'TIERS';
    units?: number;
    amountMinor?: number;
    rounding?: 'FLOOR' | 'CEIL' | 'HALF_UP';
    tiers?: { minimumMinor?: number; units?: number }[];
  };
  eligibility?: Eligibility;
  limits?: { perTransaction?: number; perPeriod?: number; periodDays?: number };
  expiration?: {
    mode: 'NONE' | 'DURATION' | 'DATE';
    date?: string;
    days?: number;
  };
  rewards?: Reward[];
  levels?: { name: string; minimumUnits?: number }[];
};

export type VersionSummary = {
  id: string;
  number: number;
  status: 'DRAFT' | 'PUBLISHED';
  publishedAt: string | null;
  publisherId: string | null;
};

export type Version = VersionSummary & {
  revision: string;
  configuration: Config;
  locationIds: string[];
};

export type Program = {
  id: string;
  name: string;
  engine: Engine;
  status: 'PUBLISHED' | 'UNPUBLISHED';
  hasDraft: boolean;
};

export type Detail = Pick<Program, 'id' | 'engine' | 'status'> & {
  draft: Version | null;
  versions: VersionSummary[];
};

export const engineNames: Record<Engine, string> = {
  STAMPS: 'Tampons',
  POINTS: 'Points',
};
