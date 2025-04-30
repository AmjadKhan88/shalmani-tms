import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  dateInput,
  dateLong,
  dateShort,
  downloadCsv,
  errorText,
  money,
  monthKeyNow,
  monthLabel,
  notifyDataChanged,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { StatusBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const emptyForm = () => ({
  date: todayInput(),
  item: "",
  description: "",
  vehicle: "",
  buyer: "",
  qty: "1",
  unitPrice: "",
  status: "Paid",
});

export function SparePartsPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const loaded = useRef(false);

  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);

  const [modal, setModal] = useState({ open: false, record: null });
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.spares.list();
      setRecords(response.data);
    } catch (requestError) {
      setError(errorText(requestError, "Could not load spare parts."));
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
        qty: Number(row.qty) || 0,
        unitPrice: Number(row.unitPrice) || 0,
        total: Number(row.total) || (Number(row.qty) || 0) * (Number(row.unitPrice) || 0),
      })),
    [records]
  );

  const pendingRows = rows.filter((row) => row.status === "Pending");
  const monthRows = rows.filter((row) => dateInput(row.date).startsWith(monthKeyNow()));
  const total = rows.reduce((sumValue, row) => sumValue + row.total, 0);
  const pendingTotal = pendingRows.reduce((sumValue, row) => sumValue + row.total, 0);
  const monthTotal = monthRows.reduce((sumValue, row) => sumValue + row.total, 0);
  const vehicles = new Set(rows.map((row) => row.vehicle)).size;
  const buyers = new Set(rows.map((row) => row.buyer)).size;

  const filteredRows = useMemo(() => {
    const search = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (filter === "pending" && row.status !== "Pending") return false;
        if (filter === "paid" && row.status !== "Paid") return false;
        if (!search) return true;
        return [row.item, row.description, row.vehicle, row.buyer]
          .join(" ")
          .toLowerCase()
          .includes(search);
      })
      .sort(
        (a, b) =>
          String(b.date).localeCompare(String(a.date)) ||
          String(b.createdAt).localeCompare(String(a.createdAt))
      );
  }, [rows, query, filter]);

  const filteredTotal = filteredRows.reduce((sumValue, row) => sumValue + row.total, 0);

  const itemGroups = useMemo(() => {
    const groups = new Map();
    rows.forEach((row) => {
      if (!groups.has(row.item)) groups.set(row.item, { item: row.item, amount: 0, count: 0 });
      const group = groups.get(row.item);
      group.amount += row.total;
      group.count += 1;
    });
    return Array.from(groups.values()).sort((a, b) => b.amount - a.amount);
  }, [rows]);

  const topItems = itemGroups.slice(0, 5);
  const maxItemAmount = Math.max(...topItems.map((item) => item.amount), 1);

  const vehicleGroups = useMemo(() => {
    const groups = new Map();
    rows.forEach((row) => {
      if (!groups.has(row.vehicle)) {
        groups.set(row.vehicle, { vehicle: row.vehicle, amount: 0, count: 0, pending: 0 });
      }
      const group = groups.get(row.vehicle);
      group.amount += row.total;
      group.count += 1;
      if (row.status === "Pending") group.pending += row.total;
    });
    return Array.from(groups.values()).sort((a, b) => b.amount - a.amount);
  }, [rows]);

  const topVehicles = vehicleGroups.slice(0, 5);
  const pendingVehicles = vehicleGroups.filter((group) => group.pending > 0).length;
  const latest = rows
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];

  const formPreview = useMemo(() => {
    const qty = Math.max(0, Number(form.qty) || 0);
    const unitPrice = Math.max(0, Number(form.unitPrice) || 0);
    return { qty, unitPrice, total: qty * unitPrice };
  }, [form.qty, form.unitPrice]);

  const openAdd = () => {
    setForm(emptyForm());
    setFormError("");
    setModal({ open: true, record: null });
  };

  const openEdit = (record) => {
    setForm({
      date: dateInput(record.date) || todayInput(),
      item: record.item || "",
      description: record.description || "",
      vehicle: record.vehicle || "",
      buyer: record.buyer || "",
      qty: String(record.qty ?? 1),
      unitPrice: String(record.unitPrice ?? ""),
      status: record.status || "Paid",
    });
    setFormError("");
    setModal({ open: true, record });
  };

  const closeModal = () => {
    if (saving) return;
    setModal({ open: false, record: null });
    setFormError("");
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    setFormError("");
    const item = form.item.trim();
    const vehicle = form.vehicle.trim();
    const buyer = form.buyer.trim();
    const qty = Math.max(1, Math.round(Number(form.qty) || 1));
    const unitPrice = Math.round(Number(form.unitPrice) || 0);

    if (!item || !vehicle || !buyer) {
      setFormError("Complete the item, vehicle and buyer fields.");
      return;
    }
    if (qty <= 0 || unitPrice <= 0) {
      setFormError("Quantity and unit price must be greater than zero.");
      return;
    }
    if (!form.date) {
      setFormError("Choose the purchase date.");
      return;
    }

    const payload = {
      date: form.date,
      item,
      description: form.description.trim() || undefined,
      vehicle,
      buyer,
      qty,
      unitPrice,
      status: form.status,
    };

    setSaving(true);
    try {
      if (modal.record) {
        await api.spares.update(modal.record.id, payload);
        toast("Purchase updated", "success", `${item} · ${vehicle}`);
      } else {
        await api.spares.create(payload);
        toast("Purchase recorded", "success", `${item} · ${vehicle}`);
      }
      setModal({ open: false, record: null });
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setFormError(errorText(requestError, "Could not save this purchase."));
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async (record) => {
    setBusyId(record.id);
    try {
      await api.spares.update(record.id, { status: "Paid" });
      toast("Marked as paid", "success", `${record.item} · ${record.vehicle}`);
      notifyDataChanged();
      await load();
    } catch (requestError) {
      toast("Could not update purchase", "error", errorText(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const deleteRecord = async (record) => {
    const ok = await confirm({
      title: "Delete spare-part purchase?",
      message: (
        <>
          This will remove <strong>{record.item}</strong> for <strong>{record.vehicle}</strong> from the
          purchase list.
        </>
      ),
      confirmLabel: "Delete purchase",
    });
    if (!ok) return;
    setBusyId(record.id);
    try {
      await api.spares.remove(record.id);
      toast("Purchase deleted", "success", record.item);
      notifyDataChanged();
      await load();
    } catch (requestError) {
      toast("Could not delete purchase", "error", errorText(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const list = rows.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    downloadCsv(
      `geo-shalmani-spare-parts-${todayInput()}.csv`,
      ["Date", "Item", "Description", "Vehicle", "Buyer", "Quantity", "Unit price", "Total price", "Status"],
      list.map((row) => [
        dateInput(row.date),
        row.item,
        row.description,
        row.vehicle,
        row.buyer,
        row.qty,
        row.unitPrice,
        row.total,
        row.status,
      ])
    );
    toast("CSV exported", "success", "Spare-part purchases have been downloaded.");
  };

  if (loading) return <PageLoading label="Loading spare-part purchases…" />;
  if (error) return <PageError message={error} onRetry={load} />;

  const monthName = monthLabel(monthKeyNow()).split(" ")[0];
  const modalTitle = modal.record ? "Edit spare-part purchase" : "Record spare-part purchase";

  return (
    <>
      <PageHero
        kicker="Module 02 · Fleet expenses"
        title="Vehicle Spare Parts"
        sub="Record every spare-part purchase by vehicle and buyer. Quantity × unit price is calculated for you."
        icon="wrench"
        actions={
          <>
            <button className="btn btn-glass no-print" type="button" onClick={exportCsv}>
              <Icon name="download" /> Export CSV
            </button>
            {canWrite ? (
              <button className="btn btn-white" type="button" onClick={openAdd}>
                <Icon name="plus" /> Record purchase
              </button>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Spare parts summary">
        <StatCard
          icon="wrench"
          tone="blue"
          trend={
            <>
              <Icon name="receipt" /> All time
            </>
          }
          trendTone="neutral"
          value={money(total)}
          label="Total spare-part spend"
          footIcon="files"
          foot={`${rows.length} purchases across ${vehicles} vehicles`}
        />
        <StatCard
          icon="hourglass"
          tone="amber"
          trend={
            <>
              <Icon name="clock-3" /> Unpaid
            </>
          }
          trendTone="warn"
          value={money(pendingTotal)}
          label="Pending payments"
          footIcon="shopping-cart"
          foot={`${pendingRows.length} record${pendingRows.length === 1 ? "" : "s"} awaiting payment`}
        />
        <StatCard
          icon="calendar-days"
          tone="violet"
          trend={
            <>
              <Icon name="arrow-down-right" /> {monthName}
            </>
          }
          trendTone="neutral"
          value={money(monthTotal)}
          label="Purchases this month"
          footIcon="list-checks"
          foot={`${monthRows.length} purchases in ${monthName}`}
        />
        <StatCard
          icon="truck"
          tone="green"
          trend={
            <>
              <Icon name="check" /> Serviced
            </>
          }
          value={vehicles}
          label="Vehicles covered"
          footIcon="users"
          foot={`${buyers} buyers / suppliers involved`}
        />
      </section>

      <section className="section-grid" aria-label="Spare part purchases">
        <div className="table-shell">
          <div className="table-toolbar">
            <div className="search-field">
              <Icon name="search" className="search-ic" />
              <input
                type="text"
                placeholder="Search item, vehicle or buyer…"
                autoComplete="off"
                aria-label="Search spare parts"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="filter-select"
              aria-label="Filter spare parts by status"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option value="all">All payments</option>
              <option value="pending">Pending only</option>
              <option value="paid">Paid</option>
            </select>
            <span className="toolbar-note">
              <Icon name="calculator" /> Total price = quantity × unit price
            </span>
          </div>
          <div className="table-scroll">
            <table className="tms-table">
              <thead>
                <tr>
                  <th>Item &amp; description</th>
                  <th>Vehicle</th>
                  <th>Buyer</th>
                  <th className="num">Qty</th>
                  <th className="num">Unit price</th>
                  <th className="num">Total price</th>
                  <th>Date</th>
                  <th>Status</th>
                  {canWrite ? <th style={{ textAlign: "right" }}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length ? (
                  filteredRows.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <div className="cell-person">
                          <span
                            className="stat-icon tone-sky"
                            style={{ width: 32, height: 32, borderRadius: 9 }}
                          >
                            <Icon name="wrench" style={{ width: 14, height: 14 }} />
                          </span>
                          <div className="cell-main">
                            <div className="cell-name">{row.item}</div>
                            <div className="cell-sub">{row.description || ""}</div>
                          </div>
                        </div>
                      </td>
                      <td className="nowrap">
                        <span style={{ fontWeight: 700, color: "#1e293b" }}>{row.vehicle}</span>
                      </td>
                      <td className="nowrap">
                        <div style={{ fontWeight: 600 }}>{row.buyer}</div>
                        <div className="sub">Buyer</div>
                      </td>
                      <td className="num">{row.qty}</td>
                      <td className="num">{money(row.unitPrice)}</td>
                      <td className="num">
                        <span className="strong">{money(row.total)}</span>
                      </td>
                      <td className="nowrap">
                        {dateShort(row.date)}
                        <div className="sub">{dateInput(row.date).slice(0, 4)}</div>
                      </td>
                      <td>
                        <StatusBadge status={row.status} />
                      </td>
                      {canWrite ? (
                        <td>
                          <div className="row-actions">
                            {row.status === "Pending" ? (
                              <button
                                className="icon-action green"
                                type="button"
                                title="Mark as paid"
                                aria-label="Mark as paid"
                                disabled={busyId === row.id}
                                onClick={() => markPaid(row)}
                              >
                                {busyId === row.id ? <Spinner small /> : <Icon name="check" />}
                              </button>
                            ) : null}
                            <button
                              className="icon-action blue"
                              type="button"
                              title="Edit purchase"
                              aria-label="Edit purchase"
                              onClick={() => openEdit(row)}
                            >
                              <Icon name="pencil" />
                            </button>
                            <button
                              className="icon-action red"
                              type="button"
                              title="Delete purchase"
                              aria-label="Delete purchase"
                              disabled={busyId === row.id}
                              onClick={() => deleteRecord(row)}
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
                    <td colSpan={canWrite ? 9 : 8}>
                      <EmptyState
                        icon="package-x"
                        title="No matching spare-part records"
                        message="Try a different item, vehicle, buyer or payment status."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{filteredRows.length}</strong> of <strong>{rows.length}</strong> purchases
            </span>
            <span>
              Filtered total: <strong style={{ color: "#1e293b" }}>{money(filteredTotal)}</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Spare part insights">
        <article className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="package-search" /> Spend by item
              </div>
              <div className="card-sub">Which parts cost the most</div>
            </div>
            <span className="badge badge-info">Top 5</span>
          </div>
          <div className="card-body">
            {topItems.length ? (
              topItems.map((item, index) => (
                <div className="spend-row" key={item.item}>
                  <div className="spend-top">
                    <div className="spend-left">
                      <span className="stat-icon tone-sky spend-ic">
                        <Icon name="package" style={{ width: 13, height: 13 }} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div className="list-name">{item.item}</div>
                        <div className="list-sub">
                          {item.count} purchase{item.count === 1 ? "" : "s"}
                        </div>
                      </div>
                    </div>
                    <strong className="list-value">{money(item.amount)}</strong>
                  </div>
                  <div
                    className="progress"
                    style={{
                      marginTop: 8,
                      height: 6,
                      marginBottom: index === topItems.length - 1 ? 2 : 12,
                    }}
                  >
                    <span style={{ width: `${Math.max(4, (item.amount / maxItemAmount) * 100).toFixed(0)}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                icon="package"
                title="No purchases yet"
                message="Record a purchase to see item spending here."
              />
            )}
          </div>
          <div className="card-foot">
            <span>
              Parts recorded: <strong style={{ color: "#52657e" }}>{itemGroups.length}</strong>
            </span>
            <span>All amounts include quantity</span>
          </div>
        </article>

        <article className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="truck" /> Vehicles by spare-part spend
              </div>
              <div className="card-sub">Where the workshop money is going</div>
            </div>
            <span className="badge badge-pending">{pendingRows.length} pending</span>
          </div>
          <div className="card-body">
            {topVehicles.length ? (
              topVehicles.map((item, index) => (
                <div className="list-row" key={item.vehicle}>
                  <span className={`list-rank ${index === 0 ? "top" : ""}`}>{index + 1}</span>
                  <span className="stat-icon tone-sky spend-ic" style={{ width: 30, height: 30, borderRadius: 9 }}>
                    <Icon name="truck" style={{ width: 14, height: 14 }} />
                  </span>
                  <div className="list-main">
                    <div className="list-name">{item.vehicle}</div>
                    <div className="list-sub">
                      {item.count} purchase{item.count === 1 ? "" : "s"}
                      {item.pending ? ` · ${money(item.pending)} pending` : " · fully paid"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="list-value">{money(item.amount)}</div>
                    <div className="list-sub">total spend</div>
                  </div>
                </div>
              ))
            ) : (
              <EmptyState
                icon="truck"
                title="No vehicle records yet"
                message="Spare-part spending by vehicle will appear here."
              />
            )}
          </div>
          <div className="card-foot">
            <span>
              Pending across <strong style={{ color: "#b45309" }}>{pendingVehicles}</strong> vehicles
            </span>
            <span>
              Latest purchase: <strong style={{ color: "#52657e" }}>{latest ? dateLong(latest.date) : "—"}</strong>
            </span>
          </div>
        </article>
      </section>

      <Modal
        open={modal.open}
        onClose={closeModal}
        title={modalTitle}
        subtitle="Enter quantity and unit price — the total is calculated automatically."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeModal} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="spareForm" disabled={saving}>
              {saving ? <Spinner small /> : <Icon name="save" />}
              {saving ? "Saving…" : "Save purchase"}
            </button>
          </>
        }
      >
        <form id="spareForm" onSubmit={saveRecord} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="spDate">
                Purchase date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spDate"
                type="date"
                autoFocus
                value={form.date}
                onChange={(event) => setForm((value) => ({ ...value, date: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spItem">
                Item <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spItem"
                type="text"
                placeholder="e.g. Engine Oil"
                value={form.item}
                onChange={(event) => setForm((value) => ({ ...value, item: event.target.value }))}
              />
            </div>
            <div className="field col-span-2">
              <label className="field-label" htmlFor="spDescription">
                Description
              </label>
              <input
                className="input"
                id="spDescription"
                type="text"
                placeholder="e.g. 15W-40 diesel engine oil — 5 litre"
                value={form.description}
                onChange={(event) => setForm((value) => ({ ...value, description: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spVehicle">
                Vehicle number <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spVehicle"
                type="text"
                placeholder="e.g. TLQ-471"
                value={form.vehicle}
                onChange={(event) => setForm((value) => ({ ...value, vehicle: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spBuyer">
                Buyer / supplier <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spBuyer"
                type="text"
                placeholder="e.g. Ali Raza"
                value={form.buyer}
                onChange={(event) => setForm((value) => ({ ...value, buyer: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spQty">
                Quantity <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spQty"
                type="number"
                min="1"
                step="1"
                value={form.qty}
                onChange={(event) => setForm((value) => ({ ...value, qty: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spUnit">
                Unit price (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="spUnit"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={form.unitPrice}
                onChange={(event) => setForm((value) => ({ ...value, unitPrice: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="spStatus">
                Payment status
              </label>
              <select
                className="input"
                id="spStatus"
                value={form.status}
                onChange={(event) => setForm((value) => ({ ...value, status: event.target.value }))}
              >
                <option>Paid</option>
                <option>Pending</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label">Total price</label>
              <input className="input" type="text" value={money(formPreview.total)} readOnly />
            </div>
            <div className="col-span-2">
              <div className="calc-strip">
                <span>
                  <Icon name="calculator" size={13} /> Quantity × unit price
                </span>
                <strong>{money(formPreview.total)}</strong>
              </div>
            </div>
            {formError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {formError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>
    </>
  );
}
