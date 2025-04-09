import { randomUUID } from "node:crypto";

import { AuditLog } from "./audit.model.js";

function requestInfo(req) {
  return {
    ip: req?.ip || req?.socket?.remoteAddress || "",
    userAgent: String(req?.get?.("user-agent") || "").slice(0, 400),
  };
}

export async function recordAudit({
  req,
  actorId,
  action,
  entityType,
  entityId = null,
  before = null,
  after = null,
  meta = null,
}) {
  const actor = actorId || req?.user?._id || req?.user?.id;
  if (!actor) {
    console.error(`[audit] skipped ${action} ${entityType}: no actor`);
    return null;
  }

  try {
    return await AuditLog.create({
      actorId: actor,
      action,
      entityType,
      entityId,
      before,
      after,
      meta,
      ...requestInfo(req),
    });
  } catch (error) {
    // Financial writes must still return their result, but never silently.
    console.error(`[audit] failed ${action} ${entityType}:`, error.message);
    return null;
  }
}

export function requestMeta(req) {
  const id = randomUUID();
  return { requestId: id, ...requestInfo(req) };
}

export default recordAudit;
