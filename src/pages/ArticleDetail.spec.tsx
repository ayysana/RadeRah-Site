import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ArticleDetail from "./ArticleDetail";
import { contentApi, type ApiArticleDetail } from "../lib/content";

vi.mock("../lib/content", () => ({ contentApi: { article: vi.fn() } }));

describe("article detail", () => {
  it("renders the article after loading and updates its metadata", async () => {
    const article: ApiArticleDetail = {
      id: "article-1", slug: "example", title: "عنوان مقاله", excerpt: "خلاصه",
      coverImageUrl: null, category: null, tags: [], seoTitle: null,
      seoDescription: "توضیح مقاله", status: "PUBLISHED", viewCount: 1,
      publishedAt: null, createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z", author: null,
      content: "<p>متن مقاله</p>", related: [],
    };
    vi.mocked(contentApi.article).mockResolvedValue(article);

    render(<MemoryRouter initialEntries={["/articles/example"]}><Routes><Route path="/articles/:slug" element={<ArticleDetail />} /></Routes></MemoryRouter>);

    expect(await screen.findByRole("heading", { name: "عنوان مقاله" })).toBeTruthy();
    expect(screen.getByText("متن مقاله")).toBeTruthy();
    await waitFor(() => expect(document.title).toContain("عنوان مقاله"));
  });

  it("shows the cover once and preserves its caption", async () => {
    vi.mocked(contentApi.article).mockResolvedValue({
      id: "1", slug: "example", title: "عنوان", excerpt: null,
      coverImageUrl: "/api/v1/content/image?key=cover", category: null, tags: [], seoTitle: null,
      seoDescription: null, status: "PUBLISHED", viewCount: 0, publishedAt: null,
      createdAt: "2026-01-01", updatedAt: "2026-01-01", author: null, related: [],
      content: '<figure><img src="/api/v1/content/image?key=cover" alt="کاور"><figcaption>توضیح تصویر</figcaption></figure><p>متن</p>',
    });
    render(<MemoryRouter initialEntries={["/articles/example"]}><Routes><Route path="/articles/:slug" element={<ArticleDetail />} /></Routes></MemoryRouter>);
    expect(await screen.findByText("توضیح تصویر")).toBeTruthy();
    expect(screen.getAllByRole("img")).toHaveLength(1);
  });
});
