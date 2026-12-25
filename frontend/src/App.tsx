import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "@/components/common/ProtectedRoute";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { CapacityBoardPage } from "@/pages/CapacityBoardPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { LoginPage } from "@/pages/LoginPage";
import { SchedulingPage } from "@/pages/SchedulingPage";
import { TechnicianDashboardPage } from "@/pages/TechnicianDashboardPage";
import { TechnicianDetailPage } from "@/pages/TechnicianDetailPage";
import { TechnicianFormPage } from "@/pages/TechnicianFormPage";
import { TechniciansPage } from "@/pages/TechniciansPage";
import { WorkOrderDetailPage } from "@/pages/WorkOrderDetailPage";
import { WorkOrderFormPage } from "@/pages/WorkOrderFormPage";
import { WorkOrdersPage } from "@/pages/WorkOrdersPage";
import { AuthProvider } from "@/store/authContext";

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/technicians" element={<TechniciansPage />} />
          <Route path="/technicians/:id" element={<TechnicianDetailPage />} />

          <Route element={<ProtectedRoute allowedRoles={["DISPATCHER", "MANAGER"]} />}>
            <Route path="/technicians/new" element={<TechnicianFormPage />} />
            <Route path="/technicians/:id/edit" element={<TechnicianFormPage />} />
          </Route>

          <Route path="/work-orders" element={<WorkOrdersPage />} />
          <Route path="/work-orders/:id" element={<WorkOrderDetailPage />} />

          <Route element={<ProtectedRoute allowedRoles={["DISPATCHER"]} />}>
            <Route path="/work-orders/new" element={<WorkOrderFormPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={["DISPATCHER", "MANAGER"]} />}>
            <Route path="/schedule" element={<SchedulingPage />} />
            <Route path="/capacity" element={<CapacityBoardPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={["TECHNICIAN"]} />}>
            <Route path="/my-jobs" element={<TechnicianDashboardPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
