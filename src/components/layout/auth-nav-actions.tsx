'use client';

import { LogOut, User as UserIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePathname } from 'next/navigation';
import { useAuthState } from './auth-state-provider';
import { useLanguage } from './language-provider';
import { loginHrefFor } from "@/lib/auth/login-path";
import { navAuthView } from "./nav-auth-view";

/**
 * Header account controls.
 *
 * They read the shared AuthStateProvider value instead of resolving the session
 * themselves: the provider owns the single session read for the header and the
 * mobile drawer, so the two can never disagree about whether the visitor is
 * signed in.
 */
export function AuthNavActions() {
  const { isEnglish } = useLanguage();
  const pathname = usePathname() ?? '/';
  const { user, isAdmin, resolution, signOut } = useAuthState();
  // The unknown state is bounded: after the bound it renders the sign-in control, because a
  // skeleton that never resolves is a dead end (measured on the English routes, 2026-12-14).
  const view = navAuthView({ user, resolution });
  // One place builds the sign-in URL for every entry point, so the nav and the mobile
  // drawer cannot send an English reader somewhere different from the profile page.
  // The locale comes from the page's own language context, not only from the pathname:
  // on an English page the sign-in link must stay English even if the pathname the router
  // reports is the un-prefixed one.
  const loginHref = loginHrefFor(pathname, isEnglish ? 'en' : 'ar');

  // NO SKELETON. The header is part of the prerendered shell, so the server cannot know the
  // visitor - which is exactly why this control used to be a pulsing box until JavaScript
  // resolved it. On 2026-12-18 production served two `animate-pulse` spans and NO sign-in link
  // with script disabled, on both / and /en: a reader without JavaScript had no way in at all.
  //
  // The sign-in link is the honest default - the overwhelming majority of header renders are
  // signed-out readers - and the client replaces it with the account controls the moment it
  // knows better. A signed-in visitor sees the link for that same moment they used to see a
  // grey box, and a reader without script keeps the one control they need.

  // The sign-in control is on every page, so a prefetched link costs a Worker invocation for
  // every signed-out reader who never opens the form. It is reached by a click, so it is not
  // prefetched.
  if (view === "sign-in" || !user) {
    return (
      <Button href={loginHref} prefetch={false} className="text-sm">
        {isEnglish ? 'Sign in' : 'تسجيل الدخول'}
      </Button>
    );
  }

  // Signed-in actions must stay inside a 390px header. Below sm the account
  // links collapse to icon-only buttons (labels return from sm up) and the
  // admin link moves into the mobile drawer's reach by hiding on phones.
  return (
    <>
      <Button
        variant="ghost"
        href="/profile"
        aria-label={isEnglish ? 'My profile' : 'الملف الشخصي'}
        className="h-9 gap-1 px-2 text-sm sm:h-auto sm:px-3 sm:py-1.5"
      >
        <UserIcon className="h-5 w-5 sm:hidden" aria-hidden="true" />
        <span className="hidden sm:inline">{isEnglish ? 'My profile' : 'الملف الشخصي'}</span>
      </Button>
      {isAdmin && (
        <Button variant="ghost" href="/admin" className="hidden text-sm md:inline-flex">
          {isEnglish ? 'Admin' : 'الأدمن'}
        </Button>
      )}
      <Button
        variant="secondary"
        type="button"
        onClick={() => {
          // A full navigation, not a router push: the page the reader leaves may be a static
          // file, and the one they land on has to be rendered signed out.
          void signOut().then(() => window.location.assign('/'));
        }}
        aria-label={isEnglish ? 'Sign out' : 'تسجيل الخروج'}
        className="h-9 gap-1 px-2 text-sm sm:h-auto sm:px-3 sm:py-1.5"
      >
        <LogOut className="h-5 w-5 sm:hidden" aria-hidden="true" />
        <span className="hidden sm:inline">{isEnglish ? 'Sign out' : 'تسجيل الخروج'}</span>
      </Button>
    </>
  );
}
