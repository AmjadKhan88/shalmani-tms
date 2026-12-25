import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import {
  axisMoney,
  compactMoney,
  dateShort,
  downloadCsv,
  errorText,
  firstName,
  greeting,
  money,
  monthLabel,
  notifyDataChanged,
  percent,
  todayInput,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { StatCard } from "../components/StatCard.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { StatusBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { ChartCanvas } from "../components/ChartCanvas.jsx";
import { PageError, PageLoading } from "../components/PageState.jsx";

const AGING = [
  { label: "0–15 days", color: "#F59E0B", test: (days) => days <= 15 },
  { label: "16–30 days", color: "#38BDF8", test: (days) => days <= 30 },
  { label: "31–60 days", color: "#2563EB", test: (days) => days <= 60 },
  { label: "60+ days", color: "#0F2A4F", test: () => true },
];

function activitySummary(item) {
  const action = String(item.action || "updated").replace(/_/g, " ");
  const entity = String(item.entityType || "Record");
  const actor = item.actor?.name || "System";
  return {
    title: `${entity} · ${action}`,
    meta: `${actor} · ${dateShort(item.createdAt)}`,
  };
}

export function DashboardPage() {
  const { user, canWrite } = useAuth();
  const { toast } = useToast();
  const loaded = useRef(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryRes, pendingRes, banksRes, staffRes] = await Promise.all([
        api.dashboard.summary(),
        api.pending.list(),
        api.banks.list(),
        api.staff.list(),
      ]);

      const summary = summaryRes.data;
      const banks = banksRes.data;
      const bankById = new Map(banks.map((bank) => [bank.id, bank]));

      const transactionLists = await Promise.all(
        banks.map((bank) =>
          api.banks
            .transactions(bank.id)
            .then((response) => response.data)
            .catch(() => [])
        )
      );
      const transactions = transactionLists
        .flat()
        .map((transaction) => ({ ...transaction, bank: bankById.get(transaction.accountId) }));

      const activeStaff = staffRes.data.filter((member) => member.status !== "stopped");
      const accountResults = await Promise.allSettled(
        activeStaff.map((member) => api.staff.account(member.id))
      );
      const payrollAccounts = accountResults
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value.data);

      setData({
        summary,
        pending: pendingRes.data,
        banks,
        transactions,
        payrollAccounts,
      });
    } catch (requestError) {
      setError(errorText(requestError, "Could not load the dashboard."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  const retry = () => {
    loaded.current = true;
    load();
  };

  const pendingRows = useMemo(() => {
    if (!data) return [];
    return data.pending
      .filter((row) => Number(row.pending) > 0)
      .map((row) => ({
        ...row,
        total: row.totalAmount,
        remaining: row.pending,
        customer: row.customerName,
        vehicle: row.vehicleNumber,
        page: row.pageNo,
      }));
  }, [data]);

  const payrollRows = useMemo(() => {
    if (!data) return [];
    return data.payrollAccounts
      .map((account) => {
        const current = account.current || {};
        return {
          id: account.driver?.id,
          name: account.driver?.name || "Driver",
          remaining: Number(current.remaining) || 0,
          paid: Number(current.paid) || 0,
          net: Number(current.net) || 0,
        };
      })
      .filter((row) => row.remaining > 0)
      .sort((a, b) => b.remaining - a.remaining);
  }, [data]);

  const savingsSeries = useMemo(() => {
    return (data?.summary?.monthlySavings || []).slice(-8);
  }, [data]);

  const agingBuckets = useMemo(() => {
    const buckets = AGING.map((bucket) => ({ ...bucket, amount: 0, count: 0 }));
    pendingRows.forEach((row) => {
      const bucket = buckets.find((item) => item.test(Number(row.overdueDays) || 0));
      if (bucket) {
        bucket.amount += Number(row.remaining) || 0;
        bucket.count += 1;
      }
    });
    return buckets;
  }, [pendingRows]);

  const savingsData = useMemo(
    () => ({
      labels: savingsSeries.map((item) => item.month),
      datasets: [
        {
          label: "Monthly savings",
          data: savingsSeries.map((item) => item.value),
          backgroundColor: (context) => {
            const { ctx, chartArea } = context.chart;
            if (!chartArea) return "#2B7FFF";
            const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            gradient.addColorStop(0, "#2B7FFF");
            gradient.addColorStop(1, "#A7CDFF");
            return gradient;
          },
          hoverBackgroundColor: "#1D63D8",
          borderRadius: 6,
          borderSkipped: false,
          maxBarThickness: 34,
        },
      ],
    }),
    [savingsSeries]
  );

  const savingsOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#0A2547",
          titleFont: { size: 10, weight: "600" },
          bodyFont: { size: 11, weight: "700" },
          padding: 10,
          cornerRadius: 8,
          displayColors: false,
          callbacks: { label: (context) => " " + money(context.parsed.y) },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          border: { display: false },
          grid: { color: "#EDF3FA", drawTicks: false },
          ticks: {
            callback: (value) => axisMoney(value),
            font: { size: 9 },
            padding: 8,
            maxTicksLimit: 5,
          },
        },
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: { font: { size: 9.5, weight: "600" }, color: "#7b8ea5" },
        },
      },
    }),
    []
  );

  const agingData = useMemo(
    () => ({
      labels: agingBuckets.map((bucket) => bucket.label),
      datasets: [
        {
          data: agingBuckets.map((bucket) => bucket.amount),
          backgroundColor: agingBuckets.map((bucket) => bucket.color),
          borderWidth: 0,
          hoverOffset: 4,
        },
      ],
    }),
    [agingBuckets]
  );

  const agingOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      cutout: "72%",
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#0A2547",
          bodyFont: { size: 10.5, weight: "700" },
          padding: 9,
          cornerRadius: 8,
          displayColors: false,
          callbacks: { label: (context) => " " + money(context.parsed) },
        },
      },
    }),
    []
  );

  if (loading) return <PageLoading label="Loading your business overview…" />;
  if (error) return <PageError message={error} onRetry={retry} />;
  if (!data) return null;

  const { summary, banks, transactions } = data;
  const receivables = summary.receivables || {};
  const bankTotals = summary.banks || {};
  const investment = summary.investments || {};
  const payroll = summary.payroll || {};
  const staff = summary.staff || {};
  const paidPercent = percent(payroll.paid, payroll.net);
  const activeBanks = banks.length;

  const topPending = pendingRows
    .slice()
    .sort((a, b) => b.remaining - a.remaining)
    .slice(0, 5);

  const dueDrivers = payrollRows.slice(0, 3);

  const recentTransactions = transactions
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)))
    .slice(0, 5);

  const savingsAverage = savingsSeries.length
    ? savingsSeries.reduce((total, item) => total + Number(item.value || 0), 0) / savingsSeries.length
    : 0;

  const exportSummary = () => {
    const rows = [
      ["Company", "Geo Shalmani Carriage Company", ""],
      ["Period", monthLabel(summary.monthKey), ""],
      ["Prepared", todayInput(), ""],
      ["", "", ""],
      ["Metric", "Amount / value", "Details"],
      ["Outstanding receivables", receivables.pending || 0, `${receivables.pendingCount || 0} vehicles pending`],
      ["Total received", receivables.received || 0, `${receivables.count || 0} payment records`],
      ["Bank balance", bankTotals.balance || 0, `Across ${banks.length} accounts`],
      ["Money received this month", bankTotals.monthReceived || 0, "Bank transactions"],
      ["Money sent this month", bankTotals.monthSent || 0, "Bank transactions"],
      ["Total investment", investment.total || 0, `${investment.count || 0} records`],
      ["Payroll payable", payroll.net || 0, monthLabel(summary.monthKey)],
      ["Payroll paid", payroll.paid || 0, `${payroll.count || 0} staff`],
      ["Payroll remaining", payroll.remaining || 0, `${payroll.dueCount || 0} staff pending`],
      ["", "", ""],
      ["Bank account", "Closing balance", "Received / sent"],
      ...banks.map((bank) => [bank.name, bank.balance, `${bank.received} / ${bank.sent}`]),
    ];
    downloadCsv(
      `geo-shalmani-summary-${todayInput()}.csv`,
      ["Metric", "Value", "Details"],
      rows
    );
    toast("Summary exported", "success", "The dashboard summary CSV has been downloaded.");
  };

  return (
    <>
      <PageHero
        kicker={`Business overview · ${monthLabel(summary.monthKey)}`}
        title={`${greeting()}, ${firstName(user?.name)}.`}
        sub="A clear view of your fleet, payments and people — all in one place."
        icon="chart-no-axes-column"
        actions={
          <>
            <button className="btn btn-glass no-print" type="button" onClick={exportSummary}>
              <Icon name="download" /> Export summary
            </button>
            {canWrite ? (
              <Link to="/pending-payments" className="btn btn-white">
                <Icon name="circle-dollar-sign" /> Record payment
              </Link>
            ) : null}
          </>
        }
      />

      <section className="stat-grid" aria-label="Key business figures">
        <StatCard
          icon="receipt-text"
          tone="amber"
          trend={
            <>
              <Icon name="truck" /> {receivables.overdueCount || 0} overdue
            </>
          }
          value={money(receivables.pending)}
          label="Outstanding from customers"
          footIcon="truck"
          foot={`${receivables.pendingCount || 0} vehicles pending · ${receivables.paidCount || 0} fully paid`}
        />
        <StatCard
          icon="landmark"
          tone="blue"
          trend={
            <>
              <Icon name="wallet" /> {activeBanks} accounts
            </>
          }
          value={money(bankTotals.balance)}
          label="Total bank balance"
          footIcon="arrow-down-left"
          foot={`${money(bankTotals.monthReceived)} received this month`}
        />
        <StatCard
          icon="trending-up"
          tone="violet"
          trend={
            <>
              <Icon name="plus" /> New
            </>
          }
          value={money(investment.total)}
          label="Total personal investment"
          footIcon="file-text"
          foot={`${investment.count || 0} records · ${compactMoney(investment.thisMonth)} this month`}
        />
        <StatCard
          icon="users-round"
          tone="green"
          trend={
            <>
              <Icon name="badge-check" /> {paidPercent.toFixed(1)}% paid
            </>
          }
          value={money(payroll.net)}
          label={`${monthLabel(summary.monthKey)} payroll`}
          footIcon="calendar-days"
          foot={`${staff.total || 0} staff · ${payroll.dueCount || 0} still to pay`}
        />
      </section>

      <section className="dashboard-grid" aria-label="Performance overview">
        <article className="card span-8">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="chart-no-axes-column" /> Fleet savings performance
              </div>
              <div className="card-sub">Monthly savings across all vehicles · PKR</div>
            </div>
            <span className="month-chip">
              <Icon name="calendar-days" /> Last 8 months
            </span>
          </div>
          <div className="card-body" style={{ paddingBottom: 10 }}>
            <div className="chart-box">
              <ChartCanvas type="bar" data={savingsData} options={savingsOptions} />
            </div>
          </div>
          <div className="card-foot">
            <span className="inline-flex items-center gap-1.5">
              <span className="legend-dot" style={{ background: "#2b7fff", width: 7, height: 7 }} />{" "}
              Monthly vehicle savings
            </span>
            <span>
              Average: <strong style={{ color: "#52657e" }}>{money(Math.round(savingsAverage))}</strong> / month
            </span>
          </div>
        </article>

        <article className="card span-4">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="pie-chart" /> Receivables aging
              </div>
              <div className="card-sub">Pending amount by days overdue</div>
            </div>
            <span className="badge badge-pending">Pending</span>
          </div>
          <div className="card-body">
            <div className="chart-box sm">
              <ChartCanvas type="doughnut" data={agingData} options={agingOptions} />
            </div>
            <div className="legend-list mt-3">
              {agingBuckets.map((bucket) => (
                <div className="legend-item" key={bucket.label}>
                  <span className="legend-dot" style={{ background: bucket.color }} />
                  <span className="legend-label">
                    {bucket.label} <span style={{ color: "#b3c0d1" }}>({bucket.count})</span>
                  </span>
                  <strong>{money(bucket.amount)}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="card-foot">
            <span>
              Total pending: <strong style={{ color: "#b45309" }}>{money(receivables.pending)}</strong>
            </span>
            <Link className="card-link" to="/pending-payments">
              Details <Icon name="arrow-right" />
            </Link>
          </div>
        </article>
      </section>

      <section className="dashboard-grid" aria-label="Pending payments and bank accounts">
        <article className="card span-8">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="receipt-text" /> Top pending payments
              </div>
              <div className="card-sub">Highest outstanding balances against vehicles</div>
            </div>
            <Link className="card-link" to="/pending-payments">
              View all {receivables.count || 0} records <Icon name="arrow-right" />
            </Link>
          </div>
          <div className="card-body flush">
            <div className="table-scroll">
              <table className="tms-table">
                <thead>
                  <tr>
                    <th>Customer &amp; vehicle</th>
                    <th className="num">Total payment</th>
                    <th className="num">Remaining</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {topPending.length ? (
                    topPending.map((row) => (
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
                        <td className="num">
                          <span className="strong">{money(row.total)}</span>
                        </td>
                        <td className="num">
                          <span className="strong" style={{ color: "#b45309" }}>
                            {money(row.remaining)}
                          </span>
                        </td>
                        <td>
                          <StatusBadge status={row.status} />
                          {row.overdue ? (
                            <div className="sub" style={{ color: "#dc2626" }}>
                              {row.overdueDays} days overdue
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={4}>
                        <div className="table-empty">No customer balances are outstanding.</div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card-foot">
            <span>
              Outstanding across <strong style={{ color: "#52657e" }}>{receivables.pendingCount || 0}</strong>{" "}
              vehicles
            </span>
            <strong style={{ color: "#1e293b" }}>{money(receivables.pending)}</strong>
          </div>
        </article>

        <article className="card span-4">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="landmark" /> Bank accounts
              </div>
              <div className="card-sub">Live closing balances · {monthLabel(summary.monthKey)}</div>
            </div>
            <span className="badge badge-info">{activeBanks} active</span>
          </div>
          <div className="card-body" style={{ paddingTop: 12, paddingBottom: 12 }}>
            {banks.map((bank) => (
              <Link
                className={`list-row ${bank.tone}`}
                to={`/bank-accounts?account=${encodeURIComponent(bank.id)}`}
                key={bank.id}
              >
                <span
                  className="bank-mark"
                  style={{ width: 30, height: 30, borderRadius: 8, fontSize: 8 }}
                >
                  {bank.short}
                </span>
                <div className="list-main">
                  <div className="list-name">{bank.name}</div>
                  <div className="list-sub">•••• {String(bank.accountNumber).replace(/\s+/g, "").slice(-4)}</div>
                </div>
                <div className="list-value">{money(bank.balance)}</div>
              </Link>
            ))}
          </div>
          <div className="card-foot">
            <span>
              Total balance: <strong style={{ color: "#1e293b" }}>{money(bankTotals.balance)}</strong>
            </span>
            <Link className="card-link" to="/bank-accounts">
              Open <Icon name="arrow-right" />
            </Link>
          </div>
        </article>
      </section>

      <section className="dashboard-grid" aria-label="Payroll and recent activity">
        <article className="card span-4">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="users-round" /> Payroll progress
              </div>
              <div className="card-sub">
                {monthLabel(summary.monthKey)} · {staff.total || 0} drivers &amp; helpers
              </div>
            </div>
            <Link className="card-link" to="/driver-salaries">
              Open <Icon name="arrow-right" />
            </Link>
          </div>
          <div className="card-body">
            <div className="flex items-end justify-between gap-3">
              <div>
                <div className="stat-label">Paid this month</div>
                <div className="payroll-big">{money(payroll.paid)}</div>
              </div>
              <span className="badge badge-paid">{paidPercent.toFixed(1)}%</span>
            </div>
            <div className="progress" style={{ marginTop: 12, height: 8 }}>
              <span className="green" style={{ width: `${paidPercent.toFixed(1)}%` }} />
            </div>
            <div className="flex items-center justify-between mt-2 text-[9.5px] text-slate-400">
              <span>of {money(payroll.net)}</span>
              <span
                style={{
                  fontWeight: 700,
                  color: payroll.remaining < 0 ? "#dc2626" : "#15803d",
                }}
              >
                {payroll.remaining < 0
                  ? `${money(Math.abs(payroll.remaining))} overpaid`
                  : `${money(payroll.remaining)} remaining`}
              </span>
            </div>
            <div className="mini-stats" style={{ marginTop: 14 }}>
              <div className="mini-stat">
                <span>Advances</span>
                <strong>{money(payroll.advance)}</strong>
              </div>
              <div className="mini-stat">
                <span>Paid</span>
                <strong>{money(payroll.paid)}</strong>
              </div>
              <div className="mini-stat">
                <span>Pending</span>
                <strong style={{ color: "#b45309" }}>{payroll.dueCount || 0}</strong>
              </div>
            </div>
            <div className="divider" />
            <div className="section-eyebrow">Still to pay</div>
            {dueDrivers.length ? (
              dueDrivers.map((driver) => (
                <div className="driver-progress-row" key={driver.id}>
                  <Avatar name={driver.name} />
                  <div className="driver-progress-main">
                    <div className="driver-progress-name">
                      <span>{driver.name}</span>
                      <strong>{money(driver.remaining)}</strong>
                    </div>
                    <div className="progress driver-progress-bar">
                      <span
                        className="amber"
                        style={{ width: `${Math.min(100, (driver.paid / Math.max(driver.net, 1)) * 100).toFixed(0)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="payroll-clear">
                <Icon name="circle-check-big" /> Every salary account is settled.
              </div>
            )}
            <Link className="card-link" style={{ marginTop: 11 }} to="/driver-salaries">
              Open salary sheet <Icon name="arrow-right" />
            </Link>
          </div>
        </article>

        <article className="card span-8">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="arrow-left-right" /> Recent bank activity
              </div>
              <div className="card-sub">Latest money received and sent across all accounts</div>
            </div>
            <Link className="card-link" to="/bank-accounts">
              All transactions <Icon name="arrow-right" />
            </Link>
          </div>
          <div className="card-body" style={{ paddingTop: 9, paddingBottom: 9 }}>
            {recentTransactions.length ? (
              recentTransactions.map((transaction) => {
                const received = transaction.type === "received";
                return (
                  <div className="list-row" key={transaction.id}>
                    <span
                      className={`stat-icon ${received ? "tone-green" : "tone-rose"}`}
                      style={{ width: 30, height: 30, borderRadius: 9 }}
                    >
                      <Icon
                        name={received ? "arrow-down-left" : "arrow-up-right"}
                        style={{ width: 14, height: 14 }}
                      />
                    </span>
                    <div className="list-main">
                      <div className="list-name">{transaction.description || transaction.name}</div>
                      <div className="list-sub">
                        {transaction.name} · {transaction.bank?.short || "Bank"} ·{" "}
                        {dateShort(transaction.date)}
                      </div>
                    </div>
                    <div className="list-value" style={{ color: received ? "#15803d" : "#dc2626" }}>
                      {received ? "+" : "−"}
                      {money(transaction.amount)}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="table-empty">No bank activity recorded yet.</div>
            )}
          </div>
        </article>
      </section>

      <section className="dashboard-grid" aria-label="Audit activity">
        <article className="card span-12">
          <div className="card-head">
            <div>
              <div className="card-title">
                <Icon name="history" /> Recent system activity
              </div>
              <div className="card-sub">Latest recorded changes across finance and payroll</div>
            </div>
            <span className="badge badge-info">{(summary.recentActivity || []).length} entries</span>
          </div>
          <div className="card-body" style={{ paddingTop: 9, paddingBottom: 9 }}>
            {(summary.recentActivity || []).length ? (
              summary.recentActivity.map((item) => {
                const info = activitySummary(item);
                const isVoid = String(item.action || "").includes("void") || String(item.action || "").includes("delete");
                return (
                  <div className="list-row" key={item.id}>
                    <span
                      className={`stat-icon ${isVoid ? "tone-rose" : "tone-blue"}`}
                      style={{ width: 30, height: 30, borderRadius: 9 }}
                    >
                      <Icon name={isVoid ? "trash-2" : "shield-check"} style={{ width: 14, height: 14 }} />
                    </span>
                    <div className="list-main">
                      <div className="list-name">{info.title}</div>
                      <div className="list-sub">{info.meta}</div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="table-empty">No audit activity recorded yet.</div>
            )}
          </div>
        </article>
      </section>
    </>
  );
}
