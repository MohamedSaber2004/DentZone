<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppButton from '../ui/AppButton.vue'
import AppIcon from '../ui/AppIcon.vue'
import AppInput from '../ui/AppInput.vue'
import AppModal from '../ui/AppModal.vue'
import AddressMapPicker from './AddressMapPicker.vue'
import type { AddressDto, AreaDto } from '../../domain/models/auth'

export type AddressFormPayload = {
  id: string | null
  addressLine: string
  latitude: number | null
  longitude: number | null
  floorNum: number | null
  apartmentNum: number | null
  areaId: number | null
}

const props = withDefaults(
  defineProps<{
    open: boolean
    areas: AreaDto[]
    initial?: AddressDto | null
    saving?: boolean
    error?: string
  }>(),
  { initial: null, saving: false, error: '' },
)

const emit = defineEmits<{
  close: []
  submit: [payload: AddressFormPayload]
}>()

const onVisibility = (open: boolean) => {
  if (!open) emit('close')
}

const addressLine = ref('')
const latitude = ref<number | null>(null)
const longitude = ref<number | null>(null)
const floorNum = ref('')
const apartmentNum = ref('')
const areaId = ref('')

const isEdit = computed(() => !!props.initial)

const toNumberOrNull = (value: string): number | null => {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    const address = props.initial
    addressLine.value = address?.addressLine ?? ''
    latitude.value = address?.latitude ?? null
    longitude.value = address?.longitude ?? null
    floorNum.value = address?.floorNum == null ? '' : String(address.floorNum)
    apartmentNum.value = address?.apartmentNum == null ? '' : String(address.apartmentNum)
    areaId.value = address?.areaId == null ? '' : String(address.areaId)
  },
  { immediate: true },
)

const submit = () => {
  const line = addressLine.value.trim()
  if (!line) return
  emit('submit', {
    id: props.initial?.id ?? null,
    addressLine: line,
    latitude: latitude.value,
    longitude: longitude.value,
    floorNum: toNumberOrNull(floorNum.value),
    apartmentNum: toNumberOrNull(apartmentNum.value),
    areaId: toNumberOrNull(areaId.value),
  })
}
</script>

<template>
  <AppModal
    :model-value="open"
    :title="isEdit ? t('profile.updateAddress') : t('profile.addAddress')"
    :subtitle="t('maps.title')"
    panel-width="640px"
    @update:model-value="onVisibility"
  >
    <AppInput v-model="addressLine" :label="t('profile.addressLine')" required />

    <AddressMapPicker
      v-model:latitude="latitude"
      v-model:longitude="longitude"
      v-model:address-line="addressLine"
      :read-only="isEdit"
    />

    <p v-if="isEdit" id="address-form-edit-hint" class="address-form__hint" role="note">
      <AppIcon name="lock" :size="14" />
      {{ t('profile.editTextOnlyHint') }}
    </p>

    <div class="address-form__field">
      <label class="app-input__label" for="address-form-area">{{ t('profile.area') }}</label>
      <select
        id="address-form-area"
        v-model="areaId"
        class="address-form__select"
        :disabled="isEdit"
        :aria-describedby="isEdit ? 'address-form-edit-hint' : undefined"
      >
        <option value="">{{ t('profile.selectArea') }}</option>
        <option v-for="area in areas" :key="area.id" :value="area.id">{{ area.name }}</option>
      </select>
    </div>

    <div class="address-form__row">
      <AppInput v-model="floorNum" :label="t('profile.floor')" inputmode="numeric" :disabled="isEdit" />
      <AppInput v-model="apartmentNum" :label="t('profile.apartment')" inputmode="numeric" :disabled="isEdit" />
    </div>

    <p v-if="error" class="address-form__error" role="alert">
      <AppIcon name="alert-circle" :size="16" />
      {{ error }}
    </p>

    <template #footer>
      <AppButton type="button" variant="primary" :disabled="saving || !addressLine.trim()" @click="submit">
        <AppIcon v-if="saving" name="refresh" :size="16" class="address-form__spin" />
        {{ isEdit ? t('profile.updateAddress') : t('profile.addAddress') }}
      </AppButton>
      <AppButton type="button" variant="ghost" :disabled="saving" @click="emit('close')">
        {{ t('profile.cancel') }}
      </AppButton>
    </template>
  </AppModal>
</template>

<style scoped>
.address-form__field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.address-form__select {
  width: 100%;
  padding: 0.65rem 0.9rem;
  border: 1px solid var(--dz-border-strong);
  border-radius: var(--dz-radius);
  background: var(--dz-surface);
  font-size: 0.95rem;
  color: var(--dz-ink);
  transition: border-color 0.2s, box-shadow 0.2s;
}

.address-form__select:focus {
  outline: none;
  border-color: var(--dz-primary);
  box-shadow: 0 0 0 3px var(--dz-primary-soft);
}

.address-form__select:disabled {
  opacity: 0.6;
  background: var(--dz-surface-soft);
  cursor: not-allowed;
}

.address-form__hint {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--dz-muted);
}

.address-form__row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
}

.address-form__error {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.6rem 0.8rem;
  border-radius: var(--dz-radius);
  background: var(--dz-danger-soft);
  font-size: 0.85rem;
  color: var(--dz-danger);
}

.address-form__spin {
  animation: address-form-spin 0.8s linear infinite;
}

@keyframes address-form-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 480px) {
  .address-form__row {
    grid-template-columns: 1fr;
  }
}
</style>
