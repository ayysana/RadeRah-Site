import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  api, ApiError, SESSION_EXPIRED_EVENT, type ApiRole, type PublicUser,
} from "./api";
import { SEMINARS, uid, type Seminar } from "./data";

/* ================= تایپ‌ها ================= */

/**
 * نمای کاربر واردشده در رابط. تمام فیلدها از API می‌آید (نشست سمت سرور)؛
 * هیچ دادهٔ مالی یا ثبت‌نامی در مرورگر نگه داشته نمی‌شود — پرداخت، دوره‌ها و
 * درخواست‌ها فقط از سرور خوانده می‌شوند.
 */
export interface User {
  id: string; /* شناسهٔ کاربر در API */
  name: string;
  email: string;
  phone: string;
  role: "user" | "admin"; /* نقش نمایشی برای UI (ادمین/سوپرادمین/ویراستار) */
  apiRole: ApiRole; /* نقش واقعی از API — مبنای دسترسی پنل */
  totpEnabled: boolean;
  joined: number; /* زمان عضویت (ms) */
}

/** محتوای ایستای بازاریابی (برنامهٔ سمینارها)؛ داده‌های عملیاتی از API می‌آیند. */
interface State {
  seminars: Seminar[];
}

/** وضعیت نشست: در حال بررسی | واردشده | مهمان */
export type AuthStatus = "loading" | "authenticated" | "anonymous";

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
  setProfile: (name: string, email: string) => Promise<void>;
}

const StoreCtx = createContext<Ctx | null>(null);

/** نقش API → نقش نمایشی UI (پنل مدیریت برای همکاران) */
const uiRole = (role: ApiRole): "user" | "admin" =>
  role === "ADMIN" || role === "SUPERADMIN" || role === "EDITOR" ? "admin" : "user";

const toUser = (au: PublicUser): User => ({
  id: au.id,
  name: au.name ?? "کاربر رَدِ راه",
  email: au.email ?? "",
  phone: au.phone ?? "",
  role: uiRole(au.role),
  apiRole: au.role,
  totpEnabled: au.totpEnabled,
  joined: Date.parse(au.createdAt) || Date.now(),
});

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state] = useState<State>(() => ({ seminars: SEMINARS }));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>("loading");

  /* بوت: نشست سمت سرور را بازیابی کن (کوکی HttpOnly) */
  useEffect(() => {
    void (async () => {
      try {
        const { user: au } = await api.me();
        setUser(toUser(au));
        setAuthStatus("authenticated");
      } catch {
        setUser(null);
        setAuthStatus("anonymous");
      }
    })();
  }, []);

  /* نشست منقضی یا باطل‌شده → هویت را بینداز و خبر بده */
  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      setAuthStatus("anonymous");
      toast("نشست شما منقضی شد؛ دوباره وارد شو.", "info");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  const toast = (msg: string, kind: Toast["kind"] = "ok") => {
    const id = uid();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
  };

  const attach = (au: PublicUser) => {
    setUser(toUser(au));
    setAuthStatus("authenticated");
  };

  const value: Ctx = {
    state, user, authStatus, toasts, toast,

    refreshMe: async () => {
      try {
        const { user: au } = await api.me();
        attach(au);
      } catch {
        setUser(null);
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
      attach(au);
      return au;
    },

    logout: async () => {
      // state settles immediately so callers can navigate right away;
      // the server-side revocation continues in the background
      setUser(null);
      setAuthStatus("anonymous");
      toast("از حساب خارج شدی.", "info");
      try {
        await api.logout();
      } catch { /* نشست از قبل باطل است — مشکلی نیست */ }
    },

    setProfile: async (name, email) => {
      try {
        const { user: au } = await api.updateProfile({ name, email });
        attach(au);
        toast("پروفایل به‌روزرسانی شد.");
      } catch (e) {
        toast(e instanceof Error ? e.message : "به‌روزرسانی پروفایل ناموفق بود.", "err");
        throw e;
      }
    },
  };

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error("useStore خارج از StoreProvider");
  return ctx;
}
