import { Navigate, Route, Routes } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { canAccess, homePathForRole } from "@earthworks/core";
import { useAuth } from "./lib/auth";
import { ROUTES } from "./routes";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { AdminPage, ApprovalsPage, ForemanPage, HomePage, ProjectsPage } from "./pages/Pages";

const ELEMENTS: Record<string, JSX.Element> = {
  "/": <HomePage />, "/projects": <ProjectsPage />, "/approvals": <ApprovalsPage />, "/foreman": <ForemanPage />, "/admin": <AdminPage />,
};

function Protected() {
  const { t } = useTranslation();
  const { session, profile, loading } = useAuth();
  if (loading) return <p className="p-6">{t("common.loading")}</p>;
  if (!session) return <Navigate to="/login" replace />;
  if (!profile) return <p className="p-6">{t("auth.noProfile")}</p>;
  return <Layout />;
}

export function App() {
  const { profile } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Protected />}>
        {ROUTES.map((r) => (
          <Route key={r.path} path={r.path}
            element={profile && !canAccess(profile.role, r.area) ? <Navigate to={homePathForRole(profile.role)} replace /> : ELEMENTS[r.path]} />
        ))}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
