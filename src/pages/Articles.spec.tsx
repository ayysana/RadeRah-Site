import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiArticleSummary, ApiContentCategory } from "../lib/content";
import Articles from "./Articles";

const category: ApiContentCategory = {
  id: "cat-1",
  kind: "ARTICLE",
  slug: "rahnama",
  name: "راهنمای مطالعه",
  description: null,
  order: 0,
  isActive: true,
};

const article: ApiArticleSummary = {
  id: "a1",
  slug: "barnameh-rizi",
  title: "برنامه‌ریزی برای کنکور",
  excerpt: "راهنمای گام‌به‌گام",
  coverImageUrl: null,
  category: { id: "cat-1", slug: "rahnama", name: "راهنمای مطالعه" },
  tags: ["کنکور"],
  seoTitle: null,
  seoDescription: null,
  status: "PUBLISHED",
  viewCount: 12,
  publishedAt: "2026-01-05T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-05T00:00:00.000Z",
  author: null,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function mockContentApi(options: {
  articles?: { status?: number; body?: unknown };
} = {}) {
  const articlesStatus = options.articles?.status ?? 200;
  const articlesBody = options.articles?.body ?? {
    items: [article],
    page: 1,
    limit: 9,
    total: 1,
    totalPages: 1,
  };
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes("/content/categories")) {
      return jsonResponse({ groups: [{ kind: "ARTICLE", categories: [category] }] });
    }
    if (String(url).includes("/articles")) {
      return jsonResponse(articlesBody, articlesStatus);
    }
    return jsonResponse({ message: "not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderArticles() {
  return render(
    <MemoryRouter>
      <Articles />
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Articles page", () => {
  it("renders published articles with their category", async () => {
    mockContentApi();
    renderArticles();
    expect(await screen.findByText("برنامه‌ریزی برای کنکور")).toBeTruthy();
    expect(screen.getByText("راهنمای گام‌به‌گام")).toBeTruthy();
    expect(
      screen.getAllByRole("option", { name: "راهنمای مطالعه" }).length,
    ).toBeGreaterThan(0);
  });

  it("shows the empty state when nothing is published", async () => {
    mockContentApi({
      articles: { body: { items: [], page: 1, limit: 9, total: 0, totalPages: 1 } },
    });
    renderArticles();
    expect(await screen.findByText("مقاله‌ای یافت نشد")).toBeTruthy();
  });

  it("shows an error state when the list request fails", async () => {
    mockContentApi({ articles: { status: 500, body: { message: "خطای سرور" } } });
    renderArticles();
    expect(await screen.findByText("بارگذاری مقالات ناموفق بود")).toBeTruthy();
  });
});
