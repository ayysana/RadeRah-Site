import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "../App";

const course = vi.hoisted(() => vi.fn().mockResolvedValue({
  id: "course-1", slug: "sample-course", title: "دورهٔ آزمایشی", field: "hum",
  teacherName: "مدرس", price: 1000, compareAtPrice: null, durationHours: 1,
  lessonCount: 0, sectionCount: 0, studentCount: 0, featured: false,
  coverImageUrl: null, rating: { avg: 0, count: 0 }, description: "توضیحات",
  sections: [], reviews: [], enrolled: false, progress: { completed: 0, total: 0, percent: 0 },
}));

vi.mock("../lib/platform", () => ({ platform: { course } }));
vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return { ...actual, api: { ...actual.api, me: vi.fn().mockResolvedValue({ user: null }), publicSettings: vi.fn().mockResolvedValue({ settings: {} }) } };
});

describe("course route", () => {
  it("loads the selected course by its slug", async () => {
    window.location.hash = "#/courses/sample-course";
    render(<App />);
    expect(await screen.findByRole("heading", { name: "دورهٔ آزمایشی" })).toBeTruthy();
    expect(course).toHaveBeenCalledWith("sample-course");
  });
});
