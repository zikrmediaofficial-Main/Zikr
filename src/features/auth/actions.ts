'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getServerEnv } from '@/lib/env';
import { PRODUCTION_URL } from '@/lib/site';
import { getCanonicalAuthBaseUrl } from '@/lib/auth-enhanced';
import { isPwnedPassword } from '@/lib/security/pwned-password';
import { updateCurrentProfile } from '@/features/profile/services/profile';
import { sanitizeInternalPath } from '@/lib/safe-redirect';
import { runPostAuthenticationTasks } from '@/lib/auth/post-auth';
import { classifySignInFailure, loginFailureMessage } from '@/features/auth/sign-in-failure';

type AuthActionResult =
  | { ok: true; next?: string; message?: string }
  | { ok: false; message: string };

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;
const EMAIL_MAX_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

function isStrongPassword(password: string): boolean {
  if (password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH) return false;
  const hasDigit = /\d/u.test(password);
  const hasSymbol = /[^\p{L}\p{N}\s]/u.test(password);
  return hasDigit && hasSymbol;
}

function isValidEmail(email: string): boolean {
  return email.length > 0 && email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email);
}

function safeNext(value: FormDataEntryValue | null): string {
  return sanitizeInternalPath(String(value || '/profile'));
}

export async function loginAction(formData: FormData): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  const next = safeNext(formData.get('next'));

  if (!isValidEmail(email) || !password) {
    return { ok: false, message: 'أدخل بريداً إلكترونياً صحيحاً وكلمة المرور.' };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) {
      const failure = classifySignInFailure({ message: error.message, status: error.status, code: error.code });
      console.error('[auth] loginAction refused:', failure, error.status ?? '-', error.message);
      return { ok: false, message: loginFailureMessage(failure) };
    }

    // A password sign-in finalises its own session here and never passes through
    // the OAuth callback, so it must run the same post-authentication hook that
    // the callback runs. The hook swallows its own failures: it can delay the
    // response by seconds, never refuse the sign-in.
    if (data.user) await runPostAuthenticationTasks(supabase, data.user.id);

    return { ok: true, next };
  } catch (error) {
    // A throw here is a transport failure - the request never got an answer - so it is reported as the
    // service being unreachable, never as a wrong password.
    console.error('[auth] loginAction transport failure:', error);
    return { ok: false, message: loginFailureMessage('unavailable') };
  }
}

export async function registerAction(formData: FormData): Promise<AuthActionResult> {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const password = String(formData.get('password') || '');
  // A brand-new account starts with the short setup sequence, unless the person
  // arrived from a link that named where they wanted to land.
  const next = safeNext(formData.get('next') || '/onboarding');

  if (!isValidEmail(email)) {
    return { ok: false, message: 'أدخل بريداً إلكترونياً صحيحاً.' };
  }

  if (!isStrongPassword(password)) {
    return {
      ok: false,
      message: 'كلمة المرور يجب أن تكون من ' + MIN_PASSWORD_LENGTH + ' إلى ' + MAX_PASSWORD_LENGTH + ' حرفاً، وتتضمن رقماً ورمزاً خاصاً.',
    };
  }

  try {
    const pwned = await isPwnedPassword(password);
    if (pwned) {
      return { ok: false, message: 'كلمة المرور ظهرت في تسريبات سابقة. اختر كلمة مرور أخرى غير مستخدمة من قبل.' };
    }
  } catch (error) {
    // Availability of the breach-check service must never block account creation.
    console.warn('[auth] compromised-password screening unavailable:', error);
  }

  try {
    const supabase = await createClient();
    const requestOrigin = (await headers()).get('origin');
    const siteUrl = getCanonicalAuthBaseUrl(
      requestOrigin || getServerEnv().NEXT_PUBLIC_SITE_URL || PRODUCTION_URL,
    );
    const callbackUrl = new URL('/auth/callback', siteUrl);
    callbackUrl.searchParams.set('next', next);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: callbackUrl.toString(),
      },
    });

    if (error) {
      const normalizedError = error.message.toLowerCase();
      if (
        normalizedError.includes('signups are disabled') ||
        normalizedError.includes('email_provider_disabled') ||
        normalizedError.includes('email logins are disabled')
      ) {
        return {
          ok: false,
          message: 'تسجيل الحساب بالبريد الإلكتروني غير مُفعّل حالياً. فعّل مزوّد Email في إعدادات المصادقة بمشروع Supabase أو استخدم التسجيل عبر Google.',
        };
      }
      if (normalizedError.includes('already registered') || normalizedError.includes('user already registered')) {
        return { ok: false, message: 'هذا البريد الإلكتروني مسجل بالفعل. انتقل إلى تسجيل الدخول.' };
      }
      if (normalizedError.includes('redirect') && normalizedError.includes('url')) {
        console.error('[auth] register redirect URL rejected:', error.message);
        return { ok: false, message: 'تعذر إرسال رابط تأكيد البريد. إعدادات رابط المصادقة في Supabase تحتاج إلى مراجعة.' };
      }
      if (normalizedError.includes('password')) {
        return { ok: false, message: 'كلمة المرور غير مقبولة. استخدم كلمة مرور أقوى وحاول مرة أخرى.' };
      }
      if (normalizedError.includes('rate limit') || normalizedError.includes('too many')) {
        return { ok: false, message: 'تم تجاوز عدد المحاولات المسموح بها مؤقتاً. حاول مرة أخرى بعد قليل.' };
      }
      console.error('[auth] registerAction Supabase error:', error.message, error.status);
      if (classifySignInFailure({ message: error.message, status: error.status }) === 'unavailable') {
        return { ok: false, message: loginFailureMessage('unavailable') };
      }
      return { ok: false, message: 'تعذر إنشاء الحساب. تحقق من البيانات وحاول مرة أخرى.' };
    }

    // The database trigger `on_auth_user_created` creates/updates the
    // corresponding profile atomically with the Auth user insert. Avoid a
    // second service-role write here so registration does not depend on an
    // additional privileged environment variable after signUp succeeds.
    if (data.user && data.session) {
      return { ok: true, next };
    }

    return {
      ok: true,
      message: 'تم التسجيل! يرجى التحقق من بريدك الإلكتروني لتفعيل الحساب.',
    };
  } catch (error) {
    console.error('[auth] registerAction transport failure:', error);
    return { ok: false, message: loginFailureMessage('unavailable') };
  }
}

export async function updatePasswordAction(formData: FormData): Promise<AuthActionResult> {
  const password = String(formData.get('password') || '');

  if (!isStrongPassword(password)) {
    return {
      ok: false,
      message: 'كلمة المرور يجب أن تكون من ' + MIN_PASSWORD_LENGTH + ' إلى ' + MAX_PASSWORD_LENGTH + ' حرفاً، وتتضمن رقماً ورمزاً خاصاً.',
    };
  }

  try {
    const supabase = await createClient();
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return {
        ok: false,
        message: 'انتهت جلسة إعادة تعيين كلمة المرور. اطلب رابطاً جديداً ثم حاول مرة أخرى.',
      };
    }

    try {
      const pwned = await isPwnedPassword(password);
      if (pwned) {
        return {
          ok: false,
          message: 'كلمة المرور ظهرت في تسريبات سابقة. اختر كلمة مرور أخرى غير مستخدمة من قبل.',
        };
      }
    } catch (error) {
      // Keep password changes available if the optional breach-check service is unavailable.
      console.warn('[auth] password-reset breach check unavailable:', error);
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      const normalizedError = updateError.message.toLowerCase();
      if (normalizedError.includes('password')) {
        return {
          ok: false,
          message: 'كلمة المرور غير مقبولة. استخدم كلمة مرور أقوى وحاول مرة أخرى.',
        };
      }
      console.error('[auth] updatePasswordAction Supabase error:', updateError.message, updateError.status);
      return { ok: false, message: 'تعذر تحديث كلمة المرور. اطلب رابط إعادة تعيين جديداً وحاول مرة أخرى.' };
    }

    return { ok: true, message: 'تم تحديث كلمة المرور بنجاح.' };
  } catch (error) {
    console.error('[auth] updatePasswordAction error:', error);
    return { ok: false, message: 'تعذر تحديث كلمة المرور. اطلب رابط إعادة تعيين جديداً وحاول مرة أخرى.' };
  }
}

/**
 * A signed-in reader changing their own password.
 *
 * The current password is required and verified first. `updateUser({ password })` needs only a
 * session, so without this check anyone holding a borrowed session could take the account over
 * with one request - and the person it belongs to would find out only when their own password
 * stopped working. `updatePasswordAction` above stays as it is: it serves the recovery link,
 * where there is no password to ask for yet.
 */
export async function changePasswordAction(formData: FormData): Promise<AuthActionResult> {
  const currentPassword = String(formData.get('currentPassword') || '');
  const password = String(formData.get('password') || '');

  if (!currentPassword) {
    return { ok: false, message: 'أدخل كلمة المرور الحالية لتأكيد التغيير. / Enter your current password to confirm.' };
  }
  if (!isStrongPassword(password)) {
    return {
      ok: false,
      message:
        'كلمة المرور يجب أن تكون من ' + MIN_PASSWORD_LENGTH + ' إلى ' + MAX_PASSWORD_LENGTH + ' حرفاً، وتتضمن رقماً ورمزاً خاصاً.',
    };
  }
  if (currentPassword === password) {
    return { ok: false, message: 'كلمة المرور الجديدة مطابقة للحالية. اختر كلمة أخرى. / The new password must differ from the current one.' };
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user?.email) {
      return { ok: false, message: 'انتهت الجلسة. سجّل الدخول من جديد ثم حاول مرة أخرى.' };
    }

    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (verifyError) {
      return { ok: false, message: 'كلمة المرور الحالية غير صحيحة.' };
    }

    try {
      const pwned = await isPwnedPassword(password);
      if (pwned) {
        return { ok: false, message: 'كلمة المرور ظهرت في تسريبات سابقة. اختر كلمة مرور أخرى غير مستخدمة من قبل.' };
      }
    } catch (error) {
      // Keep password changes available if the optional breach-check service is unavailable.
      console.warn('[auth] change-password breach check unavailable:', error);
    }

    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      console.error('[auth] changePasswordAction Supabase error:', updateError.message, updateError.status);
      return { ok: false, message: 'تعذر تحديث كلمة المرور. حاول مرة أخرى.' };
    }

    return { ok: true, message: 'تم تحديث كلمة المرور. / Password updated.' };
  } catch (error) {
    console.error('[auth] changePasswordAction error:', error);
    return { ok: false, message: 'تعذر تحديث كلمة المرور. حاول مرة أخرى.' };
  }
}

export async function forgotAction(formData: FormData) {
  const email = String(formData.get('email') || '').trim().toLowerCase();
  const env = getServerEnv();
  const siteUrl = getCanonicalAuthBaseUrl(env.NEXT_PUBLIC_SITE_URL);

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/auth/reset`,
  });

  redirect('/auth/login?message=reset_sent');
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/');
}

export async function updateProfileAction(formData: FormData) {
  const displayName = String(formData.get('displayName') || '').trim();
  const locale = String(formData.get('locale') || 'ar').trim();
  const bio = String(formData.get('bio') || '').trim();
  const preferredReciterCode = String(formData.get('preferredReciterCode') || '').trim();
  const dailyWirdTargetRaw = String(formData.get('dailyWirdTarget') || '20').trim();
  const dailyWirdTarget = Number(dailyWirdTargetRaw);
  const timezone = String(formData.get('timezone') || 'Africa/Cairo').trim();

  const result = await updateCurrentProfile({
    displayName,
    locale,
    bio,
    preferredReciterCode: preferredReciterCode || null,
    dailyWirdTarget,
    timezone,
  });

  if (!result.ok) {
    if (result.error === 'Unauthorized') redirect('/auth/login');
    const message =
      result.error === 'Invalid' && result.message
        ? result.message
        : 'تعذر حفظ البيانات. حاول مرة أخرى.';
    redirect(`/profile?error=${encodeURIComponent(message)}`);
  }

  redirect('/profile?success=profile_saved');
}
