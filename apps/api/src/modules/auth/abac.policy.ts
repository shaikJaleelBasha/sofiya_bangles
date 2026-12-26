import {
  type AccountStatus,
  type OnboardingStatus,
  normalizeRole,
} from './auth.constants.js';

export type AbacAction =
  | 'product:create'
  | 'product:update'
  | 'product:delete'
  | 'product:read'
  | 'store:create'
  | 'store:update'
  | 'store:read'
  | 'admin:onboard'
  | 'admin:manage'
  | 'totp:manage'
  | 'audit:read:all';

export interface AbacSubject {
  id: string;
  role: string;
  accountStatus?: AccountStatus | string;
  onboardingStatus?: OnboardingStatus | string;
  mfaVerified?: boolean;
  ownedStoreIds?: string[];
}

export interface AbacResource {
  ownerUserId?: string;
  storeId?: string;
  storeOwnerUserId?: string;
  storeStatus?: string;
  productStatus?: string;
  deletedAt?: string | null;
  targetRole?: string;
  targetUserId?: string;
}

export interface AbacDecision {
  allowed: boolean;
  reason: string;
}

function deny(reason: string): AbacDecision {
  return { allowed: false, reason };
}

function allow(reason = 'policy_satisfied'): AbacDecision {
  return { allowed: true, reason };
}

/**
 * Centralized Attribute-Based Access Control (ABAC) policy engine.
 * Works alongside RBAC (role/permissions) and PostgreSQL RLS (database enforcement).
 */
export function evaluateAbacPolicy(
  subject: AbacSubject,
  action: AbacAction,
  resource: AbacResource = {},
): AbacDecision {
  const role = normalizeRole(subject.role);
  if (!role) {
    return deny('invalid_subject_role');
  }

  if (subject.accountStatus && subject.accountStatus !== 'ACTIVE') {
    return deny('subject_account_inactive');
  }

  const isPrivileged = role === 'SUPER_ADMIN' || role === 'ADMIN';
  const onboardingComplete = !subject.onboardingStatus || subject.onboardingStatus === 'COMPLETED';
  const mfaOk = Boolean(subject.mfaVerified);

  switch (action) {
    case 'totp:manage': {
      if (!isPrivileged) {
        return deny('totp_restricted_to_privileged_roles');
      }
      if (subject.onboardingStatus === 'PENDING_CREDENTIALS') {
        return deny('credentials_setup_required_first');
      }
      if (resource.targetUserId && resource.targetUserId !== subject.id) {
        return deny('cannot_manage_another_users_totp');
      }
      return allow('own_totp_allowed');
    }

    case 'store:create': {
      if (!isPrivileged) return deny('role_cannot_create_store');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      return allow('privileged_mfa_verified');
    }

    case 'store:update': {
      if (!isPrivileged) return deny('role_cannot_update_store');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      if (!resource.ownerUserId || resource.ownerUserId !== subject.id) {
        return deny('not_store_owner');
      }
      return allow('store_owner_verified');
    }

    case 'store:read': {
      if (resource.storeStatus === 'ACTIVE') return allow('active_store_visible');
      if (resource.ownerUserId && resource.ownerUserId === subject.id) return allow('store_owner');
      if (role === 'SUPER_ADMIN' && mfaOk) return allow('super_admin_store_audit');
      return deny('store_not_accessible');
    }

    case 'product:create': {
      if (!isPrivileged) return deny('role_cannot_create_product');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      if (resource.storeStatus && resource.storeStatus !== 'ACTIVE') {
        return deny('store_not_active');
      }
      const ownsStore =
        (resource.storeOwnerUserId && resource.storeOwnerUserId === subject.id) ||
        (resource.storeId && (subject.ownedStoreIds ?? []).includes(resource.storeId));
      if (!ownsStore) {
        return deny('not_store_owner');
      }
      return allow('store_owner_product_create');
    }

    case 'product:update':
    case 'product:delete': {
      if (!isPrivileged) return deny('role_cannot_modify_product');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      // Strict ownership: even SUPER_ADMIN cannot edit/delete an ADMIN's product!
      if (!resource.ownerUserId || resource.ownerUserId !== subject.id) {
        return deny('not_product_owner');
      }
      return allow('product_owner_verified');
    }

    case 'product:read': {
      if (resource.deletedAt) return deny('product_deleted');
      if (resource.productStatus === 'PUBLISHED' && (!resource.storeStatus || resource.storeStatus === 'ACTIVE')) {
        return allow('published_product_visible');
      }
      if (resource.ownerUserId && resource.ownerUserId === subject.id) {
        return allow('product_owner_draft_read');
      }
      return deny('product_not_visible');
    }

    case 'admin:onboard': {
      if (role !== 'SUPER_ADMIN') return deny('only_super_admin_can_onboard_admin');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      if (resource.targetRole && resource.targetRole !== 'ADMIN') {
        return deny('magic_link_onboarding_only_for_admin');
      }
      return allow('super_admin_onboard_admin');
    }

    case 'admin:manage': {
      if (role !== 'SUPER_ADMIN') return deny('only_super_admin_can_manage_admins');
      if (!onboardingComplete) return deny('onboarding_incomplete');
      if (!mfaOk) return deny('mfa_verification_required');
      if (resource.targetRole === 'SUPER_ADMIN') {
        return deny('cannot_modify_super_admin');
      }
      return allow('super_admin_manage_admin');
    }

    case 'audit:read:all': {
      if (role !== 'SUPER_ADMIN') return deny('only_super_admin_can_read_all_audits');
      if (!mfaOk) return deny('mfa_verification_required');
      return allow('super_admin_audit_read');
    }

    default:
      return deny('unknown_action');
  }
}
