import { DEFAULT_TENANT_ID } from '../domain/tenant-rules.js';
import { tenantRepository } from '../repositories/tenant-repository.js';

export function createTenantService({ tenantRepo = tenantRepository } = {}) {
  return {
    async getTenantProfile(tenantId = DEFAULT_TENANT_ID) {
      const [tenant, categories] = await Promise.all([
        tenantRepo.findById(tenantId),
        tenantRepo.listCategories(tenantId)
      ]);
      return { tenant, categories };
    },

    async updateTenantProfile(tenantId = DEFAULT_TENANT_ID, patch = {}) {
      const tenant = await tenantRepo.updateById(tenantId, patch);
      const categories = await tenantRepo.listCategories(tenantId);
      return { tenant, categories };
    },

    async listCategories(tenantId = DEFAULT_TENANT_ID) {
      return tenantRepo.listCategories(tenantId);
    }
  };
}

export const tenantService = createTenantService();
