import { getSupabaseAdminClient } from '../../config/supabase.js';
import { ConflictError, DatabaseError } from '../../logging/index.js';
import type { AuthRole } from '../auth/auth.constants.js';
import { withAuthDbSpan } from '../auth/auth.telemetry.js';
import type {
  ProductCatalogDetailDTO,
  ProductEntity,
  ProductStatus,
  StoreEntity,
  StoreStatus,
} from './catalog.types.js';

export interface CatalogRepository {
  createStore(params: {
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string | null;
  }): Promise<StoreEntity>;
  findStoreById(storeId: string): Promise<StoreEntity | null>;
  listStores(filter: { ownerUserId?: string; activeOnly?: boolean }): Promise<StoreEntity[]>;
  updateStore(
    storeId: string,
    patch: { name?: string; description?: string | null; status?: StoreStatus },
  ): Promise<StoreEntity>;

  createProduct(params: {
    storeId: string;
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string | null;
    price: number;
    currency: string;
    stockQuantity: number;
    status: ProductStatus;
  }): Promise<ProductEntity>;
  findProductById(productId: string): Promise<ProductEntity | null>;
  updateProduct(
    productId: string,
    patch: {
      name?: string;
      description?: string | null;
      price?: number;
      stockQuantity?: number;
      status?: ProductStatus;
    },
  ): Promise<ProductEntity>;
  softDeleteProduct(productId: string): Promise<void>;
  listCatalogProducts(filter: {
    ownerUserId?: string;
    storeId?: string;
    includeDraftsForOwnerId?: string;
  }): Promise<ProductCatalogDetailDTO[]>;
  findCatalogProductDetail(productId: string): Promise<ProductCatalogDetailDTO | null>;
}

function requireClient() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new DatabaseError('Database service is not configured', undefined, 'CatalogRepository');
  }
  return client;
}

function mapStore(row: Record<string, unknown>): StoreEntity {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    name: String(row.name),
    slug: String(row.slug),
    description: row.description ? String(row.description) : null,
    status: String(row.status) as StoreStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapProduct(row: Record<string, unknown>): ProductEntity {
  return {
    id: String(row.id),
    storeId: String(row.store_id),
    ownerUserId: String(row.owner_user_id),
    name: String(row.name),
    slug: String(row.slug),
    description: row.description ? String(row.description) : null,
    price: Number(row.price),
    currency: String(row.currency ?? 'INR'),
    stockQuantity: Number(row.stock_quantity ?? 0),
    status: String(row.status) as ProductStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    deletedAt: row.deleted_at ? String(row.deleted_at) : null,
  };
}

function mapCatalogRow(row: Record<string, unknown>): ProductCatalogDetailDTO {
  return {
    id: String(row.product_id),
    name: String(row.name),
    slug: String(row.slug),
    description: row.description ? String(row.description) : null,
    price: Number(row.price),
    currency: String(row.currency ?? 'INR'),
    stockQuantity: Number(row.stock_quantity ?? 0),
    status: String(row.status) as ProductStatus,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    store: {
      id: String(row.store_id),
      name: String(row.store_name),
      slug: String(row.store_slug),
    },
    owner: {
      id: String(row.owner_user_id),
      fullName: String(row.owner_name),
      username: row.owner_username ? String(row.owner_username) : null,
      role: String(row.owner_role) as AuthRole,
    },
  };
}

export class SupabaseCatalogRepository implements CatalogRepository {
  async createStore(params: {
    ownerUserId: string;
    name: string;
    slug: string;
    description?: string | null;
  }): Promise<StoreEntity> {
    return withAuthDbSpan('insert', 'stores', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('stores')
        .insert({
          owner_user_id: params.ownerUserId,
          name: params.name,
          slug: params.slug,
          description: params.description ?? null,
          status: 'ACTIVE',
        })
        .select('*')
        .single();
      if (error) {
        if (error.code === '23505') {
          throw new ConflictError('A store with this slug already exists', 'STORE_SLUG_EXISTS');
        }
        throw new DatabaseError('Failed to create store', error, 'CatalogRepository');
      }
      return mapStore(data as Record<string, unknown>);
    });
  }

  async findStoreById(storeId: string): Promise<StoreEntity | null> {
    return withAuthDbSpan('select', 'stores', async () => {
      const client = requireClient();
      const { data, error } = await client.from('stores').select('*').eq('id', storeId).maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch store', error, 'CatalogRepository');
      return data ? mapStore(data as Record<string, unknown>) : null;
    });
  }

  async listStores(filter: { ownerUserId?: string; activeOnly?: boolean }): Promise<StoreEntity[]> {
    return withAuthDbSpan('select', 'stores', async () => {
      const client = requireClient();
      let query = client.from('stores').select('*').order('created_at', { ascending: false });
      if (filter.ownerUserId) query = query.eq('owner_user_id', filter.ownerUserId);
      if (filter.activeOnly) query = query.eq('status', 'ACTIVE');
      const { data, error } = await query;
      if (error) throw new DatabaseError('Failed to list stores', error, 'CatalogRepository');
      return (data ?? []).map((row) => mapStore(row as Record<string, unknown>));
    });
  }

  async updateStore(
    storeId: string,
    patch: { name?: string; description?: string | null; status?: StoreStatus },
  ): Promise<StoreEntity> {
    return withAuthDbSpan('update', 'stores', async () => {
      const client = requireClient();
      const update: Record<string, unknown> = {};
      if (patch.name !== undefined) update.name = patch.name;
      if (patch.description !== undefined) update.description = patch.description;
      if (patch.status !== undefined) update.status = patch.status;
      const { data, error } = await client.from('stores').update(update).eq('id', storeId).select('*').single();
      if (error) throw new DatabaseError('Failed to update store', error, 'CatalogRepository');
      return mapStore(data as Record<string, unknown>);
    });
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
    return withAuthDbSpan('insert', 'products', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('products')
        .insert({
          store_id: params.storeId,
          owner_user_id: params.ownerUserId,
          name: params.name,
          slug: params.slug,
          description: params.description ?? null,
          price: params.price,
          currency: params.currency,
          stock_quantity: params.stockQuantity,
          status: params.status,
        })
        .select('*')
        .single();
      if (error) {
        if (error.code === '23505') {
          throw new ConflictError('A product with this slug already exists in this store', 'PRODUCT_SLUG_EXISTS');
        }
        throw new DatabaseError('Failed to create product', error, 'CatalogRepository');
      }
      return mapProduct(data as Record<string, unknown>);
    });
  }

  async findProductById(productId: string): Promise<ProductEntity | null> {
    return withAuthDbSpan('select', 'products', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('products')
        .select('*')
        .eq('id', productId)
        .is('deleted_at', null)
        .maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch product', error, 'CatalogRepository');
      return data ? mapProduct(data as Record<string, unknown>) : null;
    });
  }

  async updateProduct(
    productId: string,
    patch: {
      name?: string;
      description?: string | null;
      price?: number;
      stockQuantity?: number;
      status?: ProductStatus;
    },
  ): Promise<ProductEntity> {
    return withAuthDbSpan('update', 'products', async () => {
      const client = requireClient();
      const update: Record<string, unknown> = {};
      if (patch.name !== undefined) update.name = patch.name;
      if (patch.description !== undefined) update.description = patch.description;
      if (patch.price !== undefined) update.price = patch.price;
      if (patch.stockQuantity !== undefined) update.stock_quantity = patch.stockQuantity;
      if (patch.status !== undefined) update.status = patch.status;
      const { data, error } = await client.from('products').update(update).eq('id', productId).select('*').single();
      if (error) throw new DatabaseError('Failed to update product', error, 'CatalogRepository');
      return mapProduct(data as Record<string, unknown>);
    });
  }

  async softDeleteProduct(productId: string): Promise<void> {
    return withAuthDbSpan('delete', 'products', async () => {
      const client = requireClient();
      const { error } = await client
        .from('products')
        .update({ deleted_at: new Date().toISOString(), status: 'ARCHIVED' })
        .eq('id', productId);
      if (error) throw new DatabaseError('Failed to delete product', error, 'CatalogRepository');
    });
  }

  async listCatalogProducts(filter: {
    ownerUserId?: string;
    storeId?: string;
    includeDraftsForOwnerId?: string;
  }): Promise<ProductCatalogDetailDTO[]> {
    return withAuthDbSpan('select', 'product_catalog_view', async () => {
      const client = requireClient();
      let query = client.from('product_catalog_view').select('*').order('created_at', { ascending: false });
      if (filter.ownerUserId) query = query.eq('owner_user_id', filter.ownerUserId);
      if (filter.storeId) query = query.eq('store_id', filter.storeId);
      const { data, error } = await query;
      if (error) throw new DatabaseError('Failed to list catalog products', error, 'CatalogRepository');
      return (data ?? []).map((row) => mapCatalogRow(row as Record<string, unknown>));
    });
  }

  async findCatalogProductDetail(productId: string): Promise<ProductCatalogDetailDTO | null> {
    return withAuthDbSpan('select', 'product_catalog_view', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('product_catalog_view')
        .select('*')
        .eq('product_id', productId)
        .maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch product detail', error, 'CatalogRepository');
      return data ? mapCatalogRow(data as Record<string, unknown>) : null;
    });
  }
}

const defaultCatalogRepo = new SupabaseCatalogRepository();
let activeCatalogRepo: CatalogRepository = defaultCatalogRepo;

export function getCatalogRepository(): CatalogRepository {
  return activeCatalogRepo;
}

export function setCatalogRepository(repo: CatalogRepository | null): void {
  activeCatalogRepo = repo ?? defaultCatalogRepo;
}
