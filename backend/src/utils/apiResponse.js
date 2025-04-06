export function sendSuccess(res, options = {}) {
  const { status = 200, message = "OK", data = null, meta } = options;
  const payload = { success: true, message, data };
  if (meta !== undefined) payload.meta = meta;
  return res.status(status).json(payload);
}

export function sendCreated(res, options = {}) {
  return sendSuccess(res, { ...options, status: 201 });
}

export function sendNoContent(res) {
  return res.status(204).send();
}

export function sendNotFound(res, message = "Resource not found.") {
  return res.status(404).json({ success: false, message });
}
