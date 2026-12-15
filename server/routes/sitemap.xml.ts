import { EXEMPLES } from '../../app/utils/exemples.ts'

// Les pages à indexer. `/timelines` n'y est pas : elle ne montre que le stockage du navigateur.
const PAGES = ['/', '/editeur', '/nouveautes', ...EXEMPLES.map(e => `/exemples/${e.slug}`)]

// Prérendue par `nuxt generate`. Une sitemap exige des adresses absolues, d'où `siteUrl`.
export default defineEventHandler((event) => {
  const site = useRuntimeConfig(event).siteUrl.replace(/\/$/, '')
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map(p => `  <url><loc>${site}${p}</loc></url>`).join('\n')}
</urlset>
`
})
