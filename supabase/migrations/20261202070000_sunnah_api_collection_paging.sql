-- Sunnah.com serves hadiths per collection and book. The bulk /v1/hadiths route
-- is not part of the live API and answers 403, so the source row points at the
-- first book and the agent walks pages, books and collections from there.
-- Nothing publishes itself: every fetched hadith still lands as pending review.

UPDATE public.content_agent_sources
SET
  fetch_url = 'https://api.sunnah.com/v1/collections/bukhari/books/1/hadiths',
  pagination_page = 1
WHERE base_url = 'https://sunnah.com/developers';

COMMENT ON COLUMN public.content_agent_sources.pagination_page IS
  'Server-managed pagination cursor for provider ingestion; Sunnah.com walks pages within a book, then advances to the next book or collection.';
