import { toPublicTrackOrder, validateOrderPayload } from '../../src/domain/order-rules.js';
import { handleApiError, readJsonBody, sendJson } from '../../src/http/json-http.js';
import { orderService } from '../../src/services/order-service.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  try {
    const body = await readJsonBody(req);
    const parsed = validateOrderPayload(body, { isManual: false });
    if (!parsed.valid) {
      return sendJson(res, 400, { error: parsed.error });
    }

    const order = await orderService.createOrder(parsed.data, { source: 'web' });
    return sendJson(res, 201, {
      orderCode: order.orderCode,
      trackingToken: order.trackingToken,
      order: toPublicTrackOrder(order)
    });
  } catch (err) {
    return handleApiError(res, err, 'No se pudo registrar el pedido.');
  }
}
