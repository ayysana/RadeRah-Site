import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiPlayerAccess } from "../lib/platform";
import LessonPlayer from "./LessonPlayer";

const access: ApiPlayerAccess = {
  lessonId: "lesson-1",
  courseId: "course-1",
  courseSlug: "dore-1",
  title: "درس اول",
  licenseKey: "sp-key-secret",
  spotplayerCourseId: "sp-course-1",
  spotplayerItemId: "sp-item-1",
  expiresAt: "2027-01-01T00:00:00.000Z",
  status: "ACTIVE",
  player: {
    scriptUrl: "https://app.spotplayer.ir/assets/js/app-api.js",
    cookieUrl: "/api/v1/spotplayer/cookie",
    sidePanel: false,
  },
};

class FakeSpotPlayer {
  static instances: FakeSpotPlayer[] = [];
  opened: Array<[string, string | undefined, string | undefined]> = [];

  constructor(
    public element: HTMLElement,
    public cookieUrl: string,
    public side?: boolean,
    public cookieName?: string,
  ) {
    FakeSpotPlayer.instances.push(this);
  }

  async Open(key: string, course?: string, item?: string): Promise<void> {
    this.opened.push([key, course, item]);
  }

  async Stop(): Promise<void> {}

  async Hide(): Promise<void> {}
}

afterEach(() => {
  delete (window as { SpotPlayer?: unknown }).SpotPlayer;
  FakeSpotPlayer.instances = [];
  vi.restoreAllMocks();
  document
    .querySelectorAll("script[data-spotplayer-script]")
    .forEach((node) => node.remove());
});

describe("LessonPlayer", () => {
  it("shows a loading placeholder", () => {
    render(<LessonPlayer title="درس اول" status="loading" />);
    expect(screen.getByText("در حال آماده‌سازی پخش‌کننده…")).toBeTruthy();
  });

  it("explains when the lesson has no video", () => {
    render(<LessonPlayer title="درس اول" status="no-video" />);
    expect(screen.getByText(/هنوز ویدیویی/)).toBeTruthy();
  });

  it("explains when SpotPlayer is not configured instead of faking playback", () => {
    render(<LessonPlayer title="درس اول" status="unconfigured" />);
    expect(
      screen.getByText(/پخش‌کنندهٔ ویدیو هنوز پیکربندی نشده است/),
    ).toBeTruthy();
  });

  it("shows the access error and retries on demand", async () => {
    const onRetry = vi.fn();
    render(
      <LessonPlayer
        title="درس اول"
        status="error"
        error="دسترسی منقضی شده است."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("دسترسی منقضی شده است.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /تلاش دوباره/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("opens the official SpotPlayer player with the license key, never rendering it", async () => {
    (window as { SpotPlayer?: unknown }).SpotPlayer = FakeSpotPlayer;
    const { container } = render(
      <LessonPlayer title="درس اول" status="ready" access={access} />,
    );

    await waitFor(() => expect(FakeSpotPlayer.instances).toHaveLength(1));
    const instance = FakeSpotPlayer.instances[0];
    await waitFor(() => expect(instance.opened).toHaveLength(1));
    expect(instance.opened[0]).toEqual(["sp-key-secret", "sp-course-1", "sp-item-1"]);
    expect(instance.cookieUrl).toBe("/api/v1/spotplayer/cookie");
    expect(container.textContent).not.toContain("sp-key-secret");
  });
});
