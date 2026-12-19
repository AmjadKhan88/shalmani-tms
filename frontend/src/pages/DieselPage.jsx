import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  dateInput,
  dateLong,
  dateShort,
  errorText,
  fmtNumber,
  money,
  notifyDataChanged,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { StatusBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const emptySummary = () => ({
  count: 0,
  totalLitres: 0,
  totalAmount: 0,
  paidAmount: 0,
  outstanding: 0,
  pendingCount: 0,
  partialCount: 0,
  paidCount: 0,
  pumps: [],
  vehicles: [],
});

const emptyFilters = () => ({
  startDate: "",
  endDate: "",
  vehicleNo: "",
  pumpName: "",
  status: "",
});

const emptyPurchaseForm = () => ({
  date: todayInput(),
  vehicleNo: "",
  pumpName: "",
  quantity: "",
  ratePerLitre: "",
  paidNow: "",
  paymentMethod: "Cash",
  comments: "",
});

function cleanParams(filters) {
  const params = {};
  Object.entries(filters).forEach(([key, value]) => {
    const text = String(value ?? "").trim();
    if (text) params[key] = text;
  });
  return params;
}

export function DieselPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const loaded = useRef(false);

  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState({});
  const [purchases, setPurchases] = useState([]);
  const [summary, setSummary] = useState(emptySummary);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const [purchaseModal, setPurchaseModal] = useState({ open: false, record: null });
  const [purchaseForm, setPurchaseForm] = useState(() => emptyPurchaseForm());
  const [purchaseError, setPurchaseError] = useState("");
  const [purchaseSaving, setPurchaseSaving] = useState(false);

  const [paymentModal, setPaymentModal] = useState({ open: false, record: null, mode: "pay" });
  const [paymentForm, setPaymentForm] = useState({
    date: todayInput(),
    amount: "",
    method: "Cash",
    note: "",
  });
  const [paymentError, setPaymentError] = useState("");
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentBusyId, setPaymentBusyId] = useState(null);

  const load = useCallback(async (params = {}) => {
    setLoading(true);
    setError("");
    try {
      const [listResponse, summaryResponse] = await Promise.all([
        api.diesel.list(params),
        api.diesel.summary(params),
      ]);
      setPurchases(listResponse.data || []);
      setSummary(summaryResponse.data || emptySummary());
    } catch (requestError) {
      setError(errorText(requestError, "Could not load the diesel account."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load({});
  }, [load]);

  const purchaseTotal = useMemo(() => {
    const quantity = Math.max(0, Math.round(Number(purchaseForm.quantity) || 0));
    const rate = Math.max(0, Math.round(Number(purchaseForm.ratePerLitre) || 0));
    return quantity * rate;
  }, [purchaseForm.quantity, purchaseForm.ratePerLitre]);

  const paidNow = Math.max(0, Math.round(Number(purchaseForm.paidNow) || 0));
  const paidNowRemaining = Math.max(0, purchaseTotal - paidNow);

  const paymentRecord = paymentModal.record;
  const paymentAmount = Math.max(0, Math.round(Number(paymentForm.amount) || 0));
  const paymentRemainingAfter = Math.max(
    0,
    (Number(paymentRecord?.remainingBalance) || 0) - paymentAmount
  );

  const applyFilters = (event) => {
    event.preventDefault();
    const params = cleanParams(filters);
    setApplied(params);
    load(params);
  };

  const resetFilters = () => {
    setFilters(emptyFilters());
    setApplied({});
    load({});
  };

  const openAddPurchase = () => {
    setPurchaseForm(emptyPurchaseForm());
    setPurchaseError("");
    setPurchaseModal({ open: true, record: null });
  };

  const openEditPurchase = (record) => {
    setPurchaseForm({
      date: dateInput(record.date) || todayInput(),
      vehicleNo: record.vehicleNo || "",
      pumpName: record.pumpName || "",
      quantity: String(record.quantity ?? ""),
      ratePerLitre: String(record.ratePerLitre ?? ""),
      paidNow: "",
      paymentMethod: "Cash",
      comments: record.comments || "",
    });
    setPurchaseError("");
    setPurchaseModal({ open: true, record });
  };

  const closePurchaseModal = () => {
    if (purchaseSaving) return;
    setPurchaseModal({ open: false, record: null });
    setPurchaseError("");
  };

  const savePurchase = async (event) => {
    event.preventDefault();
    setPurchaseError("");

    const vehicleNo = purchaseForm.vehicleNo.trim().toUpperCase();
    const pumpName = purchaseForm.pumpName.trim();
    const quantity = Math.max(0, Math.round(Number(purchaseForm.quantity) || 0));
    const ratePerLitre = Math.max(0, Math.round(Number(purchaseForm.ratePerLitre) || 0));

    if (!purchaseForm.date) {
      setPurchaseError("Choose the purchase date.");
      return;
    }
    if (!vehicleNo || !pumpName) {
      setPurchaseError("Enter the vehicle number and pump name.");
      return;
    }
    if (quantity <= 0 || ratePerLitre <= 0) {
      setPurchaseError("Diesel quantity and rate per litre must be greater than zero.");
      return;
    }
    if (!purchaseModal.record && paidNow > purchaseTotal) {
      setPurchaseError("Amount paid now cannot be more than the total amount.");
      return;
    }

    const payload = {
      date: purchaseForm.date,
      vehicleNo,
      pumpName,
      quantity,
      ratePerLitre,
      comments: purchaseForm.comments.trim() || undefined,
    };

    setPurchaseSaving(true);
    try {
      if (purchaseModal.record) {
        await api.diesel.update(purchaseModal.record.id, payload);
        toast(
          "Diesel purchase updated",
          "success",
          `${vehicleNo} · ${pumpName} · ${money(purchaseTotal)}`
        );
      } else {
        await api.diesel.create({
          ...payload,
          paidNow: paidNow || undefined,
          paymentMethod: paidNow > 0 ? purchaseForm.paymentMethod : undefined,
        });
        toast(
          "Diesel purchase recorded",
          "success",
          `${vehicleNo} · ${pumpName} · ${money(purchaseTotal)}`
        );
      }

      setPurchaseModal({ open: false, record: null });
      notifyDataChanged();
      await load(applied);
    } catch (requestError) {
      setPurchaseError(errorText(requestError, "Could not save this diesel purchase."));
    } finally {
      setPurchaseSaving(false);
    }
  };

  const deletePurchase = async (record) => {
    const ok = await confirm({
      title: "Delete diesel purchase?",
      message: (
        <>
          This will remove the <strong>{money(record.totalAmount)}</strong> diesel purchase for{" "}
          <strong>{record.vehicleNo}</strong> from <strong>{record.pumpName}</strong>, including its
          payment history.
        </>
      ),
      confirmLabel: "Delete purchase",
      icon: "trash-2",
    });
    if (!ok) return;

    setBusyId(record.id);
    try {
      await api.diesel.remove(record.id);
      toast("Diesel purchase deleted", "success", `${record.vehicleNo} · ${record.pumpName}`);
      notifyDataChanged();
      await load(applied);
    } catch (requestError) {
      toast("Could not delete this purchase", "error", errorText(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const openPayment = (record) => {
    setPaymentForm({
      date: todayInput(),
      amount: record.remainingBalance ? String(record.remainingBalance) : "",
      method: "Cash",
      note: "",
    });
    setPaymentError("");
    setPaymentModal({ open: true, record, mode: "pay" });
  };

  const openHistory = (record) => {
    setPaymentForm({ date: todayInput(), amount: "", method: "Cash", note: "" });
    setPaymentError("");
    setPaymentModal({ open: true, record, mode: "history" });
  };

  const closePaymentModal = () => {
    if (paymentSaving) return;
    setPaymentModal({ open: false, record: null, mode: "pay" });
    setPaymentError("");
  };

  const savePayment = async (event) => {
    event.preventDefault();
    setPaymentError("");

    if (!paymentRecord) return;
    const remaining = Math.max(0, Number(paymentRecord.remainingBalance) || 0);

    if (!paymentForm.date) {
      setPaymentError("Choose the payment date.");
      return;
    }
    if (paymentAmount <= 0) {
      setPaymentError("Enter a payment amount greater than zero.");
      return;
    }
    if (paymentAmount > remaining) {
      setPaymentError(`Payment cannot be more than the remaining balance of ${money(remaining)}.`);
      return;
    }

    setPaymentSaving(true);
    try {
      await api.diesel.addPayment(paymentRecord.id, {
        date: paymentForm.date,
        amount: paymentAmount,
        method: paymentForm.method,
        note: paymentForm.note.trim() || undefined,
      });
      toast(
        "Payment recorded",
        "success",
        `${paymentRecord.vehicleNo} · ${money(paymentAmount)}`
      );
      setPaymentModal({ open: false, record: null, mode: "pay" });
      notifyDataChanged();
      await load(applied);
    } catch (requestError) {
      setPaymentError(errorText(requestError, "Could not record this payment."));
    } finally {
      setPaymentSaving(false);
    }
  };

  const removePayment = async (payment) => {
    if (!paymentRecord) return;
    const ok = await confirm({
      title: "Remove this payment?",
      message: (
        <>
          Remove <strong>{money(payment.amount)}</strong> paid on{" "}
          <strong>{dateLong(payment.date)}</strong>? The outstanding balance will increase again.
        </>
      ),
      confirmLabel: "Remove payment",
      icon: "trash-2",
    });
    if (!ok) return;

    setPaymentBusyId(payment.id);
    try {
      const response = await api.diesel.removePayment(paymentRecord.id, payment.id);
      setPaymentModal((previous) => ({ ...previous, record: response.data }));
      setPaymentForm((previous) => ({
        ...previous,
        amount:
          response.data.remainingBalance > 0 ? String(response.data.remainingBalance) : "",
      }));
      toast("Payment removed", "success", `${paymentRecord.vehicleNo} · ${money(payment.amount)}`);
      notifyDataChanged();
      await load(applied);
    } catch (requestError) {
      toast("Could not remove this payment", "error", errorText(requestError));
    } finally {
      setPaymentBusyId(null);
    }
  };

  if (loading) return <PageLoading label="Loading diesel account…" />;
  if (error) {
    return (
      <PageError
        message={error}
        onRetry={() => {
          loaded.current = true;
          load(applied);
        }}
      />
    );
  }

  const purchaseModalTitle = purchaseModal.record ? "Edit diesel purchase" : "Add diesel purchase";

  return (
    <>
      <PageHero
        kicker="Fleet · Fuel account"
        title="Diesel Account &amp; Pump Payments"
        sub="Track diesel purchases from every pump, record payments and see the outstanding balance at a glance."
        icon="fuel"
        actions={
          <>
            <span className="hero-chip">
              <Icon name="fuel" /> <span>Outstanding</span>{" "}
              <strong style={{ color: "#fff" }}>{money(summary.outstanding)}</strong>
            </span>
            {canWrite ? (
              <button className="btn btn-white" type="button" onClick={openAddPurchase}>
                <Icon name="plus" /> Add New Record
              </button>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Diesel account summary">
        <StatCard
          icon="fuel"
          tone="blue"
          trend={
            <>
              <Icon name="droplets" /> Litres
            </>
          }
          trendTone="neutral"
          value={`${fmtNumber(summary.totalLitres)} L`}
          label="Total diesel purchases"
          footIcon="receipt-text"
          foot={`${summary.count} purchase record${summary.count === 1 ? "" : "s"}`}
        />
        <StatCard
          icon="wallet"
          tone="violet"
          trend={
            <>
              <Icon name="sigma" /> Purchase value
            </>
          }
          trendTone="neutral"
          value={money(summary.totalAmount)}
          label="Total purchase amount"
          footIcon="calculator"
          foot="Quantity × rate per litre"
        />
        <StatCard
          icon="banknote"
          tone="green"
          trend={
            <>
              <Icon name="arrow-down-left" /> Paid
            </>
          }
          value={money(summary.paidAmount)}
          label="Total payments made"
          footIcon="check-check"
          foot={`${summary.paidCount} fully paid · ${summary.partialCount} partial`}
        />
        <StatCard
          icon="circle-alert"
          tone="rose"
          trend={
            <>
              <Icon name="clock-3" /> Due
            </>
          }
          trendTone="warn"
          value={money(summary.outstanding)}
          label="Outstanding balance"
          footIcon="hourglass"
          foot={`${summary.pendingCount} pending purchase${summary.pendingCount === 1 ? "" : "s"}`}
        />
      </section>

      <article className="card" aria-label="Diesel account filters" style={{ marginTop: 16 }}>
        <form className="diesel-filter" onSubmit={applyFilters}>
          <div className="field">
            <label className="field-label" htmlFor="dieselFrom">
              From date
            </label>
            <input
              className="input"
              id="dieselFrom"
              type="date"
              value={filters.startDate}
              onChange={(event) =>
                setFilters((value) => ({ ...value, startDate: event.target.value }))
              }
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="dieselTo">
              To date
            </label>
            <input
              className="input"
              id="dieselTo"
              type="date"
              value={filters.endDate}
              onChange={(event) =>
                setFilters((value) => ({ ...value, endDate: event.target.value }))
              }
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="dieselVehicle">
              Vehicle No
            </label>
            <select
              className="input"
              id="dieselVehicle"
              value={filters.vehicleNo}
              onChange={(event) =>
                setFilters((value) => ({ ...value, vehicleNo: event.target.value }))
              }
            >
              <option value="">All vehicles</option>
              {(summary.vehicles || []).map((vehicle) => (
                <option value={vehicle} key={vehicle}>
                  {vehicle}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="dieselPump">
              Pump Name
            </label>
            <select
              className="input"
              id="dieselPump"
              value={filters.pumpName}
              onChange={(event) =>
                setFilters((value) => ({ ...value, pumpName: event.target.value }))
              }
            >
              <option value="">All pumps</option>
              {(summary.pumps || []).map((pump) => (
                <option value={pump} key={pump}>
                  {pump}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="dieselStatus">
              Status
            </label>
            <select
              className="input"
              id="dieselStatus"
              value={filters.status}
              onChange={(event) =>
                setFilters((value) => ({ ...value, status: event.target.value }))
              }
            >
              <option value="">All statuses</option>
              <option value="Pending">Pending</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
            </select>
          </div>
          <div className="diesel-filter-actions">
            <button className="btn btn-primary" type="submit">
              <Icon name="search" /> Search
            </button>
            <button className="btn btn-secondary" type="button" onClick={resetFilters}>
              <Icon name="rotate-ccw" /> Reset
            </button>
          </div>
        </form>
      </article>

      <section className="section-grid" aria-label="Diesel purchase ledger">
        <div className="table-shell">
          <div className="table-toolbar">
            <div className="table-title">
              <Icon name="receipt-text" /> Diesel Purchase Ledger
              {applied.status ? <span className="badge badge-info">{applied.status}</span> : null}
            </div>
            <span className="toolbar-note">
              <Icon name="calculator" /> Remaining = total amount − paid amount
            </span>
            {canWrite ? (
              <button className="btn btn-primary btn-sm" type="button" onClick={openAddPurchase}>
                <Icon name="plus" /> Add New Record
              </button>
            ) : null}
          </div>
          <div className="table-scroll">
            <table className="tms-table diesel-table">
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>Date</th>
                  <th>Vehicle No</th>
                  <th>Pump Name</th>
                  <th className="num">Qty (L)</th>
                  <th className="num">Rate / L</th>
                  <th className="num">Total Amount</th>
                  <th className="num">Paid Amount</th>
                  <th className="num">Remaining</th>
                  <th>Payment Status</th>
                  <th>Comments</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {purchases.length ? (
                  purchases.map((row, index) => (
                    <tr key={row.id}>
                      <td className="muted">{index + 1}</td>
                      <td className="nowrap">
                        <div style={{ fontWeight: 650 }}>{dateShort(row.date)}</div>
                        <div className="sub">{dateInput(row.date).slice(0, 4)}</div>
                      </td>
                      <td className="nowrap">
                        <span style={{ fontWeight: 700, color: "#1e293b" }}>{row.vehicleNo}</span>
                      </td>
                      <td className="nowrap">{row.pumpName}</td>
                      <td className="num">{fmtNumber(row.quantity)}</td>
                      <td className="num">{money(row.ratePerLitre)}</td>
                      <td className="num">
                        <span className="strong">{money(row.totalAmount)}</span>
                      </td>
                      <td className="num">
                        <span className="money plus">{money(row.paidAmount)}</span>
                        <div className="sub">
                          {row.paymentCount} payment{row.paymentCount === 1 ? "" : "s"}
                        </div>
                      </td>
                      <td className="num">
                        <span className={row.remainingBalance ? "money minus" : "money"}>
                          {money(row.remainingBalance)}
                        </span>
                      </td>
                      <td>
                        <StatusBadge status={row.status} label={row.status} />
                      </td>
                      <td className="comments-cell" title={row.comments || ""}>
                        {row.comments || "—"}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            className="icon-action blue"
                            type="button"
                            title="Payment history"
                            aria-label="Payment history"
                            onClick={() => openHistory(row)}
                          >
                            <Icon name="history" />
                          </button>
                          {canWrite && row.remainingBalance > 0 ? (
                            <button
                              className="icon-action green"
                              type="button"
                              title="Add payment"
                              aria-label="Add payment"
                              onClick={() => openPayment(row)}
                            >
                              <Icon name="plus" />
                            </button>
                          ) : null}
                          {canWrite ? (
                            <button
                              className="icon-action blue"
                              type="button"
                              title="Edit purchase"
                              aria-label="Edit purchase"
                              onClick={() => openEditPurchase(row)}
                            >
                              <Icon name="pencil" />
                            </button>
                          ) : null}
                          {canWrite ? (
                            <button
                              className="icon-action red"
                              type="button"
                              title="Delete purchase"
                              aria-label="Delete purchase"
                              disabled={busyId === row.id}
                              onClick={() => deletePurchase(row)}
                            >
                              {busyId === row.id ? <Spinner small /> : <Icon name="trash-2" />}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={12}>
                      <EmptyState
                        icon="fuel"
                        title="No diesel purchases found"
                        message="Try different filters, or add a new diesel purchase to start the ledger."
                        action={
                          canWrite ? (
                            <button className="btn btn-primary btn-sm" type="button" onClick={openAddPurchase}>
                              <Icon name="plus" /> Add first purchase
                            </button>
                          ) : null
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
              {purchases.length ? (
                <tfoot className="diesel-total-row">
                  <tr>
                    <td />
                    <td>Total</td>
                    <td colSpan={2} />
                    <td className="num">{fmtNumber(summary.totalLitres)} L</td>
                    <td className="num">—</td>
                    <td className="num">{money(summary.totalAmount)}</td>
                    <td className="num">{money(summary.paidAmount)}</td>
                    <td className="num">{money(summary.outstanding)}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{purchases.length}</strong> purchase
              {purchases.length === 1 ? "" : "s"}
            </span>
            <span>
              Outstanding:{" "}
              <strong style={{ color: "#b45309" }}>{money(summary.outstanding)}</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Diesel payment rules">
        <article className="card span-12">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="handshake" /> How Payment Status Works
              </div>
              <div className="card-sub">
                The status and remaining balance update automatically after every payment.
              </div>
            </div>
            <span className="badge badge-info">Automatic calculation</span>
          </div>
          <div className="card-body">
            <div className="scenario-grid">
              <div className="scenario-card">
                <div className="scenario-title">
                  <span className="scenario-dot pending" /> 1. Credit purchase
                </div>
                <div className="scenario-line">
                  <span>Payment recorded</span>
                  <strong>{money(0)}</strong>
                </div>
                <div className="scenario-line">
                  <span>Status</span>
                  <StatusBadge status="Pending" label="Pending" />
                </div>
                <p>Diesel is taken on credit. The full amount stays outstanding.</p>
              </div>
              <div className="scenario-card">
                <div className="scenario-title">
                  <span className="scenario-dot partial" /> 2. Partial payment
                </div>
                <div className="scenario-line">
                  <span>Payment recorded</span>
                  <strong>Some of the total</strong>
                </div>
                <div className="scenario-line">
                  <span>Status</span>
                  <StatusBadge status="Partially Paid" label="Partially Paid" />
                </div>
                <p>The remaining balance is the total amount minus the payments made.</p>
              </div>
              <div className="scenario-card">
                <div className="scenario-title">
                  <span className="scenario-dot paid" /> 3. Full payment
                </div>
                <div className="scenario-line">
                  <span>Payment recorded</span>
                  <strong>Full total</strong>
                </div>
                <div className="scenario-line">
                  <span>Status</span>
                  <StatusBadge status="Paid" label="Paid" />
                </div>
                <p>The remaining balance becomes zero and the purchase is fully settled.</p>
              </div>
            </div>
            <div className="form-note" style={{ marginTop: 14 }}>
              <Icon name="calculator" />
              <span>
                <strong>Total Amount</strong> = Diesel Quantity × Rate per Litre &nbsp;·&nbsp;{" "}
                <strong>Remaining Balance</strong> = Total Amount − Paid Amount.
              </span>
            </div>
          </div>
          <div className="card-foot">
            <span>Pump records stay separate by pump name and vehicle.</span>
            <span>All amounts in PKR</span>
          </div>
        </article>
      </section>

      <Modal
        open={purchaseModal.open}
        onClose={closePurchaseModal}
        title={purchaseModalTitle}
        subtitle="Enter the diesel quantity and rate — the total amount is calculated automatically."
        size="lg"
        footer={
          <>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={closePurchaseModal}
              disabled={purchaseSaving}
            >
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              form="dieselPurchaseForm"
              disabled={purchaseSaving}
            >
              {purchaseSaving ? <Spinner small /> : <Icon name="save" />}
              {purchaseSaving ? "Saving…" : "Save purchase"}
            </button>
          </>
        }
      >
        <form id="dieselPurchaseForm" onSubmit={savePurchase} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="dieselDate">
                Purchase date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="dieselDate"
                type="date"
                autoFocus
                value={purchaseForm.date}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, date: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dieselVehicleNo">
                Vehicle number <span className="req">*</span>
              </label>
              <input
                className="input"
                id="dieselVehicleNo"
                type="text"
                placeholder="e.g. TR-001"
                value={purchaseForm.vehicleNo}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, vehicleNo: event.target.value }))
                }
              />
            </div>
            <div className="field col-span-2">
              <label className="field-label" htmlFor="dieselPumpName">
                Pump name <span className="req">*</span>
              </label>
              <input
                className="input"
                id="dieselPumpName"
                type="text"
                placeholder="e.g. PSO Pump DHA"
                list="dieselPumpNames"
                value={purchaseForm.pumpName}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, pumpName: event.target.value }))
                }
              />
              <datalist id="dieselPumpNames">
                {(summary.pumps || []).map((pump) => (
                  <option value={pump} key={pump} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dieselQty">
                Diesel quantity (litres) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="dieselQty"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={purchaseForm.quantity}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, quantity: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dieselRate">
                Rate per litre (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="dieselRate"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={purchaseForm.ratePerLitre}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, ratePerLitre: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="dieselTotal">
                Total amount
              </label>
              <input
                className="input"
                id="dieselTotal"
                type="text"
                readOnly
                value={money(purchaseTotal)}
              />
            </div>
            {!purchaseModal.record ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="dieselPaidNow">
                    Paid now (optional)
                  </label>
                  <input
                    className="input"
                    id="dieselPaidNow"
                    type="number"
                    min="0"
                    step="1"
                    placeholder="0"
                    value={purchaseForm.paidNow}
                    onChange={(event) =>
                      setPurchaseForm((value) => ({ ...value, paidNow: event.target.value }))
                    }
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="dieselPayMethod">
                    Payment method
                  </label>
                  <select
                    className="input"
                    id="dieselPayMethod"
                    value={purchaseForm.paymentMethod}
                    disabled={paidNow <= 0}
                    onChange={(event) =>
                      setPurchaseForm((value) => ({ ...value, paymentMethod: event.target.value }))
                    }
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>
              </>
            ) : null}
            <div className="field col-span-2">
              <label className="field-label" htmlFor="dieselComments">
                Comments / description
              </label>
              <input
                className="input"
                id="dieselComments"
                type="text"
                placeholder="e.g. Diesel on credit, payment pending"
                value={purchaseForm.comments}
                onChange={(event) =>
                  setPurchaseForm((value) => ({ ...value, comments: event.target.value }))
                }
              />
            </div>
            <div className="col-span-2">
              <div className="calc-strip">
                <span>
                  <Icon name="calculator" size={13} /> Quantity × rate per litre
                </span>
                <strong>{money(purchaseTotal)}</strong>
              </div>
            </div>
            {!purchaseModal.record ? (
              <div className="col-span-2">
                <div className="calc-strip">
                  <span>
                    <Icon name="wallet" size={13} /> Balance after amount paid now
                  </span>
                  <strong>{money(paidNowRemaining)}</strong>
                </div>
              </div>
            ) : purchaseModal.record.paymentCount > 0 ? (
              <div className="col-span-2">
                <div className="form-note">
                  <Icon name="info" />
                  <span>
                    This purchase already has {purchaseModal.record.paymentCount} payment
                    {purchaseModal.record.paymentCount === 1 ? "" : "s"} totaling{" "}
                    <strong>{money(purchaseModal.record.paidAmount)}</strong>. The total cannot be
                    reduced below the paid amount.
                  </span>
                </div>
              </div>
            ) : null}
            {purchaseError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {purchaseError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>

      <Modal
        open={paymentModal.open}
        onClose={closePaymentModal}
        title={paymentModal.mode === "history" ? "Diesel payment history" : "Record diesel payment"}
        subtitle={
          paymentRecord
            ? `${paymentRecord.vehicleNo} · ${paymentRecord.pumpName} · ${money(paymentRecord.totalAmount)}`
            : ""
        }
        footer={
          paymentModal.mode === "pay" && paymentRecord?.remainingBalance > 0 ? (
            <>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={closePaymentModal}
                disabled={paymentSaving}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                form="dieselPaymentForm"
                disabled={paymentSaving}
              >
                {paymentSaving ? <Spinner small /> : <Icon name="save" />}
                {paymentSaving ? "Saving…" : "Save payment"}
              </button>
            </>
          ) : (
            <button className="btn btn-secondary" type="button" onClick={closePaymentModal}>
              Close
            </button>
          )
        }
      >
        {paymentRecord ? (
          <>
            <div className="mini-stats" style={{ marginBottom: 16 }}>
              <div className="mini-stat">
                <span>Total Amount</span>
                <strong>{money(paymentRecord.totalAmount)}</strong>
              </div>
              <div className="mini-stat">
                <span>Paid Amount</span>
                <strong>{money(paymentRecord.paidAmount)}</strong>
              </div>
              <div className="mini-stat">
                <span>Remaining Balance</span>
                <strong>{money(paymentRecord.remainingBalance)}</strong>
              </div>
            </div>

            {paymentModal.mode === "pay" ? (
              paymentRecord.remainingBalance > 0 ? (
              <form id="dieselPaymentForm" onSubmit={savePayment} noValidate>
                <div className="form-grid">
                  <div className="field">
                    <label className="field-label" htmlFor="dieselPayDate">
                      Payment date <span className="req">*</span>
                    </label>
                    <input
                      className="input"
                      id="dieselPayDate"
                      type="date"
                      value={paymentForm.date}
                      onChange={(event) =>
                        setPaymentForm((value) => ({ ...value, date: event.target.value }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="dieselPayAmount">
                      Payment amount (PKR) <span className="req">*</span>
                    </label>
                    <input
                      className="input"
                      id="dieselPayAmount"
                      type="number"
                      min="1"
                      step="1"
                      max={paymentRecord.remainingBalance}
                      value={paymentForm.amount}
                      onChange={(event) =>
                        setPaymentForm((value) => ({ ...value, amount: event.target.value }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="dieselPayMethod">
                      Paid via
                    </label>
                    <select
                      className="input"
                      id="dieselPayMethod"
                      value={paymentForm.method}
                      onChange={(event) =>
                        setPaymentForm((value) => ({ ...value, method: event.target.value }))
                      }
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank">Bank</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="dieselPayNote">
                      Note (optional)
                    </label>
                    <input
                      className="input"
                      id="dieselPayNote"
                      type="text"
                      placeholder="e.g. Paid by bank transfer"
                      value={paymentForm.note}
                      onChange={(event) =>
                        setPaymentForm((value) => ({ ...value, note: event.target.value }))
                      }
                    />
                  </div>
                  <div className="col-span-2">
                    <div className="calc-strip">
                      <span>
                        <Icon name="calculator" size={13} /> Balance after this payment
                      </span>
                      <strong>{money(paymentRemainingAfter)}</strong>
                    </div>
                  </div>
                  {paymentError ? (
                    <div className="col-span-2 form-error">
                      <Icon name="circle-alert" /> {paymentError}
                    </div>
                  ) : null}
                </div>
              </form>
              ) : (
                <div className="form-note" style={{ marginBottom: 16 }}>
                  <Icon name="circle-check-big" />
                  <span>This purchase is fully paid. No further balance is outstanding.</span>
                </div>
              )
            ) : null}

            <div className="payment-history">
              <div className="payment-history-head">
                <span>
                  <Icon name="history" /> Payment history
                </span>
                <span className="badge badge-info">
                  {paymentRecord.payments?.length || 0} payment
                  {(paymentRecord.payments?.length || 0) === 1 ? "" : "s"}
                </span>
              </div>
              {paymentRecord.payments?.length ? (
                paymentRecord.payments.map((payment) => (
                  <div className="payment-history-row" key={payment.id}>
                    <span
                      className="stat-icon tone-green"
                      style={{ width: 32, height: 32, borderRadius: 9 }}
                    >
                      <Icon name="banknote" style={{ width: 14, height: 14 }} />
                    </span>
                    <div className="payment-history-main">
                      <div className="payment-history-amount">{money(payment.amount)}</div>
                      <div className="payment-history-meta">
                        {dateLong(payment.date)} · {payment.method}
                        {payment.note ? ` · ${payment.note}` : ""}
                      </div>
                    </div>
                    {canWrite ? (
                      <button
                        className="icon-action red"
                        type="button"
                        title="Remove payment"
                        aria-label="Remove payment"
                        disabled={paymentBusyId === payment.id}
                        onClick={() => removePayment(payment)}
                      >
                        {paymentBusyId === payment.id ? <Spinner small /> : <Icon name="trash-2" />}
                      </button>
                    ) : null}
                  </div>
                ))
              ) : (
                <EmptyState
                  icon="history"
                  title="No payments recorded"
                  message="Payments added to this purchase will appear here."
                />
              )}
            </div>
          </>
        ) : null}
      </Modal>
    </>
  );
}
