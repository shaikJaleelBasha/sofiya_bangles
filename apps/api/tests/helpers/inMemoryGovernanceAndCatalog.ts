import crypto from 'node:crypto';
import { ConflictError } from '../../src/logging/index.js';
import type { AccountStatus, AuthRole, OnboardingStatus } from '../../src/modules/auth/auth.constants.js';
import type { GovernanceRepository } from '../../src/modules/auth/governance.repository.js';
import type {
  AdminOnboardingLinkEntity,
  CompleteOnboardingRpcResult,
  GovernedUserProfile,
  MfaChallengeEntity,
  TotpFactorEntity,
} from '../../src/modules/auth/governance.types.js';
import type { CatalogRepository } from '../../src/modules/catalog/catalog.repository.js';
import type {
  ProductCatalogDetailDTO,
  ProductEntity,
  ProductStatus,
  StoreEntity,
  StoreStatus,
} from '../../src/modules/catalog/catalog.types.js';
import type { InMemoryAuthRepository } from './inMemoryAuthRepository.js';

export class InMemoryGovernanceRepository implements GovernanceRepository {
  public meta = new Map<
    string,
    { username: string | null; onboardingStatus: OnboardingStatus; totpEnabled: boolean; createdByUserId: string | null }
  >();
  public totpFactors = new Map<string, TotpFactorEntity>();
  public challenges = new Map<string, MfaChallengeEntity>();
  public onboardingLinks = new Map<string, AdminOnboardingLinkEntity>();
  public sessionMfa = new Map<string, boolean>();

  constructor(private readonly authRepo: InMemoryAuthRepository) {}

  private toGoverned(userId: string): GovernedUserProfile | null {
    const u = this.authRepo.users.get(userId);
    if (!u) return null;
    const m = this.meta.get(userId) ?? {
      username: null,
      onboardingStatus: 'COMPLETED' as OnboardingStatus,
      totpEnabled: false,
      createdByUserId: null,
    };
    return {
      id: u.id,
      fullName: u.fullName,
      username: m.username,
      email: u.email,
      phoneNumber: u.phoneNumber || null,
      passwordHash: u.passwordHash || null,
      role: u.role,
      createdByUserId: m.createdByUserId,
      accountStatus: u.accountStatus,
      onboardingStatus: m.onboardingStatus,
      totpEnabled: m.totpEnabled,
      emailVerified: u.emailVerified,
      failedLoginAttempts: u.failedLoginAttempts,
      lockedUntil: u.lockedUntil,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }

  async findUserByIdentifier(identifier: string): Promise<GovernedUserProfile | null> {
    const norm = identifier.trim().toLowerCase();
    for (const u of this.authRepo.users.values()) {
      const m = this.meta.get(u.id);
      if (u.email === norm || m?.username === norm) {
        return this.toGoverned(u.id);
      }
    }
    return null;
  }

  async findUserById(userId: string): Promise<GovernedUserProfile | null> {
    return this.toGoverned(userId);
  }

  async findUserByUsername(username: string): Promise<GovernedUserProfile | null> {
    const norm = username.trim().toLowerCase();
    for (const [id, m] of this.meta.entries()) {
      if (m.username === norm) return this.toGoverned(id);
    }
    return null;
  }

  async createPendingAdminUser(params: {
    fullName: string;
    email: string;
    invitedByUserId: string;
  }): Promise<GovernedUserProfile> {
    const user = await this.authRepo.createUser({
      fullName: params.fullName,
      email: params.email,
      phoneNumber: `+99${Date.now().toString().slice(-10)}${Math.floor(Math.random() * 90 + 10)}`,
      passwordHash: '',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: false,
      phoneVerified: false,
    });
    // Mark phone empty for pending admin in meta check
    const raw = this.authRepo.users.get(user.id)!;
    raw.phoneNumber = '';
    this.meta.set(user.id, {
      username: null,
      onboardingStatus: 'PENDING_CREDENTIALS',
      totpEnabled: false,
      createdByUserId: params.invitedByUserId,
    });
    return this.toGoverned(user.id)!;
  }

  async createSuperAdminBootstrap(params: {
    fullName: string;
    username: string;
    email: string;
    phoneNumber?: string | null;
    passwordHash: string;
  }): Promise<GovernedUserProfile> {
    if ((await this.countSuperAdmins()) > 0) {
      throw new ConflictError('Only one SUPER_ADMIN allowed', 'SINGLE_SUPER_ADMIN_VIOLATION');
    }
    const user = await this.authRepo.createUser({
      fullName: params.fullName,
      email: params.email,
      phoneNumber: params.phoneNumber ?? '+919999999999',
      passwordHash: params.passwordHash,
      role: 'SUPER_ADMIN',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      phoneVerified: true,
    });
    this.meta.set(user.id, {
      username: params.username.trim().toLowerCase(),
      onboardingStatus: 'PENDING_TOTP',
      totpEnabled: false,
      createdByUserId: null,
    });
    return this.toGoverned(user.id)!;
  }

  async countSuperAdmins(): Promise<number> {
    return this.authRepo.countUsersByRole('SUPER_ADMIN');
  }

  async updateUserGovernanceState(
    userId: string,
    patch: { totpEnabled?: boolean; onboardingStatus?: OnboardingStatus; accountStatus?: AccountStatus; username?: string },
  ): Promise<GovernedUserProfile> {
    const u = this.authRepo.users.get(userId);
    if (!u) throw new Error('User not found');
    const m = this.meta.get(userId) ?? {
      username: null,
      onboardingStatus: 'COMPLETED' as OnboardingStatus,
      totpEnabled: false,
      createdByUserId: null,
    };
    if (patch.totpEnabled !== undefined) m.totpEnabled = patch.totpEnabled;
    if (patch.onboardingStatus !== undefined) m.onboardingStatus = patch.onboardingStatus;
    if (patch.username !== undefined) m.username = patch.username.trim().toLowerCase();
    if (patch.accountStatus !== undefined) u.accountStatus = patch.accountStatus;
    this.meta.set(userId, m);
    return this.toGoverned(userId)!;
  }

  async listAdmins(): Promise<GovernedUserProfile[]> {
    const list: GovernedUserProfile[] = [];
    for (const u of this.authRepo.users.values()) {
      if (u.role === 'ADMIN') list.push(this.toGoverned(u.id)!);
    }
    return list;
  }

  async upsertTotpFactor(params: {
    userId: string;
    secretEncrypted: string;
    secretIv: string;
    secretAuthTag: string;
    recoveryCodesHash: string[];
  }): Promise<TotpFactorEntity> {
    const now = new Date().toISOString();
    const factor: TotpFactorEntity = {
      id: crypto.randomUUID(),
      userId: params.userId,
      secretEncrypted: params.secretEncrypted,
      secretIv: params.secretIv,
      secretAuthTag: params.secretAuthTag,
      isVerified: false,
      lastUsedTimeStep: null,
      recoveryCodesHash: [...params.recoveryCodesHash],
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.totpFactors.set(params.userId, factor);
    return { ...factor };
  }

  async findTotpFactorByUserId(userId: string): Promise<TotpFactorEntity | null> {
    const f = this.totpFactors.get(userId);
    return f ? { ...f, recoveryCodesHash: [...f.recoveryCodesHash] } : null;
  }

  async markTotpFactorVerified(userId: string, matchedStep: number): Promise<void> {
    const f = this.totpFactors.get(userId);
    if (f) {
      f.isVerified = true;
      f.lastUsedTimeStep = matchedStep;
      f.verifiedAt = new Date().toISOString();
    }
  }

  async updateTotpReplayStep(userId: string, matchedStep: number): Promise<void> {
    const f = this.totpFactors.get(userId);
    if (f) f.lastUsedTimeStep = matchedStep;
  }

  async updateRecoveryCodes(userId: string, remainingHashes: string[]): Promise<void> {
    const f = this.totpFactors.get(userId);
    if (f) f.recoveryCodesHash = [...remainingHashes];
  }

  async deleteTotpFactor(userId: string): Promise<void> {
    this.totpFactors.delete(userId);
  }

  async createMfaChallenge(params: {
    userId: string;
    tokenHash: string;
    purpose: 'LOGIN_TOTP' | 'TOTP_ENROLL';
    expiresAt: string;
  }): Promise<MfaChallengeEntity> {
    const c: MfaChallengeEntity = {
      id: crypto.randomUUID(),
      userId: params.userId,
      tokenHash: params.tokenHash,
      purpose: params.purpose,
      attemptsRemaining: 5,
      expiresAt: params.expiresAt,
      consumedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.challenges.set(c.tokenHash, c);
    return { ...c };
  }

  async findMfaChallengeByHash(tokenHash: string): Promise<MfaChallengeEntity | null> {
    const c = this.challenges.get(tokenHash);
    return c ? { ...c } : null;
  }

  async decrementMfaChallengeAttempts(challengeId: string, remaining: number): Promise<void> {
    for (const c of this.challenges.values()) {
      if (c.id === challengeId) c.attemptsRemaining = remaining;
    }
  }

  async consumeMfaChallenge(challengeId: string): Promise<void> {
    for (const c of this.challenges.values()) {
      if (c.id === challengeId) c.consumedAt = new Date().toISOString();
    }
  }

  async createOnboardingLink(params: {
    invitedByUserId: string;
    targetUserId: string;
    email: string;
    assignedStoreName: string | null;
    assignedStoreId: string | null;
    tokenHash: string;
    expiresAt: string;
  }): Promise<AdminOnboardingLinkEntity> {
    const link: AdminOnboardingLinkEntity = {
      id: crypto.randomUUID(),
      invitedByUserId: params.invitedByUserId,
      targetUserId: params.targetUserId,
      email: params.email,
      assignedStoreName: params.assignedStoreName,
      assignedStoreId: params.assignedStoreId,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.onboardingLinks.set(link.tokenHash, link);
    return { ...link };
  }

  async findOnboardingLinkByHash(tokenHash: string): Promise<AdminOnboardingLinkEntity | null> {
    const l = this.onboardingLinks.get(tokenHash);
    return l ? { ...l } : null;
  }

  async completeAdminOnboardingAtomic(params: {
    tokenHash: string;
    username: string;
    passwordHash: string;
    phoneNumber?: string | null;
  }): Promise<CompleteOnboardingRpcResult> {
    const link = this.onboardingLinks.get(params.tokenHash);
    if (!link) return { status: 'NOT_FOUND' };
    if (link.usedAt || link.revokedAt) return { status: 'ALREADY_USED', userId: link.targetUserId };
    if (new Date(link.expiresAt).getTime() <= Date.now()) {
      link.revokedAt = new Date().toISOString();
      return { status: 'EXPIRED', userId: link.targetUserId };
    }

    const user = this.authRepo.users.get(link.targetUserId)!;
    user.passwordHash = params.passwordHash;
    user.emailVerified = true;
    if (params.phoneNumber) user.phoneNumber = params.phoneNumber;

    const m = this.meta.get(user.id)!;
    m.username = params.username.trim().toLowerCase();
    m.onboardingStatus = 'PENDING_TOTP';
    link.usedAt = new Date().toISOString();

    return {
      status: 'COMPLETED',
      userId: user.id,
      email: user.email,
      username: m.username,
      role: user.role as AuthRole,
      onboardingStatus: 'PENDING_TOTP',
    };
  }

  async createMfaAwareSession(params: {
    userId: string;
    mfaVerified: boolean;
    authMethod: 'password' | 'password+totp' | 'magic_link' | 'bootstrap';
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string | null;
    sessionExpiresAt: string;
    accessTokenHash: string;
    accessTokenExpiresAt: string;
    refreshTokenHash: string;
    refreshTokenExpiresAt: string;
    tokenFamilyId: string;
  }): Promise<{ sessionId: string }> {
    const created = await this.authRepo.createSessionWithTokens({
      userId: params.userId,
      sessionExpiresAt: params.sessionExpiresAt,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      deviceLabel: params.deviceLabel,
      accessTokenHash: params.accessTokenHash,
      accessTokenExpiresAt: params.accessTokenExpiresAt,
      refreshTokenHash: params.refreshTokenHash,
      refreshTokenExpiresAt: params.refreshTokenExpiresAt,
      tokenFamilyId: params.tokenFamilyId,
    });
    this.sessionMfa.set(created.session.id, params.mfaVerified);
    return { sessionId: created.session.id };
  }

  async markSessionMfaVerified(sessionId: string): Promise<void> {
    this.sessionMfa.set(sessionId, true);
  }

  async isSessionMfaVerified(sessionId: string): Promise<boolean> {
    return this.sessionMfa.get(sessionId) ?? false;
  }
}

export class InMemoryCatalogRepository implements CatalogRepository {
  public stores = new Map<string, StoreEntity>();
  public products = new Map<string, ProductEntity>();

  constructor(
    private readonly authRepo: InMemoryAuthRepository,
    private readonly govRepo: InMemoryGovernanceRepository,
  ) {}

  async createStore(params: {
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string | null;
  }): Promise<StoreEntity> {
    const now = new Date().toISOString();
    const store: StoreEntity = {
      id: crypto.randomUUID(),
      ownerUserId: params.ownerUserId,
      name: params.name,
      slug: params.slug,
      description: params.description ?? null,
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    };
    this.stores.set(store.id, store);
    return { ...store };
  }

  async findStoreById(storeId: string): Promise<StoreEntity | null> {
    const s = this.stores.get(storeId);
    return s ? { ...s } : null;
  }

  async listStores(filter: { ownerUserId?: string; activeOnly?: boolean }): Promise<StoreEntity[]> {
    return Array.from(this.stores.values())
      .filter((s) => {
        if (filter.ownerUserId && s.ownerUserId !== filter.ownerUserId) return false;
        if (filter.activeOnly && s.status !== 'ACTIVE') return false;
        return true;
      })
      .map((s) => ({ ...s }));
  }

  async updateStore(
    storeId: string,
    patch: { name?: string; description?: string | null; status?: StoreStatus },
  ): Promise<StoreEntity> {
    const s = this.stores.get(storeId)!;
    if (patch.name !== undefined) s.name = patch.name;
    if (patch.description !== undefined) s.description = patch.description;
    if (patch.status !== undefined) s.status = patch.status;
    s.updatedAt = new Date().toISOString();
    return { ...s };
  }

  async createProduct(params: {
    storeId: string;
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string | null;
    price: number;
    currency: string;
    stockQuantity: number;
    status: ProductStatus;
  }): Promise<ProductEntity> {
    const now = new Date().toISOString();
    const p: ProductEntity = {
      id: crypto.randomUUID(),
      storeId: params.storeId,
      ownerUserId: params.ownerUserId,
      name: params.name,
      slug: params.slug,
      description: params.description ?? null,
      price: params.price,
      currency: params.currency,
      stockQuantity: params.stockQuantity,
      status: params.status,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.products.set(p.id, p);
    return { ...p };
  }

  async findProductById(productId: string): Promise<ProductEntity | null> {
    const p = this.products.get(productId);
    if (!p || p.deletedAt) return null;
    return { ...p };
  }

  async updateProduct(
    productId: string,
    patch: { name?: string; description?: string | null; price?: number; stockQuantity?: number; status?: ProductStatus },
  ): Promise<ProductEntity> {
    const p = this.products.get(productId)!;
    if (patch.name !== undefined) p.name = patch.name;
    if (patch.description !== undefined) p.description = patch.description;
    if (patch.price !== undefined) p.price = patch.price;
    if (patch.stockQuantity !== undefined) p.stockQuantity = patch.stockQuantity;
    if (patch.status !== undefined) p.status = patch.status;
    p.updatedAt = new Date().toISOString();
    return { ...p };
  }

  async softDeleteProduct(productId: string): Promise<void> {
    const p = this.products.get(productId)!;
    p.deletedAt = new Date().toISOString();
    p.status = 'ARCHIVED';
  }

  private toCatalogDTO(p: ProductEntity): ProductCatalogDetailDTO | null {
    if (p.deletedAt || p.status !== 'PUBLISHED') return null;
    const store = this.stores.get(p.storeId);
    const owner = this.authRepo.users.get(p.ownerUserId);
    if (!store || !owner || store.status !== 'ACTIVE' || owner.accountStatus !== 'ACTIVE') return null;
    const m = this.govRepo.meta.get(owner.id);
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      price: p.price,
      currency: p.currency,
      stockQuantity: p.stockQuantity,
      status: p.status,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      store: { id: store.id, name: store.name, slug: store.slug },
      owner: {
        id: owner.id,
        fullName: owner.fullName,
        username: m?.username ?? null,
        role: owner.role,
      },
    };
  }

  async listCatalogProducts(filter: { ownerUserId?: string; storeId?: string }): Promise<ProductCatalogDetailDTO[]> {
    const results: ProductCatalogDetailDTO[] = [];
    for (const p of this.products.values()) {
      if (filter.ownerUserId && p.ownerUserId !== filter.ownerUserId) continue;
      if (filter.storeId && p.storeId !== filter.storeId) continue;
      const dto = this.toCatalogDTO(p);
      if (dto) results.push(dto);
    }
    return results;
  }

  async findCatalogProductDetail(productId: string): Promise<ProductCatalogDetailDTO | null> {
    const p = this.products.get(productId);
    return p ? this.toCatalogDTO(p) : null;
  }
}
