import { permanentRedirect } from "next/navigation";

/**
 * There is no English lessons page: the curriculum is Arabic, and a fiqh lesson in English
 * needs someone who can answer for it rather than a translator. This URL redirects to the
 * Arabic page. Hand-written and listed in the generator's HANDWRITTEN set.
 */
export default function EnglishLessonsRedirect() {
  permanentRedirect("/lessons");
}
