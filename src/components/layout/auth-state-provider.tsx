"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";

/**
 * @supabase/ssr keeps the session in a cookie named sb-<ref>-auth-token (chunked
 * into .0, .1 … when it is large). A visitor without that cookie has no session
 * to read, so the auth client itself is not needed: skipping it keeps the
 * Supabase bundle off every signed-out page load.
 */
function hasSupabaseAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith("sb-") && part.includes("-auth-token"));
}

export type NavUser = { id: string; email: string | null };

type AuthState = {
  /** undefined = not resolved yet (the shell is static and does not read cookies). */
  user: NavUser | null | undefined;
  isAdmin: boolean;
};

const AuthStateContext = createContext<AuthState>({ user: undefined, isAdmin: false });

/**
 * One session read for the whole header and drawer.
 *
 * The shell is prerendered, so nothing about the visitor's account is known on
 * the server. Before this provider the drawer kept whatever prop the static
 * shell passed (undefined) and never learned about the session, so a signed-in
 * visitor saw the sign-in row while the header showed the account. Both now read
 * the same resolved state.
 */
export function AuthStateProvider({
  initialUser,
  initialIsAdmin = false,
  children,
}: {
  initialUser?: NavUser | null;
  initialIsAdmin?: boolean;
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<NavUser | null | undefined>(initialUser);
  const [isAdmin, setIsAdmin] = useState(initialIsAdmin);

  useEffect(() => {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      setUser(null);
      return;
    }

    let disposed = false;
    let subscription: { unsubscribe: () => void } | null = null;
    const listeners: Array<() => void> = [];
    let supabase: Awaited<ReturnType<typeof loadSupabase>> = null;

    async function loadSupabase() {
      const supabaseModule = await import("@/lib/supabase/client");
      return supabaseModule.createClient();
    }

    if (!hasSupabaseAuthCookie()) {
      setUser(null);
      setIsAdmin(false);
      return;
    }

    async function syncUser(client: NonNullable<typeof supabase>) {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await client.auth.getSession();

        if (sessionError) {
          console.warn("[auth/nav] getSession failed; preserving current auth state");
          return;
        }

        const sessionUser = session?.user ?? null;
        if (sessionUser) {
          if (!disposed) setUser({ id: sessionUser.id, email: sessionUser.email ?? null });
          const { data: profile } = await client
            .from("profiles")
            .select("role")
            .eq("id", sessionUser.id)
            .maybeSingle();
          if (!disposed) setIsAdmin(profile?.role === "admin");
          return;
        }

        if (!disposed) {
          setUser(null);
          setIsAdmin(false);
        }
      } catch (error) {
        console.warn("[auth/nav] auth sync failed; preserving current auth state", error);
      }
    }

    void (async () => {
      try {
        supabase = await loadSupabase();
      } catch (error) {
        console.warn("[auth/nav] auth client failed to load", error);
        if (!disposed) setUser(null);
        return;
      }
      if (disposed || !supabase) return;
      const client = supabase;

      const handleResume = () => {
        void syncUser(client);
      };

      listeners.push(handleResume);
      window.addEventListener("pageshow", handleResume);
      window.addEventListener("focus", handleResume);
      document.addEventListener("visibilitychange", handleResume);

      const {
        data: { subscription: authSubscription },
      } = client.auth.onAuthStateChange((event: AuthChangeEvent, session: Session | null) => {
        if (event === "SIGNED_OUT") {
          setUser(null);
          setIsAdmin(false);
          return;
        }

        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email ?? null });
          void syncUser(client);
        }
      });
      subscription = authSubscription;

      void syncUser(client);
    })();

    return () => {
      disposed = true;
      subscription?.unsubscribe();
      for (const listener of listeners) {
        window.removeEventListener("pageshow", listener);
        window.removeEventListener("focus", listener);
        document.removeEventListener("visibilitychange", listener);
      }
    };
  }, []);

  const value = useMemo(() => ({ user, isAdmin }), [user, isAdmin]);

  return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}

export function useAuthState(): AuthState {
  return useContext(AuthStateContext);
}
