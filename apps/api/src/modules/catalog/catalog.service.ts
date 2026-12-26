import crypto from 'node:crypto';
import {
  AuthorizationError,
  loggingService,
  NotFoundError,
} from '../../logging/index.js';
import { evaluateAbacPolicy, type AbacSubject } from '../auth/abac.policy.js';
import { recordAuthorizationFailureMetric } from '../auth/auth.telemetry.js';
import { getCatalogRepository, type CatalogRepository } from './catalog.repository.js';
import type {
  ProductCatalogDetailDTO,
  ProductEntity,
  ProductStatus,
  StoreEntity,
  StoreStatus,
} from './catalog.types.js';

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `item-${crypto.randomBytes(3).toString('hex')}`;
}

async function assertAbac(
  subject: AbacSubject,
  action: Parameters<typeof evaluateAbacPolicy>[1],
  resource: Parameters<typeof evaluateAbacPolicy>[2],
  entityType: string,
  entityId?: string,
): Promise<void> {
  const decision = evaluateAbacPolicy(subject, action, resource);
  if (!decision.allowed) {
    recordAuthorizationFailureMetric(decision.reason, subject.role);
    await loggingService.recordSecurityEvent({
      eventType: 'ABAC_DENIED',
      severity: 'HIGH',
      description: `ABAC policy denied "${action}" (${decision.reason})`,
      actorId: subject.id,
      actorRole: subject.role,
      metadata: { action, reason: decision.reason, entityType, entityId: entityId ?? null },
    });
    await loggingService.recordAudit({
      action: 'ABAC_DENIED',
      entityType,
      entityId: entityId ?? null,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'failure',
      metadata: { action, reason: decision.reason },
    });
    throw new AuthorizationError(`Access denied by policy: ${decision.reason}`, { reason: decision.reason }, 'ABAC');
  }
}

export class CatalogService {
  private get repo(): CatalogRepository {
    return getCatalogRepository();
  }

  public async createStore(
    subject: AbacSubject,
    input: { name: string; slug?: string; description?: string | null },
  ): Promise<StoreEntity> {
    await assertAbac(subject, 'store:create', {}, 'store');

    const store = await this.repo.createStore({
      ownerUserId: subject.id,
      name: input.name,
      slug: input.slug ? slugify(input.slug) : `${slugify(input.name)}-${crypto.randomBytes(2).toString('hex')}`,
      description: input.description ?? null,
    });

    await loggingService.recordAudit({
      action: 'STORE_CREATED',
      entityType: 'store',
      entityId: store.id,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'success',
      critical: true,
    });

    return store;
  }

  public async listStores(
    subject: AbacSubject,
    options: { mineOnly?: boolean } = {},
  ): Promise<StoreEntity[]> {
    if (options.mineOnly) {
      return this.repo.listStores({ ownerUserId: subject.id });
    }
    return this.repo.listStores({ activeOnly: true });
  }

  public async updateStore(
    subject: AbacSubject,
    storeId: string,
    patch: { name?: string; description?: string | null; status?: StoreStatus },
  ): Promise<StoreEntity> {
    const store = await this.repo.findStoreById(storeId);
    if (!store) throw new NotFoundError('Store not found', undefined, 'CatalogService');

    await assertAbac(
      subject,
      'store:update',
      { ownerUserId: store.ownerUserId, storeStatus: store.status },
      'store',
      store.id,
    );

    const updated = await this.repo.updateStore(storeId, patch);
    await loggingService.recordAudit({
      action: 'STORE_UPDATED',
      entityType: 'store',
      entityId: store.id,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'success',
    });
    return updated;
  }

  public async createProduct(
    subject: AbacSubject,
    input: {
      storeId: string;
      name: string;
      slug?: string;
      description?: string | null;
      price: number;
      currency?: string;
      stockQuantity?: number;
      status?: ProductStatus;
    },
  ): Promise<ProductEntity> {
    const store = await this.repo.findStoreById(input.storeId);
    if (!store) throw new NotFoundError('Store not found', undefined, 'CatalogService');

    await assertAbac(
      subject,
      'product:create',
      {
        storeId: store.id,
        storeOwnerUserId: store.ownerUserId,
        storeStatus: store.status,
      },
      'product',
    );

    const product = await this.repo.createProduct({
      storeId: store.id,
      ownerUserId: subject.id,
      name: input.name,
      slug: input.slug ? slugify(input.slug) : `${slugify(input.name)}-${crypto.randomBytes(2).toString('hex')}`,
      description: input.description ?? null,
      price: input.price,
      currency: (input.currency ?? 'INR').toUpperCase(),
      stockQuantity: input.stockQuantity ?? 0,
      status: input.status ?? 'PUBLISHED',
    });

    await loggingService.recordAudit({
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: product.id,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'success',
      critical: true,
      metadata: { storeId: store.id },
    });

    return product;
  }

  public async updateProduct(
    subject: AbacSubject,
    productId: string,
    patch: {
      name?: string;
      description?: string | null;
      price?: number;
      stockQuantity?: number;
      status?: ProductStatus;
    },
  ): Promise<ProductEntity> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError('Product not found', undefined, 'CatalogService');

    await assertAbac(
      subject,
      'product:update',
      { ownerUserId: product.ownerUserId, storeId: product.storeId },
      'product',
      product.id,
    );

    const updated = await this.repo.updateProduct(productId, patch);
    await loggingService.recordAudit({
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: product.id,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'success',
      critical: true,
    });
    return updated;
  }

  public async deleteProduct(subject: AbacSubject, productId: string): Promise<{ id: string; deleted: true }> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError('Product not found', undefined, 'CatalogService');

    await assertAbac(
      subject,
      'product:delete',
      { ownerUserId: product.ownerUserId, storeId: product.storeId },
      'product',
      product.id,
    );

    await this.repo.softDeleteProduct(productId);
    await loggingService.recordAudit({
      action: 'PRODUCT_DELETED',
      entityType: 'product',
      entityId: product.id,
      actorId: subject.id,
      actorRole: subject.role,
      status: 'success',
      critical: true,
    });

    return { id: product.id, deleted: true };
  }

  public async listProducts(filter: { ownerUserId?: string; storeId?: string }): Promise<ProductCatalogDetailDTO[]> {
    return this.repo.listCatalogProducts(filter);
  }

  public async getProductDetail(productId: string): Promise<ProductCatalogDetailDTO> {
    const detail = await this.repo.findCatalogProductDetail(productId);
    if (!detail) {
      throw new NotFoundError('Product not found', undefined, 'CatalogService');
    }
    return detail;
  }
}

export const catalogService = new CatalogService();
