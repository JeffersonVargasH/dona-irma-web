import { THEME_PRESETS, toPublicTenant, validateTenantPatchPayload } from '../../src/domain/tenant-rules.js';
import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { requireAdmin } from '../../src/services/auth-service.js';
import { tenantService } from '../../src/services/tenant-service.js';

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  const tenantId = req.adminSession.tenantId;

  if (req.method === 'GET') {
    try {
      const { tenant, categories } = await tenantService.getTenantProfile(tenantId);
      return sendJson(res, 200, {
        tenant: toPublicTenant(tenant),
        categories,
        themePresets: Object.values(THEME_PRESETS)
      });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo cargar la configuración del negocio.');
    }
  }

  if (req.method === 'PATCH') {
    try {
      const body = await readJsonBody(req);
      const parsed = validateTenantPatchPayload(body);
      if (!parsed.valid) {
        return sendJson(res, 400, { error: parsed.error });
      }

      const { tenant, categories } = await tenantService.updateTenantProfile(tenantId, parsed.patch);
      return sendJson(res, 200, {
        tenant: toPublicTenant(tenant),
        categories
      });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo guardar la configuración del negocio.');
    }
  }

  return sendJson(res, 405, { error: 'Método no permitido.' });
}
