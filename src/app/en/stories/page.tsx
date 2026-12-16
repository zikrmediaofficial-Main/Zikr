import { permanentRedirect } from "next/navigation";

/**
 * There is no English stories page: the stories are Arabic, so this URL sends the reader to
 * the Arabic page rather than answering in Arabic under an English address. Hand-written and
 * listed in the generator's HANDWRITTEN set; delete it together with its entry there when the
 * stories are translated.
 */
export default function EnglishStoriesRedirect() {
  permanentRedirect("/stories");
}
