import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { useConfirm } from "../context/ConfirmContext.jsx";
import { api } from "../lib/api.js";
import { dateLong, errorText, monthLabel, weekdayLong } from "../lib/format.js";
import { Icon } from "./Icon.jsx";
import { Modal } from "./Modal.jsx";

const MODULES = [
  { path: "/dashboard", label: "Dashboard", icon: "layout-dashboard", group: "Overview" },
  { path: "/pending-payments", label: "Pending Payments", icon: "receipt-text", group: "Finance" },
  { path: "/bank-accounts", label: "Bank Accounts", icon: "landmark", group: "Finance" },
  { path: "/investments", label: "Investments", icon: "trending-up", group: "Finance" },
  { path: "/own-vehicles", label: "Own Vehicles", icon: "car-front", group: "Operations" },
  { path: "/diesel", label: "Diesel & Pump Payments", icon: "fuel", group: "Operations" },
  { path: "/spare-parts", label: "Vehicle Spare Parts", icon: "wrench", group: "Operations" },
  { path: "/driver-salaries", label: "Driver Salaries", icon: "users-round", group: "Operations" },
];

const PAGE_TITLES = {
  "/dashboard": "Dashboard",
  "/pending-payments": "Pending Payments",
  "/spare-parts": "Vehicle Spare Parts",
  "/bank-accounts": "Bank Accounts",
  "/investments": "Total Investment",
  "/driver-salaries": "Driver Salaries",
  "/own-vehicles": "Own Vehicles",
  "/diesel": "Diesel & Pump Payments",
};

const ROLE_LABEL = {
  admin: "Owner access",
  accountant: "Accountant access",
  viewer: "View-only access",
};

function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handler = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);
  return { open, setOpen, ref };
}

export function AppShell() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [meta, setMeta] = useState(null);
  const [metaTick, setMetaTick] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });

  const notifMenu = useMenu();
  const userMenu = useMenu();
  const searchBox = useRef(null);
  const searchInput = useRef(null);

  const pageTitle = PAGE_TITLES[location.pathname] || "Dashboard";

  useEffect(() => {
    document.title = `${pageTitle} · Geo Shalmani TMS`;
  }, [pageTitle]);

  useEffect(() => {
    document.body.classList.toggle("sidebar-open", mobileOpen);
    return () => document.body.classList.remove("sidebar-open");
  }, [mobileOpen]);

  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
    setSearchQuery("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);

  useEffect(() => {
    const handler = () => setMetaTick((value) => value + 1);
    window.addEventListener("tms:data-changed", handler);
    return () => window.removeEventListener("tms:data-changed", handler);
  }, []);

  useEffect(() => {
    let active = true;
    api.dashboard
      .summary()
      .then((response) => {
        if (active) setMeta(response.data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname, metaTick]);

  useEffect(() => {
    const handler = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInput.current?.focus();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (!searchOpen) return undefined;
    const handler = (event) => {
      if (searchBox.current && !searchBox.current.contains(event.target)) setSearchOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [searchOpen]);

  const searchResults = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return MODULES.filter(
      (item) =>
        !query ||
        item.label.toLowerCase().includes(query) ||
        item.group.toLowerCase().includes(query)
    );
  }, [searchQuery]);

  const badges = useMemo(
    () => ({
      "/pending-payments": meta?.receivables?.pendingCount || 0,
      "/spare-parts": meta?.spareParts?.pendingCount || 0,
      "/driver-salaries": meta?.payroll?.dueCount || 0,
    }),
    [meta]
  );

  const notifications = useMemo(() => {
    if (!meta) return [];
    const items = [];
    const due = meta.payroll?.dueCount || 0;
    const overdue = meta.receivables?.overdueCount || 0;
    if (due > 0) {
      items.push({
        path: "/driver-salaries",
        icon: "users-round",
        tone: "amber",
        text: `${due} salary ${due === 1 ? "account is" : "accounts are"} still to pay for ${monthLabel(meta.monthKey)}.`,
        meta: "Payroll",
      });
    }
    if (overdue > 0) {
      items.push({
        path: "/pending-payments",
        icon: "triangle-alert",
        tone: "rose",
        text: `${overdue} customer payments are overdue by more than 30 days.`,
        meta: "Receivables",
      });
    }
    if (meta.banks?.monthReceived) {
      items.push({
        path: "/bank-accounts",
        icon: "arrow-down-left",
        tone: "green",
        text: `PKR ${Number(meta.banks.monthReceived).toLocaleString("en-PK")} received across your accounts this month.`,
        meta: "Banking",
      });
    }
    return items;
  }, [meta]);

  const newCount = notifications.length;

  const handleSearchKey = (event) => {
    if (event.key === "Escape") {
      setSearchOpen(false);
      searchInput.current?.blur();
    }
    if (event.key === "Enter" && searchResults[0]) {
      event.preventDefault();
      navigate(searchResults[0].path);
      setSearchOpen(false);
      setSearchQuery("");
      searchInput.current?.blur();
    }
  };

  const openSettings = () => {
    userMenu.setOpen(false);
    setPasswordError("");
    setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setSettingsOpen(true);
  };

  const handleSignOut = async () => {
    userMenu.setOpen(false);
    const ok = await confirm({
      title: "Sign out of Geo Shalmani?",
      message: "You will need to sign in again to access the system.",
      confirmLabel: "Sign out",
      icon: "log-out",
    });
    if (!ok) return;
    await logout();
    navigate("/login", { replace: true });
  };

  const handlePasswordSubmit = async (event) => {
    event.preventDefault();
    setPasswordError("");
    if (!passwordForm.currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (!/[A-Za-z]/.test(passwordForm.newPassword) || !/\d/.test(passwordForm.newPassword)) {
      setPasswordError("New password must include at least one letter and one number.");
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    setPasswordSaving(true);
    try {
      await api.auth.changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setSettingsOpen(false);
      toast("Password updated", "success", "Your session has been refreshed securely.");
    } catch (error) {
      setPasswordError(errorText(error, "Could not update your password."));
    } finally {
      setPasswordSaving(false);
    }
  };

  const sidebar = (
    <aside className="sidebar">
      <Link className="brand" to="/dashboard" aria-label="Geo Shalmani dashboard">
        <img src="/logo.svg" alt="" className="brand-logo" />
        <div>
          <div className="brand-name">GEO SHALMANI</div>
          <div className="brand-sub">Transport Management</div>
        </div>
      </Link>

      <nav className="side-nav" aria-label="Main navigation">
        <div className="nav-group">
          <div className="nav-label">Overview</div>
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="layout-dashboard" className="nav-ic" />
            <span>Dashboard</span>
          </NavLink>
        </div>

        <div className="nav-group">
          <div className="nav-label">Finance</div>
          <NavLink
            to="/pending-payments"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="receipt-text" className="nav-ic" />
            <span>Pending Payments</span>
            {badges["/pending-payments"] > 0 ? (
              <span className="nav-badge">{badges["/pending-payments"]}</span>
            ) : null}
          </NavLink>
          <NavLink
            to="/bank-accounts"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="landmark" className="nav-ic" />
            <span>Bank Accounts</span>
          </NavLink>
          <NavLink
            to="/investments"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="trending-up" className="nav-ic" />
            <span>Investments</span>
          </NavLink>
        </div>

        <div className="nav-group">
          <div className="nav-label">Operations</div>
          <NavLink
            to="/own-vehicles"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="car-front" className="nav-ic" />
            <span>Own Vehicles</span>
          </NavLink>
          <NavLink
            to="/diesel"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="fuel" className="nav-ic" />
            <span>Diesel &amp; Pump Payments</span>
          </NavLink>
          <NavLink
            to="/spare-parts"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="wrench" className="nav-ic" />
            <span>Vehicle Spare Parts</span>
            {badges["/spare-parts"] > 0 ? (
              <span className="nav-badge">{badges["/spare-parts"]}</span>
            ) : null}
          </NavLink>
          <NavLink
            to="/driver-salaries"
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon name="users-round" className="nav-ic" />
            <span>Driver Salaries</span>
            {badges["/driver-salaries"] > 0 ? (
              <span className="nav-badge">{badges["/driver-salaries"]}</span>
            ) : null}
          </NavLink>
        </div>
      </nav>

      <div className="side-bottom">
        <div className="side-quote">
          <div className="side-quote-kicker">
            <Icon name="truck" className="h-3 w-3" /> Since 2018
          </div>
          <div className="side-quote-text">
            Moving Pakistan
            <br />
            Stronger Together
          </div>
        </div>
        <div className="side-meta">
          <span>Geo Shalmani TMS · v1.0</span>
          <span>2026</span>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {sidebar}
      <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} aria-hidden="true" />

      <div className="main-wrap">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
            >
              <Icon name="menu" size={20} />
            </button>
            <div className="crumbs">
              <span className="crumb-root">
                <Icon name="home" size={14} />
                <span>Geo Shalmani</span>
              </span>
              <Icon name="chevron-right" className="crumb-sep" size={12} />
              <span className="crumb-current">{pageTitle}</span>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-search" ref={searchBox}>
              <Icon name="search" className="search-ic" />
              <input
                ref={searchInput}
                type="text"
                placeholder="Search modules…"
                autoComplete="off"
                aria-label="Search modules"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={handleSearchKey}
              />
              <span className="kbd">Ctrl K</span>
              {searchOpen ? (
                <div className="search-panel">
                  <div className="search-panel-title">
                    {searchQuery ? "Matching modules" : "Jump to a module"}
                  </div>
                  {searchResults.length ? (
                    searchResults.map((item) => (
                      <Link
                        className="search-result"
                        to={item.path}
                        key={item.path}
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery("");
                        }}
                      >
                        <Icon name={item.icon} size={14} />
                        <span>{item.label}</span>
                        <small>{item.group}</small>
                      </Link>
                    ))
                  ) : (
                    <div className="search-empty">No module matches “{searchQuery}”.</div>
                  )}
                </div>
              ) : null}
            </div>

            <div className="topbar-date">
              <Icon name="calendar-days" size={14} />
              <span>{weekdayLong()}</span>
            </div>

            <div className="dropdown-wrap" ref={notifMenu.ref}>
              <button
                className="icon-btn"
                type="button"
                aria-label="Notifications"
                aria-expanded={notifMenu.open}
                onClick={() => notifMenu.setOpen((value) => !value)}
              >
                <Icon name="bell" size={17} />
                {newCount > 0 ? <span className="bell-dot" /> : null}
              </button>
              {notifMenu.open ? (
                <div className="dropdown-panel wide">
                  <div className="dropdown-head">
                    <span className="dropdown-title">Notifications</span>
                    <span className={`badge ${newCount ? "badge-pending" : "badge-paid"}`}>
                      {newCount ? `${newCount} new` : "All clear"}
                    </span>
                  </div>
                  {notifications.length ? (
                    notifications.map((item) => (
                      <Link
                        className="notif-item"
                        to={item.path}
                        key={item.path}
                        onClick={() => notifMenu.setOpen(false)}
                      >
                        <span className={`notif-ic tone-${item.tone}`}>
                          <Icon name={item.icon} size={16} />
                        </span>
                        <div className="notif-body">
                          <p>{item.text}</p>
                          <span>{item.meta} · Today</span>
                        </div>
                      </Link>
                    ))
                  ) : (
                    <div className="notif-empty">
                      <Icon name="circle-check-big" />
                      <p>Everything is up to date.</p>
                    </div>
                  )}
                  <div className="dropdown-head notif-foot">
                    <Link
                      className="dropdown-link"
                      to="/dashboard"
                      onClick={() => notifMenu.setOpen(false)}
                    >
                      View dashboard
                    </Link>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="dropdown-wrap" ref={userMenu.ref}>
              <button
                className="user-menu"
                type="button"
                aria-label="Open account menu"
                aria-expanded={userMenu.open}
                onClick={() => userMenu.setOpen((value) => !value)}
              >
                <span className="user-avatar">{user?.name?.charAt(0)?.toUpperCase() || "A"}</span>
                <span>
                  <span className="user-name">{user?.name || "Admin"}</span>
                  <span className="user-role" style={{ display: "block" }}>
                    {ROLE_LABEL[user?.role] || "Signed in"}
                  </span>
                </span>
                <Icon name="chevron-down" />
              </button>
              {userMenu.open ? (
                <div className="dropdown-panel">
                  <div className="dropdown-head">
                    <div>
                      <div className="dropdown-title">{user?.name || "Admin"}</div>
                      <div className="user-email">{user?.email}</div>
                    </div>
                    <span className="badge badge-info">{user?.role || "admin"}</span>
                  </div>
                  <button className="dropdown-item" type="button" onClick={openSettings}>
                    <Icon name="user-round" /> Company profile
                  </button>
                  <button className="dropdown-item" type="button" onClick={openSettings}>
                    <Icon name="settings" /> Account settings
                  </button>
                  <button className="dropdown-item danger" type="button" onClick={handleSignOut}>
                    <Icon name="log-out" /> Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="page-main">
          <Outlet />
        </main>

        <footer className="page-footer">
          <span>
            © 2026 <strong>Geo Shalmani Carriage Company</strong> · All amounts in PKR
          </span>
          <span>Transport Management System · v1.0</span>
        </footer>
      </div>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Account settings"
        subtitle="Your profile details and sign-in password."
        footer={
          <>
            <span className="left-note">Changes are saved to your account immediately.</span>
            <button className="btn btn-secondary" type="button" onClick={() => setSettingsOpen(false)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="submit"
              form="accountSettingsForm"
              disabled={passwordSaving}
            >
              {passwordSaving ? <span className="spinner sm" /> : <Icon name="save" />}
              {passwordSaving ? "Saving…" : "Update password"}
            </button>
          </>
        }
      >
        <div className="profile-line">
          <span className="profile-avatar">{user?.name?.charAt(0)?.toUpperCase() || "A"}</span>
          <div>
            <strong>{user?.name || "Admin"}</strong>
            <span>{user?.email}</span>
          </div>
          <span className="badge badge-info">{ROLE_LABEL[user?.role] || "Signed in"}</span>
        </div>

        <div className="profile-company">
          <div>
            <span>Company</span>
            <strong>Geo Shalmani Carriage Company</strong>
          </div>
          <div>
            <span>Office</span>
            <strong>Iskanderabad Road, Gulen Khel, Mianwali</strong>
          </div>
        </div>

        <div className="form-section-title">
          <Icon name="lock" /> Change password
        </div>
        <form id="accountSettingsForm" onSubmit={handlePasswordSubmit} noValidate>
          <div className="form-grid">
            <div className="field col-span-2">
              <label className="field-label" htmlFor="currentPassword">
                Current password <span className="req">*</span>
              </label>
              <input
                id="currentPassword"
                className="input"
                type="password"
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={(event) =>
                  setPasswordForm((form) => ({ ...form, currentPassword: event.target.value }))
                }
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="newPassword">
                New password <span className="req">*</span>
              </label>
              <input
                id="newPassword"
                className="input"
                type="password"
                autoComplete="new-password"
                value={passwordForm.newPassword}
                onChange={(event) =>
                  setPasswordForm((form) => ({ ...form, newPassword: event.target.value }))
                }
              />
              <span className="field-hint">At least 8 characters with a letter and a number.</span>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="confirmPassword">
                Confirm new password <span className="req">*</span>
              </label>
              <input
                id="confirmPassword"
                className="input"
                type="password"
                autoComplete="new-password"
                value={passwordForm.confirmPassword}
                onChange={(event) =>
                  setPasswordForm((form) => ({ ...form, confirmPassword: event.target.value }))
                }
              />
            </div>
          </div>
          {passwordError ? (
            <div className="form-error">
              <Icon name="circle-alert" /> {passwordError}
            </div>
          ) : null}
        </form>
      </Modal>
    </>
  );
}
