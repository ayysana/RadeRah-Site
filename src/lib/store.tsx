import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  api, ApiError, SESSION_EXPIRED_EVENT, type ApiRole, type PublicUser,
} from "./api";
import {
  COURSES, SEMINARS, courseTotalVideos, jDate, money, num, uid,
  type Course, type FieldId, type Seminar,
} from "./data";

/* ================= تایپ‌ها ================= */
export interface WalletTx {
  id: string;
  date: number;
  title: string;
  amount: number; /* مثبت = شارژ، منفی = خرید */
}

/**
 * نمای محلی حساب. هویت و نقش کاربر از API واقعی می‌آید (نشست سمت سرور)؛
 * موجودی کیف پول، دوره‌های خریداری‌شده و... تا فازهای بعدی که پرداخت و
 * مدیریت دوره به بک‌اند وصل شود، دادهٔ نمایشی همین مرورگر است.
 */
export interface User {
  id: string; /* شناسهٔ کاربر در API */
  name: string;
  email: string;
  phone: string;
  role: "user" | "admin"; /* نقش نمایشی برای UI (ادمین/سوپرادمین/ویراستار) */
  apiRole: "STUDENT" | "EDITOR" | "ADMIN" | "SUPERADMIN"; /* نقش واقعی از API — مبنای دسترسی پنل */
  totpEnabled: boolean;
  balance: number;
  blocked?: boolean;
  counselorId?: string;
  enrolled: string[];
  seminars: string[];
  watched: Record<string, string[]>;
  history: WalletTx[];
  joined: number;
}
export interface Review {
  id: string;
  kind: "course" | "seminar";
  targetId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  date: number;
  approved: boolean;
}
export interface Booking {
  id: string;
  userId: string;
  userName: string;
  counselorId: string;
  fieldId: FieldId;
  grade: string;
  date: string;
  time: string;
  format: string;
  price: number;
  status: "pending" | "accepted" | "rejected";
}
export interface ContactMsg {
  id: string;
  name: string;
  email: string;
  subject: string;
  body: string;
  date: number;
}
interface State {
  users: User[]; /* دادهٔ نمایشی اعضا (بدون رمز) — پنل مدیریت تا فاز بعدی */
  currentId: string | null;
  courses: Course[];
  seminars: Seminar[];
  reviews: Review[];
  bookings: Booking[];
  messages: ContactMsg[];
}

/** وضعیت نشست: در حال بررسی | واردشده | مهمان */
export type AuthStatus = "loading" | "authenticated" | "anonymous";

/* ================= دادهٔ نمایشی (بدون رمز و اعتبارنامه) ================= */
const NOW = Date.now();
const seedUsers: User[] = [
  { id: "u-demo", name: "نگار موسوی", email: "demo@raderah.ir", phone: "09120000001", role: "user", totpEnabled: false, apiRole: "STUDENT", balance: 1_850_000, counselorId: "c1", enrolled: ["c-med"], seminars: ["s-med", "s-cs", "s-dent"], watched: { "c-med": ["v1", "v2", "v5", "v8"] }, history: [{ id: uid(), date: NOW - 20 * 864e5, title: "شارژ کیف پول", amount: 3_000_000 }, { id: uid(), date: NOW - 18 * 864e5, title: "خرید دورهٔ جامع پزشکی و علوم پایه", amount: -2_890_000 }, { id: uid(), date: NOW - 9 * 864e5, title: "هدیهٔ خوش‌آمدگویی", amount: 50_000 }, { id: uid(), date: NOW - 5 * 864e5, title: "شارژ کیف پول", amount: 1_690_000 }], joined: NOW - 60 * 864e5 },
  { id: "u-3", name: "امیرحسین تهرانی", email: "amir@sample.ir", phone: "09120000002", role: "user", totpEnabled: false, apiRole: "STUDENT", balance: 420_000, counselorId: "c2", enrolled: ["c-cs"], seminars: ["s-cs"], watched: { "c-cs": ["v25", "v26", "v27", "v28", "v29", "v30", "v31", "v32"] }, history: [{ id: uid(), date: NOW - 30 * 864e5, title: "خرید دورهٔ مهندسی کامپیوتر", amount: -1_980_000 }], joined: NOW - 90 * 864e5 },
  { id: "u-4", name: "هانیه رضایی", email: "hanieh@sample.ir", phone: "09120000003", role: "user", totpEnabled: false, apiRole: "STUDENT", balance: 95_000, counselorId: "c3", enrolled: ["c-law"], seminars: ["s-law"], watched: { "c-law": ["v42"] }, history: [{ id: uid(), date: NOW - 12 * 864e5, title: "خرید دورهٔ جامع حقوق", amount: -1_690_000 }], joined: NOW - 120 * 864e5 },
  { id: "u-5", name: "پارسا کریمی", email: "parsa@sample.ir", phone: "09120000004", role: "user", totpEnabled: false, apiRole: "STUDENT", balance: 2_300_000, enrolled: [], seminars: ["s-med"], watched: {}, history: [{ id: uid(), date: NOW - 3 * 864e5, title: "شارژ کیف پول", amount: 2_300_000 }], joined: NOW - 15 * 864e5 },
  { id: "u-6", name: "غزل محمدی", email: "ghazal@sample.ir", phone: "09120000005", role: "user", totpEnabled: false, apiRole: "STUDENT", balance: 150_000, blocked: true, enrolled: [], seminars: [], watched: {}, history: [], joined: NOW - 8 * 864e5 },
];

const seedReviews: Review[] = [
  { id: uid(), kind: "course", targetId: "c-med", userId: "u-3", userName: "امیرحسین تهرانی", rating: 5, comment: "زیست ترکیبی دکتر کمالی فوق‌العاده‌ست؛ شکل‌ها رو جوری توضیح می‌ده که تو ذهن هک می‌شه. کلاس‌های آنلاین هم رأس ساعت شروع می‌شن.", date: NOW - 14 * 864e5, approved: true },
  { id: uid(), kind: "course", targetId: "c-med", userId: "u-demo", userName: "نگار موسوی", rating: 5, comment: "بهترین سرمایه‌گذاری امسالم. تحلیل آزمون‌ها دقیقاً همون چیزیه که از مشاوره انتظار داشتم.", date: NOW - 6 * 864e5, approved: true },
  { id: uid(), kind: "course", targetId: "c-cs", userId: "u-3", userName: "امیرحسین تهرانی", rating: 5, comment: "بخش برنامه‌نویسی از صفر، قبل از دانشگاه جلو افتادم. ریاضیاتش هم پر از تکنیک‌های کوتاه‌کننده‌ست.", date: NOW - 22 * 864e5, approved: true },
  { id: uid(), kind: "course", targetId: "c-law", userId: "u-4", userName: "هانیه رضایی", rating: 4, comment: "ادبیات عالی بود؛ فقط کاش جلسات عربی بیشتر می‌شد. پشتیبانی خیلی سریع جواب می‌ده.", date: NOW - 4 * 864e5, approved: true },
  { id: uid(), kind: "course", targetId: "c-cs", userId: "u-5", userName: "پارسا کریمی", rating: 4, comment: "کیفیت ویدیوها بالاست، ولی دوست داشتم تمرین‌های بیشتری داشته باشه.", date: NOW - 2 * 864e5, approved: false },
  { id: uid(), kind: "seminar", targetId: "s-med", userId: "u-demo", userName: "نگار موسوی", rating: 5, comment: "تصویر واقعی از پزشکی که هیچ‌جا ندیده بودم؛ بخش درآمد و سختی‌های کشیک خیلی به‌دردبخور بود.", date: NOW - 3 * 864e5, approved: true },
  { id: uid(), kind: "seminar", targetId: "s-cs", userId: "u-3", userName: "امیرحسین تهرانی", rating: 5, comment: "بعد از این سمینار تصمیمم برای کامپیوتر قطعی شد. مقایسهٔ گرایش‌ها عالی بود.", date: NOW - 9 * 864e5, approved: true },
  { id: uid(), kind: "seminar", targetId: "s-law", userId: "u-4", userName: "هانیه رضایی", rating: 4, comment: "مسیر آزمون وکالت شفاف شد. کاش زمان پرسش و پاسخ بیشتر بود.", date: NOW - 1 * 864e5, approved: true },
];

const seedBookings: Booking[] = [
  { id: uid(), userId: "u-demo", userName: "نگار موسوی", counselorId: "c1", fieldId: "exp", grade: "دوازدهم", date: jDate(NOW + 2 * 864e5), time: "۱۷:۳۰", format: "آنلاین", price: 450_000, status: "accepted" },
  { id: uid(), userId: "u-4", userName: "هانیه رضایی", counselorId: "c3", fieldId: "hum", grade: "یازدهم", date: jDate(NOW + 4 * 864e5), time: "۱۹:۰۰", format: "حضوری", price: 420_000, status: "pending" },
  { id: uid(), userId: "u-5", userName: "پارسا کریمی", counselorId: "c2", fieldId: "math", grade: "دهم", date: jDate(NOW - 6 * 864e5), time: "۱۶:۰۰", format: "آنلاین", price: 400_000, status: "accepted" },
];

const seedMessages: ContactMsg[] = [
  { id: uid(), name: "رضا قاسمی", email: "reza@gmail.com", subject: "سؤال دربارهٔ دورهٔ پزشکی", body: "سلام، آیا دورهٔ جامع پزشکی برای داوطلبان پشت‌کنکوری هم مناسبه؟", date: NOW - 1 * 864e5 },
  { id: uid(), name: "مینا اسکندری", email: "mina@yahoo.com", subject: "هماهنگی مشاورهٔ حضوری", body: "می‌خواستم بدونم مشاورهٔ حضوری چه روزهایی برگزار می‌شه؟", date: NOW - 3 * 864e5 },
];

const seedState = (): State => ({
  users: seedUsers,
  currentId: null,
  courses: COURSES,
  seminars: SEMINARS,
  reviews: seedReviews,
  bookings: seedBookings,
  messages: seedMessages,
});

const LS_KEY = "raderah:v1";
const load = (): State => {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as State;
      if (s.users?.length) {
        /* سمینارها و دوره‌های جدید همیشه از مرجع داده بیایند تا تاریخ‌ها تازه بمانند */
        const fresh = seedState();
        return { ...s, courses: s.courses?.length ? s.courses : fresh.courses, seminars: s.seminars?.length ? s.seminars : fresh.seminars };
      }
    }
  } catch {
    /* داده خراب — بذر دوباره */
  }
  return seedState();
};

/* ================= توست ================= */
export interface Toast { id: string; msg: string; kind: "ok" | "err" | "info" }

/* ================= کانتکست ================= */
interface Ctx {
  state: State;
  user: User | null;
  authStatus: AuthStatus;
  toasts: Toast[];
  toast: (msg: string, kind?: Toast["kind"]) => void;

  /* احراز هویت واقعی (API) */
  refreshMe: () => Promise<void>;
  requestOtp: (phone: string) => Promise<number>;
  verifyOtp: (phone: string, code: string, name?: string) => Promise<PublicUser>;
  adminLogin: (email: string, password: string, totpCode?: string) => Promise<PublicUser>;
  mfaRecover: (email: string, password: string, recoveryCode: string) => Promise<PublicUser>;
  logout: () => Promise<void>;

  /* داده‌های نمایشی محلی (تا فازهای بعدی) */
  setProfile: (name: string, email: string) => Promise<void>;
  addFunds: (amount: number) => void;
  enroll: (courseId: string) => boolean;
  registerSeminar: (id: string) => boolean;
  toggleWatched: (courseId: string, videoId: string) => void;
  addReview: (kind: Review["kind"], targetId: string, rating: number, comment: string) => void;
  delReview: (id: string) => void;
  approveReview: (id: string, on: boolean) => void;
  addBooking: (b: Omit<Booking, "id" | "status">) => boolean;
  setBookingStatus: (id: string, status: Booking["status"]) => void;
  setBalance: (userId: string, amount: number) => void;
  toggleBlock: (userId: string) => void;
  saveCourse: (c: Course) => void;
  delCourse: (id: string) => void;
  saveSeminar: (s: Seminar) => void;
  delSeminar: (id: string) => void;
  sendMsg: (m: Omit<ContactMsg, "id" | "date">) => void;
  resetDemo: () => void;
}

const StoreCtx = createContext<Ctx | null>(null);

/** نقش API → نقش نمایشی UI (پنل مدیریت برای همکاران) */
const uiRole = (role: ApiRole): "user" | "admin" =>
  role === "ADMIN" || role === "SUPERADMIN" || role === "EDITOR" ? "admin" : "user";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [apiUser, setApiUser] = useState<PublicUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch { /* حافظه پر */ }
  }, [state]);

  /* بوت: نشست سمت سرور را بازیابی کن (کوکی HttpOnly) */
  useEffect(() => {
    void (async () => {
      try {
        const { user: au } = await api.me();
        setApiUser(au);
        setAuthStatus("authenticated");
      } catch {
        setApiUser(null);
        setAuthStatus("anonymous");
      }
    })();
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  /* نشست منقضی یا باطل‌شده → هویت را بینداز و خبر بده */
  useEffect(() => {
    const onExpired = () => {
      setApiUser(null);
      setAuthStatus("anonymous");
      setState((s) => ({ ...s, currentId: null }));
      toast("نشست شما منقضی شد؛ دوباره وارد شو.", "info");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  const profileFor = (au: PublicUser): User =>
    state.users.find((u) => u.id === `api-${au.id}`) ?? {
      id: `api-${au.id}`,
      name: au.name ?? "کاربر رَدِ راه",
      email: au.email ?? "",
      phone: au.phone ?? "",
      role: uiRole(au.role),
      apiRole: au.role,
      totpEnabled: au.totpEnabled,
      balance: 0,
      enrolled: [],
      seminars: [],
      watched: {},
      history: [],
      joined: Date.now(),
    };

  const user = useMemo<User | null>(() => {
    if (!apiUser) return null;
    const base = profileFor(apiUser);
    return {
      ...base,
      name: apiUser.name ?? base.name,
      email: apiUser.email ?? base.email,
      phone: apiUser.phone ?? base.phone,
      role: uiRole(apiUser.role),
      apiRole: apiUser.role,
      totpEnabled: apiUser.totpEnabled,
    };
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [apiUser, state.users]);

  const toast = (msg: string, kind: Toast["kind"] = "ok") => {
    const id = uid();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  };

  const patchUser = (id: string, fn: (u: User) => User) =>
    setState((s) => ({ ...s, users: s.users.map((u) => (u.id === id ? fn(u) : u)) }));

  const attach = (au: PublicUser) => {
    setApiUser(au);
    setAuthStatus("authenticated");
    setState((s) => {
      const pid = `api-${au.id}`;
      const exists = s.users.some((u) => u.id === pid);
      if (exists) return { ...s, currentId: pid };
      const profile: User = {
        id: pid,
        name: au.name ?? "کاربر رَدِ راه",
        email: au.email ?? "",
        phone: au.phone ?? "",
        role: uiRole(au.role),
        apiRole: au.role,
        totpEnabled: au.totpEnabled,
        balance: 50_000,
        enrolled: [], seminars: [], watched: {},
        history: [{ id: uid(), date: Date.now(), title: "هدیهٔ خوش‌آمدگویی رَدِ راه", amount: 50_000 }],
        joined: Date.now(),
      };
      return { ...s, users: [...s.users, profile], currentId: pid };
    });
  };

  const value: Ctx = {
    state, user, authStatus, toasts, toast,

    refreshMe: async () => {
      try {
        const { user: au } = await api.me();
        setApiUser(au);
        setAuthStatus("authenticated");
      } catch {
        setApiUser(null);
        setAuthStatus("anonymous");
      }
    },

    requestOtp: async (phone) => {
      const { resendAfterMs } = await api.requestOtp(phone);
      return resendAfterMs;
    },

    verifyOtp: async (phone, code, name) => {
      const { user: au } = await api.verifyOtp(phone, code, name);
      attach(au);
      toast(`خوش آمدی، ${au.name ?? "دوست من"} 👋`);
      return au;
    },

    adminLogin: async (email, password, totpCode) => {
      try {
        const { user: au } = await api.adminLogin(email, password, totpCode);
        attach(au);
        toast(`خوش آمدی، ${au.name ?? "مدیر"} 👋`);
        return au;
      } catch (e) {
        // نیازمند کد دومرحله‌ای؟ همان خطا را عبور بده تا فرم کد را نشان دهد
        if (e instanceof ApiError && (e.details as { mfaRequired?: boolean })?.mfaRequired) throw e;
        toast(e instanceof Error ? e.message : "ورود ناموفق بود.", "err");
        throw e;
      }
    },

    mfaRecover: async (email, password, recoveryCode) => {
      const { user: au } = await api.mfaRecover(email, password, recoveryCode);
      return au;
    },

    logout: async () => {
      // state settles immediately so callers can navigate right away;
      // the server-side revocation continues in the background
      setApiUser(null);
      setAuthStatus("anonymous");
      setState((s) => ({ ...s, currentId: null }));
      toast("از حساب خارج شدی.", "info");
      try {
        await api.logout();
      } catch { /* نشست از قبل باطل است — مشکلی نیست */ }
    },

    setProfile: async (name, email) => {
      try {
        const { user: au } = await api.updateProfile({ name, email });
        setApiUser(au);
        if (user) patchUser(user.id, (u) => ({ ...u, name: au.name ?? name, email: au.email ?? email }));
        toast("پروفایل به‌روزرسانی شد.");
      } catch (e) {
        toast(e instanceof Error ? e.message : "به‌روزرسانی پروفایل ناموفق بود.", "err");
        throw e;
      }
    },

    addFunds: (amount) => {
      if (!user) return;
      patchUser(user.id, (u) => ({
        ...u,
        balance: u.balance + amount,
        history: [{ id: uid(), date: Date.now(), title: "شارژ کیف پول", amount }, ...u.history],
      }));
      toast(`${money(amount)} به کیف پولت اضافه شد.`);
    },

    enroll: (courseId) => {
      if (!user) return false;
      const c = state.courses.find((x) => x.id === courseId);
      if (!c || user.enrolled.includes(courseId)) return false;
      if (user.balance < c.price) return false;
      patchUser(user.id, (u) => ({
        ...u,
        balance: u.balance - c.price,
        enrolled: [...u.enrolled, courseId],
        history: [{ id: uid(), date: Date.now(), title: `خرید ${c.title}`, amount: -c.price }, ...u.history],
      }));
      toast(`«${c.title}» به دوره‌هایت اضافه شد. موفق باشی! 🎓`);
      return true;
    },

    registerSeminar: (id) => {
      if (!user) return false;
      const s = state.seminars.find((x) => x.id === id);
      if (!s || user.seminars.includes(id)) return false;
      if (user.balance < s.price) return false;
      patchUser(user.id, (u) => ({
        ...u,
        balance: u.balance - s.price,
        seminars: [...u.seminars, id],
        history: s.price > 0
          ? [{ id: uid(), date: Date.now(), title: `ثبت‌نام سمینار ${s.title}`, amount: -s.price }, ...u.history]
          : u.history,
      }));
      setState((st) => ({
        ...st,
        seminars: st.seminars.map((x) => (x.id === id ? { ...x, registered: x.registered + 1 } : x)),
      }));
      toast(s.price > 0 ? `در سمینار «${s.title}» ثبت‌نام شدی.` : `ثبت‌نام رایگان «${s.title}» انجام شد. 🎟️`);
      return true;
    },

    toggleWatched: (courseId, videoId) => {
      if (!user) return;
      patchUser(user.id, (u) => {
        const cur = u.watched[courseId] ?? [];
        const next = cur.includes(videoId) ? cur.filter((v) => v !== videoId) : [...cur, videoId];
        return { ...u, watched: { ...u.watched, [courseId]: next } };
      });
    },

    addReview: (kind, targetId, rating, comment) => {
      if (!user) return;
      setState((s) => ({
        ...s,
        reviews: [
          { id: uid(), kind, targetId, userId: user.id, userName: user.name, rating, comment, date: Date.now(), approved: false },
          ...s.reviews,
        ],
      }));
      toast("نظرت ثبت شد و پس از تأیید مدیریت نمایش داده می‌شود. 🙏");
    },

    delReview: (id) => setState((s) => ({ ...s, reviews: s.reviews.filter((r) => r.id !== id) })),
    approveReview: (id, on) =>
      setState((s) => ({ ...s, reviews: s.reviews.map((r) => (r.id === id ? { ...r, approved: on } : r)) })),

    addBooking: (b) => {
      if (!user) return false;
      if (user.balance < b.price) return false;
      patchUser(user.id, (u) => ({
        ...u,
        balance: u.balance - b.price,
        counselorId: b.counselorId,
        history: [{ id: uid(), date: Date.now(), title: "رزرو مشاورهٔ تخصصی کنکور", amount: -b.price }, ...u.history],
      }));
      setState((s) => ({ ...s, bookings: [{ ...b, id: uid(), status: "pending" }, ...s.bookings] }));
      toast("درخواست مشاوره ثبت شد؛ منتظر تأیید مشاور باش. 📅");
      return true;
    },

    setBookingStatus: (id, status) => {
      setState((s) => ({ ...s, bookings: s.bookings.map((b) => (b.id === id ? { ...b, status } : b)) }));
      toast(status === "accepted" ? "مشاوره تأیید شد." : "مشاوره رد شد.", status === "accepted" ? "ok" : "info");
    },

    setBalance: (userId, amount) => {
      patchUser(userId, (u) => ({
        ...u,
        balance: u.balance + amount,
        history: [{ id: uid(), date: Date.now(), title: "تنظیم موجودی توسط مدیریت", amount }, ...u.history],
      }));
      toast("موجودی کاربر به‌روزرسانی شد.");
    },

    toggleBlock: (userId) => {
      const u = state.users.find((x) => x.id === userId);
      patchUser(userId, (x) => ({ ...x, blocked: !x.blocked }));
      toast(u?.blocked ? "حساب کاربر آزاد شد." : "حساب کاربر مسدود شد.", "info");
    },

    saveCourse: (c) => {
      setState((s) => {
        const exists = s.courses.some((x) => x.id === c.id);
        return { ...s, courses: exists ? s.courses.map((x) => (x.id === c.id ? c : x)) : [c, ...s.courses] };
      });
      toast("دوره ذخیره شد.");
    },
    delCourse: (id) => {
      setState((s) => ({ ...s, courses: s.courses.filter((c) => c.id !== id) }));
      toast("دوره حذف شد.", "info");
    },

    saveSeminar: (sm) => {
      setState((s) => {
        const exists = s.seminars.some((x) => x.id === sm.id);
        return { ...s, seminars: exists ? s.seminars.map((x) => (x.id === sm.id ? sm : x)) : [sm, ...s.seminars] };
      });
      toast("سمینار ذخیره شد.");
    },
    delSeminar: (id) => {
      setState((s) => ({ ...s, seminars: s.seminars.filter((c) => c.id !== id) }));
      toast("سمینار حذف شد.", "info");
    },

    sendMsg: (m) => {
      setState((s) => ({ ...s, messages: [{ ...m, id: uid(), date: Date.now() }, ...s.messages] }));
      toast("پیامت رسید! تیم پشتیبانی به‌زودی جواب می‌ده. 📨");
    },

    resetDemo: () => {
      localStorage.removeItem(LS_KEY);
      setState(seedState());
      toast("داده‌های نمایشی بازنشانی شد.", "info");
    },
  };

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error("useStore خارج از StoreProvider");
  return ctx;
}

/* ================= ابزارهای مشتق‌شده ================= */
export const courseProgress = (u: User | null, c: Course): number => {
  if (!u) return 0;
  const total = courseTotalVideos(c);
  if (!total) return 0;
  const done = (u.watched[c.id] ?? []).length;
  return Math.round((done / total) * 100);
};

export const avgRating = (reviews: Review[], kind: Review["kind"], targetId: string): { avg: number; count: number } => {
  const rs = reviews.filter((r) => r.kind === kind && r.targetId === targetId && r.approved);
  if (!rs.length) return { avg: 0, count: 0 };
  return { avg: rs.reduce((s, r) => s + r.rating, 0) / rs.length, count: rs.length };
};

export const enrollCount = (state: State, courseId: string): number =>
  state.users.filter((u) => u.enrolled.includes(courseId)).length;

export const numStat = (n: number): string => num(n);
