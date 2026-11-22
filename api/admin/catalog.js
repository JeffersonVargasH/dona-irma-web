import { validateProductPayload } from '../../src/domain/product-rules.js';
import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { requireAdmin } from '../../src/services/auth-service.js';
import { catalogService } from '../../src/services/catalog-service.js';
import { tenantService } from '../../src/services/tenant-service.js';

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  const tenantId = req.adminSession.tenantId;

  if (req.method === 'GET') {
    try {
      const [products, categories] = await Promise.all([
        catalogService.listCatalog({ tenantId, includeUnavailable: true }),
        tenantService.listCategories(tenantId)
      ]);
      return sendJson(res, 200, { products, categories });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo cargar el catálogo.');
    }
  }

  if (req.method === 'POST' || req.method === 'PATCH') {
    try {
      const body = await readJsonBody(req);
      const isCreate = req.method === 'POST';
      const categories = await tenantService.listCategories(tenantId);
      const parsed = validateProductPayload(body, { isCreate, categories });
      if (!parsed.valid) {
        return sendJson(res, 400, { error: parsed.error });
      }

      const product = await catalogService.upsertProduct(parsed.data, { tenantId, isCreate });
      return sendJson(res, isCreate ? 201 : 200, { product });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo guardar el producto.');
    }
  }

  return sendJson(res, 405, { error: 'Método no permitido.' });
}
