import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiCourseSummary } from "../lib/platform";
import { Courses } from "./Courses";

const course: ApiCourseSummary = {
  id: "course-1",
  slug: "dore-zist",
  title: "دورهٔ جامع زیست",
  subtitle: null,
  field: "exp",
  category: null,
  instructor: null,
  teacherName: "استاد رضایی",
  price: 250_000,
  compareAtPrice: null,
  durationHours: 12,
  status: "PUBLISHED",
  featured: false,
  coverImageUrl: null,
  lessonCount: 8,
  sectionCount: 4,
  studentCount: 30,
  rating: { avg: 4.5, count: 10 },
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedAt: "2026-01-02T00:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderCourses() {
  return render(
    <MemoryRouter>
      <Courses />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Courses page", () => {
  it("shows loading skeletons before the list resolves", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const { container } = renderCourses();
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });

  it("renders courses returned by the API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ items: [course], page: 1, limit: 50, total: 1, totalPages: 1 }),
      ),
    );
    renderCourses();
    expect(await screen.findByText("دورهٔ جامع زیست")).toBeTruthy();
    expect(screen.getByText("استاد رضایی")).toBeTruthy();
    expect(screen.getByText("۲۵۰٬۰۰۰ تومان")).toBeTruthy();
  });

  it("shows an empty state when no course matches", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ items: [], page: 1, limit: 50, total: 0, totalPages: 1 }),
      ),
    );
    renderCourses();
    expect(await screen.findByText("دوره‌ای پیدا نشد")).toBeTruthy();
  });

  it("shows an error state and retries on demand", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: "سرور در دسترس نیست" }, 500))
      .mockResolvedValueOnce(
        jsonResponse({ items: [course], page: 1, limit: 50, total: 1, totalPages: 1 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    renderCourses();

    expect(await screen.findByText("سرور در دسترس نیست")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "تلاش دوباره" }));
    expect(await screen.findByText("دورهٔ جامع زیست")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refetches with the selected field filter", async () => {
    const fetchMock = vi.fn(async (_input: unknown) =>
      jsonResponse({ items: [], page: 1, limit: 50, total: 0, totalPages: 1 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderCourses();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());

    await userEvent.click(screen.getByRole("button", { name: "رشتهٔ تجربی" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(([url]) => String(url).includes("field=exp")),
      ).toBe(true),
    );
  });
});
