import "@rainbow-me/rainbowkit/styles.css";

import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import { App } from "@/App";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { registerLazyLoadRecovery } from "@/lib/lazyLoadRecovery";
import { captureDiscordCallback } from "@/lib/discordCollector";
import { registerFocusInput } from "@/lib/focusInput";
import { AppProviders } from "@/providers/AppProviders";
import { BoosterOpeningProvider } from "@/providers/BoosterOpeningProvider";

import "@/globals.css";

captureDiscordCallback();
registerLazyLoadRecovery();
const unregisterFocusInput = registerFocusInput();
if (import.meta.hot) import.meta.hot.dispose(unregisterFocusInput);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProviders>
        <AppErrorBoundary>
          <BoosterOpeningProvider>
            <App />
          </BoosterOpeningProvider>
        </AppErrorBoundary>
      </AppProviders>
    </BrowserRouter>
  </React.StrictMode>
);
