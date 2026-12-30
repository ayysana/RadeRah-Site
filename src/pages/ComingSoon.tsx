import { useMeta } from "../lib/seo";

export default function ComingSoon() {
  useMeta({ title: "معرفی رشته‌ها | رَدِ راه", description: "بخش معرفی رشته‌ها به‌زودی منتشر می‌شود.", path: "/seminars" });
  return <main className="mx-auto flex min-h-[65vh] max-w-4xl flex-col justify-center px-4 pt-20 text-center"><h1 className="font-display text-4xl text-slate-50">معرفی رشته‌ها</h1><p className="mt-5 text-lg text-turq">به‌زودی</p></main>;
}
