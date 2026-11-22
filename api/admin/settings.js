import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { requireAdmin } from '../../src/services/auth-service.js';
import { catalogService } from '../../src/services/catalog-service.js';

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  const tenantId = req.adminSession.tenantId;

  if (req.method === 'GET') {
    try {
      const settings = await catalogService.getStoreSettings(tenantId);
      return sendJson(res, 200, { settings });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo cargar la configuración.');
    }
  }

  if (req.method === 'PATCH') {
    try {
      const body = await readJsonBody(req);
      if (typeof body?.ordersPaused !== 'boolean') {
        return sendJson(res, 400, { error: 'El campo ordersPaused debe ser booleano.' });
      }
      const settings = await catalogService.updateStoreSettings({
        tenantId,
        ordersPaused: body.ordersPaused
      });
      return sendJson(res, 200, { settings });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo actualizar la configuración.');
    }
  }

  return sendJson(res, 405, { error: 'Método no permitido.' });
}
