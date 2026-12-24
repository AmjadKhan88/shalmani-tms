/* Thin API client for the Geo Shalmani TMS backend.
   Cookies are httpOnly, so every request uses credentials: "include".
   A 401 triggers one refresh attempt before the session is declared expired. */

// Production calls stay on the frontend origin and are forwarded by
// frontend/vercel.json. Local development can still point at the local API.
const BASE = import.meta.env.PROD ? "/api/v1" : import.meta.env.VITE_API_BASE || "/api/v1";

let refreshPromise = null;

function reportSessionExpired() {
  window.dispatchEvent(new Event("tms:session-expired"));
}

async function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${BASE}/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        return response.ok;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

async function rawRequest(path, options = {}) {
  const { method = "GET", body, headers = {}, signal } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const init = {
    method,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body !== undefined && !isFormData ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    signal: signal || AbortSignal.timeout(30000),
  };
  if (body !== undefined) {
    init.body = isFormData ? body : JSON.stringify(body);
  }

  const response = await fetch(`${BASE}${path}`, init);
  const text = await response.text();
  let payload = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const detail = payload?.errors?.[0]?.message;
    const message = detail || payload?.message || `Request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    error.details = payload?.errors || null;
    error.payload = payload;
    throw error;
  }

  return payload || { success: true, data: null };
}

async function request(path, options = {}, allowRetry = true) {
  try {
    return await rawRequest(path, options);
  } catch (error) {
    const isAuthPath = path.startsWith("/auth/");
    if (error.status === 401 && allowRetry && !isAuthPath) {
      const refreshed = await refreshSession();
      if (refreshed) return rawRequest(path, options);
      reportSessionExpired();
    } else if (error.status === 401 && path === "/auth/me") {
      const refreshed = await refreshSession();
      if (refreshed) return rawRequest(path, options);
    }
    throw error;
  }
}

function queryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === "") return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

const listLimit = { limit: 100 };

async function listAll(buildPath, params = {}) {
  if (params.page !== undefined) {
    return request(buildPath(queryString({ ...listLimit, ...params })));
  }
  const first = await request(buildPath(queryString({ ...listLimit, ...params, page: 1 })));
  const totalPages = Number(first?.meta?.totalPages) || 1;
  if (totalPages <= 1) return first;

  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, index) =>
      request(buildPath(queryString({ ...listLimit, ...params, page: index + 2 })))
    )
  );
  return {
    ...first,
    data: [first.data || [], ...rest.map((page) => page.data || [])].flat(),
  };
}

export const api = {
  auth: {
    login: (email, password) =>
      request("/auth/login", { method: "POST", body: { email, password } }),
    me: () => request("/auth/me", {}, false),
    refresh: () => request("/auth/refresh", { method: "POST" }, false),
    logout: () => request("/auth/logout", { method: "POST" }, false),
    changePassword: (currentPassword, newPassword) =>
      request("/auth/password", {
        method: "PATCH",
        body: { currentPassword, newPassword },
      }),
  },

  dashboard: {
    summary: () => request("/dashboard/summary"),
    activity: (params = {}) => request(`/dashboard/activity${queryString({ limit: 12, ...params })}`),
  },

  staff: {
    list: (params = {}) => listAll((qs) => `/staff${qs}`, params),
    get: (id) => request(`/staff/${id}`),
    account: (id, month) => request(`/staff/${id}/account${queryString({ month })}`),
    history: (id) => request(`/staff/${id}/history`),
    create: (payload) => request("/staff", { method: "POST", body: payload }),
    update: (id, payload) => request(`/staff/${id}`, { method: "PATCH", body: payload }),
  },

  salaries: {
    listMonths: (staffId, params = {}) =>
      listAll((qs) => `/staff/${staffId}/salary-months${qs}`, params),
    createMonth: (staffId, payload) =>
      request(`/staff/${staffId}/salary-months`, { method: "POST", body: payload }),
    updateMonth: (monthId, payload) =>
      request(`/salary-months/${monthId}`, { method: "PATCH", body: payload }),
    voidMonth: (monthId, reason) =>
      request(`/salary-months/${monthId}`, { method: "DELETE", body: { reason } }),
    listPayments: (monthId, params = {}) =>
      listAll((qs) => `/salary-months/${monthId}/payments${qs}`, params),
    pay: (monthId, payload) =>
      request(`/salary-months/${monthId}/payments`, { method: "POST", body: payload }),
    voidPayment: (paymentId, reason) =>
      request(`/salary-payments/${paymentId}`, { method: "DELETE", body: { reason } }),
  },

  pending: {
    list: (params = {}) => listAll((qs) => `/pending-payments${qs}`, params),
    summary: () => request("/pending-payments/summary"),
    get: (id) => request(`/pending-payments/${id}`),
    create: (payload) => request("/pending-payments", { method: "POST", body: payload }),
    update: (id, payload) => request(`/pending-payments/${id}`, { method: "PATCH", body: payload }),
    remove: (id, reason) =>
      request(`/pending-payments/${id}`, { method: "DELETE", body: { reason } }),
    receipts: (id, params = {}) =>
      listAll((qs) => `/pending-payments/${id}/receipts${qs}`, params),
    addReceipt: (id, payload) =>
      request(`/pending-payments/${id}/receipts`, { method: "POST", body: payload }),
    removeReceipt: (receiptId, reason) =>
      request(`/pending-payments/receipts/${receiptId}`, {
        method: "DELETE",
        body: { reason },
      }),
  },

  banks: {
    list: (params = {}) => listAll((qs) => `/bank-accounts${qs}`, params),
    summary: () => request("/bank-accounts/summary"),
    get: (id) => request(`/bank-accounts/${id}`),
    create: (payload) => request("/bank-accounts", { method: "POST", body: payload }),
    update: (id, payload) => request(`/bank-accounts/${id}`, { method: "PATCH", body: payload }),
    transactions: (id, params = {}) =>
      listAll((qs) => `/bank-accounts/${id}/transactions${qs}`, params),
    addTransaction: (id, payload) =>
      request(`/bank-accounts/${id}/transactions`, { method: "POST", body: payload }),
    updateTransaction: (transactionId, payload) =>
      request(`/bank-accounts/transactions/${transactionId}`, {
        method: "PATCH",
        body: payload,
      }),
    voidTransaction: (transactionId, reason) =>
      request(`/bank-accounts/transactions/${transactionId}`, {
        method: "DELETE",
        body: { reason },
      }),
  },

  spares: {
    list: (params = {}) => listAll((qs) => `/spare-parts${qs}`, params),
    summary: () => request("/spare-parts/summary"),
    create: (payload) => request("/spare-parts", { method: "POST", body: payload }),
    update: (id, payload) => request(`/spare-parts/${id}`, { method: "PATCH", body: payload }),
    remove: (id) => request(`/spare-parts/${id}`, { method: "DELETE" }),
  },

  ownVehicles: {
    list: (year) => request(`/own-vehicles${queryString({ year })}`),
    summary: (year) => request(`/own-vehicles/summary${queryString({ year })}`),
    detail: (vehicleNo, year) =>
      request(`/own-vehicles/detail${queryString({ vehicleNo, year })}`),
    create: (payload) => request("/own-vehicles", { method: "POST", body: payload }),
    update: (vehicleNo, year, payload) =>
      request(`/own-vehicles/${encodeURIComponent(vehicleNo)}/${year}`, {
        method: "PATCH",
        body: payload,
      }),
    remove: (vehicleNo, year) =>
      request(`/own-vehicles/${encodeURIComponent(vehicleNo)}/${year}`, {
        method: "DELETE",
      }),
  },

  diesel: {
    list: (params = {}) => listAll((qs) => `/diesel${qs}`, params),
    summary: (params = {}) => request(`/diesel/summary${queryString(params)}`),
    get: (id) => request(`/diesel/${id}`),
    create: (payload) => request("/diesel", { method: "POST", body: payload }),
    update: (id, payload) => request(`/diesel/${id}`, { method: "PATCH", body: payload }),
    remove: (id) => request(`/diesel/${id}`, { method: "DELETE" }),
    addPayment: (id, payload) =>
      request(`/diesel/${id}/payments`, { method: "POST", body: payload }),
    removePayment: (id, paymentId) =>
      request(`/diesel/${id}/payments/${paymentId}`, { method: "DELETE" }),
  },

  investments: {
    list: (params = {}) => listAll((qs) => `/investments${qs}`, params),
    summary: () => request("/investments/summary"),
    create: (payload) => request("/investments", { method: "POST", body: payload }),
    update: (id, payload) => request(`/investments/${id}`, { method: "PATCH", body: payload }),
    remove: (id, reason) =>
      request(`/investments/${id}`, { method: "DELETE", body: { reason } }),
  },

  uploads: {
    image: (file) => {
      const formData = new FormData();
      formData.append("file", file);
      return request("/uploads/image", { method: "POST", body: formData });
    },
  },

  notifications: {
    salaryStatement: (payload) =>
      request("/notifications/salary-statement", { method: "POST", body: payload }),
    paymentReminder: (payload) =>
      request("/notifications/payment-reminder", { method: "POST", body: payload }),
    paymentReceipt: (payload) =>
      request("/notifications/payment-receipt", { method: "POST", body: payload }),
    testEmail: (email) =>
      request("/notifications/test-email", { method: "POST", body: { email } }),
  },

  exports: {
    salaryCsvUrl: (staffId) => `${BASE}/exports/salary/${staffId}.csv`,
  },
};

export { BASE as API_BASE };
