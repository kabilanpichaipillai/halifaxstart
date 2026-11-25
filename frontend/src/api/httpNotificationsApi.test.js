import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getNotificationSettings,
  updateNotificationSettings,
} from "./httpNotificationsApi";
import { ApiError } from "./ApiError";

const ALL_ON = {
  deadline_reminders: true,
  next_step_emails: true,
  weekly_summary: true,
};

function respond(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HTTP notifications API (#185 contract)", () => {
  it("GETs the three switches with cookies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(respond(200, ALL_ON));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getNotificationSettings()).resolves.toEqual(ALL_ON);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/notifications/settings", {
      method: "GET",
      credentials: "include",
    });
  });

  it("PATCHes only the changed switch and returns all three", async () => {
    const saved = { ...ALL_ON, weekly_summary: false };
    const fetchMock = vi.fn().mockResolvedValue(respond(200, saved));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      updateNotificationSettings({ weekly_summary: false }),
    ).resolves.toEqual(saved);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/notifications/settings", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekly_summary: false }),
    });
  });

  it("turns a refused save (422) into an ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(respond(422, { detail: [] })),
    );

    const error = await updateNotificationSettings({ sms: true }).catch(
      (e) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
  });
});
