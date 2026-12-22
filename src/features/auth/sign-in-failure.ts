/**
 * What a failed sign-in actually was, in the terms the person can act on.
 *
 * Kept out of actions.ts because that file is a server action module: it carries 'use server' and
 * imports server-only, so nothing can import it to test the classification. This file is pure.
 *
 * Until 22 December every failure this function did not recognise came back as "wrong email or
 * password". That day the auth gateway was answering 402 and a correct password got that sentence -
 * which is the one message that makes someone reset a password that was never broken, and how a
 * small outage turns into a support problem. So the rule now is: never state a verdict on the
 * person's password unless the auth API returned one. A gateway refusal, a quota wall, a transport
 * failure and an empty message all say "we could not check", and they say it in their own words.
 */
export type SignInFailure = 'credentials' | 'unavailable' | 'unconfirmed' | 'rate_limited' | 'provider_disabled';

export function classifySignInFailure(input: { message?: string; status?: number; code?: string }): SignInFailure {
  const message = (input.message ?? '').toLowerCase();
  const status = Number(input.status);

  if (status === 429 || message.includes('rate limit') || message.includes('too many')) return 'rate_limited';
  if (message.includes('email not confirmed') || message.includes('not confirmed')) return 'unconfirmed';
  if (
    message.includes('logins are disabled') ||
    message.includes('email_provider_disabled') ||
    message.includes('signups are disabled')
  ) {
    return 'provider_disabled';
  }
  // A gateway that refuses before the auth service answers: the quota wall is 402, and anything 5xx
  // is the service failing rather than the caller being wrong.
  if (status === 402 || status === 408 || (Number.isFinite(status) && status >= 500)) return 'unavailable';
  if (
    message.includes('exceed_egress_quota') ||
    message.includes('quota') ||
    message.includes('payment required') ||
    message.includes('service unavailable') ||
    message.includes('bad gateway') ||
    message.includes('fetch failed') ||
    message.includes('enotfound') ||
    message.includes('econnrefused') ||
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('timeout') ||
    message.includes('network')
  ) {
    return 'unavailable';
  }
  if (
    message.includes('invalid login credentials') ||
    message.includes('invalid_grant') ||
    message.includes('invalid credentials') ||
    message.includes('user not found') ||
    message.includes('email or password')
  ) {
    return 'credentials';
  }
  // The auth API answered 400/422 without naming the reason: that is its invalid-grant class, which is
  // the only case where a verdict on the password is ours to state.
  if (status === 400 || status === 422) return 'credentials';
  // No status and nothing recognisable: we did not reach a verdict, so we do not report one.
  return 'unavailable';
}

export function loginFailureMessage(failure: SignInFailure): string {
  switch (failure) {
    case 'provider_disabled':
      return 'الدخول بالبريد الإلكتروني غير مُفعّل حالياً. فعّل مزوّد Email في إعدادات المصادقة بمشروع Supabase أو استخدم الدخول عبر Google.';
    case 'unconfirmed':
      return 'يجب تأكيد البريد الإلكتروني قبل تسجيل الدخول.';
    case 'rate_limited':
      return 'تم تجاوز عدد المحاولات المسموح بها مؤقتاً. حاول مرة أخرى بعد قليل.';
    case 'unavailable':
      // Says plainly that the password was not judged, because the alternative is someone resetting a
      // password that was never broken.
      return 'تعذّر الوصول إلى خدمة تسجيل الدخول الآن، ولم نتحقق من كلمة المرور. المشكلة في الخدمة لا في بياناتك — حاول بعد قليل.';
    case 'credentials':
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
}
