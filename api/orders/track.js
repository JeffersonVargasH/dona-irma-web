import { toPublicTrackOrder } from '../../src/domain/order-rules.js';
import { getQuery, handleApiError, sendJson } from '../../src/http/json-http.js';
import { orderService } from '../../src/services/order-service.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Método no permitido.' });
  }

  try {
    const query = getQuery(req);
    const token = query.get('t') || '';
    const code = query.get('code') || '';
    const last4 = query.get('last4') || '';

    let order = null;
    if (token) {
      order = await orderService.trackOrderByToken(token);
    } else if (code && last4) {
      order = await orderService.trackOrderByCodeAndLast4(code, last4);
    } else {
      return sendJson(res, 400, {
        error: 'Indica tu código de pedido y los últimos 4 dígitos de tu celular.'
      });
    }

    if (!order) {
      return sendJson(res, 404, {
        error: 'No encontramos un pedido con esos datos. Verifica tu código y celular.'
      });
    }

    return sendJson(res, 200, { order: toPublicTrackOrder(order) });
  } catch (err) {
    return handleApiError(res, err, 'No se pudo consultar el pedido.');
  }
}
