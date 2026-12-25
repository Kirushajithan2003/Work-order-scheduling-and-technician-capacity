import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "@/pages/LoginPage";
import { ApiClientError } from "@/services/apiClient";

const mockLogin = vi.fn();

vi.mock("@/store/authContext", () => ({
  useAuth: () => ({
    user: null,
    token: null,
    isLoading: false,
    login: mockLogin,
    logout: vi.fn()
  })
}));

describe("LoginPage", () => {
  beforeEach(() => {
    mockLogin.mockReset();
  });

  it("submits credentials and handles invalid login error", async () => {
    mockLogin.mockRejectedValueOnce(
      new ApiClientError(401, "Invalid email or password", "INVALID_CREDENTIALS")
    );

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email/i), "dispatcher@fieldops.local");
    await user.type(screen.getByLabelText(/password/i), "WrongPass!");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password");
    });
    expect(mockLogin).toHaveBeenCalledWith("dispatcher@fieldops.local", "WrongPass!");
  });

  it("shows validation error when password is missing", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText(/email/i), "dispatcher@fieldops.local");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(screen.getByRole("alert")).toHaveTextContent("Password is required");
    expect(mockLogin).not.toHaveBeenCalled();
  });
});
