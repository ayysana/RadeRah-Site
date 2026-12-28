import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { platform } from "./platform";

function mockFetch(body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
}

describe("platform api client", () => {
  beforeEach(() => {
    document.cookie = "raderah_csrf=csrf-123; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("builds course list query strings from filters", async () => {
    mockFetch({ items: [], page: 1, limit: 20, total: 0, totalPages: 1 });
    await platform.courses({ field: "exp", search: "زیست", page: 2, limit: 10 });
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toBe("/api/v1/courses?field=exp&search=%D8%B2%DB%8C%D8%B3%D8%AA&page=2&limit=10");
  });

  it("omits the field filter for the 'all' option", async () => {
    mockFetch({ items: [], page: 1, limit: 20, total: 0, totalPages: 1 });
    await platform.courses({ field: "all" });
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toBe("/api/v1/courses");
  });

  it("sends CSRF header and JSON body when enrolling", async () => {
    mockFetch({ id: "e1", status: "ACTIVE" });
    await platform.enroll("course-1");
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(call[0]).toBe("/api/v1/enrollments");
    expect(call[1].method).toBe("POST");
    expect(call[1].body).toBe(JSON.stringify({ courseId: "course-1" }));
    expect((call[1].headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-123");
  });

  it("encodes slugs and lesson ids in lesson access requests", async () => {
    mockFetch({ id: "l1" });
    await platform.lesson("دوره-پزشکی", "lesson/1");
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toBe(
      `/api/v1/courses/${encodeURIComponent("دوره-پزشکی")}/lessons/${encodeURIComponent("lesson/1")}`,
    );
  });

  it("submits progress updates to the enrollment endpoint", async () => {
    mockFetch({ id: "p1", completed: true });
    await platform.updateProgress("c1", { lessonId: "l1", completed: true, watchedSeconds: 300 });
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(call[0]).toBe("/api/v1/enrollments/c1/progress");
    expect(call[1].body).toBe(
      JSON.stringify({ lessonId: "l1", completed: true, watchedSeconds: 300 }),
    );
  });
});
