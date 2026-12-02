import { llmsTxt } from '../../app/utils/ia.ts'

// Prérendue par `nuxt generate` : un fichier statique comme le reste du site.
export default defineEventHandler((event) => {
  setHeader(event, 'content-type', 'text/plain; charset=utf-8')
  return llmsTxt()
})
