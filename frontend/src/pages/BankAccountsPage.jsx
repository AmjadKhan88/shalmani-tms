import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import {
  axisMoney,
  compactMoney,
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
  weekdayLong,
} from "../lib/format.js";
import { PageHero } from "../components/PageHero.jsx";
import { TypeBadge } from "../components/Badges.jsx";
import { Icon } from "../components/Icon.jsx";
import { Modal } from "../components/Modal.jsx";
import { ChartCanvas } from "../components/ChartCanvas.jsx";
import { EmptyState, PageError, PageLoading, Spinner } from "../components/PageState.jsx";

const emptyForm = (accountId = "") => ({
  accountId,
  date: todayInput(),
  type: "received",
  amount: "",
  name: "",
  description: "",
});

const emptyAccountForm = () => ({
  name: "",
  short: "",
  accountTitle: "Geo Shalmani Carriage Co.",
  accountNumber: "",
  type: "Current Account",
  openingBalance: "0",
  tone: "blue",
  isActive: true,
});

export function BankAccountsPage() {
  const { canWrite } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [searchParams] = useSearchParams();
  const loaded = useRef(false);
  const ledgerRef = useRef(null);

  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [tab, setTab] = useState("transactions");
  const [query, setQuery] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  const [modal, setModal] = useState({ open: false, record: null });
  const [form, setForm] = useState(() => emptyForm());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const [accountModal, setAccountModal] = useState({ open: false, record: null });
  const [accountForm, setAccountForm] = useState(emptyAccountForm);
  const [accountError, setAccountError] = useState("");
  const [accountSaving, setAccountSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [accountsResponse, summaryResponse] = await Promise.all([
        api.banks.list(),
        api.banks.summary(),
      ]);
      const bankList = accountsResponse.data;
      const transactionLists = await Promise.all(
        bankList.map((bank) =>
          api.banks
            .transactions(bank.id)
            .then((response) => response.data)
            .catch(() => [])
        )
      );

      // Rebuild the running balance per account from its opening balance.
      const byAccount = new Map(bankList.map((bank) => [bank.id, []]));
      transactionLists.flat().forEach((transaction) => {
        if (byAccount.has(transaction.accountId)) byAccount.get(transaction.accountId).push(transaction);
      });
      byAccount.forEach((list, accountId) => {
        const bank = bankList.find((item) => item.id === accountId);
        let running = Number(bank?.openingBalance) || 0;
        list
          .slice()
          .sort(
            (a, b) =>
              String(a.date).localeCompare(String(b.date)) ||
              String(a.createdAt).localeCompare(String(b.createdAt))
          )
          .forEach((transaction) => {
            running += transaction.type === "received" ? Number(transaction.amount) : -Number(transaction.amount);
            transaction.balanceAfter = running;
          });
      });

      const bankById = new Map(bankList.map((bank) => [bank.id, bank]));
      const flat = transactionLists
        .flat()
        .map((transaction) => ({ ...transaction, account: bankById.get(transaction.accountId) }))
        .sort(
          (a, b) =>
            String(b.date).localeCompare(String(a.date)) ||
            String(b.createdAt).localeCompare(String(a.createdAt))
        );

      setAccounts(bankList);
      setSummary(summaryResponse.data);
      setTransactions(flat);
    } catch (requestError) {
      setError(errorText(requestError, "Could not load bank accounts."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  useEffect(() => {
    const account = searchParams.get("account");
    if (account) setAccountFilter(account);
  }, [searchParams]);

  const monthKey = summary?.monthKey || monthKeyNow();
  const totals = summary?.totals || { opening: 0, received: 0, sent: 0, closing: 0 };
  const accountById = useMemo(() => new Map(accounts.map((bank) => [bank.id, bank])), [accounts]);

  const filteredTransactions = useMemo(() => {
    const search = query.trim().toLowerCase();
    return transactions.filter((transaction) => {
      if (accountFilter !== "all" && transaction.accountId !== accountFilter) return false;
      if (typeFilter !== "all" && transaction.type !== typeFilter) return false;
      if (!search) return true;
      return [
        transaction.name,
        transaction.description,
        transaction.account?.name,
        transaction.account?.short,
        String(transaction.amount),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search);
    });
  }, [transactions, query, accountFilter, typeFilter]);

  const filteredNet = filteredTransactions.reduce(
    (total, transaction) =>
      total + (transaction.type === "received" ? Number(transaction.amount) : -Number(transaction.amount)),
    0
  );

  const monthTransactions = useMemo(
    () => transactions.filter((transaction) => dateInput(transaction.date).startsWith(monthKey)),
    [transactions, monthKey]
  );

  const largestTransactions = useMemo(
    () => monthTransactions.slice().sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 5),
    [monthTransactions]
  );

  const transactionCounts = useMemo(() => {
    const counts = new Map();
    transactions.forEach((transaction) => {
      counts.set(transaction.accountId, (counts.get(transaction.accountId) || 0) + 1);
    });
    return counts;
  }, [transactions]);

  const flowData = useMemo(() => {
    const dates = Array.from(new Set(monthTransactions.map((transaction) => dateInput(transaction.date)))).sort();
    const received = dates.map((date) =>
      monthTransactions
        .filter((transaction) => dateInput(transaction.date) === date && transaction.type === "received")
        .reduce((total, transaction) => total + Number(transaction.amount), 0)
    );
    const sent = dates.map((date) =>
      monthTransactions
        .filter((transaction) => dateInput(transaction.date) === date && transaction.type === "sent")
        .reduce((total, transaction) => total + Number(transaction.amount), 0)
    );
    return {
      labels: dates.map((date) => dateShort(date)),
      datasets: [
        {
          label: "Received",
          data: received,
          backgroundColor: "rgba(22,163,74,.85)",
          hoverBackgroundColor: "#15803d",
          borderRadius: 5,
          borderSkipped: false,
          maxBarThickness: 18,
        },
        {
          label: "Sent",
          data: sent,
          backgroundColor: "rgba(220,38,38,.78)",
          hoverBackgroundColor: "#dc2626",
          borderRadius: 5,
          borderSkipped: false,
          maxBarThickness: 18,
        },
      ],
    };
  }, [monthTransactions]);

  const flowOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#0A2547",
          titleFont: { size: 10, weight: "600" },
          bodyFont: { size: 10.5, weight: "700" },
          padding: 10,
          cornerRadius: 8,
          displayColors: true,
          callbacks: {
            label: (context) => ` ${context.dataset.label}: ${money(context.parsed.y)}`,
          },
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
          ticks: { font: { size: 9, weight: "600" }, color: "#7b8ea5" },
        },
      },
    }),
    []
  );

  const openAdd = () => {
    const defaultAccount =
      accountFilter !== "all" ? accountFilter : accounts[0]?.id || "";
    setForm(emptyForm(defaultAccount));
    setFormError("");
    setModal({ open: true, record: null });
  };

  const openEdit = (transaction) => {
    setForm({
      accountId: transaction.accountId,
      date: dateInput(transaction.date) || todayInput(),
      type: transaction.type,
      amount: String(transaction.amount),
      name: transaction.name || "",
      description: transaction.description || "",
    });
    setFormError("");
    setModal({ open: true, record: transaction });
  };

  const closeModal = () => {
    if (saving) return;
    setModal({ open: false, record: null });
    setFormError("");
  };

  const saveTransaction = async (event) => {
    event.preventDefault();
    setFormError("");
    const amount = Math.round(Number(form.amount) || 0);
    const name = form.name.trim();
    if (!form.accountId) {
      setFormError("Choose a bank account.");
      return;
    }
    if (!form.date) {
      setFormError("Choose the transaction date.");
      return;
    }
    if (!name) {
      setFormError("Enter the party or name for this transaction.");
      return;
    }
    if (amount <= 0) {
      setFormError("Amount must be greater than zero.");
      return;
    }

    const payload = {
      date: form.date,
      type: form.type,
      amount,
      name,
      description: form.description.trim() || undefined,
    };

    setSaving(true);
    try {
      if (modal.record) {
        await api.banks.updateTransaction(modal.record.id, payload);
        toast("Transaction updated", "success", `${name} · ${money(amount)}`);
      } else {
        await api.banks.addTransaction(form.accountId, payload);
        toast("Transaction added", "success", `${name} · ${money(amount)}`);
      }
      setModal({ open: false, record: null });
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setFormError(errorText(requestError, "Could not save this transaction."));
    } finally {
      setSaving(false);
    }
  };

  const deleteTransaction = async (transaction) => {
    const ok = await confirm({
      title: "Delete bank transaction?",
      message: (
        <>
          This will remove <strong>{transaction.name}</strong> ({money(transaction.amount)}) from{" "}
          <strong>{transaction.account?.name}</strong> and recalculate the running balance.
        </>
      ),
      confirmLabel: "Delete transaction",
    });
    if (!ok) return;
    setBusyId(transaction.id);
    try {
      await api.banks.voidTransaction(transaction.id, "Deleted from bank accounts interface");
      toast("Transaction deleted", "success", transaction.name);
      notifyDataChanged();
      await load();
    } catch (requestError) {
      toast("Could not delete transaction", "error", errorText(requestError));
    } finally {
      setBusyId(null);
    }
  };

  const exportCsv = () => {
    const list = transactions.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    downloadCsv(
      `geo-shalmani-bank-transactions-${todayInput()}.csv`,
      ["Date", "Account", "Type", "Name", "Description", "Amount", "Balance after"],
      list.map((transaction) => [
        dateInput(transaction.date),
        transaction.account?.name || "",
        transaction.type,
        transaction.name,
        transaction.description || "",
        transaction.amount,
        transaction.balanceAfter,
      ])
    );
    toast("CSV exported", "success", "Bank transactions have been downloaded.");
  };

  const viewAccountTransactions = (accountId) => {
    setAccountFilter(accountId);
    setTab("transactions");
    requestAnimationFrame(() => {
      ledgerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openReport = () => {
    setTab("reports");
    requestAnimationFrame(() => {
      ledgerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const openAddAccount = () => {
    setAccountForm(emptyAccountForm());
    setAccountError("");
    setAccountModal({ open: true, record: null });
  };

  const openEditAccount = (bank) => {
    setAccountForm({
      name: bank.name || "",
      short: bank.short || "",
      accountTitle: bank.accountTitle || "Geo Shalmani Carriage Co.",
      accountNumber: bank.accountNumber || "",
      type: bank.type || "Current Account",
      openingBalance: String(bank.openingBalance ?? 0),
      tone: bank.tone || "blue",
      isActive: bank.isActive !== false,
    });
    setAccountError("");
    setAccountModal({ open: true, record: bank });
  };

  const closeAccountModal = () => {
    if (accountSaving) return;
    setAccountModal({ open: false, record: null });
    setAccountError("");
  };

  const saveAccount = async (event) => {
    event.preventDefault();
    setAccountError("");
    const name = accountForm.name.trim();
    const short = accountForm.short.trim().toUpperCase();
    const accountTitle = accountForm.accountTitle.trim();
    const accountNumber = accountForm.accountNumber.trim();
    const openingBalance = Math.max(0, Math.round(Number(accountForm.openingBalance) || 0));

    if (name.length < 2) {
      setAccountError("Enter a bank name (at least 2 characters).");
      return;
    }
    if (short.length < 2 || short.length > 8) {
      setAccountError("Short code must be 2 to 8 characters (e.g. MBL).");
      return;
    }
    if (accountTitle.length < 2) {
      setAccountError("Enter the account title.");
      return;
    }
    if (accountNumber.length < 4) {
      setAccountError("Enter a valid account number (at least 4 characters).");
      return;
    }

    const payload = {
      name,
      short,
      accountTitle,
      accountNumber,
      type: accountForm.type.trim() || undefined,
      openingBalance,
      tone: accountForm.tone || undefined,
      isActive: accountForm.isActive,
    };

    setAccountSaving(true);
    try {
      if (accountModal.record) {
        await api.banks.update(accountModal.record.id, payload);
        toast("Bank account updated", "success", `${name} · ${short}`);
      } else {
        await api.banks.create(payload);
        toast("Bank account added", "success", `${name} · ${short}`);
      }
      setAccountModal({ open: false, record: null });
      notifyDataChanged();
      await load();
    } catch (requestError) {
      setAccountError(errorText(requestError, "Could not save this bank account."));
    } finally {
      setAccountSaving(false);
    }
  };

  if (loading) return <PageLoading label="Loading bank accounts…" />;
  if (error) return <PageError message={error} onRetry={load} />;

  const modalTitle = modal.record ? "Edit bank transaction" : "Add bank transaction";

  return (
    <>
      <PageHero
        kicker="Module 03 · Banking"
        title="Bank Accounts"
        sub="All five accounts in one place. Record money sent or received and the running balance updates automatically."
        icon="landmark"
        actions={
          <>
            <span className="hero-chip">
              <Icon name="wallet" /> <span>Total balance</span>{" "}
              <strong style={{ color: "#fff" }}>{money(totals.closing)}</strong>
            </span>
            <button className="btn btn-glass no-print" type="button" onClick={exportCsv}>
              <Icon name="download" /> Export CSV
            </button>
            {canWrite ? (
              <>
                <button className="btn btn-glass no-print" type="button" onClick={openAddAccount}>
                  <Icon name="landmark" /> Add account
                </button>
                <button className="btn btn-white" type="button" onClick={openAdd}>
                  <Icon name="plus" /> Add transaction
                </button>
              </>
            ) : null}
          </>
        }
      />

      <section className="bank-grid" aria-label="Bank accounts">
        {accounts.map((bank) => (
          <article
            className={`bank-card ${bank.tone || ""} ${accountFilter === bank.id ? "selected" : ""}`.trim()}
            key={bank.id}
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="bank-mark">{bank.short}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="bank-name">{bank.name}</div>
                  <div className="bank-type">{bank.type || "Bank account"}</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className={`badge ${bank.isActive === false ? "badge-stopped" : "badge-paid"}`}>
                  {bank.isActive === false ? "Inactive" : "Active"}
                </span>
                {canWrite ? (
                  <button
                    className="icon-action blue"
                    type="button"
                    title="Edit bank account"
                    aria-label={`Edit ${bank.name}`}
                    onClick={() => openEditAccount(bank)}
                  >
                    <Icon name="pencil" />
                  </button>
                ) : null}
              </div>
            </div>
            <div className="account-num">{bank.accountNumber}</div>
            <div className="bank-balance">
              <span className="cur">PKR</span> {Number(bank.balance || 0).toLocaleString("en-PK")}
            </div>
            <div className="bank-io">
              <span>
                <Icon name="arrow-down-left" size={11} />{" "}
                <b className="in">{compactMoney(bank.received)}</b>
              </span>
              <span>
                <Icon name="arrow-up-right" size={11} />{" "}
                <b className="out">{compactMoney(bank.sent)}</b>
              </span>
            </div>
            <button
              className="bank-link"
              type="button"
              onClick={() => viewAccountTransactions(bank.id)}
              style={{
                border: 0,
                borderTop: "1px solid var(--line-soft)",
                background: "transparent",
                paddingLeft: 0,
                paddingRight: 0,
                textAlign: "left",
              }}
            >
              View transactions <Icon name="arrow-right" />
            </button>
          </article>
        ))}

        <article className="bank-insight">
          <div className="bi-kicker">Total across all accounts</div>
          <div className="bi-value">{money(totals.closing)}</div>
          <div className="bi-sub">
            {accounts.length} accounts · {monthLabel(monthKey)} · balance after all transactions
          </div>
          <div style={{ display: "flex", gap: 18, marginTop: 13 }}>
            <div>
              <div className="bi-label">Received</div>
              <div className="bi-amount">{money(totals.received)}</div>
            </div>
            <div>
              <div className="bi-label">Sent</div>
              <div className="bi-amount">{money(totals.sent)}</div>
            </div>
            <div>
              <div className="bi-label">Opening</div>
              <div className="bi-amount">{money(totals.opening)}</div>
            </div>
          </div>
          <button
            className="bi-link"
            type="button"
            onClick={openReport}
            style={{ border: 0, background: "transparent", padding: 0 }}
          >
            View monthly report <Icon name="arrow-right" size={12} />
          </button>
        </article>
      </section>

      <section className="section-grid" id="bankLedger" ref={ledgerRef}>
        <div className="pill-tabs-wrap no-print">
          <div className="tabs" role="tablist" aria-label="Bank account views">
            <button
              className={`tab ${tab === "transactions" ? "active" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "transactions"}
              onClick={() => setTab("transactions")}
            >
              <Icon name="arrow-left-right" size={12} /> Transactions
            </button>
            <button
              className={`tab ${tab === "reports" ? "active" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "reports"}
              onClick={() => setTab("reports")}
            >
              <Icon name="chart-no-axes-column" size={12} /> Monthly report
            </button>
          </div>
          <span className="toolbar-note" style={{ marginLeft: 0 }}>
            <Icon name="shield-check" /> Live data · PKR
          </span>
        </div>

        {tab === "transactions" ? (
          <div>
            <div className="table-shell">
              <div className="table-toolbar">
                <div className="search-field">
                  <Icon name="search" className="search-ic" />
                  <input
                    type="text"
                    placeholder="Search description, name or account…"
                    autoComplete="off"
                    aria-label="Search transactions"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </div>
                <select
                  className="filter-select"
                  aria-label="Filter by account"
                  value={accountFilter}
                  onChange={(event) => setAccountFilter(event.target.value)}
                >
                  <option value="all">All accounts</option>
                  {accounts.map((bank) => (
                    <option value={bank.id} key={bank.id}>
                      {bank.name}
                    </option>
                  ))}
                </select>
                <select
                  className="filter-select"
                  aria-label="Filter by type"
                  value={typeFilter}
                  onChange={(event) => setTypeFilter(event.target.value)}
                >
                  <option value="all">Money in &amp; out</option>
                  <option value="received">Money received</option>
                  <option value="sent">Money sent</option>
                </select>
              </div>
              <div className="table-scroll">
                <table className="tms-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Account</th>
                      <th>Description</th>
                      <th>Type</th>
                      <th className="num">Amount</th>
                      <th className="num">Balance after</th>
                      {canWrite ? <th style={{ textAlign: "right" }}>Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.length ? (
                      filteredTransactions.map((transaction) => (
                        <tr key={transaction.id}>
                          <td className="nowrap">
                            <div style={{ fontWeight: 650 }}>{dateShort(transaction.date)}</div>
                            <div className="sub">{weekdayLong(transaction.date).split(",")[0]}</div>
                          </td>
                          <td className="nowrap">
                            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                              <span
                                className="bank-mark"
                                style={{ width: 26, height: 26, borderRadius: 7, fontSize: 7 }}
                              >
                                {transaction.account?.short}
                              </span>
                              <span style={{ fontWeight: 650, color: "#1e293b" }}>
                                {transaction.account?.name}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 650, color: "#1e293b" }}>{transaction.name}</div>
                            <div className="sub">{transaction.description || ""}</div>
                          </td>
                          <td>
                            <TypeBadge type={transaction.type} />
                          </td>
                          <td className="num">
                            <span
                              className={`money ${transaction.type === "received" ? "plus" : "minus"}`}
                            >
                              {transaction.type === "received" ? "+" : "−"}
                              {money(transaction.amount)}
                            </span>
                          </td>
                          <td className="num">
                            <span className="strong">{money(transaction.balanceAfter)}</span>
                          </td>
                          {canWrite ? (
                            <td>
                              <div className="row-actions">
                                <button
                                  className="icon-action blue"
                                  type="button"
                                  title="Edit transaction"
                                  aria-label="Edit transaction"
                                  onClick={() => openEdit(transaction)}
                                >
                                  <Icon name="pencil" />
                                </button>
                                <button
                                  className="icon-action red"
                                  type="button"
                                  title="Delete transaction"
                                  aria-label="Delete transaction"
                                  disabled={busyId === transaction.id}
                                  onClick={() => deleteTransaction(transaction)}
                                >
                                  {busyId === transaction.id ? <Spinner small /> : <Icon name="trash-2" />}
                                </button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={canWrite ? 7 : 6}>
                          <EmptyState
                            icon="search-x"
                            title="No matching transactions"
                            message="Try another search term, account or transaction type."
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>
                  Showing <strong>{filteredTransactions.length}</strong> of{" "}
                  <strong>{transactions.length}</strong> transactions
                </span>
                <span>
                  Net movement:{" "}
                  <strong style={{ color: filteredNet >= 0 ? "#15803d" : "#dc2626" }}>
                    {filteredNet >= 0 ? "+" : "−"}
                    {money(Math.abs(filteredNet))}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div
              className="mini-stats report-mini"
              style={{ marginBottom: 16, gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
            >
              <div className="mini-stat" style={{ background: "#fff" }}>
                <span>Opening balance</span>
                <strong>{money(totals.opening)}</strong>
              </div>
              <div className="mini-stat" style={{ background: "#fff" }}>
                <span>Money received</span>
                <strong style={{ color: "#15803d" }}>{money(totals.received)}</strong>
              </div>
              <div className="mini-stat" style={{ background: "#fff" }}>
                <span>Money sent</span>
                <strong style={{ color: "#dc2626" }}>{money(totals.sent)}</strong>
              </div>
              <div className="mini-stat" style={{ background: "#fff" }}>
                <span>Closing balance</span>
                <strong>{money(totals.closing)}</strong>
              </div>
            </div>

            <div className="dashboard-grid" style={{ marginTop: 0 }}>
              <article className="card span-8">
                <div className="card-head">
                  <div>
                    <div className="card-title">
                      <Icon name="chart-no-axes-column" /> Daily money in &amp; out
                    </div>
                    <div className="card-sub">
                      {monthLabel(monthKey)} · all {accounts.length} accounts · PKR
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button className="btn btn-secondary btn-sm no-print" type="button" onClick={() => window.print()}>
                      <Icon name="printer" /> Print
                    </button>
                    <span className="month-chip">
                      <Icon name="calendar-days" /> {monthLabel(monthKey)}
                    </span>
                  </div>
                </div>
                <div className="card-body" style={{ paddingBottom: 8 }}>
                  <div className="chart-box">
                    <ChartCanvas type="bar" data={flowData} options={flowOptions} />
                  </div>
                </div>
                <div className="card-foot">
                  <span>
                    <span
                      className="legend-dot"
                      style={{ background: "#16a34a", width: 7, height: 7, display: "inline-block", borderRadius: 2 }}
                    />{" "}
                    Money received
                  </span>
                  <span>
                    <span
                      className="legend-dot"
                      style={{ background: "#dc2626", width: 7, height: 7, display: "inline-block", borderRadius: 2 }}
                    />{" "}
                    Money sent
                  </span>
                </div>
              </article>

              <article className="card span-4">
                <div className="card-head">
                  <div>
                    <div className="card-title">
                      <Icon name="landmark" /> Account performance
                    </div>
                    <div className="card-sub">Closing balance by account</div>
                  </div>
                  <span className="badge badge-info">{accounts.length} active</span>
                </div>
                <div className="card-body" style={{ paddingTop: 12, paddingBottom: 12 }}>
                  {(summary?.accounts || []).map((bank) => (
                    <div className="list-row" key={bank.id}>
                      <span className="bank-mark" style={{ width: 30, height: 30, borderRadius: 8, fontSize: 8 }}>
                        {bank.short}
                      </span>
                      <div className="list-main">
                        <div className="list-name">{bank.name}</div>
                        <div className="list-sub">
                          {compactMoney(bank.received)} in · {compactMoney(bank.sent)} out
                        </div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="list-value">{money(bank.closing)}</div>
                        <div className="list-sub">{transactionCounts.get(bank.id) || 0} txns</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="card-foot">
                  <span>
                    Total closing: <strong style={{ color: "#1e293b" }}>{money(totals.closing)}</strong>
                  </span>
                  <span>Balances update live</span>
                </div>
              </article>
            </div>

            <div className="dashboard-grid">
              <article className="card span-12">
                <div className="card-head">
                  <div>
                    <div className="card-title">
                      <Icon name="list-ordered" /> Largest transactions this month
                    </div>
                    <div className="card-sub">Highest-value movements across all accounts</div>
                  </div>
                  <span className="badge badge-violet">Top 5</span>
                </div>
                <div className="card-body" style={{ paddingTop: 12, paddingBottom: 12 }}>
                  {largestTransactions.length ? (
                    largestTransactions.map((transaction, index) => {
                      const received = transaction.type === "received";
                      return (
                        <div className="list-row" key={transaction.id}>
                          <span className={`list-rank ${index === 0 ? "top" : ""}`}>{index + 1}</span>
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
                            <div className="list-name">
                              {transaction.name} · {transaction.account?.short}
                            </div>
                            <div className="list-sub">
                              {transaction.description || ""} · {dateLong(transaction.date)}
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
                    <EmptyState
                      icon="arrow-left-right"
                      title="No transactions this month"
                      message="Add a transaction to see the monthly movement report."
                    />
                  )}
                </div>
              </article>
            </div>
          </div>
        )}
      </section>

      <Modal
        open={modal.open}
        onClose={closeModal}
        title={modalTitle}
        subtitle="The selected account's running balance is recalculated automatically."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeModal} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="transactionForm" disabled={saving}>
              {saving ? <Spinner small /> : <Icon name="save" />}
              {saving ? "Saving…" : "Save transaction"}
            </button>
          </>
        }
      >
        <form id="transactionForm" onSubmit={saveTransaction} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="txAccount">
                Bank account <span className="req">*</span>
              </label>
              <select
                className="input"
                id="txAccount"
                disabled={Boolean(modal.record)}
                value={form.accountId}
                onChange={(event) => setForm((value) => ({ ...value, accountId: event.target.value }))}
              >
                {accounts.map((bank) => (
                  <option value={bank.id} key={bank.id}>
                    {bank.name} · {bank.short}
                  </option>
                ))}
              </select>
              {modal.record ? (
                <span className="field-hint">An existing transaction cannot be moved between accounts.</span>
              ) : null}
            </div>
            <div className="field">
              <label className="field-label" htmlFor="txDate">
                Transaction date <span className="req">*</span>
              </label>
              <input
                className="input"
                id="txDate"
                type="date"
                autoFocus
                value={form.date}
                onChange={(event) => setForm((value) => ({ ...value, date: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="txType">
                Transaction type <span className="req">*</span>
              </label>
              <select
                className="input"
                id="txType"
                value={form.type}
                onChange={(event) => setForm((value) => ({ ...value, type: event.target.value }))}
              >
                <option value="received">Money received</option>
                <option value="sent">Money sent</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="txAmount">
                Amount (PKR) <span className="req">*</span>
              </label>
              <input
                className="input"
                id="txAmount"
                type="number"
                min="1"
                step="1"
                placeholder="0"
                value={form.amount}
                onChange={(event) => setForm((value) => ({ ...value, amount: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="txName">
                Name / party <span className="req">*</span>
              </label>
              <input
                className="input"
                id="txName"
                type="text"
                placeholder="e.g. Abeel Traders"
                value={form.name}
                onChange={(event) => setForm((value) => ({ ...value, name: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="txDescription">
                Description
              </label>
              <input
                className="input"
                id="txDescription"
                type="text"
                placeholder="e.g. C-3372 karaya jama"
                value={form.description}
                onChange={(event) => setForm((value) => ({ ...value, description: event.target.value }))}
              />
            </div>
            <div className="col-span-2">
              <div className="form-note">
                <Icon name="info" />
                <span>
                  Saving this transaction updates the selected account&apos;s running balance and the
                  monthly report immediately.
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

      <Modal
        open={accountModal.open}
        onClose={closeAccountModal}
        title={accountModal.record ? "Edit bank account" : "Add bank account"}
        subtitle="Account balances are calculated automatically from opening balance and transactions."
        footer={
          <>
            <button className="btn btn-secondary" type="button" onClick={closeAccountModal} disabled={accountSaving}>
              Cancel
            </button>
            <button className="btn btn-primary" type="submit" form="bankAccountForm" disabled={accountSaving}>
              {accountSaving ? <Spinner small /> : <Icon name="save" />}
              {accountSaving ? "Saving…" : "Save account"}
            </button>
          </>
        }
      >
        <form id="bankAccountForm" onSubmit={saveAccount} noValidate>
          <div className="form-grid">
            <div className="field">
              <label className="field-label" htmlFor="bkName">
                Bank name <span className="req">*</span>
              </label>
              <input
                className="input"
                id="bkName"
                type="text"
                placeholder="e.g. Meezan Bank"
                autoFocus
                value={accountForm.name}
                onChange={(event) => setAccountForm((value) => ({ ...value, name: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkShort">
                Short code <span className="req">*</span>
              </label>
              <input
                className="input"
                id="bkShort"
                type="text"
                maxLength={8}
                placeholder="e.g. MBL"
                value={accountForm.short}
                onChange={(event) =>
                  setAccountForm((value) => ({ ...value, short: event.target.value.toUpperCase() }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkTitle">
                Account title <span className="req">*</span>
              </label>
              <input
                className="input"
                id="bkTitle"
                type="text"
                placeholder="e.g. Geo Shalmani Carriage Co."
                value={accountForm.accountTitle}
                onChange={(event) =>
                  setAccountForm((value) => ({ ...value, accountTitle: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkNumber">
                Account number <span className="req">*</span>
              </label>
              <input
                className="input"
                id="bkNumber"
                type="text"
                placeholder="e.g. 0102-0104567890"
                value={accountForm.accountNumber}
                onChange={(event) =>
                  setAccountForm((value) => ({ ...value, accountNumber: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkType">
                Account type
              </label>
              <input
                className="input"
                id="bkType"
                type="text"
                placeholder="e.g. Current Account"
                value={accountForm.type}
                onChange={(event) => setAccountForm((value) => ({ ...value, type: event.target.value }))}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkOpening">
                Opening balance (PKR)
              </label>
              <input
                className="input"
                id="bkOpening"
                type="number"
                min="0"
                step="1"
                value={accountForm.openingBalance}
                onChange={(event) =>
                  setAccountForm((value) => ({ ...value, openingBalance: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkTone">
                Card accent
              </label>
              <select
                className="input"
                id="bkTone"
                value={accountForm.tone}
                onChange={(event) => setAccountForm((value) => ({ ...value, tone: event.target.value }))}
              >
                <option value="blue">Blue</option>
                <option value="green">Green</option>
                <option value="amber">Amber</option>
                <option value="violet">Violet</option>
                <option value="sky">Sky</option>
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="bkActive">
                Status
              </label>
              <select
                className="input"
                id="bkActive"
                value={accountForm.isActive ? "active" : "inactive"}
                onChange={(event) =>
                  setAccountForm((value) => ({ ...value, isActive: event.target.value === "active" }))
                }
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            {accountError ? (
              <div className="col-span-2 form-error">
                <Icon name="circle-alert" /> {accountError}
              </div>
            ) : null}
          </div>
        </form>
      </Modal>
    </>
  );
}
