'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useLanguage } from '@/components/layout/language-provider';
import { changePasswordAction } from '@/features/auth/actions';

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

/**
 * Changing a password you still know.
 *
 * The recovery link lands on /auth/reset, which is for the case where you do not know it. This is
 * the other case, and it is the one a signed-in reader looks for: somewhere in their own account
 * to change the password. It asks for the current one, because a session alone is not proof that
 * the person at the keyboard owns the account.
 */
export function ChangePasswordSection() {
  const { isEnglish } = useLanguage();
  const t = (ar: string, en: string) => (isEnglish ? en : ar);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setDone(false);

    if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      setError(t(
        `كلمة المرور الجديدة يجب أن تكون من ${MIN_PASSWORD_LENGTH} إلى ${MAX_PASSWORD_LENGTH} حرفاً.`,
        `The new password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters.`,
      ));
      return;
    }
    if (password !== confirm) {
      setError(t('كلمتا المرور الجديدتان غير متطابقتين.', 'The two new passwords do not match.'));
      return;
    }

    setBusy(true);
    try {
      const formData = new FormData();
      formData.set('currentPassword', currentPassword);
      formData.set('password', password);
      const result = await changePasswordAction(formData);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setDone(true);
      setCurrentPassword('');
      setPassword('');
      setConfirm('');
    } catch {
      setError(t('حدث خطأ غير متوقع. حاول مرة أخرى.', 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-5">
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-brand-cream">{t('كلمة المرور', 'Password')}</h2>
        <p className="text-sm leading-7 text-brand-cream/60">
          {t(
            'غيّر كلمة المرور من هنا. نحتاج كلمة المرور الحالية للتأكد أن الحساب لك.',
            'Change your password here. We ask for the current one to be sure the account is yours.',
          )}
        </p>
      </div>

      <form onSubmit={submit} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-xs font-bold text-brand-cream/70">{t('كلمة المرور الحالية', 'Current password')}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
            className="w-full rounded-xl border border-brand-gold/20 bg-black/25 px-3 py-2 text-sm text-brand-cream"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-bold text-brand-cream/70">{t('كلمة المرور الجديدة', 'New password')}</span>
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className="w-full rounded-xl border border-brand-gold/20 bg-black/25 px-3 py-2 text-sm text-brand-cream"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-bold text-brand-cream/70">{t('تأكيد كلمة المرور الجديدة', 'Confirm the new password')}</span>
          <input
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
            className="w-full rounded-xl border border-brand-gold/20 bg-black/25 px-3 py-2 text-sm text-brand-cream"
          />
        </label>

        {error ? <p role="alert" className="text-sm font-bold text-red-300">{error}</p> : null}
        {done ? (
          <p role="status" className="text-sm font-bold text-brand-gold on-dark">
            {t('تم تحديث كلمة المرور.', 'Password updated.')}
          </p>
        ) : null}

        <Button type="submit" disabled={busy}>
          {busy ? t('جارٍ الحفظ…', 'Saving…') : t('تحديث كلمة المرور', 'Update password')}
        </Button>
      </form>
    </Card>
  );
}
