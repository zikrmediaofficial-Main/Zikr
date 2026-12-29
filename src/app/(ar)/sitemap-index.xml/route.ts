import { NextResponse } from 'next/server';
import { getSitemapEntries } from '@/app/sitemap';
import { getSitemapShardCountForEntryCount } from '@/lib/seo/sitemap-shards';
import { getSitemapLastModified } from '@/lib/seo/sitemap-entries';
import { siteConfig } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function escapeXml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export async function GET() {
  const baseUrl = siteConfig.url.replace(/\/$/, '');
  // Build/read the unstable cache exactly once: the same entry set determines both shard count and lastmod.
  // Calling getSitemapLastModified() without this value bypasses the six-hour unstable_cache and
  // rebuilds every content source a second time on each crawler request.
  const entries = await getSitemapEntries();
  const count = getSitemapShardCountForEntryCount(entries.length);
  // From the content, never from the clock: a lastmod that moves on every request tells a crawler the
  // sitemap changes constantly, which is worse than having no lastmod at all.
  const lastMod = await getSitemapLastModified(entries);
  const sitemapUrls = Array.from({ length: count }, (_, id) => `    <sitemap><loc>${escapeXml(`${baseUrl}/sitemap-content/${id}.xml`)}</loc>${lastMod ? `<lastmod>${lastMod}</lastmod>` : ''}</sitemap>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls}\n</sitemapindex>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=900, s-maxage=900, stale-while-revalidate=3600',
    },
  });
}
