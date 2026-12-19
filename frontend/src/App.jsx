import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";
import { ConfirmProvider } from "./context/ConfirmContext.jsx";
import { AppShell } from "./components/AppShell.jsx";
import { Icon } from "./components/Icon.jsx";
import { Spinner } from "./components/PageState.jsx";
import { LoginPage } from "./pages/LoginPage.jsx";
import { DashboardPage } from "./pages/DashboardPage.jsx";
import { PendingPaymentsPage } from "./pages/PendingPaymentsPage.jsx";
import { SparePartsPage } from "./pages/SparePartsPage.jsx";
import { BankAccountsPage } from "./pages/BankAccountsPage.jsx";
import { InvestmentsPage } from "./pages/InvestmentsPage.jsx";
import { DriverSalariesPage } from "./pages/DriverSalariesPage.jsx";
import { OwnVehiclesPage } from "./pages/OwnVehiclesPage.jsx";
import { DieselPage } from "./pages/DieselPage.jsx";
import { FloatingCalculator } from "./components/FloatingCalculator.jsx";

function SignedInCalculator() {
  const { user } = useAuth();
  return user ? <FloatingCalculator /> : null;
}

function AuthSplash() {
  return (
    <div className="auth-splash">
      <div className="auth-splash-brand">
        <img src="/logo.svg" alt="" />
        <div>
          <strong>GEO SHALMANI</strong>
          <span>Transport Management System</span>
        </div>
      </div>
      <div className="auth-splash-loading">
        <Spinner />
        <span>Checking your session…</span>
      </div>
    </div>
  );
}

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <AuthSplash />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <AuthSplash />;
  if (user) return <Navigate to="/dashboard" replace />;
  return <LoginPage />;
}

function NotFoundPage() {
  return (
    <div className="empty-state page-missing">
      <span className="empty-ic">
        <Icon name="compass" />
      </span>
      <h3>Page not found</h3>
      <p>The page you are looking for doesn’t exist or has moved.</p>
      <Link className="btn btn-primary btn-sm" to="/dashboard">
        <Icon name="layout-dashboard" /> Go to dashboard
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <Routes>
              <Route path="/login" element={<LoginRoute />} />
              <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                  <Route index element={<Navigate to="/dashboard" replace />} />
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="pending-payments" element={<PendingPaymentsPage />} />
                  <Route path="spare-parts" element={<SparePartsPage />} />
                  <Route path="bank-accounts" element={<BankAccountsPage />} />
                  <Route path="investments" element={<InvestmentsPage />} />
                  <Route path="driver-salaries" element={<DriverSalariesPage />} />
                  <Route path="own-vehicles" element={<OwnVehiclesPage />} />
                  <Route path="diesel" element={<DieselPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Route>
            </Routes>
            <SignedInCalculator />
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
