async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(function () { return {}; });

  if (response.status === 401) {
    const err = new Error((data && data.error) || 'No autorizado.');
    err.unauthorized = true;
    err.status = 401;
    throw err;
  }

  if (!response.ok) {
    const err = new Error((data && data.error) || 'Error en la solicitud.');
    err.status = response.status;
    throw err;
  }

  return data;
}

export const adminApi = {
  getSession() {
    return requestJson('/api/admin/login');
  },
  login(password) {
    return requestJson('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password })
    });
  },
  logout() {
    return requestJson('/api/admin/login', { method: 'DELETE' });
  },
  fetchOrders() {
    return requestJson('/api/admin/orders');
  },
  fetchCatalog() {
    return requestJson('/api/admin/catalog');
  },
  createManualOrder(payload) {
    return requestJson('/api/admin/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  cleanupStalePending({ olderThanHours = 24, id = null } = {}) {
    const params = new URLSearchParams();
    if (id !== null && id !== undefined) {
      params.set('id', String(id));
    } else {
      params.set('olderThanHours', String(olderThanHours));
    }
    return requestJson('/api/admin/orders?' + params.toString(), {
      method: 'DELETE'
    });
  },
  updateOrder(id, patch) {
    return requestJson('/api/admin/order-update', {
      method: 'PATCH',
      body: JSON.stringify({ id, ...patch })
    });
  },
  createProduct(payload) {
    return requestJson('/api/admin/catalog', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },
  updateProduct(payload) {
    return requestJson('/api/admin/catalog', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },
  fetchSettings() {
    return requestJson('/api/admin/settings');
  },
  updateSettings(payload) {
    return requestJson('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  },
  fetchTenant() {
    return requestJson('/api/admin/tenant');
  },
  updateTenant(payload) {
    return requestJson('/api/admin/tenant', {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  }
};
