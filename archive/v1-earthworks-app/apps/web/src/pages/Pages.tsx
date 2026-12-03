import { useTranslation } from "react-i18next";
import { MissingConfigError } from "@earthworks/core";
import { configStore } from "../lib/config";

const Stub = ({ title }: { title: string }) => {
  const { t } = useTranslation();
  return <div><h1 className="mb-2 text-2xl font-bold">{title}</h1><p>{t("common.comingSoon")}</p></div>;
};

export const HomePage = () => { const { t } = useTranslation(); return <Stub title={t("nav.home")} />; };
export const ProjectsPage = () => { const { t } = useTranslation(); return <Stub title={t("nav.projects")} />; };
export const ApprovalsPage = () => { const { t } = useTranslation(); return <Stub title={t("nav.approvals")} />; };
export const ForemanPage = () => { const { t } = useTranslation(); return <Stub title={t("nav.foreman")} />; };

/** Admin: shows every config key still missing, using the MissingConfigError message (spec section 3). */
export function AdminPage() {
  const { t } = useTranslation();
  const missing = configStore.listMissing();
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold">{t("nav.admin")}</h1>
      <p className="mb-4 text-sm">config_version {configStore.version}</p>
      <h2 className="mb-2 font-semibold">{t("config.missingTitle")} ({missing.length})</h2>
      <ul className="space-y-1 text-sm">
        {missing.map((m) => (
          <li key={m.ref} title={new MissingConfigError(m.ref, m.todo).message}>
            <code>{m.ref}</code>{m.todo ? ` — ${m.todo}` : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}
