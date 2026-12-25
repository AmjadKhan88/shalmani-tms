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
  fmtNumber,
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

const ENTRY_INFO = {
  salary: {
    title: "Add salary entry",
    sub: "Record the salary due for a month — this goes in the Debit column.",
    submit: "Save salary",
    icon: "plus",
  },
  edit: {
    title: "Edit salary entry",
    sub: "Update this month's salary due. Existing payments stay as they are.",
    submit: "Update salary",
    icon: "save",
  },
  payment: {
    title: "Add payment / advance",
    sub: "Record money paid to this driver — this goes in the Credit column.",
    submit: "Save payment",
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
  if (current && recordBalance(current) > 0) return now;
  const due = (account?.records || []).find((record) => recordBalance(record) > 0);
  if (due) return due.monthKey;
  return current ? now : targetMonthKey(account);
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function signedMoney(value) {
  const amount = Math.round(Number(value) || 0);
  return amount < 0 ? `− ${money(Math.abs(amount))}` : money(amount);
}

/* Debit = salary due for the month (monthly salary minus old deduction). */
function recordDebit(record) {
  return Math.round(Number(record?.salary) || 0) - Math.round(Number(record?.debit) || 0);
}

/* Credit = total paid to the driver (old advance + recorded payments). */
function recordCredit(record) {
  return (
    Math.round(Number(record?.advance) || 0) + Math.round(Number(record?.amountPaid) || 0)
  );
}

/* Signed balance: negative means the driver was paid extra (overpaid). */
function recordBalance(record) {
  return recordDebit(record) - recordCredit(record);
}

function amountText(value) {
  const amount = Math.round(Number(value) || 0);
  return amount < 0
    ? `− ${Math.abs(amount).toLocaleString("en-PK")}`
    : amount.toLocaleString("en-PK");
}

function balanceLabel(value) {
  return value < 0 ? `${fmtNumber(value)}` : money(value);
}

const emptyEntryForm = () => {
  const key = monthKeyNow();
  return {
    type: "salary",
    monthKey: key,
    date: `${key}-01`,
    salary: "",
    amount: "",
    paymentDate: todayInput(),
    method: "Bank",
    note: "",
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

  const [entryModal, setEntryModal] = useState({ open: false, type: "salary", editing: null });
  const [entryForm, setEntryForm] = useState(emptyEntryForm);
  const [entryError, setEntryError] = useState("");
  const [entrySaving, setEntrySaving] = useState(false);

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
    refreshAccount(selectedId).catch(() => { });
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
    () => monthChoicesFor(activeAccount, entryForm.monthKey),
    [activeAccount, entryForm.monthKey]
  );

  const entryPreview = useMemo(() => {
    const monthKey = entryForm.monthKey;
    const existing =
      (activeAccount?.records || []).find((record) => record.monthKey === monthKey) || null;

    if (entryForm.type === "salary") {
      const salary = Math.max(0, Math.round(Number(entryForm.salary) || 0));
      const deduction = Math.round(Number(existing?.debit) || 0);
      const dueAfter = salary - deduction;
      const credit = existing ? recordCredit(existing) : 0;
      if (existing) {
        const dueAfter = salary - deduction;
        const balanceAfter = dueAfter - credit;
        return {
          kind: "salary",
          salary,
          dueAfter,
          credit,
          balanceAfter,
          existing,
          deduction,
          advance: Math.round(Number(existing?.advance) || 0),
          overpaidBy: balanceAfter < 0 ? Math.abs(balanceAfter) : 0,
        };
      }
    }

    const amount = Math.max(0, Math.round(Number(entryForm.amount) || 0));
    const target = recordForMonth(activeAccount, monthKey);
    const currentBalance = recordBalance(target);
    const balanceAfter = currentBalance - amount;
    return {
      kind: "payment",
      amount,
      target,
      currentBalance,
      balanceAfter,
      overpaidBy: balanceAfter < 0 ? Math.abs(balanceAfter) : 0,
    };
  }, [entryForm, activeAccount, recordForMonth]);

  const staffPreview = useMemo(() => {
    const salary = Math.max(0, Math.round(Number(staffForm.salary) || 0));
    const days = Math.min(30, Math.max(0, Math.round(Number(staffForm.daysWorked) || 0)));
    const deduction = Math.max(0, Math.round(Number(staffForm.deduction) || 0));
    const earned = days >= 30 ? salary : Math.round((salary * days) / 30);
    return { salary, days, deduction, earned, net: Math.max(0, earned - deduction) };
  }, [staffForm]);

  const openEntry = (type, record = null) => {
    if (!activeAccount) return;
    const base = emptyEntryForm();

    if (record) {
      setEntryForm({
        ...base,
        type: "salary",
        monthKey: record.monthKey,
        date: dateInput(record.date) || `${record.monthKey}-01`,
        salary: String(record.salary),
        note: record.note || "",
      });
      setEntryError("");
      setEntryModal({ open: true, type: "salary", editing: record });
      return;
    }

    if (type === "payment") {
      const monthKey = payTargetMonthKey(activeAccount);
      const targetBalance = recordBalance(recordForMonth(activeAccount, monthKey));
      setEntryForm({
        ...base,
        type: "payment",
        monthKey,
        amount: targetBalance > 0 ? String(targetBalance) : "",
        method: "Bank",
        paymentDate: todayInput(),
        note: "",
      });
    } else {
      const monthKey = suggestedMonth(activeAccount);
      const existing = (activeAccount.records || []).find(
        (item) => item.monthKey === monthKey
      );
      setEntryForm({
        ...base,
        type: "salary",
        monthKey,
        date: existing
          ? dateInput(existing.date) || `${monthKey}-01`
          : `${monthKey}-01`,
        salary: existing
          ? String(existing.salary)
          : String(activeAccount.driver.effectiveSalary ?? activeAccount.driver.salary ?? ""),
        note: existing?.note || "",
      });
    }
    setEntryError("");
    setEntryModal({ open: true, type, editing: null });
  };

  const closeEntry = () => {
    if (entrySaving) return;
    setEntryModal({ open: false, type: "salary", editing: null });
    setEntryError("");
  };

  const changeEntryType = (type) => {
    if (entryModal.editing || entryModal.type === type) return;
    setEntryError("");
    setEntryForm((form) => {
      if (type === "payment") {
        const targetBalance = recordBalance(recordForMonth(activeAccount, form.monthKey));
        return {
          ...form,
          type: "payment",
          amount: targetBalance > 0 ? String(targetBalance) : "",
          paymentDate: todayInput(),
          method: form.method || "Bank",
          note: "",
        };
      }
      const existing = (activeAccount?.records || []).find(
        (item) => item.monthKey === form.monthKey
      );
      return {
        ...form,
        type: "salary",
        date: existing
          ? dateInput(existing.date) || `${form.monthKey}-01`
          : `${form.monthKey}-01`,
        salary: existing
          ? String(existing.salary)
          : String(activeAccount?.driver?.effectiveSalary ?? activeAccount?.driver?.salary ?? ""),
        note: existing?.note || "",
      };
    });
    setEntryModal((state) => ({ ...state, type }));
  };

  const changeEntryMonth = (monthKey) => {
    setEntryForm((form) => {
      if (entryModal.editing) return form;
      if (form.type === "salary") {
        const existing = (activeAccount?.records || []).find(
          (item) => item.monthKey === monthKey
        );
        if (existing) {
          return {
            ...form,
            monthKey,
            date: dateInput(existing.date) || `${monthKey}-01`,
            salary: String(existing.salary),
            note: existing.note || "",
          };
        }
        return {
          ...form,
          monthKey,
          date: `${monthKey}-01`,
          salary: String(
            activeAccount?.driver?.effectiveSalary ?? activeAccount?.driver?.salary ?? ""
          ),
          note: "",
        };
      }
      const targetBalance = recordBalance(recordForMonth(activeAccount, monthKey));
      return {
        ...form,
        monthKey,
        amount: targetBalance > 0 ? String(targetBalance) : "",
      };
    });
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (!activeAccount || !activeDriver) return;
    setEntryError("");
    const driverId = activeAccount.driver.id;
    const monthKey = entryForm.monthKey;
    const note = entryForm.note.trim();
    const type = entryModal.editing ? "salary" : entryForm.type;

    try {
      if (type === "salary") {
        const salary = Math.max(0, Math.round(Number(entryForm.salary) || 0));
        if (salary <= 0) {
          setEntryError("Enter a salary amount greater than zero.");
          return;
        }
        if (!entryForm.date) {
          setEntryError("Choose the salary date.");
          return;
        }
        const existing = (activeAccount.records || []).find(
          (record) => record.monthKey === monthKey
        );
        const description = existing?.description || "Monthly Salary";

        setEntrySaving(true);
        if (existing) {
          await api.salaries.updateMonth(existing.id, {
            date: entryForm.date,
            salary,
            note: note || undefined,
          });
          toast("Salary entry updated", "success", `${activeDriver.name} · ${monthLabel(monthKey)}`);
        } else {
          await api.salaries.createMonth(driverId, {
            monthKey,
            date: entryForm.date,
            salary,
            advance: 0,
            debit: 0,
            description,
            note: note || undefined,
            method: "Bank",
          });
          toast("Salary entry saved", "success", `${activeDriver.name} · ${monthLabel(monthKey)}`);
        }
      } else {
        const amount = Math.max(0, Math.round(Number(entryForm.amount) || 0));
        if (amount <= 0) {
          setEntryError("Enter a payment amount greater than zero.");
          return;
        }
        if (!entryForm.paymentDate) {
          setEntryError("Choose the payment date.");
          return;
        }

        setEntrySaving(true);
        const target = recordForMonth(activeAccount, monthKey);
        let recordId = target.id;
        if (!recordId) {
          const created = await api.salaries.createMonth(driverId, {
            monthKey,
            date: `${monthKey}-01`,
            salary: Math.max(
              0,
              Number(
                activeAccount.driver.effectiveSalary ??
                activeAccount.driver.salary ??
                target.salary
              ) || 0
            ),
            advance: 0,
            debit: 0,
            description: "Monthly Salary",
            method: entryForm.method,
          });
          recordId = created.data.id;
        }
        await api.salaries.pay(recordId, {
          amount,
          date: entryForm.paymentDate,
          method: entryForm.method,
          note: note || undefined,
        });
        toast("Payment recorded", "success", `${activeDriver.name} · ${money(amount)}`);
      }

      setEntryModal({ open: false, type: "salary", editing: null });
      notifyDataChanged();
      refreshAccount(driverId).catch(() => { });
    } catch (requestError) {
      setEntryError(errorText(requestError, "Could not save this entry."));
    } finally {
      setEntrySaving(false);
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
      refreshAccount(activeAccount.driver.id).catch(() => { });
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
        "Description",
        "Debit",
        "Credit",
        "Remaining Balance",
      ],
      activeAccount.records.map((record) => [
        activeDriver.name,
        activeDriver.role,
        monthLabel(record.monthKey),
        dateInput(record.date),
        record.description || "Monthly Salary",
        recordDebit(record),
        recordCredit(record),
        recordBalance(record),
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
  const accountTotals = records.reduce(
    (sum, record) => {
      sum.debit += recordDebit(record);
      sum.credit += recordCredit(record);
      sum.remaining += recordBalance(record);
      return sum;
    },
    { debit: 0, credit: 0, remaining: 0 }
  );
  const entryInfo = entryModal.editing
    ? ENTRY_INFO.edit
    : ENTRY_INFO[entryModal.type] || ENTRY_INFO.salary;
  const defaultEntryType =
    !activeAccount ||
      !(activeAccount.records || []).some((record) => record.monthKey === monthKeyNow())
      ? "salary"
      : "payment";

  return (
    <>
      <PageHero
        kicker="Module 05 · Payroll"
        title="Driver Salary Management"
        sub="Select a driver to open their simple salary ledger. Debit is salary due, Credit is money paid, and a negative balance means the driver was paid extra."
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
                const monthlySalary =
                  account?.driver?.effectiveSalary ?? driver.effectiveSalary ?? driver.salary ?? 0;
                const cardRecords = account?.records || [];
                const paid = cardRecords.reduce(
                  (sum, record) => sum + recordCredit(record),
                  0
                );
                const remaining = cardRecords.length
                  ? cardRecords.reduce((sum, record) => sum + recordBalance(record), 0)
                  : monthlySalary;
                const overpaid = remaining < 0;
                const selected = driver.id === selectedId;
                return (
                  <article
                    className={`driver-select-card ${driver.role === "Helper" ? "helper" : ""} ${selected ? "selected" : ""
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
                        <span>{overpaid ? "Overpaid:" : "Balance:"}</span>
                        <strong
                          className={`due ${remaining < 0 ? "negative" : remaining <= 0 ? "zero" : ""
                            }`}
                        >
                          {signedMoney(remaining)}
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
                    <div className="kpi-label">Total Due (Debit)</div>
                    <div className="kpi-value">{money(accountTotals.debit)}</div>
                  </div>
                </div>
                <div className="account-kpi">
                  <span className="kpi-ic tone-green">
                    <Icon name="badge-check" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="kpi-label">Total Paid (Credit)</div>
                    <div className="kpi-value green">{money(accountTotals.credit)}</div>
                  </div>
                </div>
                <div className="account-kpi">
                  <span
                    className={`kpi-ic ${accountTotals.remaining < 0 ? "tone-rose" : "tone-amber"
                      }`}
                  >
                    <Icon
                      name={accountTotals.remaining < 0 ? "circle-alert" : "hourglass"}
                    />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="kpi-label">Remaining Balance</div>
                    <div
                      className={`kpi-value ${accountTotals.remaining < 0
                        ? "red"
                        : accountTotals.remaining > 0
                          ? "amber"
                          : "green"
                        }`}
                    >
                      {balanceLabel(accountTotals.remaining)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="account-actions no-print">
                {canWrite ? (
                  <div className="account-action-row">
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={() => openEntry(defaultEntryType)}
                    >
                      <Icon name="plus" /> Add Entry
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
                    <th>Month / Date</th>
                    <th>Description</th>
                    <th className="num">Debit</th>
                    <th className="num">Credit</th>
                    <th className="num">Remaining Balance</th>
                    {canWrite ? <th style={{ textAlign: "right" }}>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {records.length ? (
                    records.map((record) => {
                      const debit = recordDebit(record);
                      const credit = recordCredit(record);
                      const balance = recordBalance(record);
                      return (
                        <tr key={record.id}>
                          <td className="nowrap">
                            <div style={{ fontWeight: 650, color: "#1e293b" }}>
                              {monthShort(record.monthKey)}
                            </div>
                            <div className="sub">{dateLong(record.date)}</div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: "#1e293b" }}>
                              {record.description || "Monthly Salary"}
                            </div>
                            {record.note ? <div className="sub">{record.note}</div> : null}
                          </td>
                          <td className="num">
                            <span className="money">{amountText(debit)}</span>
                            {record.debit ? (
                              <div className="sub">
                                {amountText(record.salary)} − {amountText(record.debit)}{" "}
                                deduction
                              </div>
                            ) : null}
                          </td>
                          <td className="num">
                            {credit ? (
                              <span className="money plus">{amountText(credit)}</span>
                            ) : (
                              <span className="muted">0</span>
                            )}
                            {record.advance && record.amountPaid ? (
                              <div className="sub">
                                {amountText(record.advance)} advance +{" "}
                                {amountText(record.amountPaid)} paid
                              </div>
                            ) : null}
                          </td>
                          <td className="num">
                            <span
                              className={`money ${balance < 0 ? "minus balance-negative" : ""
                                }`}
                              style={{
                                color:
                                  balance < 0
                                    ? "#dc2626"
                                    : balance > 0
                                      ? "#b45309"
                                      : "#15803d",
                              }}
                            >
                              {amountText(balance)}
                            </span>
                            {balance < 0 ? (
                              <div className="sub balance-overpaid">Overpaid</div>
                            ) : null}
                          </td>
                          {canWrite ? (
                            <td>
                              <div className="row-actions">
                                <button
                                  className="icon-action blue"
                                  type="button"
                                  title="Edit salary entry"
                                  aria-label="Edit salary entry"
                                  onClick={() => openEntry("salary", record)}
                                >
                                  <Icon name="pencil" />
                                </button>
                                <button
                                  className="icon-action red"
                                  type="button"
                                  title="Delete salary entry"
                                  aria-label="Delete salary entry"
                                  onClick={() => deleteRecord(record)}
                                >
                                  <Icon name="trash-2" />
                                </button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={canWrite ? 6 : 5}>
                        <EmptyState
                          icon="wallet"
                          title="No salary entries yet"
                          message="Use Add Entry to add this month's salary or record a payment."
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2} className="total-label">
                      Total Summary:
                    </td>
                    <td className="num" style={{ color: "#0f1e33" }}>
                      {money(accountTotals.debit)}
                    </td>
                    <td className="num" style={{ color: "#15803d" }}>
                      {money(accountTotals.credit)}
                    </td>
                    <td
                      className="num"
                      style={{
                        color:
                          accountTotals.remaining < 0
                            ? "#dc2626"
                            : accountTotals.remaining > 0
                              ? "#b45309"
                              : "#15803d",
                      }}
                    >
                      {signedMoney(accountTotals.remaining)}
                    </td>
                    {canWrite ? <td /> : null}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="salary-account-foot">
              <span>
                {accountTotals.remaining < 0
                  ? "Overpaid across all months: "
                  : "Outstanding across all months: "}
                <strong
                  style={{
                    color:
                      accountTotals.remaining < 0
                        ? "#dc2626"
                        : accountTotals.remaining > 0
                          ? "#b45309"
                          : "#15803d",
                  }}
                >
                  {signedMoney(accountTotals.remaining)}
                </strong>
              </span>
              <span className="foot-note">
                <Icon name="info" /> All amounts in PKR · Debit = salary due · Credit = money
                paid
              </span>
            </div>
          </>
        )}
      </section>

      <Modal
        open={entryModal.open}
        onClose={closeEntry}
        title={entryInfo.title}
        subtitle={entryInfo.sub}
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeEntry} disabled={entrySaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="salaryEntryForm" disabled={entrySaving}>
              {entrySaving ? <Spinner small /> : <Icon name={entryInfo.icon} />}
              {entrySaving ? "Saving…" : entryInfo.submit}
            </button>
          </>
        }
      >
        <form id="salaryEntryForm" onSubmit={saveEntry} noValidate>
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
                {activeAccount ? (
                  <span
                    className={`badge ${accountTotals.remaining < 0
                      ? "badge-overdue"
                      : accountTotals.remaining > 0
                        ? "badge-pending"
                        : "badge-paid"
                      }`}
                  >
                    {accountTotals.remaining < 0
                      ? `Overpaid ${money(Math.abs(accountTotals.remaining))}`
                      : accountTotals.remaining > 0
                        ? `${money(accountTotals.remaining)} due`
                        : "Settled"}
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field col-span-2">
              <label className="field-label" htmlFor="entryType">
                Entry type <span className="req">*</span>
              </label>
              <select
                className="input"
                id="entryType"
                value={entryModal.editing ? "salary" : entryForm.type}
                onChange={(event) => changeEntryType(event.target.value)}
                disabled={Boolean(entryModal.editing)}
              >
                <option value="salary">Salary (Debit) — salary due for the month</option>
                <option value="payment">Payment / Advance (Credit) — money paid to driver</option>
              </select>
              <span className="field-hint">
                {entryModal.editing
                  ? "Type is fixed when editing an existing salary entry."
                  : "Debit adds what the driver is owed; Credit records money already paid, including advances."}
              </span>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="recMonth">
                Salary month <span className="req">*</span>
              </label>
              <select
                className="input"
                id="recMonth"
                value={entryForm.monthKey}
                onChange={(event) => changeEntryMonth(event.target.value)}
                disabled={Boolean(entryModal.editing)}
              >
                {monthChoices.map((month) => (
                  <option value={month.key} key={month.key}>
                    {month.label}
                  </option>
                ))}
              </select>
            </div>

            {entryForm.type === "salary" || entryModal.editing ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="recDate">
                    Date <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recDate"
                    type="date"
                    value={entryForm.date}
                    onChange={(event) =>
                      setEntryForm((form) => ({ ...form, date: event.target.value }))
                    }
                  />
                </div>
                <div className="field col-span-2">
                  <label className="field-label" htmlFor="recSalary">
                    Salary amount (PKR) <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recSalary"
                    type="number"
                    min="1"
                    step="1"
                    autoFocus
                    value={entryForm.salary}
                    onChange={(event) =>
                      setEntryForm((form) => ({ ...form, salary: event.target.value }))
                    }
                  />
                  <span className="field-hint">
                    This is the Debit for the month. Existing payments stay as Credit.
                  </span>
                </div>
              </>
            ) : null}

            {entryForm.type === "payment" && !entryModal.editing ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="recPaymentDate">
                    Payment date <span className="req">*</span>
                  </label>
                  <input
                    className="input"
                    id="recPaymentDate"
                    type="date"
                    value={entryForm.paymentDate}
                    onChange={(event) =>
                      setEntryForm((form) => ({ ...form, paymentDate: event.target.value }))
                    }
                  />
                </div>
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
                    value={entryForm.amount}
                    onChange={(event) =>
                      setEntryForm((form) => ({ ...form, amount: event.target.value }))
                    }
                  />
                  <span className="field-hint">
                    Current balance in {monthLabel(entryForm.monthKey)}:{" "}
                    {signedMoney(entryPreview.currentBalance)}
                  </span>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="recMethod">
                    Payment method
                  </label>
                  <select
                    className="input"
                    id="recMethod"
                    value={entryForm.method}
                    onChange={(event) =>
                      setEntryForm((form) => ({ ...form, method: event.target.value }))
                    }
                  >
                    <option value="Bank">Bank</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </>
            ) : null}

            <div className="field col-span-2">
              <label className="field-label" htmlFor="recNote">
                Note
              </label>
              <input
                className="input"
                id="recNote"
                type="text"
                placeholder={
                  entryForm.type === "payment"
                    ? "Optional reference, e.g. December salary"
                    : "Optional reference for this salary entry"
                }
                value={entryForm.note}
                onChange={(event) =>
                  setEntryForm((form) => ({ ...form, note: event.target.value }))
                }
              />
            </div>

            {entryModal.editing && recordCredit(entryModal.editing) > 0 ? (
              <div className="col-span-2 form-note">
                <Icon name="info" />
                <span>
                  This month already has {money(recordCredit(entryModal.editing))} in Credit
                  (advance + payments). Payments can be voided from Account History.
                </span>
              </div>
            ) : null}
          </div>

          <div className="calc-strip" style={{ marginTop: 14 }}>
            {entryPreview.kind === "salary" ? (
              <>
                <span>
                  {monthShort(entryForm.monthKey)} · Debit after save:{" "}
                  <b style={{ color: "#0f1e33" }}>{money(entryPreview.dueAfter)}</b> · Credit:{" "}
                  <b style={{ color: "#15803d" }}>{money(entryPreview.credit)}</b>
                </span>
                <strong
                  style={{
                    color:
                      entryPreview.balanceAfter < 0
                        ? "#dc2626"
                        : entryPreview.balanceAfter > 0
                          ? "#b45309"
                          : "#15803d",
                  }}
                >
                  {entryPreview.balanceAfter < 0
                    ? `Overpaid: ${money(entryPreview.overpaidBy)}`
                    : `Remaining: ${money(entryPreview.balanceAfter)}`}
                </strong>
              </>
            ) : (
              <>
                <span>
                  {monthShort(entryForm.monthKey)} · paying{" "}
                  <b style={{ color: "#15803d" }}>{money(entryPreview.amount)}</b> · Credit after
                  save:{" "}
                  <b style={{ color: "#15803d" }}>
                    {money(recordCredit(entryPreview.target) + entryPreview.amount)}
                  </b>
                </span>
                <strong
                  style={{
                    color:
                      entryPreview.balanceAfter < 0
                        ? "#dc2626"
                        : entryPreview.balanceAfter > 0
                          ? "#b45309"
                          : "#15803d",
                  }}
                >
                  {entryPreview.balanceAfter < 0
                    ? `Overpaid: ${money(entryPreview.overpaidBy)}`
                    : `Remaining: ${money(entryPreview.balanceAfter)}`}
                </strong>
              </>
            )}
          </div>

          {entryPreview.balanceAfter < 0 ? (
            <div className="form-note" style={{ marginTop: 12 }}>
              <Icon name="info" />
              <span>
                This entry leaves the month overpaid by{" "}
                <strong>{money(entryPreview.overpaidBy)}</strong>. The remaining balance will show
                as negative so you can see exactly how much extra was paid.
              </span>
            </div>
          ) : null}
          {entryError ? (
            <div className="form-error" style={{ marginTop: 12 }}>
              <Icon name="circle-alert" /> {entryError}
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
        subtitle="Salary, payment and advance entries for this staff member only."
        footer={
          <>
            <span className="left-note">
              {accountTotals.remaining < 0 ? "Overpaid: " : "Outstanding: "}
              <strong
                style={{
                  color:
                    accountTotals.remaining < 0
                      ? "#dc2626"
                      : accountTotals.remaining > 0
                        ? "#b45309"
                        : "#15803d",
                }}
              >
                {signedMoney(accountTotals.remaining)}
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
                    openEntry(defaultEntryType);
                  }}
                >
                  <Icon name="plus" /> Add Entry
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
                <span>Total debit</span>
                <strong>{money(accountTotals.debit)}</strong>
              </div>
              <div className="mini-stat">
                <span>Total credit</span>
                <strong style={{ color: "#15803d" }}>{money(accountTotals.credit)}</strong>
              </div>
              <div className="mini-stat">
                <span>{accountTotals.remaining < 0 ? "Overpaid" : "Remaining"}</span>
                <strong
                  style={{
                    color:
                      accountTotals.remaining < 0
                        ? "#dc2626"
                        : accountTotals.remaining > 0
                          ? "#b45309"
                          : "#15803d",
                  }}
                >
                  {balanceLabel(accountTotals.remaining)}
                </strong>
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
                message="Salary entries and payments for this driver will appear here."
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
