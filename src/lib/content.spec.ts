import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contentApi } from "./content";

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

function firstCall(): [string, RequestInit] {
  return (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
}

describe("content api client", () => {
  beforeEach(() => {
    document.cookie = "raderah_csrf=csrf-abc; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("builds file list query strings", async () => {
    mockFetch({ items: [], page: 1, limit: 20, total: 0, totalPages: 1 });
    await contentApi.files({ category: "jozve", subject: "ریاضی", search: "حد", page: 2, limit: 12 });
    const [url] = firstCall();
    expect(url).toBe(
      `/api/v1/files?category=jozve&subject=${encodeURIComponent("ریاضی")}&search=${encodeURIComponent("حد")}&page=2&limit=12`,
    );
  });

  it("requests a download link with a POST and CSRF header", async () => {
    mockFetch({ url: "/api/v1/files/local-download?x=1", expiresAt: "2026-01-01T00:00:00Z" });
    await contentApi.fileDownloadLink("file-1");
    const [url, init] = firstCall();
    expect(url).toBe("/api/v1/files/file-1/download-link");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-abc");
  });

  it("encodes article slugs and forwards tag filters", async () => {
    mockFetch({ items: [], page: 1, limit: 20, total: 0, totalPages: 1 });
    await contentApi.articles({ tag: "کنکور" });
    const [url] = firstCall();
    expect(url).toBe(`/api/v1/articles?tag=${encodeURIComponent("کنکور")}`);

    mockFetch({ slug: "x" });
    await contentApi.article("راهنمای-مطالعه");
    expect(firstCall()[0]).toBe(`/api/v1/articles/${encodeURIComponent("راهنمای-مطالعه")}`);
  });

  it("requests content categories filtered by kind", async () => {
    mockFetch({ groups: [] });
    await contentApi.categories("FILE");
    expect(firstCall()[0]).toBe("/api/v1/content/categories?kind=FILE");
  });
});
