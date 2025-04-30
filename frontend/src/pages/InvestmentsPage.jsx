import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  compactMoney,
  dateInput,
  dateLong,
  dateShort,
  downloadCsv,
  errorText,
  money,
  notifyDataChanged,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { MethodBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { ChartCanvas } from "../components/ChartCanvas.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const CATEGORY_STYLES = {
  "Vehicle Purchase": { badge: "badge-info", color: "#2B7FFF" },
  "Cement Advance": { badge: "badge-pending", color: "#F59E0B" },
  "Land & Property": { badge: "badge-violet", color: "#8B5CF6" },
  "Office & Setup": { badge: "badge-method", color: "#0E7490" },
  "Vehicle Repair": { badge: "badge-overdue", color: "#F43F5E" },
  Equipment: { badge: "badge-paid", color: "#10B981" },
  Other: { badge: "badge-stopped", color: "#64748B" },
};

const CATEGORIES = Object.keys(CATEGORY_STYLES);

function styleFor(category) {
  return CATEGORY_STYLES[category] || CATEGORY_STYLES.Other;
}

const emptyForm = (accountId = "") => ({
  date: todayInput(),
  title: "",
  category: "Vehicle Purchase",
  amount: "",
  method: "Bank Transfer",
  bankAccountId: accountId,
  description: "",
});

export function InvestmentsPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const loaded = useRef(false);

  const [investments, setInvestments] = useState([]);
  const [banks, setBanks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);

  const [modal, setModal] = useState({ open: false, record: null });
  const [form, setForm] = useState(() => emptyForm());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [investmentResponse, bankResponse] = await Promise.all([
        api.investments.list(),
        api.banks.list(),
      ]);
      setInvestments(investmentResponse.data);
      setBanks(bankResponse.data);
    } catch (requestError) {
      setError(errorText(requestError, "Could not load investments."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  const bankById = useMemo(() => new Map(banks.map((bank) => [bank.id, bank])), [banks]);

  const rows = useMemo(
    () =>
      investments.map((row) => ({
        ...row,
        amount: Number(row.amount) || 0,
        bank: bankById.get(row.bankAccountId) || null,
      })),
    [investments, bankById]
  );

  const totals = useMemo(() => {
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    const vehiclesRows = rows.filter((row) => row.category === "Vehicle Purchase");
    const cementRows = rows.filter((row) => row.category === "Cement Advance");
    const cash = rows.filter((row) => row.method === "Cash").reduce((sum, row) => sum + row.amount, 0);
    const thisMonth = rows
      .filter((row) => dateInput(row.date).startsWith(todayInput().slice(0, 7)))
      .reduce((sum, row) => sum + row.amount, 0);
    return {
      total,
      vehicles: vehiclesRows.reduce((sum, row) => sum + row.amount, 0),
      vehicleCount: vehiclesRows.length,
      cement: cementRows.reduce((sum, row) => sum + row.amount, 0),
      cementCount: cementRows.length,
      cash,
      bank: total - cash,
      thisMonth,
    };
  }, [rows]);

  const categories = useMemo(() => {
    const groups = new Map();
    rows.forEach((row) => {
      if (!groups.has(row.category)) groups.set(row.category, { category: row.category, amount: 0, count: 0 });
      const group = groups.get(row.category);
      group.amount += row.amount;
      group.count += 1;
    });
    return Array.from(groups.values()).sort((a, b) => b.amount - a.amount);
  }, [rows]);

  const largestCategory = categories[0];
  const totalForPercent = totals.total || 1;

  const filteredRows = useMemo(() => {
    const search = query.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (categoryFilter !== "all" && row.category !== categoryFilter) return false;
        if (!search) return true;
        return [row.title, row.description, row.category, row.method, row.bank?.name || "", String(row.amount)]
          .join(" ")
          .toLowerCase()
          .includes(search);
      })
      .sort(
        (a, b) => String(b.date).localeCompare(String(a.date)) || b.amount - a.amount
      );
  }, [rows, query, categoryFilter]);

  const filteredTotal = filteredRows.reduce((sum, row) => sum + row.amount, 0);

  const chartData = useMemo(
    () => ({
      labels: categories.map((item) => item.category),
      datasets: [
        {
          data: categories.map((item) => item.amount),
          backgroundColor: categories.map((item) => styleFor(item.category).color),
          borderWidth: 0,
          hoverOffset: 5,
        },
      ],
    }),
    [categories]
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: "70%",
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#0A2547",
          bodyFont: { size: 10.5, weight: "700" },
          padding: 9,
          cornerRadius: 8,
          displayColors: false,
          callbacks: {
            label: (context) =>
              ` ${money(context.parsed)} · ${((context.parsed / totalForPercent) * 100).toFixed(1)}%`,
          },
        },
      },
    }),
    [totalForPercent]
  );

  const largest = rows.slice().sort((a, b) => b.amount - a.amount).slice(0, 5);

  const openAdd = () => {
    setForm(emptyForm(banks[0]?.id || ""));
    setFormError("");
    setModal({ open: true, record: null });
  };

  const openEdit = (record) => {
    setForm({
      date: dateInput(record.date) || todayInput(),
      title: record.title || "",
      category: record.category || "Other",
      amount: String(record.amount),
      method: record.method || "Bank Transfer",
      bankAccountId: record.bankAccountId || "",
      description: record.description || "",
    });
    setFormError("");
    setModal({ open: true, record });
  };

  const closeModal = () => {
    if (saving) return;
    setModal({ open: false, record: null });
    setFormError("");
  };

  const changeMethod = (method) => {
    setForm((value) => ({
      ...value,
      method,
      bankAccountId:
        method === "Cash" ? "" : value.bankAccountId || banks[0]?.id || "",
    }));
  };

  const saveInvestment = async (event) => {
    event.preventDefault();
    setFormError("");
    const title = form.title.trim();
    const amount = Math.round(Number(form.amount) || 0);
    if (!title) {
      setFormError("Enter a title for this investment.");
      return;
    }
    if (amount <= 0) {
      setFormError("Amount must be greater than zero.");
      return;
    }
    if (!form.date) {
      setFormError("Choose the investment date.");
      return;
    }

    const payload = {
      date: form.date,
      title,
      description: form.description.trim() || undefined,
      category: form.category,
      amount,
      method: form.method,
      bankAccountId: form.method === "Cash" ? undefined : form.bankAccountId || undefined,
    };

    setSaving(true);
    try {
      if (modal.record) {
        await api.investments.update(modal.record.id, payload);
        toast("Investment updated", "success", `${title} · ${money(amount)}`);
      } else {
        await api.investments.create(payload);
        toast("Investment added", "success", `${title} · ${money(amount)}`);
      }
      setModal({ open: false, record: null });
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setFormError(errorText(requestError, "Could not save this investment."));
    } finally {
      setSaving(false);
    }
  };

  const deleteInvestment = async (record) => {
    const ok = await confirm({
      title: "Delete investment?",
      message: (
        <>
          This will remove <strong>{record.title}</strong> ({money(record.amount)}) from the investment
          total. It remains available in the audit history.
        </>
      ),
      confirmLabel: "Delete investment",
    });
    if (!ok) return;
    setBusyId(record.id);
    try {
      await api.investments.remove(record.id, "Deleted from investments interface");
      toast("Investment deleted", "success", record.title);
      notifyDataChanged();
      await load();
    } catch (requestError) {
      toast("Could not delete investment", "error", errorText(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const list = rows.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    downloadCsv(
      `geo-shalmani-investments-${todayInput()}.csv`,
      ["Date", "Title", "Description", "Category", "Amount", "Method", "Bank account"],
      list.map((row) => [
        dateInput(row.date),
        row.title,
        row.description || "",
        row.category,
        row.amount,
        row.method,
        row.bank?.name || "—",
      ])
    );
    toast("CSV exported", "success", "Investments have been downloaded.");
  };

  if (loading) return <PageLoading label="Loading investments…" />;
  if (error) return <PageError message={error} onRetry={load} />;

  const modalTitle = modal.record ? "Edit investment" : "Add investment";

  return (
    <>
      <PageHero
        kicker="Module 04 · Capital"
        title="Total Investment"
        sub="A clean record of every rupee invested in vehicles, cement advances, land, repairs and equipment."
        icon="trending-up"
        actions={
          <>
            <span className="hero-chip">
              <Icon name="trending-up" /> <span>Total invested</span>{" "}
              <strong style={{ color: "#fff" }}>{money(totals.total)}</strong>
            </span>
            <button className="btn btn-glass no-print" type="button" onClick={exportCsv}>
              <Icon name="download" /> Export CSV
            </button>
            {canWrite ? (
              <button className="btn btn-white" type="button" onClick={openAdd}>
                <Icon name="plus" /> Add investment
              </button>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Investment summary">
        <StatCard
          icon="wallet-cards"
          tone="violet"
          trend={
            <>
              <Icon name="arrow-up-right" /> All time
            </>
          }
          value={money(totals.total)}
          label="Total investment"
          footIcon="plus-circle"
          foot={`+ ${money(totals.thisMonth)} added this month`}
        />
        <StatCard
          icon="truck"
          tone="blue"
          trend={
            <>
              <Icon name="badge-check" /> Fleet
            </>
          }
          trendTone="neutral"
          value={money(totals.vehicles)}
          label="Vehicle purchases"
          footIcon="car-front"
          foot={`${totals.vehicleCount} vehicle purchase records`}
        />
        <StatCard
          icon="layers"
          tone="amber"
          trend={
            <>
              <Icon name="factory" /> Advances
            </>
          }
          trendTone="warn"
          value={money(totals.cement)}
          label="Cement advances"
          footIcon="building-2"
          foot={`${totals.cementCount} advance payments to cement plants`}
        />
        <StatCard
          icon="banknote"
          tone="green"
          trend={
            <>
              <Icon name="split" /> Cash
            </>
          }
          trendTone="neutral"
          value={money(totals.cash)}
          label="Invested in cash"
          footIcon="landmark"
          foot={`Bank transfers: ${compactMoney(totals.bank)}`}
        />
      </section>

      <section className="section-grid" aria-label="Investment records">
        <div className="table-shell">
          <div className="table-toolbar">
            <div className="search-field">
              <Icon name="search" className="search-ic" />
              <input
                type="text"
                placeholder="Search investment title, description or account…"
                autoComplete="off"
                aria-label="Search investments"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <select
              className="filter-select"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value)}
            >
              <option value="all">All categories</option>
              {CATEGORIES.map((category) => (
                <option value={category} key={category}>
                  {category}
                </option>
              ))}
            </select>
            <span className="toolbar-note">
              <Icon name="sigma" /> Total updates automatically
            </span>
          </div>
          <div className="table-scroll">
            <table className="tms-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Investment</th>
                  <th>Category</th>
                  <th>Paid via</th>
                  <th className="num">Amount</th>
                  {canWrite ? <th style={{ textAlign: "right" }}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {filteredRows.length ? (
                  filteredRows.map((row) => (
                    <tr key={row.id}>
                      <td className="nowrap">
                        <div style={{ fontWeight: 650 }}>{dateShort(row.date)}</div>
                        <div className="sub">{dateInput(row.date).slice(0, 4)}</div>
                      </td>
                      <td>
                        <div className="cell-person">
                          <span
                            className="stat-icon tone-violet"
                            style={{ width: 32, height: 32, borderRadius: 9 }}
                          >
                            <Icon name="trending-up" style={{ width: 14, height: 14 }} />
                          </span>
                          <div className="cell-main">
                            <div className="cell-name">{row.title}</div>
                            <div className="cell-sub">{row.description || ""}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${styleFor(row.category).badge}`}>{row.category}</span>
                      </td>
                      <td className="nowrap">
                        <MethodBadge method={row.method} />
                        <div className="sub">{row.bank ? row.bank.name : "Cash payment"}</div>
                      </td>
                      <td className="num">
                        <span className="strong" style={{ color: "#1e293b" }}>
                          {money(row.amount)}
                        </span>
                      </td>
                      {canWrite ? (
                        <td>
                          <div className="row-actions">
                            <button
                              className="icon-action blue"
                              type="button"
                              title="Edit investment"
                              aria-label="Edit investment"
                              onClick={() => openEdit(row)}
                            >
                              <Icon name="pencil" />
                            </button>
                            <button
                              className="icon-action red"
                              type="button"
                              title="Delete investment"
                              aria-label="Delete investment"
                              disabled={busyId === row.id}
                              onClick={() => deleteInvestment(row)}
                            >
                              {busyId === row.id ? <Spinner small /> : <Icon name="trash-2" />}
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={canWrite ? 6 : 5}>
                      <EmptyState
                        icon="search-x"
                        title="No matching investments"
                        message="Try a different title, category or payment method."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{filteredRows.length}</strong> of <strong>{rows.length}</strong> investments
            </span>
            <span>
              Filtered total: <strong style={{ color: "#1e293b" }}>{money(filteredTotal)}</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Investment insights">
        <article className="card span-5">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="pie-chart" /> Investment by category
              </div>
              <div className="card-sub">How the total capital is distributed</div>
            </div>
            <span className="badge badge-violet">Live</span>
          </div>
          <div className="card-body">
            <div className="chart-box sm">
              <ChartCanvas type="doughnut" data={chartData} options={chartOptions} />
            </div>
            <div className="legend-list mt-3">
              {categories.map((item) => (
                <div className="legend-item" key={item.category}>
                  <span className="legend-dot" style={{ background: styleFor(item.category).color }} />
                  <span className="legend-label">
                    {item.category}{" "}
                    <span style={{ color: "#b3c0d1" }}>
                      ({((item.amount / totalForPercent) * 100).toFixed(1)}%)
                    </span>
                  </span>
                  <strong>{money(item.amount)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="card-foot">
            <span>
              Largest category:{" "}
              <strong style={{ color: "#1e293b" }}>
                {largestCategory
                  ? `${largestCategory.category} · ${((largestCategory.amount / totalForPercent) * 100).toFixed(0)}%`
                  : "—"}
              </strong>
            </span>
            <span>
              <strong style={{ color: "#52657e" }}>{categories.length}</strong> categories
            </span>
          </div>
        </article>

        <article className="card span-7">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="list-ordered" /> Largest investments
              </div>
              <div className="card-sub">The biggest capital commitments on record</div>
            </div>
            <span className="badge badge-info">Top 5</span>
          </div>
          <div className="card-body">
            {largest.length ? (
              largest.map((row, index) => (
                <div className="list-row" key={row.id}>
                  <span className={`list-rank ${index === 0 ? "top" : ""}`}>{index + 1}</span>
                  <span
                    className="stat-icon tone-violet"
                    style={{ width: 30, height: 30, borderRadius: 9 }}
                  >
                    <Icon name="arrow-up-right" style={{ width: 14, height: 14 }} />
                  </span>
                  <div className="list-main">
                    <div className="list-name">{row.title}</div>
                    <div className="list-sub">
                      {row.category} · {dateLong(row.date)}
                    </div>
                  </div>
                  <div className="list-value">{money(row.amount)}</div>
                </div>
              ))
            ) : (
              <EmptyState
                icon="trending-up"
                title="No investments yet"
                message="Add an investment to see the largest records here."
              />
            )}
          </div>
          <div className="card-foot">
            <span>
              Cash invested: <strong style={{ color: "#52657e" }}>{money(totals.cash)}</strong>
            </span>
            <span>All amounts in PKR</span>
          </div>
        </article>
      </section>

      <Modal
        open={modal.open}
        onClose={closeModal}
        title={modalTitle}
        subtitle="Record where the money went and how it was paid."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeModal} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="investmentForm" disabled={saving}>
              {saving ? <Spinner small /> : <Icon name="save" />}
              {saving ? "Saving…" : "Save investment"}
            </button>
          </>
        }
      >
        <form id="investmentForm" onSubmit={saveInvestment} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="invDate">
                Investment date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="invDate"
                type="date"
                autoFocus
                value={form.date}
                onChange={(event) => setForm((value) => ({ ...value, date: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="invTitle">
                Title <span className="req">*</span>
              </label>
              <input
                className="input"
                id="invTitle"
                type="text"
                placeholder="e.g. TAG-593 vehicle purchase"
                value={form.title}
                onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="invCategory">
                Category <span className="req">*</span>
              </label>
              <select
                className="input"
                id="invCategory"
                value={form.category}
                onChange={(event) => setForm((value) => ({ ...value, category: event.target.value }))}
              >
                {CATEGORIES.map((category) => (
                  <option value={category} key={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="invAmount">
                Amount (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="invAmount"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={form.amount}
                onChange={(event) => setForm((value) => ({ ...value, amount: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="invMethod">
                Payment method
              </label>
              <select
                className="input"
                id="invMethod"
                value={form.method}
                onChange={(event) => changeMethod(event.target.value)}
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="invAccount">
                Bank account
              </label>
              <select
                className="input"
                id="invAccount"
                disabled={form.method === "Cash"}
                value={form.bankAccountId}
                onChange={(event) =>
                  setForm((value) => ({ ...value, bankAccountId: event.target.value }))
                }
              >
                <option value="">— Not applicable —</option>
                {banks.map((bank) => (
                  <option value={bank.id} key={bank.id}>
                    {bank.name}
                  </option>
                ))}
              </select>
              {form.method === "Cash" ? <span className="field-hint">Cash payments do not use a bank account.</span> : null}
            </div>
            <div className="field col-span-2">
              <label className="field-label" htmlFor="invDescription">
                Description
              </label>
              <input
                className="input"
                id="invDescription"
                type="text"
                placeholder="Optional details about this investment"
                value={form.description}
                onChange={(event) =>
                  setForm((value) => ({ ...value, description: event.target.value }))
                }
              />
            </div>
            <div className="col-span-2">
              <div className="form-note">
                <Icon name="info" />
                <span>
                  The total investment and category chart update as soon as you save. Cash payments do
                  not require a bank account.
                </span>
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
