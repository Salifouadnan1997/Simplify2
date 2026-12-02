/**
 * Simplify — Phase 2 Centralized & Decoupled Monetization Architecture
 * Strict domain types for the 6 validated billing modes, multi-bucket credit wallets,
 * persistent AI operations ledger, and entitlement decisions.
 */

export const VALID_BILLING_MODES = [
  'FREE',
  'QUOTA',
  'SUBSCRIPTION_INCLUDED',
  'CREDITS',
  'USAGE_METERED',
  'HYBRID',
] as const;

export type BillingMode = (typeof VALID_BILLING_MODES)[number];

export type QuotaPeriod = 'none' | 'daily' | 'monthly' | 'lifetime' | 'per_project';

export type WalletBucket = 'bonus' | 'subscription' | 'purchased';

export type LedgerEntryType =
  | 'grant'
  | 'debit'
  | 'refund'
  | 'expire'
  | 'adjustment'
  | 'legacy_sync';

export type AiOperationStatus =
  | 'locked'
  | 'executing'
  | 'succeeded'
  | 'failed_certain'
  | 'pending_reconciliation'
  | 'refunded'
  | 'reconciled';

export interface WalletBucketSplit {
  bonus: number;
  subscription: number;
  purchased: number;
}

export interface CreditWalletSnapshot {
  userId: number;
  bonusBalance: number;
  subscriptionBalance: number;
  purchasedBalance: number;
  totalBalance: number;
  subscriptionExpiresAt: string | null;
  welcomeBonusClaimedAt: string | null;
  totalGranted: number;
  totalConsumed: number;
  totalRefunded: number;
}

export interface CapabilityDefinition {
  code: string;
  moduleCode: string;
  name: string;
  description: string;
  billingMode: BillingMode;
  isFreeByPolicy: boolean;
  isAiPowered: boolean;
  requiresExternalApi: boolean;
  defaultProviderCode: string | null;
  creditCost: number;
  unitLabel: string;
  estimatedUnitCostUsdMicros: number;
  defaultQuotaPeriod: QuotaPeriod;
  legacyResourceKey: string | null;
  status: 'active' | 'beta' | 'deprecated' | 'disabled';
}

export interface EntitlementEvaluationInput {
  userId: number;
  capabilityCode: string;
  units?: number;
  creditCostOverride?: number;
  projectId?: string;
  email?: string;
  role?: string;
}

export interface EntitlementDecision {
  allowed: boolean;
  isAdmin: boolean;
  planId: string;
  capabilityCode: string;
  moduleCode: string;
  effectiveMode: BillingMode;
  isFreeByPolicy: boolean;
  requiresCredits: boolean;
  creditsRequired: number;
  wallet: CreditWalletSnapshot;
  quota: {
    enforced: boolean;
    periodType: QuotaPeriod;
    periodKey: string;
    limit: number | null; // -1 = unlimited, 0 = blocked, >0 = strict cap
    used: number;
    remaining: number | null;
  };
  reason?:
    | 'CAPABILITY_NOT_FOUND'
    | 'CAPABILITY_DISABLED'
    | 'PLAN_NOT_ELIGIBLE'
    | 'QUOTA_EXCEEDED'
    | 'INSUFFICIENT_CREDITS'
    | 'INVALID_USER';
  upgradeRequired: boolean;
  topUpRecommended: boolean;
}

export interface PersistentOperationRecord {
  id: string;
  idempotencyKey: string;
  userId: number;
  moduleCode: string;
  capabilityCode: string;
  providerCode: string | null;
  modelName: string | null;
  status: AiOperationStatus;
  creditsEstimated: number;
  creditsDebited: number;
  creditsRefunded: number;
  walletSplit: WalletBucketSplit;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsdMicros: number;
  errorCode: string | null;
  errorMessage: string | null;
  instanceId: string | null;
  lockedAt: string | null;
  expiresAt: string;
  completedAt: string | null;
  reconciledAt: string | null;
}

export interface ReconciliationSummary {
  scannedAt: string;
  expiredLocksMarked: number;
  pendingReconciliationCount: number;
  markedOperationIds: string[];
}
