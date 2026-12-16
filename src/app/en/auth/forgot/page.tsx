// resource-gate: cache none the form is the same component the Arabic route renders and it
// holds no data of its own: the only state is what the visitor types, so there is nothing to
// reuse between visitors.
// resource-gate: cost requests=0 bytes=18000 a view is the form document and its script chunk;
// nothing is read from the database at render and the submit goes straight to Supabase auth.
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
