import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useMeta } from "./seo";

function Head() {
  useMeta({
    title: "دوره‌های کنکور | رَدِ راه",
    description: "توضیح آزمایشی صفحه",
    path: "/courses",
    image: "https://example.com/cover.png",
    noIndex: false,
  });
  return null;
}

describe("useMeta — سئوی سمت کلاینت", () => {
  it("sets title, description, canonical and Open Graph tags", () => {
    render(<Head />);
    expect(document.title).toBe("دوره‌های کنکور | رَدِ راه");
    const desc = document.head.querySelector('meta[name="description"]') as HTMLMetaElement;
    expect(desc.content).toBe("توضیح آزمایشی صفحه");
    const ogTitle = document.head.querySelector('meta[property="og:title"]') as HTMLMetaElement;
    expect(ogTitle.content).toContain("دوره‌های کنکور");
    const canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    expect(canonical.href).toBe(`${window.location.origin}/#/courses`);
    const robots = document.head.querySelector('meta[name="robots"]') as HTMLMetaElement;
    expect(robots.content).toBe("index, follow");
  });

  it("switches to noindex for private pages", () => {
    function PrivateHead() {
      useMeta({ title: "داشبورد", description: "خصوصی", noIndex: true });
      return null;
    }
    render(<PrivateHead />);
    const robots = document.head.querySelector('meta[name="robots"]') as HTMLMetaElement;
    expect(robots.content).toBe("noindex, nofollow");
  });
});
