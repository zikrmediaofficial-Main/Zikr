import * as arabicPage from "@/app/(ar)/auth/register/page";
import ArabicPage from "@/app/(ar)/auth/register/page";
import { englishRouteMetadata, withEnglishLocale } from "@/lib/i18n/en-route";

/**
 * The English sign-up page, at an English URL.
 *
 * /auth is Arabic-only in the generated mirror set, so /en/auth/register did not exist and
 * answered 404 while /auth/register answered 200 - a reader who had chosen English had no way
 * to create an account at all. This is the same shape as the sign-in mirror: the form is the
 * Arabic tree's component, and this file only puts it inside the English root layout so the
 * document declares English and the chrome is English.
 *
 * resource-gate: cache static the form is client-side and this page reads nothing at render
 * resource-gate: cost requests=0 bytes=0
 */
export default withEnglishLocale(ArabicPage);

export const generateMetadata = englishRouteMetadata(arabicPage, "/auth/register");
