"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

type AccountRole = "customer" | "seller" | "admin";

interface RoleOption {
  id: AccountRole;
  label: string;
  helper: string;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    id: "customer",
    label: "Customer",
    helper: "Save bangles to your wishlist and send store enquiries.",
  },
  {
    id: "seller",
    label: "Seller",
    helper: "Manage your boutique catalogue, sizes, and confirmed sales.",
  },
  {
    id: "admin",
    label: "Admin",
    helper: "Oversee verified stores, analytics, and platform logs.",
  },
];

interface AuthenticatedUser {
  id: string;
  role: string;
  email: string;
}

interface LoginResponse {
  success?: boolean;
  data?: {
    access_token: string;
    refresh_token: string;
    user: {
      id: string;
      role: string;
    };
  } | null;
  error?: {
    code?: string;
    message?: string;
  } | null;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const [selectedRole, setSelectedRole] = useState<AccountRole>("customer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotNote, setShowForgotNote] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [signedInUser, setSignedInUser] = useState<AuthenticatedUser | null>(null);

  const activeRole = ROLE_OPTIONS.find((r) => r.id === selectedRole) ?? ROLE_OPTIONS[0];

  const validate = () => {
    const nextErrors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = "Please enter your email address.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Please enter your password.";
    } else if (password.length < 6) {
      nextErrors.password = "Password must be at least 6 characters.";
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    const apiBaseUrl = (
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000"
    ).replace(/\/$/, "");

    try {
      const response = await fetch(`${apiBaseUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const payload = (await response.json().catch(() => null)) as LoginResponse | null;

      if (!response.ok || !payload?.success || !payload.data) {
        setFormError(
          payload?.error?.message ||
            "Unable to sign in with those credentials. Please check your email and password.",
        );
        return;
      }

      const storage = rememberMe ? window.localStorage : window.sessionStorage;
      storage.setItem("sofiya_access_token", payload.data.access_token);
      storage.setItem("sofiya_refresh_token", payload.data.refresh_token);

      setSignedInUser({
        id: payload.data.user.id,
        role: payload.data.user.role,
        email: email.trim(),
      });
      setPassword("");
    } catch {
      setFormError(
        "Could not reach the authentication server. Make sure the Sofiya Bangles API is running and try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = () => {
    window.localStorage.removeItem("sofiya_access_token");
    window.localStorage.removeItem("sofiya_refresh_token");
    window.sessionStorage.removeItem("sofiya_access_token");
    window.sessionStorage.removeItem("sofiya_refresh_token");
    setSignedInUser(null);
    setFormError(null);
  };

  if (signedInUser) {
    return (
      <div
        id="login-success-card"
        className="w-full max-w-md space-y-6 rounded-2xl border border-line-subtle bg-white p-8 shadow-[0_14px_40px_-18px_rgba(122,13,60,0.14)]"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 border border-primary-100 text-primary-600">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold text-primary-900">
            Welcome back
          </h2>
          <p className="text-sm text-ink-secondary">
            Signed in as <span className="font-semibold text-ink">{signedInUser.email}</span>
          </p>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-line-subtle bg-primary-50/60 px-4 py-3 text-sm">
          <span className="text-ink-secondary">Account role</span>
          <span className="rounded-full bg-white px-3 py-0.5 text-xs font-semibold capitalize text-primary-700 border border-primary-100">
            {signedInUser.role}
          </span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/" className="btn-rose flex-1">
            Browse Boutique
          </Link>
          <button
            id="logout-btn"
            type="button"
            onClick={handleSignOut}
            className="btn-blush-outline flex-1"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md space-y-6 rounded-2xl border border-line-subtle bg-white p-7 shadow-[0_14px_40px_-18px_rgba(122,13,60,0.14)] sm:p-9">
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary-600">
          Member Access
        </p>
        <h1 className="font-display text-3xl font-bold tracking-tight text-primary-900">
          Sign in to Sofiya Bangles
        </h1>
        <p className="text-sm leading-relaxed text-ink-secondary">
          {activeRole.helper}
        </p>
      </div>

      {/* Role Tabs */}
      <div
        role="tablist"
        aria-label="Select account role"
        className="grid grid-cols-3 gap-1 rounded-xl border border-line-subtle bg-primary-50/60 p-1"
      >
        {ROLE_OPTIONS.map((role) => {
          const isActive = role.id === selectedRole;
          return (
            <button
              key={role.id}
              id={`role-tab-${role.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setSelectedRole(role.id)}
              className={`min-h-9 rounded-lg px-2 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                isActive
                  ? "bg-white text-primary-700 shadow-sm border border-primary-100"
                  : "text-ink-secondary hover:text-primary-700 border border-transparent"
              }`}
            >
              {role.label}
            </button>
          );
        })}
      </div>

      {formError && (
        <div
          id="login-error-banner"
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" x2="12" y1="8" y2="12" />
            <line x1="12" x2="12.01" y1="16" y2="16" />
          </svg>
          <span>{formError}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="space-y-1.5">
          <label
            htmlFor="login-email"
            className="block text-sm font-semibold text-ink"
          >
            Email address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            className="input-rose"
          />
          {fieldErrors.email && (
            <p id="login-email-error" className="text-xs font-medium text-red-600">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="block text-sm font-semibold text-ink"
            >
              Password
            </label>
            <button
              id="forgot-password-btn"
              type="button"
              onClick={() => setShowForgotNote((prev) => !prev)}
              className="text-xs font-semibold text-primary-600 transition-colors hover:text-primary-800 cursor-pointer"
            >
              Forgot password?
            </button>
          </div>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
              className="input-rose pr-11"
            />
            <button
              id="toggle-password-visibility"
              type="button"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-primary-50 hover:text-primary-700 cursor-pointer"
            >
              {showPassword ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                  <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                  <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                  <line x1="2" x2="22" y1="2" y2="22" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
          {fieldErrors.password && (
            <p id="login-password-error" className="text-xs font-medium text-red-600">
              {fieldErrors.password}
            </p>
          )}
        </div>

        {showForgotNote && (
          <div className="rounded-xl border border-primary-100 bg-primary-50/70 px-4 py-3 text-xs leading-relaxed text-primary-800">
            Password recovery emails are managed through Supabase Auth. Contact your store
            administrator or use the reset flow once email recovery is enabled.
          </div>
        )}

        <label className="flex w-fit items-center gap-2.5 text-sm text-ink-secondary cursor-pointer select-none">
          <input
            id="remember-me-checkbox"
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="h-4 w-4 rounded border-line-strong accent-primary-500 cursor-pointer"
          />
          Keep me signed in on this device
        </label>

        <button
          id="login-submit-btn"
          type="submit"
          disabled={isSubmitting}
          className="btn-rose w-full !min-h-12 !text-[0.95rem]"
        >
          {isSubmitting ? (
            <>
              <span
                className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                aria-hidden="true"
              />
              Signing in...
            </>
          ) : (
            `Sign in as ${activeRole.label}`
          )}
        </button>
      </form>

      <div className="border-t border-line-subtle pt-5 text-center text-xs text-ink-muted">
        New to Sofiya Bangles?{" "}
        <Link
          href="/#collections"
          className="font-semibold text-primary-700 transition-colors hover:text-primary-500"
        >
          Explore collections first
        </Link>
      </div>
    </div>
  );
}
