import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { catalogRepository } from '../repositories/catalog-repository.js';
import { tenantRepository } from '../repositories/tenant-repository.js';

export function createCatalogService({
  catalogRepo = catalogRepository,
  tenantRepo = tenantRepository
} = {}) {
  return {
    async listCatalog({ tenantId = DEFAULT_TENANT_ID, includeUnavailable = false } = {}) {
      return catalogRepo.findAll({ tenantId, includeUnavailable });
    },

    async upsertProduct(productData, { tenantId = DEFAULT_TENANT_ID, isCreate = false } = {}) {
      return catalogRepo.upsert(productData, { tenantId, isCreate });
    },

    async getStoreSettings(tenantId = DEFAULT_TENANT_ID) {
      const tenant = await tenantRepo.findById(tenantId);
      return { ordersPaused: Boolean(tenant?.ordersPaused) };
    },

    async updateStoreSettings({ tenantId = DEFAULT_TENANT_ID, ordersPaused }) {
      const updated = await tenantRepo.updateById(tenantId, { ordersPaused: Boolean(ordersPaused) });
      return { ordersPaused: Boolean(updated?.ordersPaused) };
    }
  };
}

export const catalogService = createCatalogService();
