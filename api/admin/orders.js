import { validateOrderPayload } from '../../src/domain/order-rules.js';
import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { requireAdmin } from '../../src/services/auth-service.js';
import { orderService } from '../../src/services/order-service.js';

export default async function handler(req, res) {
  if (!requireAdmin(req, res)) return;
  const tenantId = req.adminSession.tenantId;

  if (req.method === 'GET') {
    try {
      const orders = await orderService.listOrdersAdmin({ tenantId });
      return sendJson(res, 200, { orders });
    } catch (err) {
      return handleApiError(res, err, 'No se pudieron cargar los pedidos.');
    }
  }

  if (req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const parsed = validateOrderPayload(body, { isManual: true });
      if (!parsed.valid) {
        return sendJson(res, 400, { error: parsed.error });
      }

      const order = await orderService.createOrder(parsed.data, { tenantId, source: 'manual' });
      return sendJson(res, 201, { order });
    } catch (err) {
      return handleApiError(res, err, 'No se pudo registrar el pedido manual.');
    }
  }

  return sendJson(res, 405, { error: 'Método no permitido.' });
}
