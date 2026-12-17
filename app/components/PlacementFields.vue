<script setup lang="ts">
import { type Alignement, ALIGNEMENT_LABELS, ALIGNEMENTS, type Cote, COTE_LABELS, COTES, type Jalon, type Phase } from '~/utils/timeline'

/*
 * Côté et alignement du libellé d'un jalon ou du nom d'une phase sélectionnés : « Automatique » (valeur
 * vide) retire la clé, la mise en page choisit. Le décalage d'un nom de phase, posé en le glissant,
 * tombe quand on choisit un alignement.
 */
const tl = useTimeline()
const item = computed(() => tl.selectedItem() as Jalon & Phase)
const setPlace = (patch: { cote?: Cote, alignement?: Alignement, decalage?: undefined }) => tl.change(() => { Object.assign(item.value, patch) })
const value = (e: Event) => (e.target as HTMLSelectElement).value
const shift = computed(() => item.value.decalage)
</script>

<template>
  <div class="grid grid-cols-2 gap-3">
    <label class="field">Côté
      <select name="cote" :value="item.cote ?? ''" @change="setPlace({ cote: (value($event) || undefined) as Cote | undefined })">
        <option value="">Automatique</option>
        <option v-for="c in COTES" :key="c" :value="c">{{ COTE_LABELS[c] }}</option>
      </select>
    </label>
    <label class="field">Alignement
      <select name="alignement" :value="item.alignement ?? ''" @change="setPlace({ alignement: (value($event) || undefined) as Alignement | undefined, ...(shift && { decalage: undefined }) })">
        <option value="">Automatique</option>
        <option v-for="a in ALIGNEMENTS" :key="a" :value="a">{{ ALIGNEMENT_LABELS[a] }}</option>
      </select>
    </label>
  </div>
  <div v-if="shift" class="mt-1.5 flex items-center gap-2">
    <p class="hint">Décalé de {{ Math.abs(shift) }} {{ Math.abs(shift) > 1 ? 'jours' : 'jour' }} vers la {{ shift > 0 ? 'droite' : 'gauche' }}.</p>
    <button class="btn btn-quiet h-7 px-2 text-xs" type="button" @click="setPlace({ decalage: undefined })">Retirer</button>
  </div>
</template>
