<script setup lang="ts">
import { Check, Copy, CopyPlus, LogOut, RefreshCw, UserX, X } from '@lucide/vue'
import { DUREES } from '~/composables/useSession'
import type { Right } from '~/utils/session'

/* Démarrer, suivre, rejoindre ou quitter une session à plusieurs. La vue vient de useSession. */
const emit = defineEmits<{ discard: [] }>()
const tl = useTimeline()
const s = useSession()
const { view } = s
const dialog = ref<HTMLDialogElement>()
const name = ref('')
const minutes = ref(60)
const copied = ref<Right | null>(null)
/** Le droit de la dernière personne exclue : son lien la fait encore entrer. */
const excluded = ref<Right | null>(null)

const RIGHTS = [{ r: 'edit', label: 'Peut modifier' }, { r: 'read', label: 'Lecture seule' }] as const
const LABELS = { owner: 'Propriétaire', edit: 'Peut modifier', read: 'Lecture seule' }
const duree = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`)
const until = computed(() => new Date(s.ends.value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }))

watch(view, (v, before) => {
  const d = dialog.value!
  if (v && v !== before && (v === 'demarrer' || v === 'rejoindre')) name.value = s.defaultName()
  if (v === 'session' && before !== 'session') excluded.value = null
  if (v && !d.open) d.showModal()
  else if (!v && d.open) d.close()
})
// Fermée par Échap ou par sa croix : sans nom, l'invité ne rejoint pas, l'éditeur rouvre ses timelines.
function closed() {
  if (view.value === 'rejoindre') emit('discard')
  view.value = null
}

async function copy(r: Right) {
  const url = s.links.value![r]
  try {
    await navigator.clipboard.writeText(url)
    copied.value = r
    setTimeout(() => { if (copied.value === r) copied.value = null }, 2000)
  }
  catch {
    window.prompt('Copiez le lien de la session', url)
  }
}
function exclude(id: string, r: Right) {
  s.exclude(id)
  excluded.value = r
}
function renew(r: Right) {
  s.renew(r)
  if (excluded.value === r) excluded.value = null
}
function keepCopy() {
  tl.openNew(structuredClone(toRaw(tl.doc.value)), 'La copie de la session est ajoutée à vos timelines.')
  view.value = null
}
function discard() {
  view.value = null
  emit('discard')
}
</script>

<template>
  <dialog ref="dialog" class="dialog w-[min(480px,calc(100vw-32px))]" aria-labelledby="session-title" @close="closed">
    <div class="mb-4 flex items-start justify-between gap-4">
      <h2 id="session-title" class="text-lg font-semibold">
        <template v-if="view === 'demarrer'">Modifier à plusieurs</template>
        <template v-else-if="view === 'rejoindre'">Rejoindre une session</template>
        <template v-else-if="view === 'terminee'">Session terminée</template>
        <template v-else-if="s.role.value === 'guest'">Session {{ s.de(s.host.value) }}</template>
        <template v-else>Session en cours</template>
      </h2>
      <button class="btn btn-icon -mt-1 -mr-2 size-8" type="button" aria-label="Fermer" @click="dialog!.close()"><X :size="18" /></button>
    </div>

    <form v-if="view === 'demarrer'" class="flex flex-col gap-5" @submit.prevent="s.start(name.trim(), minutes)">
      <p class="text-sm text-muted">
        Les personnes qui reçoivent un lien voient la timeline et la modifient avec vous, en direct. Elle reste dans votre navigateur : le relais ne fait passer que des messages chiffrés. Le partage s'arrête si vous fermez cet onglet.
      </p>
      <label class="field">Votre nom, vu des autres
        <input v-model="name" required maxlength="40" autocomplete="nickname">
      </label>
      <fieldset>
        <legend class="panel-title mb-2">Durée</legend>
        <div class="flex flex-wrap gap-2">
          <label v-for="m in DUREES" :key="m" class="flex h-8 cursor-pointer items-center rounded-lg border border-line px-3 text-[13px] font-medium hover:border-line-strong has-checked:border-accent has-checked:ring-2 has-checked:ring-accent/25 has-focus-visible:ring-2 has-focus-visible:ring-accent">
            <input v-model="minutes" type="radio" name="duree" :value="m" class="sr-only">{{ duree(m) }}
          </label>
        </div>
      </fieldset>
      <div class="flex justify-end gap-2">
        <button class="btn" type="button" @click="dialog!.close()">Annuler</button>
        <button class="btn btn-primary" type="submit">Démarrer le partage</button>
      </div>
    </form>

    <form v-else-if="view === 'rejoindre'" class="flex flex-col gap-5" @submit.prevent="s.join(name.trim())">
      <p class="text-sm text-muted">
        Vous allez voir une timeline en direct, avec les personnes qui la partagent. Rien n'est gardé sur cet appareil, sauf si vous en gardez une copie.
      </p>
      <label class="field">Votre nom, vu des autres
        <input v-model="name" required maxlength="40" autocomplete="nickname">
      </label>
      <div class="flex justify-end gap-2">
        <button class="btn" type="button" @click="dialog!.close()">Annuler</button>
        <button class="btn btn-primary" type="submit">Rejoindre</button>
      </div>
    </form>

    <div v-else-if="view === 'terminee'" class="flex flex-col gap-5">
      <p class="text-sm">{{ s.ended.value }}</p>
      <p v-if="s.copyable.value" class="text-sm text-muted">La timeline affichée n'est gardée nulle part. Vous pouvez en ajouter une copie à vos timelines, dans ce navigateur.</p>
      <div class="flex justify-end gap-2">
        <template v-if="s.copyable.value">
          <button class="btn" type="button" @click="discard">Ne rien garder</button>
          <button class="btn btn-primary" type="button" @click="keepCopy"><CopyPlus :size="16" /> Garder une copie</button>
        </template>
        <button v-else class="btn btn-primary" type="button" @click="discard">Fermer</button>
      </div>
    </div>

    <div v-else-if="view === 'session'" class="flex flex-col gap-5">
      <p v-if="s.status.value !== 'active'" class="text-sm text-muted" role="status">
        {{ s.status.value === 'absent' ? `En attente ${s.host.value ? s.de(s.host.value) : 'de la personne qui partage'}…` : 'Connexion au relais…' }}
      </p>
      <p v-else-if="s.role.value === 'guest'" class="text-sm text-muted">
        {{ s.right.value === 'edit' ? 'Vous pouvez modifier la timeline.' : 'Vous pouvez lire la timeline, sans la modifier.' }}
        Rien n'est gardé sur cet appareil, sauf si vous en ajoutez une copie à vos timelines.
      </p>

      <section v-if="s.role.value === 'owner' && s.links.value" class="flex flex-col gap-3" aria-labelledby="session-liens">
        <h3 id="session-liens" class="panel-title">Liens d'invitation</h3>
        <div v-for="l in RIGHTS" :key="l.r" class="flex flex-col gap-1.5">
          <div class="flex items-center gap-2">
            <span class="w-28 shrink-0 text-sm font-medium">{{ l.label }}</span>
            <input class="min-w-0 flex-1 truncate rounded-lg border border-line bg-wash px-2.5 py-1.5 text-xs text-muted" readonly :value="s.links.value[l.r]" :aria-label="`Lien ${l.label}`" @focus="($event.target as HTMLInputElement).select()">
            <button class="btn btn-icon size-8" type="button" :aria-label="`Copier le lien ${l.label}`" :title="copied === l.r ? 'Copié' : 'Copier'" @click="copy(l.r)">
              <Check v-if="copied === l.r" :size="16" /><Copy v-else :size="16" />
            </button>
            <button class="btn btn-icon size-8" type="button" :aria-label="`Nouveau lien ${l.label}`" title="Nouveau lien : l'ancien ne fait plus entrer personne" @click="renew(l.r)">
              <RefreshCw :size="16" />
            </button>
          </div>
          <p v-if="excluded === l.r" class="hint text-alert" role="status">Ce lien fait encore entrer la personne exclue : créez un nouveau lien.</p>
        </div>
        <p class="hint">Jusqu'à {{ until }}. Tout le monde voit les modifications des autres ; seul ce navigateur les enregistre.</p>
      </section>

      <section class="flex flex-col gap-2" aria-labelledby="session-personnes">
        <h3 id="session-personnes" class="panel-title">Dans la session</h3>
        <ul class="flex flex-col gap-1">
          <li v-for="p in s.people.value" :key="p.id" class="flex items-center gap-2.5 text-sm">
            <span class="size-2.5 shrink-0 rounded-full" :style="{ background: s.color(p.color) }" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>
            <span class="text-xs text-muted">{{ LABELS[p.right] }}</span>
            <button v-if="s.role.value === 'owner' && p.right !== 'owner'" class="btn btn-icon size-7" type="button" :aria-label="`Exclure ${p.name}`" title="Exclure" @click="exclude(p.id, p.right as Right)">
              <UserX :size="15" />
            </button>
          </li>
        </ul>
      </section>

      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="s.role.value === 'owner'">
          <button class="btn" type="button" @click="s.stop()">Arrêter le partage</button>
        </template>
        <template v-else>
          <button class="btn" type="button" @click="s.stop()"><LogOut :size="16" /> Quitter la session</button>
          <button v-if="s.copyable.value" class="btn" type="button" @click="tl.keepCopy()"><CopyPlus :size="16" /> Garder une copie</button>
        </template>
        <button class="btn btn-primary" type="button" @click="dialog!.close()">Fermer</button>
      </div>
    </div>
  </dialog>
</template>
