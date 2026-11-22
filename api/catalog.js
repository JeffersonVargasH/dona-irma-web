import { DEFAULT_TENANT_ID, toPublicTenant } from '../src/domain/tenant-rules.js';
import { handleApiError, sendJson } from '../src/http/json-http.js';
import { catalogService } from '../src/services/catalog-service.js';
import { tenantService } from '../src/services/tenant-service.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  try {
    const tenantId = DEFAULT_TENANT_ID;
    const [{ tenant, categories }, products] = await Promise.all([
      tenantService.getTenantProfile(tenantId),
      catalogService.listCatalog({ tenantId, includeUnavailable: false })
    ]);

    const publicTenant = toPublicTenant(tenant);
    if (process.env.VERCEL) {
      res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    if (!process.env.VERCEL) {
      res.setHeader('Cache-Control', 'no-store');
    }
    res.end(
      JSON.stringify({
        tenant: publicTenant,
        categories,
        products,
        ordersPaused: Boolean(publicTenant.ordersPaused)
      })
    );
    return undefined;
  } catch (err) {
    return handleApiError(res, err, 'No se pudo cargar el catálogo.');
  }
}
