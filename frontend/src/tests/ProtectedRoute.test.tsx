import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ProtectedRoute } from "@/components/common/ProtectedRoute";
import { useAuth } from "@/store/authContext";

vi.mock("@/store/authContext", () => ({
  useAuth: vi.fn()
}));

const mockedUseAuth = vi.mocked(useAuth);

describe("ProtectedRoute", () => {
  it("redirects unauthenticated users to /login", () => {
    mockedUseAuth.mockReturnValue({
      user: null,
      token: null,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn()
    });

    render(
      <MemoryRouter initialEntries={["/work-orders/new"]}>
        <Routes>
          <Route path="/login" element={<div>Login Screen</div>} />
          <Route element={<ProtectedRoute />}>
            <Route path="/work-orders/new" element={<div>New Order</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Login Screen")).toBeInTheDocument();
  });

  it("blocks unauthorized roles and redirects to home", () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: "u1",
        name: "Tech User",
        email: "tech@fieldops.local",
        role: "TECHNICIAN",
        technicianId: "t1"
      },
      token: "jwt-token",
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn()
    });

    render(
      <MemoryRouter initialEntries={["/work-orders/new"]}>
        <Routes>
          <Route path="/" element={<div>Home Dashboard</div>} />
          <Route element={<ProtectedRoute allowedRoles={["DISPATCHER"]} />}>
            <Route path="/work-orders/new" element={<div>New Order</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Home Dashboard")).toBeInTheDocument();
  });
});
