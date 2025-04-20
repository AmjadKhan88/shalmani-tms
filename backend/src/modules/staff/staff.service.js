import { Staff } from "./staff.model.js";
import { AppError } from "../../utils/AppError.js";
import { recordAudit } from "../../utils/audit.js";
import { buildSort, paginationMeta, searchRegex, skipFor } from "../../utils/query.js";
import { effectiveMonthlySalary } from "../../utils/salary.js";
import { toStoredDate } from "../../utils/month.js";

const SORT_FIELDS = ["name", "role", "salary", "status", "joiningDate", "createdAt", "updatedAt"];

export function staffDto(staff) {
  if (!staff) return null;
  const dto = staff.toJSON ? staff.toJSON() : { ...staff };
  dto.effectiveSalary = effectiveMonthlySalary(staff);
  return dto;
}

export async function listStaff(query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.max(1, Number(query.limit) || 20);
  const filter = {};

  if (query.role) filter.role = query.role;
  if (query.status) filter.status = query.status;

  if (query.search) {
    const expression = searchRegex(query.search);
    filter.$or = [
      { name: expression },
      { phone: expression },
      { cnic: expression },
      { note: expression },
    ];
  }

  const sort = buildSort(query.sort, SORT_FIELDS, "name");
  const [items, total] = await Promise.all([
    Staff.find(filter).sort(sort).skip(skipFor(page, limit)).limit(limit),
    Staff.countDocuments(filter),
  ]);

  return {
    items: items.map(staffDto),
    meta: paginationMeta(total, page, limit),
  };
}

export async function getStaff(id) {
  const staff = await Staff.findById(id);
  if (!staff) throw new AppError("Staff member not found.", 404);
  return staff;
}

function cleanOptional(value) {
  return value === undefined ? undefined : value;
}

export async function createStaff(payload, req) {
  const staff = await Staff.create({
    name: payload.name,
    role: payload.role || "Driver",
    phone: cleanOptional(payload.phone),
    email: cleanOptional(payload.email),
    cnic: cleanOptional(payload.cnic),
    joiningDate: payload.joiningDate ? toStoredDate(payload.joiningDate) : null,
    salary: payload.salary,
    daysWorked: payload.daysWorked ?? 30,
    deduction: payload.deduction ?? 0,
    status: payload.status || "active",
    stopped: payload.stopped ?? payload.status === "stopped",
    note: cleanOptional(payload.note),
    photoUrl: cleanOptional(payload.photoUrl),
    photoPublicId: cleanOptional(payload.photoPublicId),
    isActive: payload.isActive ?? true,
  });

  await recordAudit({
    req,
    action: "create",
    entityType: "Staff",
    entityId: staff._id,
    after: staffDto(staff),
  });

  return staff;
}

export async function updateStaff(id, payload, req) {
  const staff = await getStaff(id);
  const before = staffDto(staff);

  const fields = [
    "name",
    "role",
    "phone",
    "email",
    "cnic",
    "salary",
    "daysWorked",
    "deduction",
    "note",
    "photoUrl",
    "photoPublicId",
    "isActive",
  ];

  for (const field of fields) {
    if (payload[field] !== undefined) staff[field] = payload[field];
  }

  if (payload.joiningDate !== undefined) {
    staff.joiningDate = payload.joiningDate ? toStoredDate(payload.joiningDate) : null;
  }

  if (payload.stopped !== undefined) {
    staff.stopped = Boolean(payload.stopped);
    staff.status = staff.stopped ? "stopped" : "active";
  } else if (payload.status !== undefined) {
    staff.status = payload.status;
    staff.stopped = payload.status === "stopped";
  }

  await staff.save();

  await recordAudit({
    req,
    action: "update",
    entityType: "Staff",
    entityId: staff._id,
    before,
    after: staffDto(staff),
  });

  return staff;
}
