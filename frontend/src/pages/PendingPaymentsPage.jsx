import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  dateInput,
  dateLong,
  downloadCsv,
  errorText,
  money,
  monthKeyNow,
  notifyDataChanged,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { StatusBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { EmptyState, PageError, PageLoading } from "../components/PageState.jsx";
import { Spinner } from "../components/PageState.jsx";

const AGING = [
  { label: "0–15 days", color: "#F59E0B", test: (days) => days <= 15 },
  { label: "16–30 days", color: "#38BDF8", test: (days) => days <= 30 },
  { label: "31–60 days", color: "#2563EB", test: (days) => days <= 60 },
  { label: "60+ days", color: "#0F2A4F", test: () => true },
];

function defaultDueDate() {
  const date = new Date();
  date.setDate(date.getDate() + 30);
  return dateInput(date);
}

const emptyRecordForm = () => ({
  vehicleNumber: "",
  customerName: "",
  contact: "",
  pageNo: "",
  totalAmount: "",
  received: "0",
  dueDate: defaultDueDate(),
});

const emptyPaymentForm = () => ({
  amount: "",
  date: todayInput(),
  method: "Cash",
  note: "",
});

export function PendingPaymentsPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const loaded = useRef(false);

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const [recordModal, setRecordModal] = useState({ open: false, record: null });
  const [recordForm, setRecordForm] = useState(emptyRecordForm);
  const [recordError, setRecordError] = useState("");
  const [recordSaving, setRecordSaving] = useState(false);

  const [paymentModal, setPaymentModal] = useState({ open: false, record: null });
  const [paymentForm, setPaymentForm] = useState(emptyPaymentForm);
  const [paymentError, setPaymentError] = useState("");
  const [paymentSaving, setPaymentSaving] = useState(false);

  const [receiptsDrawer, setReceiptsDrawer] = useState({
    open: false,
    record: null,
    loading: false,
    items: [],
    error: "",
  });
  const [receiptBusyId, setReceiptBusyId] = useState(null);
  const [reminderEmail, setReminderEmail] = useState("");
  const [reminderSending, setReminderSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.pending.list();
      setRecords(response.data);
    } catch (requestError) {
      setError(errorText(requestError, "Could not load pending payments."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  const rows = useMemo(
    () =>
      records.map((row) => ({
        ...row,
        customer: row.customerName,
        vehicle: row.vehicleNumber,
        total: Number(row.totalAmount) || 0,
        received: Number(row.receivedTotal) || 0,
        remaining: Number(row.pending) || 0,
        page: row.pageNo,
        open: row.status !== "paid",
      })),
    [records]
  );

  const openRows = rows.filter((row) => row.open);
  const paidRows = rows.filter((row) => !row.open);
  const outstanding = openRows.reduce((total, row) => total + row.remaining, 0);
  const receivedTotal = rows.reduce((total, row) => total + row.received, 0);
  const overdueRows = openRows.filter((row) => row.overdue);
  const overdueAmount = overdueRows.reduce((total, row) => total + row.remaining, 0);
  const oldestDays = openRows.reduce((max, row) => Math.max(max, Number(row.overdueDays) || 0), 0);
  const openVehicles = new Set(openRows.map((row) => row.vehicle)).size;
  const clearedCustomers = new Set(paidRows.map((row) => row.customer)).size;

  const filteredRows = useMemo(() => {
    const search = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (filter === "pending" && !row.open) return false;
        if (filter === "paid" && row.open) return false;
        if (filter === "overdue" && !row.overdue) return false;
        if (!search) return true;
        return [row.vehicle, row.customer, row.contact, String(row.page || "")]
          .join(" ")
          .toLowerCase()
          .includes(search);
      })
      .sort((a, b) => {
        if (a.open !== b.open) return a.open ? -1 : 1;
        return b.remaining - a.remaining || String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
      });
  }, [rows, query, filter]);

  const aging = useMemo(() => {
    const buckets = AGING.map((bucket) => ({ ...bucket, amount: 0, count: 0 }));
    openRows.forEach((row) => {
      const bucket = buckets.find((item) => item.test(Number(row.overdueDays) || 0));
      if (bucket) {
        bucket.amount += row.remaining;
        bucket.count += 1;
      }
    });
    return buckets;
  }, [openRows]);

  const maxAging = Math.max(...aging.map((bucket) => bucket.amount), 1);
  const oldestOpen = openRows.slice().sort((a, b) => (b.overdueDays || 0) - (a.overdueDays || 0))[0];

  const topOutstanding = rows
    .filter((row) => row.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining)
    .slice(0, 5);

  const filteredRemaining = filteredRows.reduce((total, row) => total + row.remaining, 0);

  const openAdd = () => {
    setRecordForm(emptyRecordForm());
    setRecordError("");
    setRecordModal({ open: true, record: null });
  };

  const openEdit = (record) => {
    setRecordForm({
      vehicleNumber: record.vehicleNumber || "",
      customerName: record.customerName || "",
      contact: record.contact || "",
      pageNo: record.pageNo === null || record.pageNo === undefined ? "" : String(record.pageNo),
      totalAmount: String(record.total),
      received: String(record.received),
      dueDate: dateInput(record.dueDate) || defaultDueDate(),
    });
    setRecordError("");
    setRecordModal({ open: true, record });
  };

  const openPayment = (record) => {
    setPaymentForm({
      amount: String(record.remaining || ""),
      date: todayInput(),
      method: "Cash",
      note: "",
    });
    setPaymentError("");
    setPaymentModal({ open: true, record });
  };

  const closeRecordModal = () => {
    if (recordSaving) return;
    setRecordModal({ open: false, record: null });
    setRecordError("");
  };

  const closePaymentModal = () => {
    if (paymentSaving) return;
    setPaymentModal({ open: false, record: null });
    setPaymentError("");
  };

  const recordPreview = useMemo(() => {
    const total = Number(recordForm.totalAmount) || 0;
    const received = recordModal.record ? recordModal.record.received : Number(recordForm.received) || 0;
    const remaining = Math.max(0, total - received);
    let status = "pending";
    if (total > 0 && remaining <= 0) status = "paid";
    else if (received > 0) status = "partial";
    return { total, received, remaining, status };
  }, [recordForm.totalAmount, recordForm.received, recordModal.record]);

  const paymentRemaining = useMemo(() => {
    if (!paymentModal.record) return 0;
    return Math.max(0, paymentModal.record.remaining - (Number(paymentForm.amount) || 0));
  }, [paymentModal.record, paymentForm.amount]);

  const saveRecord = async (event) => {
    event.preventDefault();
    setRecordError("");
    const vehicle = recordForm.vehicleNumber.trim();
    const customer = recordForm.customerName.trim();
    const total = Math.round(Number(recordForm.totalAmount) || 0);
    const received = recordModal.record
      ? recordModal.record.received
      : Math.min(Math.round(Number(recordForm.received) || 0), total);

    if (!vehicle || !customer) {
      setRecordError("Enter a vehicle number and customer name.");
      return;
    }
    if (customer.length < 2) {
      setRecordError("Customer name must be at least 2 characters.");
      return;
    }
    if (total <= 0) {
      setRecordError("Total payment must be greater than zero.");
      return;
    }
    if (!recordForm.dueDate) {
      setRecordError("Choose a due date.");
      return;
    }
    if (recordModal.record && total < received) {
      setRecordError(`Total cannot be less than the ${money(received)} already received.`);
      return;
    }

    const payload = {
      vehicleNumber: vehicle,
      customerName: customer,
      contact: recordForm.contact.trim() || undefined,
      totalAmount: total,
      dueDate: recordForm.dueDate,
    };
    if (recordForm.pageNo !== "") payload.pageNo = Math.max(0, Math.round(Number(recordForm.pageNo)));
    if (!recordModal.record) payload.note = undefined;

    setRecordSaving(true);
    try {
      if (recordModal.record) {
        await api.pending.update(recordModal.record.id, payload);
        toast("Payment record updated", "success", `${vehicle} · ${customer}`);
      } else {
        const response = await api.pending.create(payload);
        if (received > 0) {
          try {
            await api.pending.addReceipt(response.data.id, {
              amount: received,
              date: todayInput(),
              method: "Cash",
              note: "Opening receipt",
            });
          } catch (receiptError) {
            toast(
              "Record saved, but the opening receipt failed",
              "error",
              errorText(receiptError, "You can add the payment from the record row.")
            );
          }
        }
        toast("Payment record added", "success", `${vehicle} · ${customer}`);
      }
      setRecordModal({ open: false, record: null });
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setRecordError(errorText(requestError, "Could not save this payment record."));
    } finally {
      setRecordSaving(false);
    }
  };

  const savePayment = async (event) => {
    event.preventDefault();
    setPaymentError("");
    const amount = Math.round(Number(paymentForm.amount) || 0);
    const record = paymentModal.record;
    if (!record) return;
    if (amount <= 0) {
      setPaymentError("Enter a payment amount greater than zero.");
      return;
    }
    if (amount > record.remaining) {
      setPaymentError(`Amount cannot exceed the remaining balance of ${money(record.remaining)}.`);
      return;
    }
    if (!paymentForm.date) {
      setPaymentError("Choose the payment date.");
      return;
    }

    setPaymentSaving(true);
    try {
      await api.pending.addReceipt(record.id, {
        amount,
        date: paymentForm.date,
        method: paymentForm.method,
        note: paymentForm.note.trim() || undefined,
      });
      const remainingAfter = record.remaining - amount;
      setPaymentModal({ open: false, record: null });
      toast(
        remainingAfter > 0 ? "Payment recorded" : "Payment complete — record cleared",
        "success",
        `${record.vehicle} · ${money(amount)} received`
      );
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setPaymentError(errorText(requestError, "Could not record this payment."));
    } finally {
      setPaymentSaving(false);
    }
  };

  const deleteRecord = async (record) => {
    const ok = await confirm({
      title: "Delete payment record?",
      message: (
        <>
          This will remove <strong>{record.vehicle}</strong> for <strong>{record.customer}</strong> from
          pending payments. The record is kept in the audit history.
        </>
      ),
      confirmLabel: "Delete record",
    });
    if (!ok) return;
    try {
      await api.pending.remove(record.id, "Deleted from pending payments interface");
      toast("Payment record deleted", "success", record.vehicle);
      notifyDataChanged();
      await load();
    } catch (requestError) {
      toast("Could not delete record", "error", errorText(requestError));
    }
  };

  const openReceipts = async (record) => {
    setReminderEmail("");
    setReceiptsDrawer({ open: true, record, loading: true, items: [], error: "" });
    try {
      const response = await api.pending.receipts(record.id);
      setReceiptsDrawer({
        open: true,
        record,
        loading: false,
        items: response.data || [],
        error: "",
      });
    } catch (requestError) {
      setReceiptsDrawer({
        open: true,
        record,
        loading: false,
        items: [],
        error: errorText(requestError, "Could not load payment receipts."),
      });
    }
  };

  const closeReceipts = () => {
    setReceiptsDrawer({ open: false, record: null, loading: false, items: [], error: "" });
  };

  const voidReceipt = async (receipt) => {
    const record = receiptsDrawer.record;
    if (!record) return;
    const ok = await confirm({
      title: "Void this receipt?",
      message: (
        <>
          This will remove <strong>{money(receipt.amount)}</strong> received on{" "}
          <strong>{dateLong(receipt.date)}</strong> and restore the customer&apos;s remaining balance.
        </>
      ),
      confirmLabel: "Void receipt",
    });
    if (!ok) return;
    setReceiptBusyId(receipt.id);
    try {
      await api.pending.removeReceipt(receipt.id, "Voided from pending payments receipts");
      toast("Receipt voided", "success", money(receipt.amount));
      notifyDataChanged();
      const [listRes, receiptsRes] = await Promise.all([
        api.pending.list(),
        api.pending.receipts(record.id),
      ]);
      setRecords(listRes.data);
      const updated = listRes.data.find((item) => item.id === record.id);
      setReceiptsDrawer((current) => ({
        ...current,
        record: updated
          ? {
              ...updated,
              customer: updated.customerName,
              vehicle: updated.vehicleNumber,
              total: Number(updated.totalAmount) || 0,
              received: Number(updated.receivedTotal) || 0,
              remaining: Number(updated.pending) || 0,
              page: updated.pageNo,
              open: updated.status !== "paid",
            }
          : current.record,
        items: receiptsRes.data || [],
      }));
    } catch (requestError) {
      toast("Could not void receipt", "error", errorText(requestError));
    } finally {
      setReceiptBusyId(null);
    }
  };

  const sendReminder = async (event) => {
    event.preventDefault();
    const record = receiptsDrawer.record;
    const email = reminderEmail.trim();
    if (!record || !email) {
      toast("Enter an email address", "error", "Provide a recipient email to send the reminder.");
      return;
    }
    setReminderSending(true);
    try {
      const response = await api.notifications.paymentReminder({
        pendingPaymentId: record.id,
        email,
      });
      const sent = response.data?.status === "sent";
      toast(
        sent ? "Reminder sent" : "Email not sent",
        sent ? "success" : "info",
        response.message || (sent ? `Sent to ${email}` : "Mail server is not configured.")
      );
      if (sent) setReminderEmail("");
    } catch (requestError) {
      toast("Could not send reminder", "error", errorText(requestError));
    } finally {
      setReminderSending(false);
    }
  };

  const exportCsv = () => {
    const list = rows.slice().sort((a, b) => b.remaining - a.remaining);
    downloadCsv(
      `geo-shalmani-pending-payments-${todayInput()}.csv`,
      [
        "Vehicle",
        "Customer",
        "Contact",
        "Ledger page",
        "Total payment",
        "Received",
        "Remaining",
        "Due date",
        "Status",
      ],
      list.map((row) => [
        row.vehicle,
        row.customer,
        row.contact,
        row.page || "",
        row.total,
        row.received,
        row.remaining,
        dateInput(row.dueDate),
        row.status,
      ])
    );
    toast("CSV exported", "success", "Pending payments have been downloaded.");
  };

  if (loading) return <PageLoading label="Loading pending payments…" />;
  if (error) return <PageError message={error} onRetry={load} />;

  const recordTitle = recordModal.record ? "Edit payment record" : "Add payment record";

  return (
    <>
      <PageHero
        kicker="Module 01 · Receivables"
        title="Pending Payments"
        sub="Track every customer due against a vehicle, record payments, and see exactly what is still outstanding."
        icon="receipt-text"
        actions={
          <>
            <button className="btn btn-glass no-print" type="button" onClick={exportCsv}>
              <Icon name="download" /> Export CSV
            </button>
            {canWrite ? (
              <button className="btn btn-white" type="button" onClick={openAdd}>
                <Icon name="plus" /> Add payment record
              </button>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Receivables summary">
        <StatCard
          icon="circle-dollar-sign"
          tone="amber"
          trend={
            <>
              <Icon name="clock-3" /> Open
            </>
          }
          value={money(outstanding)}
          label="Total outstanding"
          footIcon="truck"
          foot={`${openRows.length} open records · ${openVehicles} vehicles`}
        />
        <StatCard
          icon="arrow-down-left"
          tone="green"
          trend={
            <>
              <Icon name="check-check" /> Collected
            </>
          }
          value={money(receivedTotal)}
          label="Received to date"
          footIcon="files"
          foot={`${rows.length} payment records in total`}
        />
        <StatCard
          icon="badge-check"
          tone="blue"
          trend={
            <>
              <Icon name="check" /> Cleared
            </>
          }
          value={paidRows.length}
          label="Fully paid records"
          footIcon="users"
          foot={`${clearedCustomers} customers cleared`}
        />
        <StatCard
          icon="triangle-alert"
          tone="rose"
          trend={
            <>
              <Icon name="arrow-up-right" /> 30+ days
            </>
          }
          value={money(overdueAmount)}
          label="Overdue balances"
          footIcon="calendar-clock"
          foot={
            overdueRows.length
              ? `${overdueRows.length} records · oldest ${oldestDays} days`
              : "No overdue balances"
          }
        />
      </section>

      <section className="section-grid" aria-label="All payment records">
        <div className="table-shell">
          <div className="table-toolbar">
            <div className="search-field">
              <Icon name="search" className="search-ic" />
              <input
                type="text"
                placeholder="Search vehicle, customer or contact…"
                autoComplete="off"
                aria-label="Search payment records"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="filter-select"
              aria-label="Filter by status"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending only</option>
              <option value="paid">Fully paid</option>
              <option value="overdue">Overdue (30+ days)</option>
            </select>
            <span className="toolbar-note">
              <Icon name="mouse-pointer-click" /> Click a row action to manage a record
            </span>
          </div>
          <div className="table-scroll">
            <table className="tms-table">
              <thead>
                <tr>
                  <th>Customer &amp; vehicle</th>
                  <th>Contact</th>
                  <th className="num">Total payment</th>
                  <th className="num">Received</th>
                  <th className="num">Remaining</th>
                  <th>Due date</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length ? (
                  filteredRows.map((row) => {
                    const dueNote = !row.open
                      ? { text: "Cleared", color: "#15803d" }
                      : row.overdue
                        ? { text: `${row.overdueDays} days overdue`, color: "#dc2626" }
                        : { text: Number(row.overdueDays) === 0 ? "Due today" : `${row.overdueDays} days open` };
                    return (
                      <tr key={row.id}>
                        <td>
                          <div className="cell-person">
                            <Avatar name={row.customer} />
                            <div className="cell-main">
                              <div className="cell-name">{row.customer}</div>
                              <div className="cell-sub">
                                {row.vehicle}
                                {row.page ? ` · Ledger ${row.page}` : ""}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="nowrap">
                          <div style={{ fontWeight: 600 }}>{row.contact || "—"}</div>
                          <div className="sub">Customer contact</div>
                        </td>
                        <td className="num">
                          <span className="strong">{money(row.total)}</span>
                        </td>
                        <td className="num">
                          <span className="money plus">{money(row.received)}</span>
                        </td>
                        <td className="num">
                          <span
                            className="money"
                            style={{ color: row.remaining > 0 ? "#b45309" : "#15803d" }}
                          >
                            {money(row.remaining)}
                          </span>
                        </td>
                        <td className="nowrap">
                          <div style={{ fontWeight: 600 }}>{dateLong(row.dueDate)}</div>
                          <div className="sub" style={{ color: dueNote.color }}>
                            {dueNote.text}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={row.status} />
                        </td>
                        <td>
                          <div className="row-actions">
                            {canWrite && row.remaining > 0 ? (
                              <button
                                className="icon-action green"
                                type="button"
                                title="Record payment"
                                aria-label={`Record payment for ${row.vehicle}`}
                                onClick={() => openPayment(row)}
                              >
                                <Icon name="circle-dollar-sign" />
                              </button>
                            ) : null}
                            <button
                              className="icon-action"
                              type="button"
                              title="View receipts"
                              aria-label={`View receipts for ${row.vehicle}`}
                              onClick={() => openReceipts(row)}
                            >
                              <Icon name="history" />
                            </button>
                            {canWrite ? (
                              <>
                                <button
                                  className="icon-action blue"
                                  type="button"
                                  title="Edit record"
                                  aria-label="Edit record"
                                  onClick={() => openEdit(row)}
                                >
                                  <Icon name="pencil" />
                                </button>
                                <button
                                  className="icon-action red"
                                  type="button"
                                  title="Delete record"
                                  aria-label="Delete record"
                                  onClick={() => deleteRecord(row)}
                                >
                                  <Icon name="trash-2" />
                                </button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        icon="search-x"
                        title="No matching payment records"
                        message="Try a different vehicle, customer name or status filter."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{filteredRows.length}</strong> of <strong>{rows.length}</strong> records
            </span>
            <span>
              Outstanding: <strong style={{ color: "#b45309" }}>{money(filteredRemaining)}</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Receivables insights">
        <article className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="chart-no-axes-column" /> Receivables aging
              </div>
              <div className="card-sub">How long open balances have been outstanding</div>
            </div>
            <span className="badge badge-pending">Open</span>
          </div>
          <div className="card-body">
            <div className="aging-grid">
              {aging.map((bucket) => (
                <div className="aging-row" key={bucket.label}>
                  <span className="aging-label">{bucket.label}</span>
                  <div className="aging-progress">
                    <span
                      style={{
                        width: bucket.amount ? `${Math.max(3, (bucket.amount / maxAging) * 100)}%` : "0%",
                        background: bucket.color,
                      }}
                    />
                  </div>
                  <span className="aging-amt">{money(bucket.amount)}</span>
                </div>
              ))}
            </div>
            <div className="divider" />
            <div className="legend-list">
              {aging.map((bucket) => (
                <div className="legend-item" key={bucket.label}>
                  <span className="legend-dot" style={{ background: bucket.color }} />
                  <span className="legend-label">
                    {bucket.label}{" "}
                    <span style={{ color: "#b3c0d1" }}>
                      ({bucket.count} record{bucket.count === 1 ? "" : "s"})
                    </span>
                  </span>
                  <strong>{money(bucket.amount)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="card-foot">
            <span>
              Oldest open balance:{" "}
              <strong style={{ color: "#1e293b" }}>
                {oldestOpen ? `${oldestOpen.overdueDays} days · ${oldestOpen.vehicle}` : "—"}
              </strong>
            </span>
            <span>
              <strong style={{ color: "#b45309" }}>{money(outstanding)}</strong> total
            </span>
          </div>
        </article>

        <article className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="list-ordered" /> Largest outstanding balances
              </div>
              <div className="card-sub">Follow up on these customers first</div>
            </div>
            <button className="card-link" type="button" onClick={exportCsv} style={{ border: 0, background: "transparent" }}>
              Export CSV <Icon name="download" />
            </button>
          </div>
          <div className="card-body">
            {topOutstanding.length ? (
              topOutstanding.map((row, index) => (
                <div className="list-row" key={row.id}>
                  <span className={`list-rank ${index === 0 ? "top" : ""}`}>{index + 1}</span>
                  <div className="list-main">
                    <div className="list-name">
                      {row.customer} · {row.vehicle}
                    </div>
                    <div className="list-sub">
                      Due {dateLong(row.dueDate)}
                      {row.overdue ? ` · ${row.overdueDays} days overdue` : ""}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="list-value" style={{ color: "#b45309" }}>
                      {money(row.remaining)}
                    </div>
                    <div className="list-sub">of {money(row.total)}</div>
                  </div>
                  {canWrite ? (
                    <button
                      className="icon-action green"
                      type="button"
                      title="Record payment"
                      aria-label="Record payment"
                      onClick={() => openPayment(row)}
                    >
                      <Icon name="circle-dollar-sign" />
                    </button>
                  ) : null}
                </div>
              ))
            ) : (
              <EmptyState
                icon="party-popper"
                title="Everything is cleared"
                message="No customer balances are outstanding right now."
              />
            )}
          </div>
          <div className="card-foot">
            <span>
              Outstanding across <strong style={{ color: "#52657e" }}>{openVehicles}</strong> vehicles
            </span>
            <span>Due date shown for each record</span>
          </div>
        </article>
      </section>

      <Modal
        open={recordModal.open}
        onClose={closeRecordModal}
        title={recordTitle}
        subtitle="Fields marked * are required. Remaining balance is calculated automatically."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeRecordModal} disabled={recordSaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="pendingRecordForm" disabled={recordSaving}>
              {recordSaving ? <Spinner small /> : <Icon name="save" />}
              {recordSaving ? "Saving…" : "Save record"}
            </button>
          </>
        }
      >
        <form id="pendingRecordForm" onSubmit={saveRecord} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="ppVehicle">
                Vehicle number <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppVehicle"
                type="text"
                placeholder="e.g. TLQ-855"
                autoFocus
                value={recordForm.vehicleNumber}
                onChange={(event) =>
                  setRecordForm((form) => ({ ...form, vehicleNumber: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppCustomer">
                Customer name <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppCustomer"
                type="text"
                placeholder="e.g. Khalid"
                value={recordForm.customerName}
                onChange={(event) =>
                  setRecordForm((form) => ({ ...form, customerName: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppContact">
                Contact number
              </label>
              <input
                className="input"
                id="ppContact"
                type="tel"
                placeholder="0300-0000000"
                value={recordForm.contact}
                onChange={(event) => setRecordForm((form) => ({ ...form, contact: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppPage">
                Ledger page
              </label>
              <input
                className="input"
                id="ppPage"
                type="number"
                min="0"
                placeholder="Optional"
                value={recordForm.pageNo}
                onChange={(event) => setRecordForm((form) => ({ ...form, pageNo: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppTotal">
                Total payment (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppTotal"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={recordForm.totalAmount}
                onChange={(event) =>
                  setRecordForm((form) => ({ ...form, totalAmount: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppReceivedInput">
                Amount received (PKR)
              </label>
              <input
                className="input"
                id="ppReceivedInput"
                type="number"
                min="0"
                step="1"
                placeholder="0"
                value={recordForm.received}
                readOnly={Boolean(recordModal.record)}
                onChange={(event) => setRecordForm((form) => ({ ...form, received: event.target.value }))}
              />
              <span className="field-hint">
                {recordModal.record
                  ? "Use Record payment to add receipts."
                  : "Recorded as an opening receipt when the record is saved."}
              </span>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppDueDate">
                Due date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppDueDate"
                type="date"
                value={recordForm.dueDate}
                onChange={(event) => setRecordForm((form) => ({ ...form, dueDate: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppStatusPreview">
                Status
              </label>
              <div className="status-preview">
                <StatusBadge status={recordPreview.status} />
                <span>{money(recordPreview.remaining)} remaining</span>
              </div>
            </div>
            <div className="col-span-2">
              <div className="calc-strip">
                <span>
                  <Icon name="calculator" size={13} /> Remaining balance
                </span>
                <strong>{money(recordPreview.remaining)}</strong>
              </div>
            </div>
            {recordError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {recordError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>

      <Modal
        open={paymentModal.open}
        onClose={closePaymentModal}
        title="Record payment"
        subtitle="The received amount and remaining balance update automatically."
        size="sm"
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closePaymentModal} disabled={paymentSaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="receivePaymentForm" disabled={paymentSaving}>
              {paymentSaving ? <Spinner small /> : <Icon name="circle-check-big" />}
              {paymentSaving ? "Recording…" : "Record payment"}
            </button>
          </>
        }
      >
        <form id="receivePaymentForm" onSubmit={savePayment} noValidate>
          {paymentModal.record ? (
            <div className="info-strip" style={{ display: "block", padding: 14, marginBottom: 15 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar name={paymentModal.record.customer} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 750, color: "#1e293b" }}>
                    {paymentModal.record.customer}
                  </div>
                  <div style={{ marginTop: 1, fontSize: 10, color: "#94a3b8" }}>
                    {paymentModal.record.vehicle}
                    {paymentModal.record.page ? ` · Ledger ${paymentModal.record.page}` : ""}
                  </div>
                </div>
                <StatusBadge status={paymentModal.record.status} />
              </div>
              <div className="mini-stats" style={{ marginTop: 12 }}>
                <div className="mini-stat">
                  <span>Total</span>
                  <strong>{money(paymentModal.record.total)}</strong>
                </div>
                <div className="mini-stat">
                  <span>Received</span>
                  <strong style={{ color: "#15803d" }}>{money(paymentModal.record.received)}</strong>
                </div>
                <div className="mini-stat">
                  <span>Remaining</span>
                  <strong style={{ color: "#b45309" }}>{money(paymentModal.record.remaining)}</strong>
                </div>
              </div>
            </div>
          ) : null}

          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="ppPayAmount">
                Amount received (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppPayAmount"
                type="number"
                min="1"
                step="1"
                autoFocus
                value={paymentForm.amount}
                onChange={(event) => setPaymentForm((form) => ({ ...form, amount: event.target.value }))}
              />
              <span className="field-hint">Remaining after this payment: {money(paymentRemaining)}</span>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppPayDate">
                Payment date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ppPayDate"
                type="date"
                value={paymentForm.date}
                onChange={(event) => setPaymentForm((form) => ({ ...form, date: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppPayMethod">
                Payment method
              </label>
              <select
                className="input"
                id="ppPayMethod"
                value={paymentForm.method}
                onChange={(event) => setPaymentForm((form) => ({ ...form, method: event.target.value }))}
              >
                <option>Cash</option>
                <option>Bank</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ppPayNote">
                Note
              </label>
              <input
                className="input"
                id="ppPayNote"
                type="text"
                placeholder="Optional reference"
                value={paymentForm.note}
                onChange={(event) => setPaymentForm((form) => ({ ...form, note: event.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <div className="form-note">
                <Icon name="info" />
                <span>
                  This records a receipt against the customer&apos;s outstanding balance. The received
                  total and remaining balance update immediately.
                </span>
              </div>
            </div>
            {paymentError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {paymentError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>

      <Modal
        open={receiptsDrawer.open}
        onClose={closeReceipts}
        drawer
        title={
          receiptsDrawer.record
            ? `${receiptsDrawer.record.customer} · Payment Receipts`
            : "Payment Receipts"
        }
        subtitle={
          receiptsDrawer.record
            ? `${receiptsDrawer.record.vehicle}${receiptsDrawer.record.page ? ` · Ledger ${receiptsDrawer.record.page}` : ""}`
            : ""
        }
        footer={
          <>
            <span className="left-note">
              Remaining:{" "}
              <strong style={{ color: receiptsDrawer.record?.remaining > 0 ? "#b45309" : "#15803d" }}>
                {money(receiptsDrawer.record?.remaining || 0)}
              </strong>
            </span>
            <button className="btn btn-secondary" type="button" onClick={closeReceipts}>
              Close
            </button>
            {canWrite && receiptsDrawer.record?.remaining > 0 ? (
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  const target = receiptsDrawer.record;
                  closeReceipts();
                  openPayment(target);
                }}
              >
                <Icon name="circle-dollar-sign" /> Record payment
              </button>
            ) : null}
          </>
        }
      >
        {receiptsDrawer.record ? (
          <>
            <div className="mini-stats">
              <div className="mini-stat">
                <span>Total</span>
                <strong>{money(receiptsDrawer.record.total)}</strong>
              </div>
              <div className="mini-stat">
                <span>Received</span>
                <strong style={{ color: "#15803d" }}>{money(receiptsDrawer.record.received)}</strong>
              </div>
              <div className="mini-stat">
                <span>Remaining</span>
                <strong style={{ color: "#b45309" }}>{money(receiptsDrawer.record.remaining)}</strong>
              </div>
            </div>

            {canWrite && receiptsDrawer.record.remaining > 0 ? (
              <form
                onSubmit={sendReminder}
                style={{ display: "flex", gap: 8, marginTop: 14, alignItems: "center" }}
              >
                <input
                  className="input"
                  type="email"
                  placeholder="Email payment reminder to…"
                  value={reminderEmail}
                  onChange={(event) => setReminderEmail(event.target.value)}
                />
                <button className="btn btn-secondary btn-sm" type="submit" disabled={reminderSending}>
                  {reminderSending ? <Spinner small /> : <Icon name="mail" />}
                  {reminderSending ? "Sending…" : "Send reminder"}
                </button>
              </form>
            ) : null}

            <div className="divider" />

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <div className="section-eyebrow">Recorded receipts</div>
              <span className="badge badge-method">
                {receiptsDrawer.items.length} receipt{receiptsDrawer.items.length === 1 ? "" : "s"}
              </span>
            </div>

            {receiptsDrawer.loading ? (
              <div className="drawer-loading">
                <Spinner /> Loading receipts…
              </div>
            ) : receiptsDrawer.error ? (
              <EmptyState
                icon="triangle-alert"
                title="Could not load receipts"
                message={receiptsDrawer.error}
              />
            ) : receiptsDrawer.items.length ? (
              <div className="timeline" style={{ marginTop: 12 }}>
                {receiptsDrawer.items.map((receipt) => (
                  <div className="timeline-item paid" key={receipt.id}>
                    <span className="timeline-dot" />
                    <div className="timeline-date">{dateLong(receipt.date)}</div>
                    <div className="history-event">
                      <div style={{ minWidth: 0 }}>
                        <div className="timeline-title">Payment received</div>
                        <div className="timeline-meta">
                          {receipt.method || "Cash"}
                          {receipt.note ? ` · ${receipt.note}` : ""}
                        </div>
                      </div>
                      <div className="timeline-amount" style={{ color: "#15803d" }}>
                        {money(receipt.amount)}
                      </div>
                      {canWrite ? (
                        <button
                          className="icon-action red history-void"
                          type="button"
                          title="Void this receipt"
                          aria-label="Void this receipt"
                          disabled={receiptBusyId === receipt.id}
                          onClick={() => voidReceipt(receipt)}
                        >
                          {receiptBusyId === receipt.id ? <Spinner small /> : <Icon name="trash-2" />}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon="receipt-text"
                title="No receipts recorded"
                message="Use Record payment to log customer installments."
              />
            )}
          </>
        ) : null}
      </Modal>
    </>
  );
}
