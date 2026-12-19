import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import { MONTH_NAMES, errorText, money, notifyDataChanged } from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const currentYear = new Date().getFullYear();

function blankMonths() {
  return MONTH_NAMES.map((name, index) => ({
    month: index + 1,
    name,
    amount: "",
  }));
}

function emptyForm(year = currentYear) {
  return {
    vehicleNo: "",
    year: String(year),
    months: blankMonths(),
  };
}

function emptySummary(year = currentYear) {
  return {
    year,
    totalVehicles: 0,
    totalSaving: 0,
    monthCount: 0,
    averageSaving: 0,
    years: [currentYear],
    vehicleNumbers: [],
  };
}

export function OwnVehiclesPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();

  const detailRef = useRef(null);
  const lastLoadedYear = useRef(null);
  const detailRequest = useRef(0);

  const [year, setYear] = useState(currentYear);
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(() => emptySummary());
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");

  const [modal, setModal] = useState({ open: false, mode: "create" });
  const [form, setForm] = useState(() => emptyForm());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetail = useCallback(
    async (vehicleNo, targetYear) => {
      const requestId = detailRequest.current + 1;
      detailRequest.current = requestId;
      setDetailLoading(true);
      setDetail(null);
      try {
        const response = await api.ownVehicles.detail(vehicleNo, targetYear);
        if (detailRequest.current === requestId) setDetail(response.data);
      } catch (requestError) {
        if (detailRequest.current === requestId) {
          toast(
            "Could not load monthly savings",
            "error",
            errorText(requestError, "Please try again.")
          );
        }
      } finally {
        if (detailRequest.current === requestId) setDetailLoading(false);
      }
    },
    [toast]
  );

  const loadYear = useCallback(
    async (targetYear, preferredVehicleNo) => {
      setLoading(true);
      setError("");
      try {
        const [listResponse, summaryResponse] = await Promise.all([
          api.ownVehicles.list(targetYear),
          api.ownVehicles.summary(targetYear),
        ]);

        const list = listResponse.data || [];
        setRows(list);
        setSummary(summaryResponse.data || emptySummary(targetYear));

        const chosen =
          list.find((row) => row.vehicleNo === preferredVehicleNo) || list[0] || null;

        if (chosen) {
          setSelected({ vehicleNo: chosen.vehicleNo, year: chosen.year });
          await loadDetail(chosen.vehicleNo, chosen.year);
        } else {
          setSelected(null);
          setDetail(null);
        }
      } catch (requestError) {
        setError(errorText(requestError, "Could not load own vehicle savings."));
      } finally {
        setLoading(false);
      }
    },
    [loadDetail]
  );

  useEffect(() => {
    if (lastLoadedYear.current === year) return;
    lastLoadedYear.current = year;
    loadYear(year);
  }, [year, loadYear]);

  const formTotal = useMemo(
    () =>
      form.months.reduce(
        (sum, entry) => sum + Math.max(0, Math.round(Number(entry.amount) || 0)),
        0
      ),
    [form.months]
  );

  const years = summary.years?.length ? summary.years : [currentYear];

  const openAdd = () => {
    setForm(emptyForm(year));
    setFormError("");
    setModal({ open: true, mode: "create" });
  };

  const openEdit = async (row) => {
    let data =
      detail && detail.vehicleNo === row.vehicleNo && detail.year === row.year ? detail : null;

    if (!data) {
      try {
        const response = await api.ownVehicles.detail(row.vehicleNo, row.year);
        data = response.data;
      } catch (requestError) {
        toast(
          "Could not open this record",
          "error",
          errorText(requestError, "Please try again.")
        );
        return;
      }
    }

    const amounts = new Map((data?.months || []).map((entry) => [entry.month, entry.amount]));
    setForm({
      vehicleNo: row.vehicleNo,
      year: String(row.year),
      months: MONTH_NAMES.map((name, index) => ({
        month: index + 1,
        name,
        amount: amounts.get(index + 1) ? String(amounts.get(index + 1)) : "",
      })),
    });
    setFormError("");
    setModal({ open: true, mode: "edit" });
  };

  const closeModal = () => {
    if (saving || deleting) return;
    setModal({ open: false, mode: "create" });
    setFormError("");
  };

  const viewDetails = async (row) => {
    setSelected({ vehicleNo: row.vehicleNo, year: row.year });
    await loadDetail(row.vehicleNo, row.year);
    window.setTimeout(() => {
      detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  };

  const updateMonth = (month, value) => {
    setForm((previous) => ({
      ...previous,
      months: previous.months.map((entry) =>
        entry.month === month ? { ...entry, amount: value } : entry
      ),
    }));
  };

  const saveRecord = async (event) => {
    event.preventDefault();
    setFormError("");

    const vehicleNo = form.vehicleNo.trim().toUpperCase();
    const targetYear = Number(form.year);
    const months = form.months.map((entry) => ({
      month: entry.month,
      amount: Math.max(0, Math.round(Number(entry.amount) || 0)),
    }));

    if (!vehicleNo) {
      setFormError("Enter the vehicle number.");
      return;
    }
    if (!Number.isInteger(targetYear) || targetYear < 2000 || targetYear > 2100) {
      setFormError("Enter a valid year between 2000 and 2100.");
      return;
    }
    if (!months.some((entry) => entry.amount > 0)) {
      setFormError("Enter a saving amount for at least one month.");
      return;
    }

    setSaving(true);
    try {
      if (modal.mode === "edit") {
        await api.ownVehicles.update(vehicleNo, targetYear, { months });
        toast(
          "Saving record updated",
          "success",
          `${vehicleNo} · ${targetYear} · ${money(formTotal)}`
        );
      } else {
        await api.ownVehicles.create({ vehicleNo, year: targetYear, months });
        toast(
          "Saving record added",
          "success",
          `${vehicleNo} · ${targetYear} · ${money(formTotal)}`
        );
      }

      setModal({ open: false, mode: "create" });
      notifyDataChanged();

      if (targetYear !== year) {
        setYear(targetYear);
      } else {
        lastLoadedYear.current = targetYear;
        await loadYear(targetYear, vehicleNo);
      }
    } catch (requestError) {
      setFormError(errorText(requestError, "Could not save this saving record."));
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async () => {
    const vehicleNo = form.vehicleNo.trim().toUpperCase();
    const targetYear = Number(form.year);
    const ok = await confirm({
      title: "Delete this yearly saving record?",
      message: (
        <>
          This will remove all monthly savings for <strong>{vehicleNo}</strong> in{" "}
          <strong>{targetYear}</strong>. This cannot be undone.
        </>
      ),
      confirmLabel: "Delete record",
      icon: "trash-2",
    });
    if (!ok) return;

    setDeleting(true);
    try {
      await api.ownVehicles.remove(vehicleNo, targetYear);
      toast("Saving record deleted", "success", `${vehicleNo} · ${targetYear}`);
      setModal({ open: false, mode: "create" });
      notifyDataChanged();

      if (targetYear === year) {
        lastLoadedYear.current = targetYear;
        await loadYear(targetYear);
      } else {
        setYear(targetYear);
      }
    } catch (requestError) {
      toast("Could not delete this record", "error", errorText(requestError));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <PageLoading label="Loading own vehicle savings…" />;
  if (error) {
    return (
      <PageError
        message={error}
        onRetry={() => {
          lastLoadedYear.current = year;
          loadYear(year);
        }}
      />
    );
  }

  const modalTitle = modal.mode === "edit" ? "Edit vehicle saving record" : "Add vehicle saving record";

  return (
    <>
      <PageHero
        kicker="Fleet · Own vehicles"
        title="Own Vehicles Management"
        sub="Keep a separate yearly saving record for every company-owned vehicle, with a simple month-by-month breakdown."
        icon="car-front"
        actions={
          <>
            <label className="year-select-wrap">
              <Icon name="calendar-days" />
              <span>Year</span>
              <select
                aria-label="Select savings year"
                value={year}
                onChange={(event) => setYear(Number(event.target.value))}
              >
                {years.map((item) => (
                  <option value={item} key={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            {canWrite ? (
              <button className="btn btn-white" type="button" onClick={openAdd}>
                <Icon name="plus" /> Add Record
              </button>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Own vehicle savings summary">
        <StatCard
          icon="car-front"
          tone="blue"
          trend={
            <>
              <Icon name="truck" /> Fleet
            </>
          }
          trendTone="neutral"
          value={summary.totalVehicles}
          label="Total vehicles"
          footIcon="list-checks"
          foot={`${summary.monthCount} monthly entries in ${year}`}
        />
        <StatCard
          icon="piggy-bank"
          tone="green"
          trend={
            <>
              <Icon name="check" /> Auto total
            </>
          }
          value={money(summary.totalSaving)}
          label="Total saving (PKR)"
          footIcon="calendar-check"
          foot={`Yearly savings for ${year}`}
        />
        <StatCard
          icon="calendar-days"
          tone="violet"
          trend={
            <>
              <Icon name="history" /> History
            </>
          }
          trendTone="neutral"
          value={year}
          label="Selected year"
          footIcon="archive"
          foot={`${years.length} year${years.length === 1 ? "" : "s"} available`}
        />
        <StatCard
          icon="bar-chart-3"
          tone="amber"
          trend={
            <>
              <Icon name="divide" /> Average
            </>
          }
          trendTone="warn"
          value={money(summary.averageSaving)}
          label="Average per vehicle"
          footIcon="calculator"
          foot="Total saving ÷ total vehicles"
        />
      </section>

      <section className="section-grid" aria-label="Yearly savings summary">
        <div className="table-shell">
          <div className="table-toolbar">
            <div className="table-title">
              <Icon name="bar-chart-3" /> Yearly Summary
              <span className="badge badge-info">{year}</span>
            </div>
            <span className="toolbar-note">
              <Icon name="calculator" /> Yearly total = sum of all 12 months
            </span>
            {canWrite ? (
              <button className="btn btn-primary btn-sm" type="button" onClick={openAdd}>
                <Icon name="plus" /> Add Record
              </button>
            ) : null}
          </div>
          <div className="table-scroll">
            <table className="tms-table">
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>Vehicle No</th>
                  <th>Year</th>
                  <th className="num">Saving (PKR)</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? (
                  rows.map((row, index) => {
                    const active = selected?.vehicleNo === row.vehicleNo;
                    return (
                      <tr key={`${row.vehicleNo}-${row.year}`} className={active ? "selected-row" : ""}>
                        <td className="muted">{index + 1}</td>
                        <td>
                          <div className="cell-person">
                            <span
                              className="stat-icon tone-sky"
                              style={{ width: 32, height: 32, borderRadius: 9 }}
                            >
                              <Icon name="car-front" style={{ width: 14, height: 14 }} />
                            </span>
                            <div className="cell-main">
                              <div className="cell-name">{row.vehicleNo}</div>
                              <div className="cell-sub">
                                {row.monthsRecorded} of 12 months recorded
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="nowrap">{row.year}</td>
                        <td className="num">
                          <span className="strong">{money(row.totalSaving)}</span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => viewDetails(row)}
                            >
                              <Icon name="eye" /> View Details
                            </button>
                            {canWrite ? (
                              <button
                                className="btn btn-primary btn-sm"
                                type="button"
                                onClick={() => openEdit(row)}
                              >
                                <Icon name="pencil" /> Edit
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState
                        icon="car-front"
                        title={`No savings recorded for ${year}`}
                        message="Add a vehicle and enter its monthly savings to build the yearly record."
                        action={
                          canWrite ? (
                            <button className="btn btn-primary btn-sm" type="button" onClick={openAdd}>
                              <Icon name="plus" /> Add first record
                            </button>
                          ) : null
                        }
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing <strong>{rows.length}</strong> vehicle{rows.length === 1 ? "" : "s"} for{" "}
              <strong>{year}</strong>
            </span>
            <span>
              Year total: <strong style={{ color: "#1e293b" }}>{money(summary.totalSaving)}</strong>
            </span>
          </div>
        </div>
      </section>

      <section className="dashboard-grid" aria-label="Monthly saving details" ref={detailRef}>
        <article className="card span-8">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="calendar-days" /> Monthly Details
                {selected ? (
                  <span>
                    {" "}— Vehicle: {selected.vehicleNo} (Year: {selected.year})
                  </span>
                ) : null}
              </div>
              <div className="card-sub">Each month is saved separately; the yearly total is automatic.</div>
            </div>
            {detail ? (
              <span className="badge badge-info">{detail.monthsRecorded} / 12 months</span>
            ) : null}
          </div>
          <div className="card-body">
            {detailLoading ? (
              <div className="monthly-loading">
                <Spinner /> Loading monthly savings…
              </div>
            ) : detail ? (
              <>
                <div className="monthly-split">
                  {[detail.months.slice(0, 6), detail.months.slice(6, 12)].map((half, index) => (
                    <div className="monthly-col" key={index === 0 ? "first-half" : "second-half"}>
                      {half.map((entry) => (
                        <div className="monthly-row" key={entry.month}>
                          <span className="monthly-name">{entry.name}</span>
                          <span className={`monthly-amount ${entry.amount ? "" : "blank"}`.trim()}>
                            {entry.amount ? money(entry.amount) : "—"}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="total-strip">
                  <span>
                    <Icon name="calculator" /> Total Yearly Saving
                  </span>
                  <strong>{money(detail.totalSaving)}</strong>
                </div>
              </>
            ) : (
              <EmptyState
                icon="calendar-off"
                title="No monthly details to show"
                message={
                  rows.length
                    ? "Select View Details on a vehicle to see its month-by-month savings."
                    : "Add a yearly saving record to see its monthly breakdown here."
                }
              />
            )}
          </div>
        </article>

        <article className="card span-4">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="info" /> About This Module
              </div>
              <div className="card-sub">How own vehicle savings work</div>
            </div>
          </div>
          <div className="card-body">
            <ul className="info-list">
              <li>
                <Icon name="circle-check-big" />
                <span>Each vehicle has its own yearly record.</span>
              </li>
              <li>
                <Icon name="circle-check-big" />
                <span>Monthly saving is recorded separately for all 12 months.</span>
              </li>
              <li>
                <Icon name="circle-check-big" />
                <span>Total yearly saving is calculated automatically.</span>
              </li>
              <li>
                <Icon name="circle-check-big" />
                <span>Previous years&apos; records stay available in the year selector.</span>
              </li>
              <li>
                <Icon name="circle-check-big" />
                <span>Only company-owned vehicles are listed here.</span>
              </li>
            </ul>
            <div className="form-note" style={{ marginTop: 14 }}>
              <Icon name="lightbulb" />
              <span>
                Use <strong>Add Record</strong> for a new vehicle or year, and <strong>Edit</strong>{" "}
                when a monthly saving changes.
              </span>
            </div>
          </div>
        </article>
      </section>

      <Modal
        open={modal.open}
        onClose={closeModal}
        title={modalTitle}
        subtitle="Enter the savings for each month. Leave a month blank if there is no saving yet."
        size="lg"
        footer={
          <>
            {modal.mode === "edit" ? (
              <button
                className="btn btn-danger btn-sm"
                type="button"
                onClick={deleteRecord}
                disabled={saving || deleting}
                style={{ marginRight: "auto" }}
              >
                {deleting ? <Spinner small /> : <Icon name="trash-2" />}
                {deleting ? "Deleting…" : "Delete record"}
              </button>
            ) : null}
            <button className="btn btn-secondary" type="button" onClick={closeModal} disabled={saving || deleting}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="ownVehicleForm" disabled={saving || deleting}>
              {saving ? <Spinner small /> : <Icon name="save" />}
              {saving ? "Saving…" : "Save record"}
            </button>
          </>
        }
      >
        <form id="ownVehicleForm" onSubmit={saveRecord} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="ovVehicleNo">
                Vehicle number <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ovVehicleNo"
                type="text"
                placeholder="e.g. TLL-593"
                autoFocus
                list="ownVehicleNumbers"
                disabled={modal.mode === "edit"}
                value={form.vehicleNo}
                onChange={(event) =>
                  setForm((value) => ({ ...value, vehicleNo: event.target.value }))
                }
              />
              <datalist id="ownVehicleNumbers">
                {(summary.vehicleNumbers || []).map((vehicleNo) => (
                  <option value={vehicleNo} key={vehicleNo} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="ovYear">
                Year <span className="req">*</span>
              </label>
              <input
                className="input"
                id="ovYear"
                type="number"
                min="2000"
                max="2100"
                step="1"
                disabled={modal.mode === "edit"}
                value={form.year}
                onChange={(event) => setForm((value) => ({ ...value, year: event.target.value }))}
              />
              {modal.mode === "edit" ? (
                <span className="field-hint">Vehicle number and year cannot be changed while editing.</span>
              ) : null}
            </div>
          </div>

          <div className="form-section-title">
            <Icon name="calendar-range" /> Monthly savings
          </div>
          <div className="month-input-grid">
            {form.months.map((entry) => (
              <div className="field" key={entry.month}>
                <label className="field-label" htmlFor={`ovMonth${entry.month}`}>
                  {entry.name}
                </label>
                <input
                  className="input"
                  id={`ovMonth${entry.month}`}
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0"
                  value={entry.amount}
                  onChange={(event) => updateMonth(entry.month, event.target.value)}
                />
              </div>
            ))}
          </div>

          <div className="total-strip" style={{ marginTop: 16 }}>
            <span>
              <Icon name="calculator" /> Total Yearly Saving
            </span>
            <strong>{money(formTotal)}</strong>
          </div>

          <div className="form-note" style={{ marginTop: 14 }}>
            <Icon name="info" />
            <span>
              The yearly total is calculated from the monthly amounts. You can update any month later
              without losing the rest of the year.
            </span>
          </div>

          {formError ? (
            <div className="form-error" style={{ marginTop: 14 }}>
              <Icon name="circle-alert" /> {formError}
            </div>
          ) : null}
        </form>
      </Modal>
    </>
  );
}
