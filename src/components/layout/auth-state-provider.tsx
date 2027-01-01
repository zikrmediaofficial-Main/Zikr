"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { NAV_AUTH_RESOLUTION_BOUND_MS, type NavAuthResolution } from "./nav-auth-view";
import { hasSupabaseAuthCookie } from "@/lib/supabase/has-auth-cookie";
import { SERVER_AUTH_MARKER_ID, parseServerAuthIdentity } from "@/lib/auth/server-auth-marker";


export type NavUser = { id: string; email: string | null };

type AuthState = {
  /** undefined = not resolved yet (the shell is static and does not read cookies). */
  user: NavUser | null | undefined;
  isAdmin: boolean;
  /**
   * Where the read stands. "pending" is a live wait and may show a skeleton; "unresolved" is
   * the bound having fired, and it renders the sign-in control like a resolved signed-out
   * visitor. The two are kept apart so the log can name which one happened.
   */
  resolution: NavAuthResolution;
  /**
   * Ends the session through the API route and drops the local view of it.
   *
   * Signing out used to be a Server Action, which posts to the page's own URL, and a page
   * served from the asset layer answers that POST with 405: on 2026-12-14 nobody could sign
   * out from any of the 68 asset-served routes. An API route is an address the Worker always
   * answers, and the header and the drawer both call it here so they cannot drift apart.
   */
  signOut: () => Promise<void>;
};

const AuthStateContext = createContext<AuthState>({
  user: undefined,
  isAdmin: false,
  resolution: "pending",
  signOut: async () => {},
});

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
  const [resolution, setResolution] = useState<NavAuthResolution>(initialUser ? "signed-in" : "pending");

  useEffect(() => {
    // A server render that already resolved the identity hands it over in the document, and there is
    // nothing left to read. This is what keeps the panel from paying 256 KB of Supabase client and a
    // session round trip for a profile its own layout rendered: see server-auth-marker.ts. On every
    // other page the marker is absent and everything below runs exactly as before.
    const marker = parseServerAuthIdentity(
      typeof document === "undefined" ? null : document.getElementById(SERVER_AUTH_MARKER_ID)?.textContent,
    );
    if (marker) {
      setUser({ id: marker.id, email: marker.email });
      setIsAdmin(marker.isAdmin);
      setResolution("signed-in");
      return;
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      setUser(null);
      setResolution("signed-out");
      return;
    }

    let disposed = false;
    // Where the read is. A session that never settles leaves the header holding its unknown
    // state, and on 2026-12-14 that is exactly what the English routes did: a skeleton and no
    // sign-in control, with nothing in the console. The bound below ends that state and says
    // which stage it ended in.
    let stage = "client-import";
    let bound: ReturnType<typeof setTimeout> | null = null;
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
      setResolution("signed-out");
      return;
    }

    bound = setTimeout(() => {
      if (disposed) return;
      setResolution(current => {
        if (current !== "pending") return current;
        console.warn(
          `[auth/nav] session did not resolve within ${NAV_AUTH_RESOLUTION_BOUND_MS}ms at stage "${stage}"; rendering the sign-in control (state: unresolved, not signed-out)`,
        );
        return "unresolved";
      });
    }, NAV_AUTH_RESOLUTION_BOUND_MS);

    async function syncUser(client: NonNullable<typeof supabase>) {
      stage = "session-read";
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
          if (!disposed) {
            setUser({ id: sessionUser.id, email: sessionUser.email ?? null });
            setResolution("signed-in");
          }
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
          setResolution("signed-out");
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
        if (!disposed) {
          setUser(null);
          setResolution("signed-out");
        }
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
          setResolution("signed-out");
          return;
        }

        if (session?.user) {
          setUser({ id: session.user.id, email: session.user.email ?? null });
          setResolution("signed-in");
          void syncUser(client);
        }
      });
      subscription = authSubscription;

      void syncUser(client);
    })();

    return () => {
      disposed = true;
      if (bound) clearTimeout(bound);
      subscription?.unsubscribe();
      for (const listener of listeners) {
        window.removeEventListener("pageshow", listener);
        window.removeEventListener("focus", listener);
        document.removeEventListener("visibilitychange", listener);
      }
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/signout", { method: "POST", credentials: "same-origin" });
    } finally {
      // The cookies are gone either way: leaving the header showing an account the server no
      // longer has would be the same broken control in a different shape.
      setUser(null);
      setIsAdmin(false);
      setResolution("signed-out");
    }
  }, []);

  const value = useMemo(
    () => ({ user, isAdmin, resolution, signOut }),
    [user, isAdmin, resolution, signOut],
  );

  return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}

export function useAuthState(): AuthState {
  return useContext(AuthStateContext);
}
