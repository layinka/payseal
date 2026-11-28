import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { HomePage } from "./pages/HomePage.js";
import { DashboardApp } from "./pages/DashboardApp.js";
import { InvitePage } from "./pages/InvitePage.js";
import { PayInvoicePage } from "./pages/PayInvoicePage.js";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/pay/:id" element={<PayInvoicePage />} />
        <Route path="/app/*" element={<DashboardApp />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
