import * as arabicPage from "@/app/(ar)/auth/forgot/page";
import ArabicPage from "@/app/(ar)/auth/forgot/page";
import { englishRouteMetadata, withEnglishLocale } from "@/lib/i18n/en-route";

/**
 * The English forgot page, at an English URL.
 *
 * /auth is Arabic-only in the generated mirror set, so /en/auth/forgot did not exist and an English
 * reader following the language switcher from the sign-in page got a 404. The form itself is the
 * same component; this page only puts it inside the English root layout.
 */
export default withEnglishLocale(ArabicPage);

export const generateMetadata = englishRouteMetadata(arabicPage, "/auth/forgot");
