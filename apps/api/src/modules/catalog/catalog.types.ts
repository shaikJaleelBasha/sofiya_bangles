import type { AuthRole } from '../auth/auth.constants.js';

export type StoreStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface StoreEntity {
  id: string;
  ownerUserId: string;
  name: string;
  slug: string;
  description: string | null;
  status: StoreStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProductEntity {
  id: string;
  storeId: string;
  ownerUserId: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  currency: string;
  stockQuantity: number;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

/**
 * Safe product listing DTO returned to USER / ADMIN / SUPER_ADMIN.
 * Explicitly identifies WHO owns the product without exposing passwords, emails, or secrets.
 */
export interface ProductCatalogDetailDTO {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  price: number;
  currency: string;
  stockQuantity: number;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
  store: {
    id: string;
    name: string;
    slug: string;
  };
  owner: {
    id: string;
    fullName: string;
    username: string | null;
    role: AuthRole;
  };
}
