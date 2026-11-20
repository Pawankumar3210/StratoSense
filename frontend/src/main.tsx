import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ApiStatusProvider } from "./contexts/ApiStatusContext";
import { HistoryProvider } from "./contexts/HistoryContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <ApiStatusProvider>
        <HistoryProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </HistoryProvider>
      </ApiStatusProvider>
    </ThemeProvider>
  </StrictMode>,
);
