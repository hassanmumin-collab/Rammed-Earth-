import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { I18nextProvider } from "react-i18next";
import { createI18n } from "@earthworks/i18n";
import { registerSW } from "virtual:pwa-register";
import { AuthProvider } from "./lib/auth";
import { App } from "./App";
import "./index.css";

registerSW({ immediate: true });
const i18n = createI18n("en");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </I18nextProvider>
  </StrictMode>,
);
