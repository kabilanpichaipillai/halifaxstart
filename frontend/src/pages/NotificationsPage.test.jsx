import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { notificationsApi } from "../api";
import { logIn, SEEDED_EMAIL, SEEDED_PASSWORD } from "../api/mockAuthApi";
import { renderApp } from "../test/renderApp";

const signIn = () =>
  logIn({ email: SEEDED_EMAIL, password: SEEDED_PASSWORD, rememberMe: false });
const SWITCHES = [
  "Deadline reminders",
  "Next-step notifications",
  "Weekly summary",
];

async function openPage() {
  await signIn();
  renderApp("/settings/notifications");
  await screen.findByRole("heading", { level: 1, name: "Notifications" });
}

describe("Notifications page (#185)", () => {
  it("shows the three switches, all on to start with", async () => {
    await openPage();

    for (const name of SWITCHES) {
      expect(screen.getByRole("switch", { name })).toBeChecked();
    }
  });

  it("saves a switch as soon as it is changed, with a small confirmation", async () => {
    const user = userEvent.setup();
    await openPage();

    await user.click(screen.getByRole("switch", { name: "Weekly summary" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    expect(
      screen.getByRole("switch", { name: "Weekly summary" }),
    ).not.toBeChecked();
    expect(await notificationsApi.getNotificationSettings()).toEqual({
      deadline_reminders: true,
      next_step_emails: true,
      weekly_summary: false,
    });
  });

  it("shows the saved switches on the next visit", async () => {
    await signIn();
    await notificationsApi.updateNotificationSettings({
      deadline_reminders: false,
    });
    renderApp("/settings/notifications");

    expect(
      await screen.findByRole("switch", { name: "Deadline reminders" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("switch", { name: "Weekly summary" }),
    ).toBeChecked();
  });

  it("puts the switch back and says so when saving fails", async () => {
    const user = userEvent.setup();
    await openPage();
    vi.spyOn(notificationsApi, "updateNotificationSettings").mockRejectedValue(
      new Error(),
    );

    await user.click(
      screen.getByRole("switch", { name: "Deadline reminders" }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("couldn’t save");
    await waitFor(() =>
      expect(
        screen.getByRole("switch", { name: "Deadline reminders" }),
      ).toBeChecked(),
    );
  });

  it("is reached from the Profile menu", async () => {
    const user = userEvent.setup();
    await signIn();
    renderApp("/profile");

    await user.click(
      await screen.findByRole("link", { name: "Notifications" }),
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: "Notifications" }),
    ).toBeInTheDocument();
  });
});
