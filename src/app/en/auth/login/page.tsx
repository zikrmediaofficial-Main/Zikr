import * as arabicPage from "@/app/(ar)/auth/login/page";
import ArabicPage from "@/app/(ar)/auth/login/page";
import { englishRouteMetadata, withEnglishLocale } from "@/lib/i18n/en-route";

/**
 * The English sign-in page, at an English URL.
 *
 * /auth is Arabic-only in the generated mirror set, so /en/auth/login did not exist and the
 * language switcher on the Arabic sign-in page offered a URL that answered 404. The form
 * itself is the same component: this page only puts it inside the English root layout, so
 * the document declares English, the chrome is English, and no query parameter has to ask
 * the Arabic page to pretend.
 */
export default withEnglishLocale(ArabicPage);

export const generateMetadata = englishRouteMetadata(arabicPage, "/auth/login");
