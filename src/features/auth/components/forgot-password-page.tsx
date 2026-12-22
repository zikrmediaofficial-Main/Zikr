import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { forgotAction } from '../actions';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { getRequestLocale } from '@/lib/i18n/server';
import type { Locale } from '@/lib/i18n';

/**
 * The forgot-password form, in both languages.
 *
 * /en/auth/forgot renders this same component inside the English layout, so Arabic copy here put an
 * Arabic form behind an English URL - the one page a reader reaches when they cannot get into their
 * account, which is the worst moment to hand them a language they did not choose. The locale comes
 * from the request rather than the path so the Arabic route keeps rendering exactly as it did.
 */
const copy = {
  ar: {
    dir: 'rtl' as const,
    heading: 'نسيت كلمة المرور',
    intro: 'أدخل بريدك الإلكتروني وسنرسل لك رابطًا لاستعادة كلمة المرور',
    emailLabel: 'البريد الإلكتروني',
    submit: 'إرسال رابط الاستعادة',
    back: 'العودة لتسجيل الدخول',
  },
  en: {
    dir: 'ltr' as const,
    heading: 'Forgot your password',
    intro: 'Enter your email address and we will send you a link to reset your password.',
    emailLabel: 'Email address',
    submit: 'Send the reset link',
    back: 'Back to sign in',
  },
} as const satisfies Record<Locale, unknown>;

export async function ForgotPasswordPage() {
  const locale = await getRequestLocale();
  const text = copy[locale];

  return (
    <Container className="py-16">
      <Card className="mx-auto max-w-md space-y-6" dir={text.dir}>
        <div className="text-center space-y-2">
          <h1 className="text-2xl text-brand-gold">{text.heading}</h1>
          <p className="text-sm arabic-muted">{text.intro}</p>
        </div>

        <form action={forgotAction} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className="block text-sm arabic-muted">
              {text.emailLabel}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              placeholder="example@email.com"
              className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-3 text-brand-cream placeholder:text-brand-cream/40 focus:border-brand-gold focus:outline-none focus:ring-1 focus:ring-brand-gold"
              dir="ltr"
            />
          </div>

          <Button type="submit" className="w-full">
            {text.submit}
          </Button>
        </form>

        <div className="text-center">
          <Link
            href="/auth/login"
            className="text-sm text-brand-gold/70 hover:text-brand-gold transition-colors"
          >
            {text.back}
          </Link>
        </div>
      </Card>
    </Container>
  );
}
