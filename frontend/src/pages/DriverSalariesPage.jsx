import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  currentYearMonthList,
  dateInput,
  dateLong,
  downloadCsv,
  errorText,
  money,
  monthKeyNow,
  monthLabel,
  monthShort,
  notifyDataChanged,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { StatusBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const MODE_INFO = {
  salary: {
    title: "Add salary record",
    sub: "Create a new month in this staff member's salary account.",
    submit: "Save salary record",
    icon: "plus",
  },
  edit: {
    title: "Edit salary record",
    sub: "Update this month's salary, advance, debit or description.",
    submit: "Update record",
    icon: "save",
  },
  advance: {
    title: "Add advance",
    sub: "Add an advance against a salary month for this staff member.",
    submit: "Add advance",
    icon: "plus",
  },
  debit: {
    title: "Add debit",
    sub: "Add a debit or deduction against a salary month.",
    submit: "Add debit",
    icon: "minus",
  },
  pay: {
    title: "Pay salary",
    sub: "Record a payment against a month in this salary account.",
    submit: "Record payment",
    icon: "circle-dollar-sign",
  },
};

function sortDrivers(list) {
  return (list || []).slice().sort((a, b) => {
    if (a.role !== b.role) return a.role === "Driver" ? -1 : 1;
    return String(a.name).localeCompare(String(b.name));
  });
}

function monthChoicesFor(account, extraKey) {
  const keys = new Set(currentYearMonthList().map((month) => month.key));
  (account?.records || []).forEach((record) => keys.add(record.monthKey));
  if (extraKey) keys.add(extraKey);
  return Array.from(keys)
    .sort()
    .reverse()
    .map((key) => ({ key, label: monthLabel(key) }));
}

function suggestedMonth(account) {
  const now = monthKeyNow();
  const existing = new Set((account?.records || []).map((record) => record.monthKey));
  if (!existing.has(now)) return now;
  const yearMonths = currentYearMonthList()
    .map((month) => month.key)
    .reverse();
  const missing = yearMonths.find((key) => !existing.has(key));
  return missing || now;
}

function targetMonthKey(account) {
  const now = monthKeyNow();
  if ((account?.records || []).some((record) => record.monthKey === now)) return now;
  return account?.records?.[0]?.monthKey || now;
}

function payTargetMonthKey(account) {
  const now = monthKeyNow();
  const current = (account?.records || []).find((record) => record.monthKey === now);
  if (current && current.remaining > 0) return now;
  const due = (account?.records || []).find((record) => record.remaining > 0);
  if (due) return due.monthKey;
  return current ? now : targetMonthKey(account);
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const emptyRecordForm = () => {
  const key = monthKeyNow();
  return {
    monthKey: key,
    date: `${key}-01`,
    salary: "",
    description: "Monthly Salary",
    advance: "0",
    debit: "0",
    note: "",
    amount: "",
    method: "Bank",
    paymentDate: todayInput(),
    paymentNote: "",
  };
};

const emptyStaffForm = () => ({
  name: "",
  role: "Driver",
  status: "active",
  phone: "",
  email: "",
  cnic: "",
  salary: "",
  daysWorked: "30",
  deduction: "0",
});

export function DriverSalariesPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const loaded = useRef(false);
  const accountRef = useRef(null);
  const cardGridRef = useRef(null);
  const cardRefs = useRef({});

  const [drivers, setDrivers] = useState([]);
  const [accounts, setAccounts] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [navState, setNavState] = useState({ prev: true, next: false });

  const [recordModal, setRecordModal] = useState({ open: false, mode: "salary", record: null });
  const [recordForm, setRecordForm] = useState(emptyRecordForm);
  const [recordError, setRecordError] = useState("");
  const [recordSaving, setRecordSaving] = useState(false);

  const [staffModal, setStaffModal] = useState({ open: false, record: null });
  const [staffForm, setStaffForm] = useState(emptyStaffForm);
  const [staffError, setStaffError] = useState("");
  const [staffSaving, setStaffSaving] = useState(false);

  const [history, setHistory] = useState({
    open: false,
    loading: false,
    events: [],
    error: "",
  });
  const [historyBusy, setHistoryBusy] = useState(null);

  const [emailModal, setEmailModal] = useState({ open: false, email: "", monthKey: "" });
  const [emailSending, setEmailSending] = useState(false);
  const [emailError, setEmailError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const staffResponse = await api.staff.list();
      const members = staffResponse.data;
      setDrivers(members);

      const results = await Promise.allSettled(
        members.map((member) => api.staff.account(member.id))
      );
      const nextAccounts = {};
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          nextAccounts[members[index].id] = result.value.data;
        }
      });
      setAccounts(nextAccounts);
      setSelectedId((current) => {
        if (current && members.some((member) => member.id === current)) return current;
        return sortDrivers(members)[0]?.id || null;
      });
    } catch (requestError) {
      setError(errorText(requestError, "Could not load staff salary accounts."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  const refreshAccount = useCallback(async (staffId) => {
    const response = await api.staff.account(staffId);
    setAccounts((current) => ({ ...current, [staffId]: response.data }));
    return response.data;
  }, []);

  useEffect(() => {
    if (loading || !selectedId || accounts[selectedId]) return;
    refreshAccount(selectedId).catch(() => {});
  }, [loading, selectedId, accounts, refreshAccount]);

  const sortedDrivers = useMemo(() => sortDrivers(drivers), [drivers]);

  const filteredDrivers = useMemo(() => {
    const search = query.trim().toLowerCase();
    return sortedDrivers.filter((driver) => {
      if (roleFilter !== "all" && driver.role !== roleFilter) return false;
      if (!search) return true;
      return [driver.name, driver.role, driver.note].join(" ").toLowerCase().includes(search);
    });
  }, [sortedDrivers, query, roleFilter]);

  const activeAccount = selectedId ? accounts[selectedId] : null;
  const activeDriver =
    activeAccount?.driver || drivers.find((driver) => driver.id === selectedId) || null;

  const updateStripNav = useCallback(() => {
    const strip = cardGridRef.current;
    if (!strip) return;
    const max = strip.scrollWidth - strip.clientWidth;
    setNavState({
      prev: strip.scrollLeft <= 4,
      next: max <= 4 || strip.scrollLeft >= max - 4,
    });
  }, []);

  useEffect(() => {
    const frame = requestAnimationFrame(updateStripNav);
    const handler = () => updateStripNav();
    window.addEventListener("resize", handler);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", handler);
    };
  }, [filteredDrivers.length, updateStripNav]);

  const scrollStrip = (direction) => {
    const strip = cardGridRef.current;
    if (!strip) return;
    strip.scrollBy({
      left: direction * Math.max(250, strip.clientWidth * 0.82),
      behavior: "smooth",
    });
  };

  const selectDriver = (id, scrollToAccount = true) => {
    if (!drivers.some((driver) => driver.id === id)) return;
    setSelectedId(id);
    const card = cardRefs.current[id];
    if (card) {
      card.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
    if (scrollToAccount) {
      window.setTimeout(() => {
        accountRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  };

  const recordForMonth = useCallback(
    (account, monthKey) => {
      const found = (account?.records || []).find((record) => record.monthKey === monthKey);
      if (found) return found;
      const salary = Math.max(0, Number(account?.driver?.effectiveSalary) || 0);
      return {
        id: null,
        monthKey,
        date: `${monthKey}-01`,
        salary,
        description: "Monthly Salary",
        advance: 0,
        debit: 0,
        net: salary,
        amountPaid: 0,
        paid: 0,
        remaining: salary,
        note: "",
        method: "Bank",
        isPlaceholder: true,
      };
    },
    []
  );

  const monthChoices = useMemo(
    () => monthChoicesFor(activeAccount, recordForm.monthKey),
    [activeAccount, recordForm.monthKey]
  );

  const recordPreview = useMemo(() => {
    const mode = recordModal.mode;
    if (mode === "salary" || mode === "edit") {
      const salary = Math.max(0, Math.round(Number(recordForm.salary) || 0));
      const advance = Math.max(0, Math.round(Number(recordForm.advance) || 0));
      const debit = Math.max(0, Math.round(Number(recordForm.debit) || 0));
      const net = Math.max(0, salary - advance - debit);
      const paid = Math.max(0, Math.round(Number(recordModal.record?.amountPaid) || 0));
      const remaining = Math.max(0, net - paid);
      return {
        salary,
        advance,
        debit,
        net,
        paid,
        remaining,
        invalid: advance + debit > salary || net < paid,
        text:
          advance + debit > salary
            ? "Advance and debit cannot be more than the monthly salary."
            : net < paid
              ? `Net payment cannot be less than the ${money(paid)} already paid.`
              : "",
      };
    }
    if (mode === "advance" || mode === "debit") {
      const base = recordForMonth(activeAccount, recordForm.monthKey);
      const entered = Math.max(0, Math.round(Number(recordForm.amount) || 0));
      const advance = base.advance + (mode === "advance" ? entered : 0);
      const debit = base.debit + (mode === "debit" ? entered : 0);
      const net = Math.max(0, base.salary - advance - debit);
      const remaining = Math.max(0, net - base.amountPaid);
      return {
        base,
        entered,
        advance,
        debit,
        net,
        remaining,
        salary: base.salary,
        invalid: advance + debit > base.salary || net < base.amountPaid,
        text:
          advance + debit > base.salary
            ? "Advance and debit cannot be more than the monthly salary."
            : net < base.amountPaid
              ? `This month already has ${money(base.amountPaid)} paid.`
              : "",
      };
    }
    const base = recordForMonth(activeAccount, recordForm.monthKey);
    const entered = Math.max(0, Math.round(Number(recordForm.amount) || 0));
    return {
      base,
      entered,
      invalid: entered > base.remaining,
      text:
        entered > base.remaining
          ? `Amount cannot exceed the remaining balance of ${money(base.remaining)}.`
          : "",
    };
  }, [recordModal, recordForm, activeAccount, recordForMonth]);

  const staffPreview = useMemo(() => {
    const salary = Math.max(0, Math.round(Number(staffForm.salary) || 0));
    const days = Math.min(30, Math.max(0, Math.round(Number(staffForm.daysWorked) || 0)));
    const deduction = Math.max(0, Math.round(Number(staffForm.deduction) || 0));
    const earned = days >= 30 ? salary : Math.round((salary * days) / 30);
    return { salary, days, deduction, earned, net: Math.max(0, earned - deduction) };
  }, [staffForm]);

  const openRecord = (mode, record = null) => {
    if (!activeAccount) return;
    const base = emptyRecordForm();
    if (mode === "salary") {
      const monthKey = suggestedMonth(activeAccount);
      setRecordForm({
        ...base,
        monthKey,
        date: `${monthKey}-01`,
        salary: String(activeAccount.driver.effectiveSalary ?? activeAccount.driver.salary ?? ""),
        description: "Monthly Salary",
      });
    } else if (mode === "edit" && record) {
      setRecordForm({
        ...base,
        monthKey: record.monthKey,
        date: dateInput(record.date) || `${record.monthKey}-01`,
        salary: String(record.salary),
        description: record.description || "Monthly Salary",
        advance: String(record.advance),
        debit: String(record.debit),
        note: record.note || "",
      });
    } else if (mode === "advance" || mode === "debit") {
      setRecordForm({ ...base, monthKey: record?.monthKey || targetMonthKey(activeAccount) });
    } else {
      const monthKey = record?.monthKey || payTargetMonthKey(activeAccount);
      const target = recordForMonth(activeAccount, monthKey);
      setRecordForm({
        ...base,
        monthKey,
        amount: target.remaining > 0 ? String(target.remaining) : "",
        method: "Bank",
        paymentDate: todayInput(),
        paymentNote: "",
      });
    }
    setRecordError("");
    setRecordModal({ open: true, mode, record });
  };

  const closeRecord = () => {
    if (recordSaving) return;
    setRecordModal({ open: false, mode: "salary", record: null });
    setRecordError("");
  };

  const changeRecordMonth = (monthKey) => {
    setRecordForm((form) => {
      if (recordModal.mode === "salary") {
        return { ...form, monthKey, date: `${monthKey}-01` };
      }
      if (recordModal.mode === "pay") {
        const target = recordForMonth(activeAccount, monthKey);
        return {
          ...form,
          monthKey,
          amount: target.remaining > 0 ? String(target.remaining) : "",
        };
      }
      return { ...form, monthKey };
    });
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    if (!activeAccount || !activeDriver) return;
    setRecordError("");
    const mode = recordModal.mode;
    const driverId = activeAccount.driver.id;
    const monthKey = recordForm.monthKey;
    const note = recordForm.note.trim();

    try {
      if (mode === "salary" || mode === "edit") {
        const salary = Math.max(0, Math.round(Number(recordForm.salary) || 0));
        const advance = Math.max(0, Math.round(Number(recordForm.advance) || 0));
        const debit = Math.max(0, Math.round(Number(recordForm.debit) || 0));
        if (salary <= 0) {
          setRecordError("Enter a monthly salary greater than zero.");
          return;
        }
        if (advance + debit > salary) {
          setRecordError("Advance and debit cannot be more than the monthly salary.");
          return;
        }
        if (!recordForm.date) {
          setRecordError("Choose the salary date.");
          return;
        }
        const duplicate = activeAccount.records.find(
          (record) =>
            record.monthKey === monthKey &&
            (!recordModal.record || record.id !== recordModal.record.id)
        );
        if (duplicate) {
          setRecordError(`A salary record already exists for ${monthLabel(monthKey)}.`);
          return;
        }
        if (
          mode === "edit" &&
          salary - advance - debit < Number(recordModal.record?.amountPaid || 0)
        ) {
          setRecordError(
            `Net salary cannot be less than the ${money(recordModal.record.amountPaid)} already paid.`
          );
          return;
        }

        setRecordSaving(true);
        if (mode === "edit" && recordModal.record) {
          await api.salaries.updateMonth(recordModal.record.id, {
            monthKey,
            date: recordForm.date,
            salary,
            advance,
            debit,
            description: recordForm.description.trim() || "Monthly Salary",
            note: note || undefined,
          });
          toast("Salary record updated", "success", `${activeDriver.name} · ${monthLabel(monthKey)}`);
        } else {
          await api.salaries.createMonth(driverId, {
            monthKey,
            date: recordForm.date,
            salary,
            advance,
            debit,
            description: recordForm.description.trim() || "Monthly Salary",
            note: note || undefined,
            method: "Bank",
          });
          toast("Salary record added", "success", `${activeDriver.name} · ${monthLabel(monthKey)}`);
        }
      } else if (mode === "advance" || mode === "debit") {
        const entered = Math.max(0, Math.round(Number(recordForm.amount) || 0));
        if (entered <= 0) {
          setRecordError("Enter an amount greater than zero.");
          return;
        }
        const existing = activeAccount.records.find((record) => record.monthKey === monthKey);
        if (existing) {
          const nextAdvance = existing.advance + (mode === "advance" ? entered : 0);
          const nextDebit = existing.debit + (mode === "debit" ? entered : 0);
          if (nextAdvance + nextDebit > existing.salary) {
            setRecordError("Advance and debit cannot be more than the monthly salary.");
            return;
          }
          if (existing.salary - nextAdvance - nextDebit < existing.amountPaid) {
            setRecordError(
              `This month already has ${money(existing.amountPaid)} paid. Reduce the amount first.`
            );
            return;
          }
          setRecordSaving(true);
          await api.salaries.updateMonth(
            existing.id,
            mode === "advance" ? { advance: nextAdvance } : { debit: nextDebit }
          );
        } else {
          const salary = Math.max(0, Number(activeAccount.driver.effectiveSalary) || 0);
          const advance = mode === "advance" ? entered : 0;
          const debit = mode === "debit" ? entered : 0;
          if (advance + debit > salary) {
            setRecordError("Amount cannot be more than the monthly salary.");
            return;
          }
          setRecordSaving(true);
          await api.salaries.createMonth(driverId, {
            monthKey,
            date: `${monthKey}-01`,
            salary,
            advance,
            debit,
            description: "Monthly Salary",
            note: note || undefined,
            method: "Bank",
          });
        }
        toast(
          mode === "advance" ? "Advance added" : "Debit added",
          "success",
          `${activeDriver.name} · ${money(entered)}`
        );
      } else if (mode === "pay") {
        const entered = Math.max(0, Math.round(Number(recordForm.amount) || 0));
        const target = recordForMonth(activeAccount, monthKey);
        if (entered <= 0) {
          setRecordError("Enter a payment amount greater than zero.");
          return;
        }
        if (entered > target.remaining) {
          setRecordError(
            `Amount cannot exceed the remaining balance of ${money(target.remaining)}.`
          );
          return;
        }
        if (!recordForm.paymentDate) {
          setRecordError("Choose the payment date.");
          return;
        }

        setRecordSaving(true);
        let recordId = target.id;
        if (!recordId) {
          const created = await api.salaries.createMonth(driverId, {
            monthKey,
            date: `${monthKey}-01`,
            salary: Math.max(0, Number(activeAccount.driver.effectiveSalary) || 0),
            advance: 0,
            debit: 0,
            description: "Monthly Salary",
            note: undefined,
            method: recordForm.method,
          });
          recordId = created.data.id;
        }
        await api.salaries.pay(recordId, {
          amount: entered,
          date: recordForm.paymentDate,
          method: recordForm.method,
          note: recordForm.paymentNote.trim() || undefined,
        });
        toast(
          "Salary payment recorded",
          "success",
          `${activeDriver.name} · ${money(entered)}`
        );
      }

      setRecordModal({ open: false, mode: "salary", record: null });
      notifyDataChanged();
      refreshAccount(driverId).catch(() => {});
    } catch (requestError) {
      setRecordError(errorText(requestError, "Could not save this salary record."));
    } finally {
      setRecordSaving(false);
    }
  };

  const deleteRecord = async (record) => {
    if (!activeAccount || !activeDriver) return;
    const ok = await confirm({
      title: "Delete salary record?",
      message: (
        <>
          This will remove the <strong>{monthLabel(record.monthKey)}</strong> salary record for{" "}
          <strong>{activeDriver.name}</strong>, including its advance and debit values.
          {record.amountPaid > 0 ? (
            <> Payments against this month must be voided in Account History first.</>
          ) : null}
        </>
      ),
      confirmLabel: "Delete record",
    });
    if (!ok) return;
    try {
      await api.salaries.voidMonth(record.id, "Deleted from salary account interface");
      toast("Salary record deleted", "success", monthLabel(record.monthKey));
      notifyDataChanged();
      refreshAccount(activeAccount.driver.id).catch(() => {});
    } catch (requestError) {
      toast("Could not delete salary record", "error", errorText(requestError));
    }
  };

  const openAddStaff = () => {
    setStaffForm(emptyStaffForm());
    setStaffError("");
    setStaffModal({ open: true, record: null });
  };

  const openEditStaff = (driver) => {
    if (!driver) return;
    setStaffForm({
      name: driver.name || "",
      role: driver.role || "Driver",
      status: driver.status === "stopped" ? "stopped" : "active",
      phone: driver.phone || "",
      email: driver.email || "",
      cnic: driver.cnic || "",
      salary: String(driver.salary ?? ""),
      daysWorked: String(driver.daysWorked ?? driver.days ?? 30),
      deduction: String(driver.deduction ?? 0),
    });
    setStaffError("");
    setStaffModal({ open: true, record: driver });
  };

  const closeStaff = () => {
    if (staffSaving) return;
    setStaffModal({ open: false, record: null });
    setStaffError("");
  };

  const saveStaff = async (event) => {
    event.preventDefault();
    setStaffError("");
    const name = staffForm.name.trim();
    const phone = staffForm.phone.trim();
    const email = staffForm.email.trim();
    const cnicDigits = staffForm.cnic.replace(/\D+/g, "");
    const salary = Math.max(0, Math.round(Number(staffForm.salary) || 0));
    const days = Math.min(30, Math.max(0, Math.round(Number(staffForm.daysWorked) || 0)));
    const deduction = Math.max(0, Math.round(Number(staffForm.deduction) || 0));
    if (name.length < 2) {
      setStaffError("Enter the staff member's full name.");
      return;
    }
    if (cnicDigits && cnicDigits.length !== 13) {
      setStaffError("CNIC must contain 13 digits (or leave it blank).");
      return;
    }
    if (salary <= 0) {
      setStaffError("Enter a monthly salary greater than zero.");
      return;
    }
    if (deduction > (days >= 30 ? salary : Math.round((salary * days) / 30))) {
      setStaffError("Deduction cannot be more than the earned salary for the days worked.");
      return;
    }

    const payload = {
      name,
      role: staffForm.role,
      status: staffForm.status,
      phone: phone || undefined,
      email: email || undefined,
      cnic: cnicDigits || undefined,
      salary,
      daysWorked: days,
      deduction,
      note: staffForm.status === "stopped" ? "Stopped — not on payroll" : `${days} days`,
    };

    setStaffSaving(true);
    try {
      const editing = staffModal.record;
      let newId = editing?.id;
      if (editing) {
        await api.staff.update(editing.id, payload);
        toast("Staff member updated", "success", name);
      } else {
        const response = await api.staff.create(payload);
        newId = response.data.id;
        toast("Staff member added", "success", name);
      }

      const staffResponse = await api.staff.list();
      setDrivers(staffResponse.data);

      if (newId) {
        try {
          await refreshAccount(newId);
        } catch {
          // The staff member is saved; the account appears on the next refresh.
        }
        if (!editing) {
          setSelectedId(newId);
          setQuery("");
          setRoleFilter("all");
          window.setTimeout(() => {
            accountRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        }
      }

      setStaffModal({ open: false, record: null });
      notifyDataChanged();
    } catch (requestError) {
      setStaffError(errorText(requestError, "Could not save this staff member."));
    } finally {
      setStaffSaving(false);
    }
  };

  const openHistory = async (driver) => {
    if (!driver) return;
    setHistory({ open: true, loading: true, events: [], error: "" });
    try {
      const response = await api.staff.history(driver.id);
      setHistory({ open: true, loading: false, events: response.data, error: "" });
    } catch (requestError) {
      setHistory({
        open: true,
        loading: false,
        events: [],
        error: errorText(requestError, "Could not load account history."),
      });
    }
  };

  const closeHistory = () => setHistory({ open: false, loading: false, events: [], error: "" });

  const reloadHistory = async (driverId) => {
    const response = await api.staff.history(driverId);
    setHistory((current) => ({ ...current, loading: false, events: response.data, error: "" }));
  };

  const voidPayment = async (entry) => {
    if (!activeAccount) return;
    const paymentId = String(entry.id).replace(/^payment-/, "");
    const ok = await confirm({
      title: "Void this salary payment?",
      message: (
        <>
          This will remove <strong>{money(entry.amount)}</strong> from the{" "}
          <strong>{entry.period || "salary"}</strong> ledger and restore the remaining balance.
          The payment stays in the audit history.
        </>
      ),
      confirmLabel: "Void payment",
    });
    if (!ok) return;
    setHistoryBusy(paymentId);
    try {
      await api.salaries.voidPayment(paymentId, "Voided from salary account history");
      toast("Salary payment voided", "success", money(entry.amount));
      notifyDataChanged();
      await refreshAccount(activeAccount.driver.id);
      await reloadHistory(activeAccount.driver.id);
    } catch (requestError) {
      toast("Could not void payment", "error", errorText(requestError));
    } finally {
      setHistoryBusy(null);
    }
  };

  const exportSalary = () => {
    if (!activeDriver || !activeAccount) {
      toast("Select a staff member first", "info", "Choose a driver card to export their salary sheet.");
      return;
    }
    downloadCsv(
      `geo-shalmani-${slugify(activeDriver.name) || "staff"}-salary-account-${todayInput()}.csv`,
      [
        "Staff",
        "Role",
        "Salary Month",
        "Date",
        "Monthly Salary",
        "Description",
        "Advance",
        "Debit Amount",
        "Net Payment",
        "Amount Paid",
        "Remaining Balance",
      ],
      activeAccount.records.map((record) => [
        activeDriver.name,
        activeDriver.role,
        monthLabel(record.monthKey),
        dateInput(record.date),
        record.salary,
        record.description || "Monthly Salary",
        record.advance,
        record.debit,
        record.net,
        record.amountPaid,
        record.remaining,
      ])
    );
    toast("Salary account exported", "success", `${activeDriver.name} · CSV downloaded`);
  };

  const printStatement = () => {
    if (!activeAccount) return;
    document.body.classList.add("print-statement");
    const cleanup = () => {
      document.body.classList.remove("print-statement");
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 50);
  };

  const openEmailStatement = () => {
    if (!activeDriver) return;
    setEmailError("");
    setEmailModal({
      open: true,
      email: activeDriver.email || "",
      monthKey: targetMonthKey(activeAccount),
    });
  };

  const sendSalaryStatement = async (event) => {
    event.preventDefault();
    if (!activeDriver) return;
    setEmailError("");
    const email = emailModal.email.trim();
    if (!email) {
      setEmailError("Enter a recipient email address.");
      return;
    }
    setEmailSending(true);
    try {
      const response = await api.notifications.salaryStatement({
        staffId: activeDriver.id,
        email,
        monthKey: emailModal.monthKey || undefined,
      });
      const sent = response.data?.status === "sent";
      setEmailModal({ open: false, email: "", monthKey: "" });
      toast(
        sent ? "Statement emailed" : "Email not sent",
        sent ? "success" : "info",
        response.message || (sent ? `Sent to ${email}` : "Mail server is not configured.")
      );
    } catch (requestError) {
      setEmailError(errorText(requestError, "Could not send salary statement."));
    } finally {
      setEmailSending(false);
    }
  };

  if (loading) return <PageLoading label="Loading staff salary accounts…" />;
  if (error) return <PageError message={error} onRetry={load} />;

  const records = activeAccount?.records || [];
  const totals = activeAccount?.totals || {
    advance: 0,
    debit: 0,
    net: 0,
    amountPaid: 0,
    paid: 0,
    remaining: 0,
  };
  const current = activeAccount?.current || null;
  const info = MODE_INFO[recordModal.mode];
  const monthBase = recordForMonth(activeAccount, recordForm.monthKey);

  return (
    <>
      <PageHero
        kicker="Module 05 · Payroll"
        title="Driver Salary Management"
        sub="Select a driver to open their own salary account. Every driver keeps a separate month-by-month ledger of salary, advances, debits and payments."
        icon="users-round"
        actions={
          <>
            <span className="hero-chip">
              <Icon name="calendar-days" /> {monthLabel(activeAccount?.monthKey || monthKeyNow())}
            </span>
            <button className="btn btn-glass no-print" type="button" onClick={exportSalary}>
              <Icon name="download" /> Export CSV
            </button>
            {canWrite ? (
              <button className="btn btn-white no-print" type="button" onClick={openAddStaff}>
                <Icon name="user-plus" /> Add staff
              </button>
            ) : null}
          </>
        }
      />

      <section className="driver-select-panel no-print" aria-labelledby="selectDriverTitle">
        <div className="driver-select-head">
          <div className="driver-select-title">
            <span className="sel-ic">
              <Icon name="users-round" />
            </span>
            <div>
              <h2 id="selectDriverTitle">Select Driver</h2>
              <p>Click a driver card to open their salary account and records.</p>
            </div>
          </div>
          <div className="driver-select-tools">
            <div className="search-field">
              <Icon name="search" className="search-ic" />
              <input
                type="text"
                placeholder="Search driver…"
                autoComplete="off"
                aria-label="Search driver"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  if (cardGridRef.current) cardGridRef.current.scrollLeft = 0;
                }}
              />
            </div>
            <select
              className="filter-select"
              aria-label="Filter by designation"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value);
                if (cardGridRef.current) cardGridRef.current.scrollLeft = 0;
              }}
            >
              <option value="all">All Designations</option>
              <option value="Driver">Drivers</option>
              <option value="Helper">Helpers</option>
            </select>
          </div>
        </div>

        <div className="driver-card-strip">
          <button
            className="strip-nav prev"
            type="button"
            aria-label="Previous drivers"
            disabled={navState.prev}
            onClick={() => scrollStrip(-1)}
          >
            <Icon name="chevron-left" />
          </button>
          <div
            className={`driver-card-grid ${filteredDrivers.length ? "" : "is-empty"}`.trim()}
            ref={cardGridRef}
            onScroll={updateStripNav}
          >
            {filteredDrivers.length ? (
              filteredDrivers.map((driver) => {
                const account = accounts[driver.id];
                const cardCurrent = account?.current;
                const monthlySalary =
                  account?.driver?.effectiveSalary ?? driver.effectiveSalary ?? driver.salary ?? 0;
                const paid = cardCurrent?.paid || 0;
                const remaining = cardCurrent?.remaining ?? monthlySalary;
                const selected = driver.id === selectedId;
                return (
                  <article
                    className={`driver-select-card ${driver.role === "Helper" ? "helper" : ""} ${
                      selected ? "selected" : ""
                    }`.trim()}
                    key={driver.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={selected}
                    aria-label={`Open salary account for ${driver.name}`}
                    ref={(element) => {
                      cardRefs.current[driver.id] = element;
                    }}
                    onClick={() => selectDriver(driver.id)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        selectDriver(driver.id);
                      }
                    }}
                  >
                    <span className="sel-check">
                      <Icon name="check" />
                    </span>
                    <Avatar name={driver.name} />
                    <div className="dsc-name">{driver.name}</div>
                    <span className="dsc-role">{driver.role}</span>
                    <div className="dsc-salary">
                      {money(monthlySalary)} <span>/ Month</span>
                    </div>
                    <div className="dsc-lines">
                      <div className="dsc-line">
                        <span>Paid:</span>
                        <strong className="paid">{money(paid)}</strong>
                      </div>
                      <div className="dsc-line">
                        <span>Balance:</span>
                        <strong className={`due ${remaining <= 0 ? "zero" : ""}`}>
                          {money(remaining)}
                        </strong>
                      </div>
                    </div>
                    <button
                      className="btn btn-primary btn-sm dsc-btn"
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        selectDriver(driver.id);
                      }}
                    >
                      <Icon name="eye" /> View Account
                    </button>
                  </article>
                );
              })
            ) : (
              <div className="driver-card-empty">
                <span className="empty-ic">
                  <Icon name="search-x" />
                </span>
                <h4>No matching staff</h4>
                <p>Try another name or switch the designation filter.</p>
              </div>
            )}
          </div>
          <button
            className="strip-nav next"
            type="button"
            aria-label="More drivers"
            disabled={navState.next}
            onClick={() => scrollStrip(1)}
          >
            <Icon name="chevron-right" />
          </button>
        </div>

        <div className="driver-select-foot">
          <span>
            <Icon name="info" /> Each driver has a separate salary ledger with unlimited monthly
            records.
          </span>
          <span>
            Showing <strong>{filteredDrivers.length}</strong> of <strong>{drivers.length}</strong> staff
          </span>
        </div>
      </section>

      <section className="salary-account" aria-live="polite" ref={accountRef}>
        {!activeAccount || !activeDriver ? (
          <div className="salary-account-empty">
            <span className="empty-ic">
              <Icon name="users-round" />
            </span>
            <h4>Select a driver</h4>
            <p>Choose a driver card above to open their personal salary account and records.</p>
          </div>
        ) : (
          <>
            <div className="salary-account-head">
              <div className="acc-person">
                <Avatar name={activeDriver.name} />
                <div style={{ minWidth: 0 }}>
                  <h2>
                    {activeDriver.name} — {activeDriver.role} Salary Account
                  </h2>
                  <div className="acc-sub">
                    {records.length} monthly record{records.length === 1 ? "" : "s"} ·{" "}
                    {activeDriver.note ||
                      (activeDriver.status === "stopped" ? "Stopped — not on payroll" : "On payroll")}
                  </div>
                </div>
              </div>
              <div className="acc-head-actions">
                <StatusBadge status={activeDriver.status} />
                {canWrite ? (
                  <button
                    className="icon-action acc-edit"
                    type="button"
                    title="Edit staff details"
                    aria-label="Edit staff details"
                    onClick={() => openEditStaff(activeDriver)}
                  >
                    <Icon name="pencil" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="account-toolbar">
              <div className="account-kpis">
                <div className="account-kpi">
                  <span className="kpi-ic tone-blue">
                    <Icon name="wallet" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="kpi-label">Monthly Salary</div>
                    <div className="kpi-value">{money(current?.salary || 0)}</div>
                  </div>
                </div>
                <div className="account-kpi">
                  <span className="kpi-ic tone-green">
                    <Icon name="badge-check" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="kpi-label">Paid This Month</div>
                    <div className="kpi-value green">{money(current?.paid || 0)}</div>
                  </div>
                </div>
                <div className="account-kpi">
                  <span className="kpi-ic tone-amber">
                    <Icon name="hourglass" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="kpi-label">Remaining Balance</div>
                    <div className="kpi-value amber">{money(current?.remaining || 0)}</div>
                  </div>
                </div>
              </div>

              <div className="account-actions no-print">
                {canWrite ? (
                  <div className="account-action-row">
                    <button
                      className="btn btn-success btn-sm"
                      type="button"
                      onClick={() => openRecord("salary")}
                    >
                      <Icon name="plus" /> Add Salary
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={() => openRecord("advance")}
                    >
                      <Icon name="plus" /> Add Advance
                    </button>
                    <button
                      className="btn btn-amber btn-sm"
                      type="button"
                      onClick={() => openRecord("debit")}
                    >
                      <Icon name="plus" /> Add Debit
                    </button>
                    <button
                      className="btn btn-violet btn-sm"
                      type="button"
                      onClick={() => openRecord("pay")}
                    >
                      <Icon name="circle-dollar-sign" /> Pay Salary
                    </button>
                  </div>
                ) : null}
                <div className="account-action-row">
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => openHistory(activeDriver)}
                  >
                    <Icon name="history" /> History
                  </button>
                  {canWrite ? (
                    <button
                      className="btn btn-secondary btn-sm"
                      type="button"
                      onClick={openEmailStatement}
                    >
                      <Icon name="mail" /> Email Statement
                    </button>
                  ) : null}
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={printStatement}
                  >
                    <Icon name="printer" /> Print Statement
                  </button>
                </div>
              </div>
            </div>

            <div className="table-scroll">
              <table className="tms-table salary-account-table">
                <thead>
                  <tr>
                    <th style={{ width: 52 }}>S.No</th>
                    <th>Salary Month</th>
                    <th>Date</th>
                    <th className="num">Monthly Salary</th>
                    <th>Description</th>
                    <th className="num">Advance</th>
                    <th className="num">Debit Amount</th>
                    <th className="num">Net Payment</th>
                    <th className="num">Amount Paid</th>
                    <th className="num">Remaining Balance</th>
                    {canWrite ? <th style={{ textAlign: "right" }}>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {records.length ? (
                    records.map((record, index) => (
                      <tr key={record.id}>
                        <td className="num">{index + 1}</td>
                        <td className="nowrap">
                          <span style={{ fontWeight: 650, color: "#1e293b" }}>
                            {monthShort(record.monthKey)}
                          </span>
                        </td>
                        <td className="nowrap">{dateLong(record.date)}</td>
                        <td className="num">{record.salary.toLocaleString("en-PK")}</td>
                        <td>
                          <div style={{ fontWeight: 600, color: "#1e293b" }}>
                            {record.description || "Monthly Salary"}
                          </div>
                          {record.note ? <div className="sub">{record.note}</div> : null}
                        </td>
                        <td className="num">
                          <span className="money">{record.advance.toLocaleString("en-PK")}</span>
                        </td>
                        <td className="num">
                          {record.debit ? (
                            <span className="money minus">{record.debit.toLocaleString("en-PK")}</span>
                          ) : (
                            <span className="muted">0</span>
                          )}
                        </td>
                        <td className="num">
                          <span className="strong">{record.net.toLocaleString("en-PK")}</span>
                        </td>
                        <td className="num">
                          <span className="money plus">
                            {record.amountPaid.toLocaleString("en-PK")}
                          </span>
                        </td>
                        <td className="num">
                          <span
                            className="money"
                            style={{ color: record.remaining > 0 ? "#b45309" : "#15803d" }}
                          >
                            {record.remaining.toLocaleString("en-PK")}
                          </span>
                        </td>
                        {canWrite ? (
                          <td>
                            <div className="row-actions">
                              {record.remaining > 0 ? (
                                <button
                                  className="icon-action green"
                                  type="button"
                                  title="Pay salary"
                                  aria-label="Pay salary"
                                  onClick={() => openRecord("pay", record)}
                                >
                                  <Icon name="circle-dollar-sign" />
                                </button>
                              ) : null}
                              <button
                                className="icon-action blue"
                                type="button"
                                title="Edit salary record"
                                aria-label="Edit salary record"
                                onClick={() => openRecord("edit", record)}
                              >
                                <Icon name="pencil" />
                              </button>
                              <button
                                className="icon-action red"
                                type="button"
                                title="Delete salary record"
                                aria-label="Delete salary record"
                                onClick={() => deleteRecord(record)}
                              >
                                <Icon name="trash-2" />
                              </button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={canWrite ? 11 : 10}>
                        <EmptyState
                          icon="wallet"
                          title="No salary records yet"
                          message="Use Add Salary to create the first month in this driver's account."
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={5} className="total-label">
                      Total Summary:
                    </td>
                    <td className="num" style={{ color: "#15803d" }}>
                      {money(totals.advance)}
                    </td>
                    <td className="num" style={{ color: "#dc2626" }}>
                      {money(totals.debit)}
                    </td>
                    <td className="num" style={{ color: "#0f1e33" }}>
                      {money(totals.net)}
                    </td>
                    <td className="num" style={{ color: "#15803d" }}>
                      {money(totals.amountPaid)}
                    </td>
                    <td className="num" style={{ color: "#b45309" }}>
                      {money(totals.remaining)}
                    </td>
                    {canWrite ? <td /> : null}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="salary-account-foot">
              <span>
                Outstanding across all months:{" "}
                <strong style={{ color: totals.remaining > 0 ? "#b45309" : "#15803d" }}>
                  {money(totals.remaining)}
                </strong>
              </span>
              <span className="foot-note">
                <Icon name="info" /> All amounts in PKR · every driver keeps a separate ledger
              </span>
            </div>
          </>
        )}
      </section>

      <Modal
        open={recordModal.open}
        onClose={closeRecord}
        title={info.title}
        subtitle={info.sub}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeRecord} disabled={recordSaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="salaryRecordForm" disabled={recordSaving}>
              {recordSaving ? <Spinner small /> : <Icon name={info.icon} />}
              {recordSaving ? "Saving…" : info.submit}
            </button>
          </>
        }
      >
        <form id="salaryRecordForm" onSubmit={saveRecord} noValidate>
          {activeDriver ? (
            <div className="info-strip" style={{ display: "block", padding: 14, marginBottom: 15 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar name={activeDriver.name} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 750, color: "#1e293b" }}>
                    {activeDriver.name}
                  </div>
                  <div style={{ marginTop: 1, fontSize: 10, color: "#94a3b8" }}>
                    {activeDriver.role} · {activeDriver.status === "stopped" ? "Stopped" : "Active"}
                  </div>
                </div>
                {current ? (
                  <span className={`badge ${current.remaining > 0 ? "badge-pending" : "badge-paid"}`}>
                    {money(current.remaining)} due
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="recMonth">
                Salary month <span className="req">*</span>
              </label>
              <select
                className="input"
                id="recMonth"
                value={recordForm.monthKey}
                onChange={(event) => changeRecordMonth(event.target.value)}
              >
                {monthChoices.map((month) => (
                  <option value={month.key} key={month.key}>
                    {month.label}
                  </option>
                ))}
              </select>
            </div>

            {recordModal.mode === "salary" || recordModal.mode === "edit" ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="recDate">
                    Date <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recDate"
                    type="date"
                    value={recordForm.date}
                    onChange={(event) => setRecordForm((form) => ({ ...form, date: event.target.value }))}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recSalary">
                    Monthly salary (PKR) <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recSalary"
                    type="number"
                    min="0"
                    step="1"
                    autoFocus
                    value={recordForm.salary}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, salary: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recDescription">
                    Description
                  </label>
                  <input
                    className="input"
                    id="recDescription"
                    type="text"
                    value={recordForm.description}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, description: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recAdvance">
                    Advance (PKR)
                  </label>
                  <input
                    className="input"
                    id="recAdvance"
                    type="number"
                    min="0"
                    step="1"
                    value={recordForm.advance}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, advance: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recDebit">
                    Debit amount (PKR)
                  </label>
                  <input
                    className="input"
                    id="recDebit"
                    type="number"
                    min="0"
                    step="1"
                    value={recordForm.debit}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, debit: event.target.value }))
                    }
                  />
                </div>
                {recordModal.mode === "edit" ? (
                  <div className="field">
                    <label className="field-label" htmlFor="recPaid">
                      Amount paid (PKR)
                    </label>
                    <input
                      className="input"
                      id="recPaid"
                      type="text"
                      readOnly
                      value={money(recordModal.record?.amountPaid || 0)}
                    />
                    <span className="field-hint">
                      Payments are recorded separately. Void them in Account History.
                    </span>
                  </div>
                ) : null}
                <div className={`field ${recordModal.mode === "edit" ? "" : "col-span-2"}`}>
                  <label className="field-label" htmlFor="recNote">
                    Note
                  </label>
                  <input
                    className="input"
                    id="recNote"
                    type="text"
                    placeholder="Optional reference for this record"
                    value={recordForm.note}
                    onChange={(event) => setRecordForm((form) => ({ ...form, note: event.target.value }))}
                  />
                </div>
              </>
            ) : null}

            {recordModal.mode === "advance" || recordModal.mode === "debit" ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="recAmount">
                    {recordModal.mode === "advance" ? "Advance" : "Debit"} amount (PKR){" "}
                    <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recAmount"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="0"
                    autoFocus
                    value={recordForm.amount}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, amount: event.target.value }))
                    }
                  />
                </div>
                <div className="field col-span-2">
                  <label className="field-label" htmlFor="recNote">
                    Note
                  </label>
                  <input
                    className="input"
                    id="recNote"
                    type="text"
                    placeholder={`Optional reference for this ${recordModal.mode}`}
                    value={recordForm.note}
                    onChange={(event) => setRecordForm((form) => ({ ...form, note: event.target.value }))}
                  />
                </div>
                <div className="col-span-2">
                  <div className="form-note">
                    <Icon name="info" />
                    <span>
                      Month salary: {money(monthBase.salary)} · Paid so far:{" "}
                      {money(monthBase.amountPaid)}
                      {monthBase.isPlaceholder
                        ? " · A salary record will be created for this month."
                        : ""}
                    </span>
                  </div>
                </div>
              </>
            ) : null}

            {recordModal.mode === "pay" ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="recAmount">
                    Payment amount (PKR) <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recAmount"
                    type="number"
                    min="1"
                    step="1"
                    autoFocus
                    value={recordForm.amount}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, amount: event.target.value }))
                    }
                  />
                  <span className="field-hint">
                    Remaining in {monthLabel(recordForm.monthKey)}: {money(monthBase.remaining)}
                  </span>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recMethod">
                    Payment method
                  </label>
                  <select
                    className="input"
                    id="recMethod"
                    value={recordForm.method}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, method: event.target.value }))
                    }
                  >
                    <option value="Bank">Bank</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recPaymentDate">
                    Payment date
                  </label>
                  <input
                    className="input"
                    id="recPaymentDate"
                    type="date"
                    value={recordForm.paymentDate}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, paymentDate: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recPayNote">
                    Note
                  </label>
                  <input
                    className="input"
                    id="recPayNote"
                    type="text"
                    placeholder="Optional reference, e.g. December balance"
                    value={recordForm.paymentNote}
                    onChange={(event) =>
                      setRecordForm((form) => ({ ...form, paymentNote: event.target.value }))
                    }
                  />
                </div>
                <div className="col-span-2">
                  <div className="form-note">
                    <Icon name="info" />
                    <span>
                      Salary: {money(monthBase.salary)} · Net: {money(monthBase.net)} · Already paid:{" "}
                      {money(monthBase.amountPaid)}
                      {monthBase.isPlaceholder
                        ? " · A salary record will be created for this month."
                        : ""}
                    </span>
                  </div>
                </div>
              </>
            ) : null}
          </div>

          <div className="calc-strip" style={{ marginTop: 14 }}>
            {recordModal.mode === "salary" || recordModal.mode === "edit" ? (
              <>
                <span>
                  Net payment: <b style={{ color: "#0f1e33" }}>{money(recordPreview.net)}</b> · Paid:{" "}
                  <b style={{ color: "#15803d" }}>{money(recordPreview.paid)}</b>
                </span>
                <strong
                  style={{ color: recordPreview.remaining > 0 ? "#b45309" : "#15803d" }}
                >
                  Remaining: {money(recordPreview.remaining)}
                </strong>
              </>
            ) : null}
            {recordModal.mode === "advance" || recordModal.mode === "debit" ? (
              <>
                <span>
                  {monthShort(recordForm.monthKey)} · net after {recordModal.mode}:{" "}
                  <b style={{ color: "#0f1e33" }}>{money(recordPreview.net)}</b>
                </span>
                <strong
                  style={{ color: recordPreview.remaining > 0 ? "#b45309" : "#15803d" }}
                >
                  Remaining: {money(recordPreview.remaining)}
                </strong>
              </>
            ) : null}
            {recordModal.mode === "pay" ? (
              <>
                <span>
                  {monthShort(recordForm.monthKey)} · paying{" "}
                  <b style={{ color: "#15803d" }}>{money(recordPreview.entered)}</b> of{" "}
                  {money(recordPreview.base.remaining)}
                </span>
                <strong
                  style={{
                    color: recordPreview.invalid
                      ? "#dc2626"
                      : recordPreview.base.remaining - recordPreview.entered > 0
                        ? "#b45309"
                        : "#15803d",
                  }}
                >
                  {recordPreview.invalid
                    ? "Exceeds balance"
                    : `Remaining: ${money(
                        Math.max(0, recordPreview.base.remaining - recordPreview.entered)
                      )}`}
                </strong>
              </>
            ) : null}
          </div>

          {recordPreview.text ? (
            <div className="form-error" style={{ marginTop: 12 }}>
              <Icon name="circle-alert" /> {recordPreview.text}
            </div>
          ) : null}
          {recordError ? (
            <div className="form-error" style={{ marginTop: 12 }}>
              <Icon name="circle-alert" /> {recordError}
            </div>
          ) : null}
        </form>
      </Modal>

      <Modal
        open={staffModal.open}
        onClose={closeStaff}
        title={staffModal.record ? "Edit staff member" : "Add staff member"}
        subtitle="Drivers and helpers are both managed with their own salary accounts."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeStaff} disabled={staffSaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="staffForm" disabled={staffSaving}>
              {staffSaving ? <Spinner small /> : <Icon name="save" />}
              {staffSaving ? "Saving…" : "Save staff member"}
            </button>
          </>
        }
      >
        <form id="staffForm" onSubmit={saveStaff} noValidate>
          <div className="form-grid">
            <div className="field col-span-2">
              <label className="field-label" htmlFor="staffName">
                Full name <span className="req">*</span>
              </label>
              <input
                className="input"
                id="staffName"
                type="text"
                placeholder="e.g. Akhtar Munir"
                autoFocus
                value={staffForm.name}
                onChange={(event) => setStaffForm((form) => ({ ...form, name: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffRole">
                Role <span className="req">*</span>
              </label>
              <select
                className="input"
                id="staffRole"
                value={staffForm.role}
                onChange={(event) => setStaffForm((form) => ({ ...form, role: event.target.value }))}
              >
                <option value="Driver">Driver</option>
                <option value="Helper">Helper</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffStatus">
                Status
              </label>
              <select
                className="input"
                id="staffStatus"
                value={staffForm.status}
                onChange={(event) => setStaffForm((form) => ({ ...form, status: event.target.value }))}
              >
                <option value="active">Active — on payroll</option>
                <option value="stopped">Stopped — not on payroll</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffPhone">
                Phone
              </label>
              <input
                className="input"
                id="staffPhone"
                type="tel"
                placeholder="e.g. 0300-0000000"
                value={staffForm.phone}
                onChange={(event) => setStaffForm((form) => ({ ...form, phone: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffEmail">
                Email
              </label>
              <input
                className="input"
                id="staffEmail"
                type="email"
                placeholder="Optional, for salary statements"
                value={staffForm.email}
                onChange={(event) => setStaffForm((form) => ({ ...form, email: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffCnic">
                CNIC
              </label>
              <input
                className="input"
                id="staffCnic"
                type="text"
                placeholder="13 digits (optional)"
                value={staffForm.cnic}
                onChange={(event) => setStaffForm((form) => ({ ...form, cnic: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffSalary">
                Monthly salary (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="staffSalary"
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={staffForm.salary}
                onChange={(event) =>
                  setStaffForm((form) => ({ ...form, salary: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffDays">
                Days worked
              </label>
              <input
                className="input"
                id="staffDays"
                type="number"
                min="0"
                max="30"
                step="1"
                value={staffForm.daysWorked}
                onChange={(event) =>
                  setStaffForm((form) => ({ ...form, daysWorked: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffDeduction">
                Deduction (PKR)
              </label>
              <input
                className="input"
                id="staffDeduction"
                type="number"
                min="0"
                step="1"
                value={staffForm.deduction}
                onChange={(event) =>
                  setStaffForm((form) => ({ ...form, deduction: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="staffNetPreview">
                Net payable
              </label>
              <input
                className="input"
                id="staffNetPreview"
                type="text"
                value={money(staffPreview.net)}
                readOnly
              />
            </div>
            <div className="col-span-2">
              <div className="calc-strip">
                <span>
                  <Icon name="calculator" size={13} /> Salary ÷ 30 × days worked − deduction
                </span>
                <strong>{money(staffPreview.net)}</strong>
              </div>
            </div>
            {staffModal.record ? (
              <div className="col-span-2">
                <div className="form-note">
                  <Icon name="info" />
                  <span>
                    Changing salary or days affects new salary records and future months. Existing
                    monthly records stay as they are.
                  </span>
                </div>
              </div>
            ) : null}
            {staffError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {staffError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>

      <Modal
        open={history.open}
        onClose={closeHistory}
        drawer
        title={activeDriver ? `${activeDriver.name} · Account History` : "Account History"}
        subtitle="Advance, salary and debit entries for this staff member only."
        footer={
          <>
            <span className="left-note">
              Outstanding:{" "}
              <strong style={{ color: totals.remaining > 0 ? "#b45309" : "#15803d" }}>
                {money(totals.remaining)}
              </strong>
            </span>
            <button className="btn btn-secondary" type="button" onClick={closeHistory}>
              Close
            </button>
            {canWrite ? (
              <>
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => {
                    closeHistory();
                    openEditStaff(activeDriver);
                  }}
                >
                  <Icon name="pencil" /> Edit staff
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={() => {
                    closeHistory();
                    openRecord("pay");
                  }}
                >
                  <Icon name="circle-dollar-sign" /> Pay salary
                </button>
              </>
            ) : null}
          </>
        }
      >
        {activeDriver ? (
          <>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 13 }}>
              <Avatar name={activeDriver.name} size="xl" />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: "-.02em",
                    color: "#0a2547",
                  }}
                >
                  {activeDriver.name}
                </div>
                <div style={{ marginTop: 2, fontSize: 10.5, color: "#94a3b8" }}>
                  {activeDriver.role} · {activeDriver.note || "Salary account"}
                </div>
                <div style={{ marginTop: 8 }}>
                  <StatusBadge status={activeDriver.status} />
                </div>
              </div>
            </div>

            <div className="mini-stats" style={{ marginTop: 16 }}>
              <div className="mini-stat">
                <span>Monthly salary</span>
                <strong>{money(current?.salary || 0)}</strong>
              </div>
              <div className="mini-stat">
                <span>Total paid</span>
                <strong style={{ color: "#15803d" }}>{money(totals.paid)}</strong>
              </div>
              <div className="mini-stat">
                <span>Outstanding</span>
                <strong style={{ color: "#b45309" }}>{money(totals.remaining)}</strong>
              </div>
            </div>

            <div className="divider" />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div className="section-eyebrow">Payment history</div>
              <span className="badge badge-method">
                {history.events.length} entr{history.events.length === 1 ? "y" : "ies"}
              </span>
            </div>

            {history.loading ? (
              <div className="drawer-loading">
                <Spinner /> Loading history…
              </div>
            ) : history.error ? (
              <EmptyState
                icon="triangle-alert"
                title="Could not load history"
                message={history.error}
                action={
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => openHistory(activeDriver)}
                  >
                    <Icon name="refresh-cw" /> Try again
                  </button>
                }
              />
            ) : history.events.length ? (
              <div className="timeline" style={{ marginTop: 12 }}>
                {history.events.map((entry) => {
                  const isDebit = entry.isDebit || entry.type === "debit";
                  const isPayment = entry.type === "payment";
                  const tone =
                    entry.type === "debit"
                      ? { background: "#dc2626", boxShadow: "0 0 0 1px #fecaca" }
                      : entry.type === "advance"
                        ? { background: "#0284c7", boxShadow: "0 0 0 1px #bae6fd" }
                        : entry.type === "salary"
                          ? { background: "#64748b", boxShadow: "0 0 0 1px #e2e8f0" }
                          : undefined;
                  const paymentId = String(entry.id).replace(/^payment-/, "");
                  return (
                    <div className="timeline-item paid" key={entry.id}>
                      <span className="timeline-dot" style={tone} />
                      <div className="timeline-date">{dateLong(entry.date)}</div>
                      <div className="history-event">
                        <div style={{ minWidth: 0 }}>
                          <div className="timeline-title">{entry.label}</div>
                          <div className="timeline-meta">
                            {entry.period || monthShort(entry.monthKey)}
                            {entry.method ? ` · ${entry.method}` : ""}
                            {entry.description ? ` · ${entry.description}` : ""}
                          </div>
                        </div>
                        <div
                          className="timeline-amount"
                          style={{
                            color: isDebit ? "#dc2626" : isPayment ? "#15803d" : "#475569",
                          }}
                        >
                          {isDebit ? "− " : ""}
                          {money(entry.amount)}
                        </div>
                        {canWrite && isPayment ? (
                          <button
                            className="icon-action red history-void"
                            type="button"
                            title="Void this payment"
                            aria-label="Void this payment"
                            disabled={historyBusy === paymentId}
                            onClick={() => voidPayment(entry)}
                          >
                            {historyBusy === paymentId ? <Spinner small /> : <Icon name="trash-2" />}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState
                icon="wallet"
                title="No account activity"
                message="Advances and salary payments for this driver will appear here."
              />
            )}
          </>
        ) : null}
      </Modal>

      <Modal
        open={emailModal.open}
        onClose={() => !emailSending && setEmailModal({ open: false, email: "", monthKey: "" })}
        title="Email salary statement"
        subtitle={activeDriver ? `Send ${activeDriver.name}'s monthly statement by email.` : ""}
        size="sm"
        footer={
          <>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={emailSending}
              onClick={() => setEmailModal({ open: false, email: "", monthKey: "" })}
            >
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="salaryEmailForm" disabled={emailSending}>
              {emailSending ? <Spinner small /> : <Icon name="mail" />}
              {emailSending ? "Sending…" : "Send email"}
            </button>
          </>
        }
      >
        <form id="salaryEmailForm" onSubmit={sendSalaryStatement} noValidate>
          <div className="form-grid">
            <div className="field col-span-2">
              <label className="field-label" htmlFor="stEmail">
                Recipient email <span className="req">*</span>
              </label>
              <input
                className="input"
                id="stEmail"
                type="email"
                placeholder="name@example.com"
                autoFocus
                value={emailModal.email}
                onChange={(event) =>
                  setEmailModal((state) => ({ ...state, email: event.target.value }))
                }
              />
            </div>
            <div className="field col-span-2">
              <label className="field-label" htmlFor="stMonth">
                Salary month
              </label>
              <select
                className="input"
                id="stMonth"
                value={emailModal.monthKey}
                onChange={(event) =>
                  setEmailModal((state) => ({ ...state, monthKey: event.target.value }))
                }
              >
                {monthChoices.map((month) => (
                  <option value={month.key} key={month.key}>
                    {month.label}
                  </option>
                ))}
              </select>
            </div>
            {emailError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {emailError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>
    </>
  );
}
