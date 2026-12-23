import type { Instant } from '@/lib/graphql-scalars';

export type MemoryKind = 'RULE' | 'NOTE';
export type MemoryScopeKind = 'PERSONAL' | 'CUSTOMER' | 'TENANT' | 'SESSION';
export type MemoryStatus = 'ACTIVE' | 'FORGOTTEN' | 'EXPIRED';
export type MemoryAction = 'EDIT' | 'PROMOTE' | 'FORGET' | 'RESTORE' | 'DELETE';
export type MemoryChange = 'CREATED' | 'UPDATED' | 'MOVED' | 'PROMOTED' | 'FORGOTTEN' | 'RESTORED';
export type MemoryActorKind = 'TECHNICIAN' | 'ANALYZER';

export interface MemoryOrganization {
  id: string;
  name: string;
}

export interface MemoryScope {
  kind: MemoryScopeKind;
  organizations: MemoryOrganization[];
}

export interface MemoryActor {
  kind: MemoryActorKind;
  user: { id: string; firstName: string | null; lastName: string | null } | null;
}

export interface MemorySource {
  dialog: { id: string; title: string | null } | null;
  quote: string | null;
  contributor: MemoryActor | null;
  recordedAt: Instant;
}

export interface MemoryTarget {
  type: string;
  id: string;
}

export interface MemoryEntry {
  id: string;
  currentRevision: { id: string };
  kind: MemoryKind;
  status: MemoryStatus;
  text: string;
  scope: MemoryScope;
  targets: MemoryTarget[];
  author: MemoryActor;
  source: MemorySource | null;
  /** The analyzer's "this note reads like a rule", with the wording it suggests. */
  candidate: { suggestedText: string } | null;
  tokenEstimate: number | null;
  createdAt: Instant;
  updatedAt: Instant;
  expiresAt: Instant | null;
  lastRecalledAt: Instant | null;
  allowedActions: MemoryAction[];
}

export interface MemoryRevision {
  id: string;
  kind: MemoryKind;
  change: MemoryChange;
  text: string;
  scope: MemoryScope;
  actor: MemoryActor;
  recordedAt: Instant;
  validFrom: Instant;
  validTo: Instant | null;
}

export interface MemoryFilter {
  kinds?: MemoryKind[];
  statuses?: MemoryStatus[];
  isCandidate?: boolean;
  scope?: MemoryScopeKind | null;
  organizationId?: string | null;
  search?: string | null;
}

export interface MemoryScopeInput {
  kind: MemoryScopeKind;
  organizationIds?: string[];
}

export interface MemoryPageInfo {
  hasNextPage: boolean;
  hasPreviousPage: boolean;
  startCursor: string | null;
  endCursor: string | null;
}

export interface MemoryEntriesPage {
  entries: MemoryEntry[];
  pageInfo: MemoryPageInfo;
  filteredCount: number;
}

export interface MemoryHistoryPage {
  revisions: MemoryRevision[];
  pageInfo: MemoryPageInfo;
}
