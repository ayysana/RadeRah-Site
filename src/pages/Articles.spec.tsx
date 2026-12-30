import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Articles from "./Articles";
import { contentApi, type ApiArticleSummary } from "../lib/content";

vi.mock("../lib/content", () => ({ contentApi: { articles: vi.fn(), categories: vi.fn() } }));

describe("articles page", () => {
  it("features the latest article and filters by the selected topic", async () => {
    const article: ApiArticleSummary = {
      id: "1", slug: "starter", title: "مقالهٔ نخست", excerpt: "خلاصهٔ مقاله",
      coverImageUrl: "/cover.webp", category: { id: "cat", slug: "cars", name: "خودرو" },
      tags: [], seoTitle: null, seoDescription: null, status: "PUBLISHED", viewCount: 2,
      publishedAt: null, createdAt: "2026-01-01", updatedAt: "2026-01-01", author: null,
    };
    vi.mocked(contentApi.categories).mockResolvedValue({ groups: [{ kind: "ARTICLE", categories: [{ id: "cat", kind: "ARTICLE", slug: "cars", name: "خودرو", description: null, order: 0, isActive: true }] }] });
    vi.mocked(contentApi.articles).mockResolvedValue({ items: [article], page: 1, limit: 10, total: 1, totalPages: 1 });
    render(<MemoryRouter><Articles /></MemoryRouter>);

    expect((await screen.findByRole("link", { name: /مقالهٔ نخست/ })).getAttribute("href")).toBe("/articles/starter");
    fireEvent.click(await screen.findByRole("button", { name: "خودرو" }));
    await waitFor(() => expect(contentApi.articles).toHaveBeenLastCalledWith(expect.objectContaining({ category: "cars", page: 1 })));
    expect(screen.getByRole("button", { name: "خودرو" }).getAttribute("aria-pressed")).toBe("true");
  });
});
