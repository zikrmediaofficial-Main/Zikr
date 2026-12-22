'use client';

import { useState, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { updatePasswordAction } from '@/features/auth/actions';
import { useLanguage } from '@/components/layout/language-provider';

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

function isStrongPassword(password: string): boolean {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) return false;
  const hasDigit = /\d/u.test(password);
  const hasSymbol = /[^\p{L}\p{N}\s]/u.test(password);
  return hasDigit && hasSymbol;
}

function ResetForm() {
  const router = useRouter();
  // /en/auth/reset renders this same form inside the English layout. The page's copy follows the
  // language the reader chose, in the same shape the sign-in form already uses, so the Arabic route
  // is untouched and the English one stops being an Arabic form behind an English URL.
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStrongPassword(password)) {
      setError(t(
        `كلمة المرور يجب أن تكون من ${MIN_PASSWORD_LENGTH} إلى ${MAX_PASSWORD_LENGTH} حرفاً، وتتضمن رقماً ورمزاً خاصاً.`,
        `Your password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters and include a number and a symbol.`,
      ));
      return;
    }
    if (password !== confirm) {
      setError(t('كلمتا المرور غير متطابقتين', 'The two passwords do not match.'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const formData = new FormData();
      formData.set('password', password);
      const result = await updatePasswordAction(formData);

      if (!result.ok) {
        setError(result.message);
        setLoading(false);
        return;
      }

      setSuccess(true);
      setTimeout(() => router.push('/auth/login?message=password_updated'), 2000);
    } catch {
      setError(t('حدث خطأ غير متوقع. حاول مرة أخرى.', 'Something unexpected went wrong. Try again.'));
      setLoading(false);
    }
  };

  const passwordValid = isStrongPassword(password);
  const confirmValid = confirm.length > 0 && password === confirm;

  return (
    <Card className="mx-auto max-w-md space-y-6 text-right">
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-bold text-brand-gold">{t('إعادة تعيين كلمة المرور', 'Reset your password')}</h1>
        <p className="text-sm arabic-muted">{t('أدخل كلمة مرور جديدة لحسابك', 'Enter a new password for your account')}</p>
      </div>

      {success && (
        <div className="rounded-lg bg-brand-gold/10 border border-brand-gold/30 p-4 text-center">
          <p className="text-sm text-brand-gold font-medium">
            {t(
              'تم تحديث كلمة المرور بنجاح. سيتم تحويلك لصفحة الدخول...',
              'Your password was updated. Taking you to the sign-in page...',
            )}
          </p>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/20 p-4 text-center">
          <p className="text-sm text-red-300 font-medium">{error}</p>
        </div>
      )}

      {!success && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="password" className="block text-sm font-medium">
              {t('كلمة المرور الجديدة', 'New password')}
            </label>
            <input
              id="password"
              name="password"
              dir="ltr"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={loading}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-3 text-brand-cream placeholder:text-brand-cream/40 focus:border-brand-gold focus:outline-none focus:ring-1 focus:ring-brand-gold disabled:opacity-50"
            />
            <p className={`text-xs ${passwordValid ? 'text-brand-gold' : 'text-brand-cream/50'}`}>
              {t(
                `${password.length}/${MIN_PASSWORD_LENGTH}+ حرفاً — يجب أن تحتوي على رقم ورمز خاص`,
                `${password.length}/${MIN_PASSWORD_LENGTH}+ characters, including a number and a symbol`,
              )}
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="confirm" className="block text-sm font-medium">
              {t('تأكيد كلمة المرور', 'Confirm password')}
            </label>
            <input
              id="confirm"
              name="confirm"
              dir="ltr"
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              disabled={loading}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-3 text-brand-cream placeholder:text-brand-cream/40 focus:border-brand-gold focus:outline-none focus:ring-1 focus:ring-brand-gold disabled:opacity-50"
            />
            {confirm && !confirmValid && (
              <p className="text-xs text-red-400">{t('كلمتا المرور غير متطابقتين', 'The two passwords do not match.')}</p>
            )}
          </div>

          <Button
            type="submit"
            disabled={loading || !passwordValid || !confirmValid}
            className="w-full"
          >
            {loading
              ? t('جاري الحفظ...', 'Saving...')
              : t('حفظ كلمة المرور الجديدة', 'Save the new password')}
          </Button>
        </form>
      )}

      <p className="text-center text-sm arabic-muted">
        <Link href="/auth/login" className="text-brand-gold hover:underline">
          {t('العودة لتسجيل الدخول', 'Back to sign in')}
        </Link>
      </p>
    </Card>
  );
}

export function ResetPasswordPage() {
  return (
    <Container className="py-16">
      <Suspense fallback={<div className="py-8 text-center arabic-muted">Loading...</div>}>
        <ResetForm />
      </Suspense>
    </Container>
  );
}