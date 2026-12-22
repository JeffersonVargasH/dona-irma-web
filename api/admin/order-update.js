import { validateOrderPatchPayload } from '../../src/domain/order-rules.js';
import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { requireAdmin } from '../../src/services/auth-service.js';
import { orderService } from '../../src/services/order-service.js';

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  const tenantId = req.adminSession.tenantId;

  if (req.method !== 'PATCH') {
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const parsed = validateOrderPatchPayload(body);
    if (!parsed.valid) {
      return sendJson(res, 400, { error: parsed.error });
    }

    const { order, meta } = await orderService.updateOrderAdmin(parsed.id, parsed.patch, { tenantId });
    return sendJson(res, 200, { order, meta });
  } catch (err) {
    return handleApiError(res, err, 'No se pudo actualizar el pedido.');
  }
}
