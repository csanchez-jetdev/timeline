<script setup lang="ts">
import { ArrowLeft, Check, Copy, Download, FileUp, Plus, Sparkles } from '@lucide/vue'
import { EXEMPLE_OUVERT, EXEMPLES } from '~/utils/exemples'
import { download } from '~/utils/export'
import { instructions, messageCourt, skillZip } from '~/utils/ia'
import { isDate, normalizeTimeline, type Style, type Timeline } from '~/utils/timeline'
import { shape, track } from '~/utils/track'

/*
 * L'assistant de création. Un point de départ : vide, un exemple, une IA ou un fichier.
 * Avec une IA ou un fichier, une étape lit le JSON. Puis le titre, la période d'une
 * timeline vide et le style. La timeline créée s'ajoute à celles du navigateur et
 * s'ouvre dans l'éditeur. Rien ne se calcule tant que la boîte est fermée.
 */
const tl = useTimeline()
const route = useRoute()
const dialog = ref<HTMLDialogElement>()
const titleInput = ref<HTMLInputElement>()
const isOpen = ref(false)
type Step = 'depart' | 'json' | 'reglages'
const step = ref<Step>('depart')
const depart = ref('vide') // 'ia', 'import' ou le slug d'un exemple
const titre = ref('')
const debut = ref('')
const fin = ref('')
const style = ref<Style>('tableau')
// L'adresse de ce site, écrite dans ce qu'on donne à l'IA.
const origin = ref('')
const jsonText = ref('')
const jsonError = ref('')
// Une valeur brute, sans proxy : elle passe par structuredClone à la création.
const imported = shallowRef<Timeline | null>(null)
const copied = ref<'message' | 'instructions' | null>(null)
let created = false

// Le haut à gauche de la timeline, au cadrage des vignettes de Mes timelines.
const FRAME = [768, 320] as const
const frame = { aspectRatio: `${FRAME[0]} / ${FRAME[1]}` }
// Une carte de point de départ : la vignette, le titre, le public.
const CARD = 'flex cursor-pointer flex-col rounded-xl border border-line p-2 hover:border-line-strong has-checked:border-accent has-checked:ring-2 has-checked:ring-accent/25 has-focus-visible:ring-2 has-focus-visible:ring-accent'
const DEPARTS = [
  { value: 'vide', icon: Plus, titre: 'Timeline vide', public: 'Un projet, six mois à partir de ce mois-ci' },
  { value: 'ia', icon: Sparkles, titre: 'Avec une IA', public: 'Elle vous pose les questions ou reprend votre planning' },
  { value: 'import', icon: FileUp, titre: 'Importer un fichier', public: 'Un fichier JSON de Timeline ou rendu par une IA' },
]
const fromJson = computed(() => depart.value === 'ia' || depart.value === 'import')
const exemple = computed(() => EXEMPLES.find(e => e.slug === depart.value))
// La timeline de départ : celle du JSON ou de l'exemple ; aucune pour une timeline vide.
const source = computed(() => (fromJson.value ? imported.value : exemple.value?.timeline))
// Une timeline vide n'a rien à montrer : les styles s'essaient sur le premier exemple.
const sample = computed(() => source.value ?? EXEMPLES[0]!.timeline)
const periodOk = computed(() => isDate(debut.value) && isDate(fin.value) && debut.value < fin.value)
const steps = computed<Step[]>(() => (fromJson.value ? ['depart', 'json', 'reglages'] : ['depart', 'reglages']))
const stepLabel = computed(() => ({ depart: 'point de départ', json: depart.value === 'ia' ? 'avec une IA' : 'votre fichier', reglages: 'réglages' })[step.value])
const message = computed(() => messageCourt(origin.value))
const fullInstructions = computed(() => instructions(origin.value))

async function open() {
  const b = tl.blank()
  step.value = 'depart'
  depart.value = 'vide'
  debut.value = b.periode!.debut
  fin.value = b.periode!.fin
  origin.value = location.origin
  jsonText.value = jsonError.value = ''
  imported.value = null
  created = false
  isOpen.value = true
  // Le contenu d'abord : la boîte donne le focus à son premier champ, la timeline vide cochée.
  await nextTick()
  dialog.value!.showModal()
}
defineExpose({ open })

async function next() {
  if (step.value === 'reglages') return create()
  if (step.value === 'depart' && fromJson.value) {
    jsonError.value = ''
    step.value = 'json'
    await nextTick()
    dialog.value!.querySelector<HTMLElement>('[data-first]')?.focus()
    return
  }
  if (step.value === 'json' && !readJson()) return
  titre.value = source.value?.titre ?? 'Nouvelle timeline'
  style.value = source.value?.style ?? 'tableau'
  step.value = 'reglages'
  await nextTick()
  titleInput.value?.select()
}
async function back() {
  step.value = step.value === 'reglages' && fromJson.value ? 'json' : 'depart'
  await nextTick()
  if (step.value === 'depart') dialog.value!.querySelector<HTMLInputElement>('input[name="depart"]:checked')?.focus()
}

/** Le JSON collé ou lu dans un fichier devient la timeline de départ. Faux, avec l'erreur affichée, s'il ne passe pas. */
function readJson() {
  const text = jsonText.value
  if (!text.trim()) {
    jsonError.value = depart.value === 'ia' ? 'Collez le JSON que votre IA vous a rendu, ou choisissez son fichier.' : 'Choisissez un fichier JSON, ou collez son contenu.'
    return false
  }
  try {
    // Copié depuis une conversation, le JSON garde parfois les balises du bloc de code autour.
    imported.value = normalizeTimeline(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)))
    track('json_importe', { resultat: 'ok', depart: depart.value, ...shape(imported.value) })
    return true
  }
  catch (err) {
    track('json_importe', { resultat: err instanceof SyntaxError ? 'json_invalide' : 'schema_invalide', depart: depart.value })
    jsonError.value = err instanceof SyntaxError ? `JSON invalide : ${err.message}` : err instanceof Error ? err.message : String(err)
    return false
  }
}
async function pickFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  jsonText.value = await file.text()
  await next()
}

// La copie ; si le navigateur la refuse, le texte est sélectionné dans sa zone, à copier à la main.
async function copy(what: 'message' | 'instructions', e: MouseEvent) {
  track('ia_copie', { contenu: what })
  // Lu avant l'attente : après, l'événement n'a plus de currentTarget.
  const box = (e.currentTarget as HTMLElement).parentElement?.querySelector('textarea')
  try {
    await navigator.clipboard.writeText(what === 'message' ? message.value : fullInstructions.value)
    copied.value = what
    setTimeout(() => { if (copied.value === what) copied.value = null }, 2000)
  }
  catch {
    box?.select()
  }
}
function downloadSkill() {
  track('skill_telecharge')
  download(skillZip(origin.value), 'timeline-skill.zip')
}

function create() {
  const base = source.value
  if (!base && !periodOk.value) return
  const t: Timeline = { ...(base ? structuredClone(base) : { ...tl.blank(), periode: { debut: debut.value, fin: fin.value } }), titre: titre.value.trim() || 'Sans titre', style: style.value === 'tableau' ? undefined : style.value }
  const text = fromJson.value ? 'Timeline créée à partir de votre JSON : elle s\'ajoute à vos timelines.' : exemple.value ? EXEMPLE_OUVERT : undefined
  created = true
  track('nouvelle_timeline', { depart: depart.value, style: style.value })
  dialog.value!.close()
  if (route.path === '/editeur') tl.openNew(t, text)
  else {
    tl.createNew(t, text)
    navigateTo('/editeur')
  }
}
// Annuler, Échap ou la croix : rien n'est créé, le focus revient au bouton d'ouverture.
function closed() {
  isOpen.value = false
  if (!created) track('assistant_annule', { etape: steps.value.indexOf(step.value) + 1, depart: depart.value })
}
</script>

<template>
  <dialog ref="dialog" class="dialog w-[min(880px,calc(100vw-32px))] max-sm:p-4" aria-labelledby="create-title" @close="closed">
    <form v-if="isOpen" class="flex flex-col gap-5" @submit.prevent="next">
      <div>
        <h2 id="create-title" class="text-lg font-semibold">Nouvelle timeline</h2>
        <p class="mt-0.5 text-sm text-muted">Étape {{ steps.indexOf(step) + 1 }} sur {{ steps.length }}&nbsp;: {{ stepLabel }}</p>
      </div>

      <fieldset v-if="step === 'depart'">
        <legend class="sr-only">Point de départ</legend>
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <label v-for="d in DEPARTS" :key="d.value" :class="CARD">
            <input v-model="depart" type="radio" name="depart" :value="d.value" class="sr-only">
            <span class="grid place-items-center rounded-lg border border-dashed border-line-strong text-muted" :style="frame">
              <component :is="d.icon" :size="22" aria-hidden="true" />
            </span>
            <span class="mt-2 text-sm font-medium">{{ d.titre }}</span>
            <span class="text-xs text-muted">{{ d.public }}</span>
          </label>
          <label v-for="e in EXEMPLES" :key="e.slug" :class="CARD">
            <input v-model="depart" type="radio" name="depart" :value="e.slug" class="sr-only">
            <span class="overflow-hidden rounded-lg border border-line" :style="{ background: e.timeline.fond ?? '#ffffff', ...frame }">
              <!-- eslint-disable-next-line vue/no-v-html : balisage produit par svgInner, textes échappés -->
              <svg class="block size-full" :viewBox="`0 0 ${FRAME[0]} ${FRAME[1]}`" preserveAspectRatio="xMinYMin slice" aria-hidden="true" v-html="tl.thumb(e.timeline)" />
            </span>
            <span class="mt-2 text-sm font-medium">{{ e.timeline.titre }}</span>
            <span class="text-xs text-muted">{{ e.public }}</span>
          </label>
        </div>
      </fieldset>

      <div v-else-if="step === 'json'" class="grid gap-6" :class="depart === 'ia' && 'md:grid-cols-2'">
        <ol v-if="depart === 'ia'" class="flex flex-col gap-5 text-sm">
          <li class="flex flex-col gap-1.5">
            <p class="font-medium">1. Copiez ce message dans votre IA</p>
            <p class="hint">ChatGPT, Claude, Le Chat, Copilot… Elle lit les instructions de Timeline, puis vous pose ses questions ou reprend votre planning existant.</p>
            <textarea class="mt-1 w-full resize-none rounded-lg border border-line bg-wash p-2.5 text-[13px] text-ink" rows="3" readonly :value="message" aria-label="Message pour votre IA" />
            <button class="btn self-start" type="button" data-first @click="copy('message', $event)">
              <component :is="copied === 'message' ? Check : Copy" :size="16" />{{ copied === 'message' ? 'Copié' : 'Copier le message' }}
            </button>
            <details class="mt-1">
              <summary class="hint cursor-pointer">Votre IA ne lit pas les pages web ?</summary>
              <div class="mt-2 flex flex-col gap-1.5">
                <p class="hint">Copiez-lui plutôt les instructions complètes.</p>
                <textarea class="h-40 w-full rounded-lg border border-line bg-wash p-2.5 font-mono text-xs text-ink" readonly :value="fullInstructions" aria-label="Instructions complètes pour votre IA" />
                <button class="btn self-start" type="button" @click="copy('instructions', $event)">
                  <component :is="copied === 'instructions' ? Check : Copy" :size="16" />{{ copied === 'instructions' ? 'Copié' : 'Copier les instructions' }}
                </button>
              </div>
            </details>
          </li>
          <li class="flex flex-col gap-1.5">
            <p class="font-medium">2. Répondez-lui, puis copiez le JSON qu'elle vous rend</p>
            <p class="hint">Si votre IA exécute du code, elle vous donne aussi un lien qui ouvre directement la timeline.</p>
            <p class="hint">Votre IA reçoit les informations du projet : suivez les règles de votre organisation sur les données de vos clients.</p>
          </li>
          <li class="flex flex-col gap-1.5 rounded-lg bg-wash p-3">
            <p class="font-medium">Avec Claude, sans copier de message</p>
            <p class="hint">Le skill Timeline apprend à Claude à faire vos timelines. Sur claude.ai : Paramètres, Capacités, Skills. Dans Claude Code : <code class="text-ink">unzip timeline-skill.zip -d ~/.claude/skills/</code></p>
            <button class="btn mt-1 self-start" type="button" @click="downloadSkill"><Download :size="16" /> Télécharger le skill</button>
          </li>
        </ol>

        <div class="flex flex-col gap-3">
          <p v-if="depart === 'ia'" class="text-sm font-medium">3. Collez le JSON ici</p>
          <label class="relative grid min-h-20 cursor-pointer place-items-center rounded-lg border border-dashed border-line-strong p-3 text-center text-sm text-muted hover:border-accent has-focus-visible:ring-2 has-focus-visible:ring-accent" :class="depart === 'ia' && 'order-last'">
            <input type="file" accept=".json,application/json" class="absolute inset-0 cursor-pointer opacity-0" :data-first="depart === 'import' || undefined" @change="pickFile">
            <span class="flex items-center gap-2"><FileUp :size="18" aria-hidden="true" />{{ depart === 'ia' ? 'Ou déposez le fichier timeline.json' : 'Déposez le fichier JSON ici, ou cliquez pour le choisir' }}</span>
          </label>
          <label class="field">{{ depart === 'ia' ? 'Le JSON rendu par votre IA' : 'Ou collez son contenu' }}
            <textarea v-model="jsonText" class="h-52 font-mono text-xs!" spellcheck="false" :aria-invalid="!!jsonError" :aria-describedby="jsonError ? 'json-error' : undefined" />
          </label>
          <div v-if="jsonError" id="json-error" role="alert" class="flex flex-col gap-1">
            <p class="text-sm text-alert">{{ jsonError }}</p>
            <p v-if="depart === 'ia'" class="hint">Copiez cette erreur dans la conversation : votre IA corrigera ce champ.</p>
          </div>
        </div>
      </div>

      <div v-else class="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)]">
        <div class="flex flex-col gap-4">
          <label class="field">Titre
            <input ref="titleInput" v-model="titre" name="titre">
          </label>
          <fieldset v-if="!source" class="field">
            <legend class="mb-1.5">Période</legend>
            <div class="grid grid-cols-2 gap-3">
              <label class="field">Du
                <input v-model="debut" type="date" name="debut" :max="fin" :aria-invalid="!periodOk">
              </label>
              <label class="field">Au
                <input v-model="fin" type="date" name="fin" :min="debut" :aria-invalid="!periodOk">
              </label>
            </div>
            <p v-if="!periodOk" class="hint mt-1.5 text-alert!" role="alert">La date de début doit précéder la date de fin.</p>
          </fieldset>
          <p v-else class="hint">La période contient toutes les dates de la timeline. Elle se règle ensuite dans le panneau Propriétés.</p>
        </div>
        <fieldset class="field">
          <legend class="mb-1.5">Style <span v-if="!source" class="hint">: aperçu sur un exemple</span></legend>
          <StylePicker v-model="style" :timeline="sample" :columns="3" />
        </fieldset>
      </div>

      <div class="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <button v-if="step !== 'depart'" class="btn btn-quiet -ml-2" type="button" @click="back"><ArrowLeft :size="16" /><span class="max-sm:sr-only">Précédent</span></button>
        <span class="flex-1" />
        <button class="btn" type="button" @click="dialog!.close()">Annuler</button>
        <button class="btn btn-primary" type="submit" :disabled="step === 'reglages' && !source && !periodOk">{{ step === 'reglages' ? 'Créer la timeline' : 'Suivant' }}</button>
      </div>
    </form>
  </dialog>
</template>
