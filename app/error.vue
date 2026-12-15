<script setup lang="ts">
import type { NuxtError } from '#app'
import type { Timeline } from '~/utils/timeline'

/*
 * Écrite au build dans /404.html et /500.html, que le serveur renvoie, et affichée
 * dans le navigateur quand une erreur interrompt la visite.
 */
const { error } = defineProps<{ error: NuxtError }>()
const introuvable = computed(() => error.status === 404)

useSeoMeta({ title: () => `${introuvable.value ? 'Page introuvable' : 'Erreur inattendue'} | Timeline` })

const reload = () => location.reload()

// La page demandée, vue comme un projet : sa ligne est vide, à part un jalon daté du 04/04.
const PAGE_PERDUE: Timeline = {
  titre: 'La page introuvable',
  style: 'frise',
  affichage: { legende: false },
  marques: { livraison: { couleur: 'orange' } },
  periode: { debut: '2028-04-04', fin: '2028-04-08' },
  projets: [
    {
      nom: 'Vous',
      phases: [
        { nom: 'Vous suivez un lien', debut: '2028-04-04', fin: '2028-04-05', couleur: 'bleu' },
        { nom: 'Vous cherchez la page', debut: '2028-04-06', fin: '2028-04-07', couleur: 'gris' },
        { nom: 'Retour à l\'accueil', debut: '2028-04-08', couleur: 'vert' },
      ],
      jalons: [],
    },
    { nom: 'La page', phases: [], jalons: [{ date: '2028-04-04', type: 'livraison', titre: 'Attendue, jamais venue' }] },
  ],
}
</script>

<template>
  <div class="min-h-dvh bg-ground font-sans text-ink antialiased">
    <SiteHeader />

    <main class="mx-auto max-w-6xl px-5 pt-10 pb-16 sm:px-8 sm:pt-16">
      <h1 class="max-w-4xl font-display text-[clamp(2rem,4.5vw,3.25rem)] leading-[1.08] font-bold tracking-[-0.02em] text-balance">
        {{ introuvable ? 'Cette page n\'est pas au planning' : 'Une erreur est survenue' }}
      </h1>
      <template v-if="introuvable">
        <p class="mt-4 max-w-2xl text-lg leading-relaxed text-muted">Elle n'existe pas ou n'existe plus. Vérifiez l'adresse, ou repartez de l'accueil.</p>
        <div class="mt-8 flex flex-wrap gap-2">
          <NuxtLink to="/" class="btn btn-primary h-11 px-5 text-[15px]">Revenir à l'accueil</NuxtLink>
          <NuxtLink to="/#exemples" class="btn h-11 px-5 text-[15px]">Voir les exemples</NuxtLink>
        </div>
        <!-- Chargée à part : la page 500 ne dépend pas du moteur de rendu. -->
        <LazyTimelineView class="mt-12" :timeline="PAGE_PERDUE" :width="900" reveal />
      </template>
      <template v-else>
        <p class="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
          Rechargez la page. Si l'erreur revient, signalez-la sur
          <a href="https://github.com/csanchez-jetdev/timeline/issues" class="text-ink underline underline-offset-4 hover:text-accent">GitHub</a>.
          Les timelines enregistrées dans ce navigateur y restent.
        </p>
        <div class="mt-8 flex flex-wrap gap-2">
          <button class="btn btn-primary h-11 px-5 text-[15px]" type="button" @click="reload">Recharger la page</button>
          <!-- Un lien simple : la page d'accueil repart de zéro, sans l'état qui a provoqué l'erreur. -->
          <a href="/" class="btn h-11 px-5 text-[15px]">Revenir à l'accueil</a>
        </div>
      </template>
      <p class="mt-10 text-sm text-muted">Erreur {{ error.status }}</p>
    </main>
  </div>
</template>
