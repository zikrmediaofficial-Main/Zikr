'use client';

import { claimChunkReload, chunkIdentity } from "@/lib/chunk-reload-guard";

import { useEffect } from 'react';
import { LocaleLink as Link } from "@/components/layout/locale-link";

// A chunk that fails to load is not a rendering error, and reset() re-renders the same tree
// without asking the browser for the missing file again: the retry button then does nothing,
// which is how a transient network blip dead-ends. For that case the retry reloads the page.
const CHUNK_ERROR = /Loading chunk|ChunkLoadError|Importing a module script failed|error loading dynamically imported module/i;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const showDiagnostics = process.env.NODE_ENV !== 'production';
  const chunkFailed = CHUNK_ERROR.test(error?.message ?? "");
  // A failed chunk needs the browser to fetch the file again, which reset() cannot do; anything else is a
  // render error that reset() handles. Named rather than inline so the boundary contract can point at it.
  const retry = () => {
    if (chunkFailed && claimChunkReload(chunkIdentity(error))) {
      window.location.reload();
      return;
    }
    reset();
  };

  useEffect(() => {
    console.error('[global-error-boundary]', {
      digest: error.digest ?? null,
      message: error.message,
      chunkFailed,
      stack: error.stack,
      timestamp: new Date().toISOString(),
    });
  }, [error]);

  const buttonStyle = {
    alignItems: 'center',
    border: '1px solid rgba(232, 201, 130, 0.28)',
    borderRadius: '12px',
    cursor: 'pointer',
    display: 'inline-flex',
    font: 'inherit',
    fontWeight: 700,
    justifyContent: 'center',
    minHeight: '48px',
    padding: '12px 20px',
    textDecoration: 'none',
    width: '100%',
  } as const;

  return (
    <html lang="ar" dir="rtl">
      <body
        style={{
          background: 'linear-gradient(180deg, #0b2923 0%, #061713 100%)',
          color: '#f4efe2',
          fontFamily: 'system-ui, sans-serif',
          margin: 0,
          minHeight: '100vh',
        }}
      >
        <main
          style={{
            alignItems: 'center',
            boxSizing: 'border-box',
            display: 'flex',
            justifyContent: 'center',
            minHeight: '100vh',
            padding: '24px',
          }}
        >
          <section
            aria-labelledby="global-error-title"
            style={{
              background: 'rgba(7, 25, 21, 0.96)',
              border: '1px solid rgba(232, 201, 130, 0.18)',
              borderRadius: '20px',
              boxSizing: 'border-box',
              maxWidth: '460px',
              padding: '32px 24px',
              textAlign: 'center',
              width: '100%',
            }}
          >
            <h1
              id="global-error-title"
              style={{ color: '#e8c982', fontSize: '28px', margin: '0 0 12px' }}
            >
              حدث خطأ غير متوقع
            </h1>
            <p style={{ color: '#d4d0c5', lineHeight: 1.8, margin: '0 0 24px' }}>
              {chunkFailed
                ? "تعذر تحميل جزء من التطبيق. غالبًا انقطع الاتصال أثناء التحميل؛ إعادة المحاولة تعيد تحميل الصفحة كاملة."
                : "تعذر تحميل جزء من التطبيق. يمكنك إعادة المحاولة أو الرجوع إلى الصفحة الرئيسية."}
            </p>

            {showDiagnostics && error.message ? (
              <p
                style={{
                  background: 'rgba(220, 38, 38, 0.10)',
                  border: '1px solid rgba(248, 113, 113, 0.22)',
                  borderRadius: '10px',
                  color: '#fecaca',
                  direction: 'ltr',
                  fontFamily: 'monospace',
                  fontSize: '12px',
                  overflowWrap: 'anywhere',
                  padding: '12px',
                  textAlign: 'left',
                }}
              >
                {error.message}
              </p>
            ) : null}

            {error.digest ? (
              <p style={{ color: '#aaa69a', direction: 'ltr', fontSize: '12px' }}>
                Error ID: {error.digest}
              </p>
            ) : null}

            <div style={{ display: 'grid', gap: '12px', marginTop: '24px' }}>
              <button
                type="button"
                onClick={retry}
                style={{
                  ...buttonStyle,
                  background: '#e8c982',
                  color: '#14231d',
                }}
              >
                حاول مرة أخرى
              </button>
              <Link
                href="/"
                style={{
                  ...buttonStyle,
                  background: 'transparent',
                  color: '#f4efe2',
                }}
              >
                العودة للرئيسية
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
