<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  MAPS_DEFAULT_CENTER,
  MAPS_DEFAULT_ZOOM,
  MAPS_REGION,
  MAPS_SELECTED_ZOOM,
  googleMapsWebUrl,
} from '../../config/maps.config'
import { loadGoogleMaps } from '../../infrastructure/google-maps/maps-loader'
import { t } from '../../i18n'
import AppButton from '../ui/AppButton.vue'
import AppIcon from '../ui/AppIcon.vue'
import AppInput from '../ui/AppInput.vue'

const props = withDefaults(
  defineProps<{
    latitude: number | null
    longitude: number | null
    addressLine?: string
    readOnly?: boolean
  }>(),
  { addressLine: '', readOnly: false },
)

const emit = defineEmits<{
  'update:latitude': [value: number | null]
  'update:longitude': [value: number | null]
  'update:addressLine': [value: string]
}>()

type Status = 'idle' | 'loading' | 'ready' | 'failed'

const host = ref<HTMLDivElement | null>(null)
const status = ref<Status>('idle')
const failure = ref('')
const query = ref('')
const searching = ref(false)
const locating = ref(false)
const notice = ref('')
const suggestion = ref('')

let map: google.maps.Map | null = null
let marker: google.maps.Marker | null = null
let geocoder: google.maps.Geocoder | null = null

const roundCoord = (value: number): number => Math.round(value * 1e6) / 1e6

const position = computed<google.maps.LatLngLiteral | null>(() =>
  props.latitude === null || props.longitude === null ? null : { lat: props.latitude, lng: props.longitude },
)

const coordsText = computed(
  () => (position.value ? `${position.value.lat.toFixed(6)}, ${position.value.lng.toFixed(6)}` : ''),
)

const webUrl = computed(() => (position.value ? googleMapsWebUrl(position.value.lat, position.value.lng) : ''))

const showSuggestion = computed(
  () => !props.readOnly && suggestion.value !== '' && suggestion.value !== props.addressLine.trim(),
)

const syncMarker = () => {
  if (!map) return
  const point = position.value
  if (!marker) {
    if (!point) return
    marker = new google.maps.Marker({ map, position: point, draggable: !props.readOnly })
    if (!props.readOnly) {
      marker.addListener('dragend', () => {
        const dragged = marker?.getPosition()
        if (!dragged) return
        applyPoint(dragged.lat(), dragged.lng(), { pan: false })
      })
    }
    return
  }
  marker.setPosition(point ?? null)
  marker.setVisible(point !== null)
}

const applyPoint = (lat: number, lng: number, options: { pan: boolean }) => {
  emit('update:latitude', roundCoord(lat))
  emit('update:longitude', roundCoord(lng))
  syncMarker()
  if (options.pan && map) {
    map.panTo({ lat, lng })
    if ((map.getZoom() ?? 0) < MAPS_SELECTED_ZOOM) map.setZoom(MAPS_SELECTED_ZOOM)
  }
}

const suggest = (text: string) => {
  const value = text.trim()
  if (!value) return
  suggestion.value = value
  if (!props.addressLine.trim()) emit('update:addressLine', value)
}

const reverseGeocode = (lat: number, lng: number) => {
  if (!geocoder || props.readOnly) return
  geocoder
    .geocode({ location: { lat, lng } })
    .then(({ results }) => {
      const first = results?.[0]
      if (first?.formatted_address) suggest(first.formatted_address)
    })
    .catch(() => {
      notice.value = t('maps.notFound')
    })
}

const ensureMap = async () => {
  if (status.value === 'loading' || status.value === 'ready') return
  status.value = 'loading'
  failure.value = ''
  try {
    const maps = await loadGoogleMaps()
    await nextTick()
    const canvas = host.value
    if (!canvas) {
      failure.value = t('maps.errUnavailable')
      status.value = 'failed'
      return
    }
    geocoder = new maps.Geocoder()
    map = new maps.Map(canvas, {
      center: position.value ?? MAPS_DEFAULT_CENTER,
      zoom: position.value ? MAPS_SELECTED_ZOOM : MAPS_DEFAULT_ZOOM,
      gestureHandling: 'cooperative',
      clickableIcons: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
    })
    if (!props.readOnly) {
      map.addListener('click', (event: google.maps.MapMouseEvent) => {
        const point = event.latLng
        if (!point) return
        applyPoint(point.lat(), point.lng(), { pan: false })
      })
    }
    syncMarker()
    status.value = 'ready'
  } catch (error) {
    failure.value = error instanceof Error ? error.message : t('maps.errUnavailable')
    status.value = 'failed'
  }
}

const search = async () => {
  const text = query.value.trim()
  if (!text) return
  await ensureMap()
  if (status.value !== 'ready' || !geocoder) return
  searching.value = true
  notice.value = ''
  try {
    const { results } = await geocoder.geocode({ address: text, region: MAPS_REGION })
    const first = results?.[0]
    const point = first?.geometry?.location
    if (!point) {
      notice.value = t('maps.notFound')
      return
    }
    applyPoint(point.lat(), point.lng(), { pan: true })
    if (first?.formatted_address) suggest(first.formatted_address)
  } catch {
    notice.value = t('maps.notFound')
  } finally {
    searching.value = false
  }
}

const useMyLocation = async () => {
  notice.value = ''
  if (!navigator.geolocation) {
    notice.value = t('maps.geolocationDenied')
    return
  }
  locating.value = true
  try {
    const snapshot = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 12000 })
    })
    await ensureMap()
    if (status.value !== 'ready') return
    const { latitude, longitude } = snapshot.coords
    applyPoint(latitude, longitude, { pan: true })
    reverseGeocode(latitude, longitude)
  } catch {
    notice.value = t('maps.geolocationDenied')
  } finally {
    locating.value = false
  }
}

watch(
  () => `${props.latitude},${props.longitude}`,
  () => {
    if (status.value !== 'ready') return
    syncMarker()
  },
)

onMounted(() => {
  if (props.readOnly || position.value) void ensureMap()
})

onBeforeUnmount(() => {
  marker?.setMap(null)
  marker = null
  map = null
  geocoder = null
})
</script>

<template>
  <div class="map">
    <form v-if="!readOnly" class="map__search" novalidate @submit.prevent="search">
      <AppInput v-model="query" :label="t('maps.searchLabel')" :placeholder="t('maps.searchPlaceholder')" />
      <div class="map__search-actions">
        <AppButton type="submit" variant="secondary" size="sm" :disabled="searching || !query.trim()">
          <AppIcon v-if="searching" name="refresh" :size="15" class="map__spin" />
          <AppIcon v-else name="search" :size="15" />
          {{ t('maps.search') }}
        </AppButton>
        <AppButton type="button" variant="outline" size="sm" :disabled="locating" @click="useMyLocation">
          <AppIcon v-if="locating" name="refresh" :size="15" class="map__spin" />
          <AppIcon v-else name="locate" :size="15" />
          {{ locating ? t('maps.locating') : t('maps.useMyLocation') }}
        </AppButton>
      </div>
    </form>

    <div class="map__stage">
      <div ref="host" class="map__canvas" dir="ltr" />
      <div v-if="status !== 'ready'" class="map__veil">
        <p v-if="status === 'loading'" class="map__veil-text">
          <AppIcon name="refresh" :size="18" class="map__spin" />
          {{ t('maps.loading') }}
        </p>
        <button v-else-if="status === 'idle'" type="button" class="map__cta" @click="ensureMap">
          <AppIcon name="map-pin" :size="18" />
          <span>{{ t('maps.openCta') }}</span>
        </button>
        <template v-else>
          <p class="map__veil-text map__veil-text--error">{{ failure }}</p>
          <AppButton type="button" variant="outline" size="sm" @click="ensureMap">
            <AppIcon name="refresh" :size="15" />
            {{ t('maps.retry') }}
          </AppButton>
        </template>
      </div>
    </div>

    <p v-if="notice" class="map__notice" role="status">{{ notice }}</p>

    <p v-if="status === 'ready' && !readOnly" class="map__hint">
      <AppIcon name="map-pin" :size="14" />
      {{ t('maps.dragHint') }}
    </p>

    <div v-if="showSuggestion" class="map__suggestion">
      <span dir="auto">{{ suggestion }}</span>
      <button type="button" class="map__apply" @click="emit('update:addressLine', suggestion)">
        <AppIcon name="check" :size="13" />
        {{ t('maps.applyAddress') }}
      </button>
    </div>

    <div class="map__meta">
      <span v-if="position" class="map__coords" dir="ltr">
        <span class="map__coords-label">{{ t('maps.coordsLabel') }}</span>
        {{ coordsText }}
      </span>
      <span v-else class="map__unset">
        <AppIcon name="alert-circle" :size="14" />
        {{ readOnly ? t('maps.noExactLocation') : t('maps.notSet') }}
      </span>
      <a
        v-if="position"
        class="map__link"
        :href="webUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        <AppIcon name="external-link" :size="14" />
        {{ t('maps.openInMaps') }}
      </a>
    </div>

    <p v-if="readOnly" class="map__locked">{{ t('maps.locationLocked') }}</p>
  </div>
</template>

<style scoped>
.map {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.map__search {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.map__search-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.map__stage {
  position: relative;
  border: 1px solid var(--dz-border-strong);
  border-radius: var(--dz-radius);
  overflow: hidden;
  background: var(--dz-surface-soft);
}

.map__canvas {
  width: 100%;
  height: 260px;
}

.map__veil {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  padding: 1rem;
  text-align: center;
  background: var(--dz-surface-soft);
}

.map__veil-text {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  color: var(--dz-muted);
}

.map__veil-text--error {
  color: var(--dz-danger);
  max-width: 42ch;
}

.map__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.6rem 1.1rem;
  border: 1px solid var(--dz-primary);
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface);
  color: var(--dz-primary-strong);
  font-size: 0.86rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.map__cta:hover {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
}

.map__cta:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 2px;
}

.map__hint,
.map__notice,
.map__locked {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  color: var(--dz-muted);
}

.map__notice {
  color: var(--dz-warning);
}

.map__locked {
  color: var(--dz-muted);
}

.map__suggestion {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.6rem 0.75rem;
  border: 1px dashed var(--dz-border-strong);
  border-radius: var(--dz-radius);
  background: var(--dz-surface-soft);
  font-size: 0.8rem;
  color: var(--dz-ink-soft);
}

.map__apply {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
  padding: 0.3rem 0.6rem;
  border: 1px solid var(--dz-primary);
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface);
  color: var(--dz-primary-strong);
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}

.map__apply:hover {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
}

.map__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.map__coords {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-family: var(--dz-font-mono);
  font-size: 0.76rem;
  color: var(--dz-ink-soft);
}

.map__coords-label {
  font-family: var(--dz-font-body);
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  font-size: 0.68rem;
  color: var(--dz-muted);
}

.map__unset {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  color: var(--dz-muted);
}

.map__link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--dz-primary-strong);
  text-decoration: none;
}

.map__link:hover {
  text-decoration: underline;
}

.map__spin {
  animation: map-spin 0.8s linear infinite;
}

@keyframes map-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
