import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { errorText } from "../lib/format.js";
import { Icon } from "../components/Icon.jsx";
import { Spinner } from "../components/PageState.jsx";

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from || "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Enter your email address and password.");
      return;
    }
    setBusy(true);
    try {
      await login(email.trim().toLowerCase(), password);
      navigate(from, { replace: true });
    } catch (requestError) {
      setError(errorText(requestError, "Unable to sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div className="login-brand">
          <img src="/logo.svg" alt="" />
          <div>
            <strong>GEO SHALMANI</strong>
            <span>Transport Management System</span>
          </div>
        </div>

        <div className="login-aside-body">
          <div className="login-kicker">Since 2018 · Mianwali</div>
          <h1 className="login-headline">
            One clear view of your <em>transport business.</em>
          </h1>
          <p className="login-copy">
            Receivables, banking, spare parts, investments and driver payroll — together in one
            secure workspace built for everyday use.
          </p>

          <ul className="login-points">
            <li>
              <span className="login-point-ic">
                <Icon name="receipt-text" />
              </span>
              <div>
                <strong>Receivables under control</strong>
                <span>Know every customer due and every rupee received.</span>
              </div>
            </li>
            <li>
              <span className="login-point-ic">
                <Icon name="landmark" />
              </span>
              <div>
                <strong>Banking that stays accurate</strong>
                <span>Running balances update automatically after every entry.</span>
              </div>
            </li>
            <li>
              <span className="login-point-ic">
                <Icon name="users-round" />
              </span>
              <div>
                <strong>Driver salary accounts</strong>
                <span>A separate month-by-month ledger for every driver.</span>
              </div>
            </li>
          </ul>
        </div>

        <div className="login-aside-foot">
          <span>© 2026 Geo Shalmani Carriage Company</span>
          <span>All amounts in PKR</span>
        </div>
      </aside>

      <main className="login-main">
        <form className="login-card" onSubmit={handleSubmit} noValidate>
          <div className="login-card-brand">
            <img src="/logo.svg" alt="" />
            <span>GEO SHALMANI</span>
          </div>

          <div className="login-badge">
            <Icon name="shield-check" /> Secure sign in
          </div>

          <h2>Welcome back</h2>
          <p className="login-sub">Sign in to continue to your transport workspace.</p>

          {error ? (
            <div className="login-error" role="alert">
              <Icon name="circle-alert" />
              <span>{error}</span>
            </div>
          ) : null}

          <label className="login-field" htmlFor="loginEmail">
            <span>Email address</span>
            <div className="login-input-wrap">
              <Icon name="mail" />
              <input
                id="loginEmail"
                type="email"
                className="login-input"
                placeholder="you@geoshalmani.com"
                autoComplete="username"
                autoFocus
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          </label>

          <label className="login-field" htmlFor="loginPassword">
            <span>Password</span>
            <div className="login-input-wrap">
              <Icon name="lock" />
              <input
                id="loginPassword"
                type={showPassword ? "text" : "password"}
                className="login-input has-toggle"
                placeholder="Enter your password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                className="login-eye"
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}
              >
                <Icon name={showPassword ? "eye-off" : "eye"} />
              </button>
            </div>
          </label>

          <button className="btn btn-primary login-submit" type="submit" disabled={busy}>
            {busy ? <Spinner small /> : null}
            {busy ? "Signing in…" : "Sign in"}
            {!busy ? <Icon name="arrow-right" /> : null}
          </button>

          <div className="login-help">
            <Icon name="shield-check" />
            <span>Protected by a secure, httpOnly session cookie.</span>
          </div>
        </form>

        <div className="login-main-foot">
          <span>Geo Shalmani TMS · v1.0</span>
          <span>Authorised users only</span>
        </div>
      </main>
    </div>
  );
}
