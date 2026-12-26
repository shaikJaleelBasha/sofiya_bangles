import crypto from 'node:crypto';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import {
  AuthorizationError,
  DatabaseError,
  loggingService,
  NotFoundError,
} from '../../logging/index.js';
import { isAdminRole } from '../auth/auth.constants.js';

export interface CreateProductInput {
  store_id: string;
  name: string;
  description?: string;
}

export interface UpdateProductInput {
  name?: string;
  description?: string;
  status?: 'active' | 'archived';
}

export class ProductsService {
  public async createProduct(
    actorId: string,
    actorRole: string,
    input: CreateProductInput,
  ): Promise<Record<string, unknown>> {
    const supabase = getSupabaseAdminClient();
    const productId = crypto.randomUUID();
    const payload = {
      id: productId,
      store_id: input.store_id,
      name: input.name,
      description: input.description ?? null,
      status: 'active',
    };

    if (supabase) {
      const { data, error } = await supabase
        .from('products')
        .insert(payload)
        .select('*')
        .single();
      if (error) {
        throw new DatabaseError(`Failed to create product: ${error.message}`, error, 'ProductsService');
      }
      await this.auditProduct('PRODUCT_CREATED', data.id, actorId, actorRole, { after: data });
      return data as Record<string, unknown>;
    }

    await this.auditProduct('PRODUCT_CREATED', productId, actorId, actorRole, { after: payload });
    return payload;
  }

  public async updateProduct(
    productId: string,
    actorId: string,
    actorRole: string,
    input: UpdateProductInput,
    allowedStoreIds: string[] = [],
  ): Promise<Record<string, unknown>> {
    const supabase = getSupabaseAdminClient();

    if (supabase) {
      if (!isAdminRole(actorRole)) {
        await this.assertProductStoreAccess(supabase, productId, actorId, actorRole, allowedStoreIds);
      }

      const { data, error } = await supabase
        .from('products')
        .update(input)
        .eq('id', productId)
        .select('*')
        .maybeSingle();

      if (error) {
        throw new DatabaseError(`Failed to update product: ${error.message}`, error, 'ProductsService');
      }
      if (!data) {
        throw new NotFoundError('Product not found', { productId }, 'ProductsService');
      }
      await this.auditProduct('PRODUCT_UPDATED', productId, actorId, actorRole, { after: input });
      return data as Record<string, unknown>;
    }

    const updated = { id: productId, ...input };
    await this.auditProduct('PRODUCT_UPDATED', productId, actorId, actorRole, { after: input });
    return updated;
  }

  public async deleteProduct(
    productId: string,
    actorId: string,
    actorRole: string,
    allowedStoreIds: string[] = [],
  ): Promise<{ id: string; status: string }> {
    const supabase = getSupabaseAdminClient();

    if (supabase) {
      if (!isAdminRole(actorRole)) {
        await this.assertProductStoreAccess(supabase, productId, actorId, actorRole, allowedStoreIds);
      }

      const { data, error } = await supabase
        .from('products')
        .update({ status: 'archived' })
        .eq('id', productId)
        .select('id, status')
        .maybeSingle();

      if (error) {
        throw new DatabaseError(`Failed to delete product: ${error.message}`, error, 'ProductsService');
      }
      if (!data) {
        throw new NotFoundError('Product not found', { productId }, 'ProductsService');
      }
    }

    await loggingService.recordAudit({
      action: 'PRODUCT_DELETED',
      entityType: 'product',
      entityId: productId,
      actorId,
      actorRole,
      critical: true,
      changeSet: { status: 'archived' },
    });

    return { id: productId, status: 'archived' };
  }

  private async assertProductStoreAccess(
    supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
    productId: string,
    actorId: string,
    actorRole: string,
    allowedStoreIds: string[],
  ): Promise<void> {
    const { data: existing, error } = await supabase
      .from('products')
      .select('id, store_id')
      .eq('id', productId)
      .maybeSingle();

    if (error) {
      throw new DatabaseError(`Failed to verify product ownership: ${error.message}`, error, 'ProductsService');
    }
    if (!existing) {
      throw new NotFoundError('Product not found', { productId }, 'ProductsService');
    }

    const storeId = (existing as { store_id?: string }).store_id;
    if (!storeId || !allowedStoreIds.includes(storeId)) {
      await loggingService.recordSecurityEvent({
        eventType: 'ACCESS_DENIED',
        severity: 'HIGH',
        description: 'Cross-tenant product modification attempt blocked',
        actorId,
        actorRole,
        metadata: { productId, targetStoreId: storeId ?? null },
      });
      await loggingService.recordAudit({
        action: 'ACCESS_DENIED',
        entityType: 'product',
        entityId: productId,
        actorId,
        actorRole,
        status: 'failure',
        metadata: { targetStoreId: storeId ?? null },
      });
      throw new AuthorizationError('You are not authorized to modify this product', undefined, 'ProductsService');
    }
  }

  private async auditProduct(
    action: 'PRODUCT_CREATED' | 'PRODUCT_UPDATED',
    productId: string,
    actorId: string,
    actorRole: string,
    changeSet: Record<string, unknown>,
  ): Promise<void> {
    await loggingService.recordAudit({
      action,
      entityType: 'product',
      entityId: productId,
      actorId,
      actorRole,
      changeSet,
      critical: true,
    });
  }
}

export const productsService = new ProductsService();
