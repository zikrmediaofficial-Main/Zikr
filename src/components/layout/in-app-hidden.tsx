'use client';

import { useEffect, useState } from 'react';
import { isInAppUserAgent } from '@/lib/native-app';

/**
 * Hide a piece of server-rendered chrome when the page runs inside the native app
 * WebView.
 *
 * The in-app check used to run on the server from the user agent, which forced
 * every route to render dynamically. Detecting it after mount keeps the server
 * output identical for everyone and only the app hides these elements.
 */
export function InAppHidden({ children }: { children: React.ReactNode }) {
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    setInApp(isInAppUserAgent(navigator.userAgent));
  }, []);

  if (inApp) return null;
  return <>{children}</>;
}
