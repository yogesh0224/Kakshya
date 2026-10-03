import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppRoutes } from "../../app/router";
import { NetworkProvider } from "../../app/workspace";
function renderRoute(path = "/teacher/today") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <NetworkProvider>
          <AppRoutes />
        </NetworkProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe("teaching continuity", () => {
  it("has one dominant start action and opens the same class in preflight", async () => {
    renderRoute();
    const start = await screen.findByRole("link", { name: "Start class" });
    expect(screen.getAllByRole("link", { name: "Start class" })).toHaveLength(
      1,
    );
    expect(screen.getByText("Starts in 18 minutes")).toBeInTheDocument();
    await userEvent.click(start);
    expect(
      await screen.findByRole("heading", { name: "Ready to teach?" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Database Management Systems")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Enter demo classroom" }),
    ).toBeEnabled();
  });
  it("blocks demo entry until the missing provider is explicitly selected", async () => {
    renderRoute("/live/dbms/preflight?scenario=provider");
    const enter = await screen.findByRole("button", {
      name: "Enter demo classroom",
    });
    expect(enter).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: "Use demo provider" }),
    );
    expect(enter).toBeEnabled();
  });
  it("blocks starting offline while keeping teaching context readable", async () => {
    renderRoute("/teacher/today?scenario=offline");
    expect(
      await screen.findByText("Start unavailable offline"),
    ).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.queryByRole("link", { name: "Start class" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Prepared for next class" }),
    ).toHaveTextContent("Normalization.pdf");
  });
  it("lets a teacher create a name-only sample class from the empty state", async () => {
    renderRoute("/teacher/classes?scenario=empty");
    await userEvent.click(
      await screen.findByRole("button", { name: "Create class" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Create sample class" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a class name");
    await userEvent.type(
      screen.getByRole("textbox", { name: "Class name" }),
      "Evening Tuition",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Create sample class" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Evening Tuition" }),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText("0 students")).toBeInTheDocument();
  });
});
