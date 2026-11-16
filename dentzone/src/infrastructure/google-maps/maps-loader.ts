import { GOOGLE_MAPS_API_KEY, MAPS_REGION } from '../../config/maps.config'
import { locale, t } from '../../i18n'

declare global {
  interface Window {
    google?: typeof google
    __dzGoogleMapsReady?: () => void
    gm_authFailure?: () => void
  }
}

const CALLBACK_NAME = '__dzGoogleMapsReady'
const LOAD_TIMEOUT_MS = 15000

const errorKeys = {
  missingKey: 'maps.errMissingKey',
  network: 'maps.errNetwork',
  timeout: 'maps.errTimeout',
  authFailure: 'maps.errAuthFailure',
  unavailable: 'maps.errUnavailable',
} as const

export type MapsLoadFailure = keyof typeof errorKeys

export class MapsLoadError extends Error {
  readonly code: MapsLoadFailure

  constructor(code: MapsLoadFailure) {
    super(t(errorKeys[code]))
    this.name = 'MapsLoadError'
    this.code = code
  }
}

let pending: Promise<typeof google.maps> | null = null

const mapsReady = (): typeof google.maps | undefined => (window.google?.maps?.Map ? window.google.maps : undefined)

const start = (): Promise<typeof google.maps> =>
  new Promise<typeof google.maps>((resolve, reject) => {
    const fail = (code: MapsLoadFailure) => {
      clearTimeout(timer)
      pending = null
      reject(new MapsLoadError(code))
    }

    const timer = setTimeout(() => fail('timeout'), LOAD_TIMEOUT_MS)

    window.__dzGoogleMapsReady = () => {
      const maps = mapsReady()
      if (maps) {
        clearTimeout(timer)
        resolve(maps)
        return
      }
      fail('unavailable')
    }
    window.gm_authFailure = () => fail('authFailure')

    const params = new URLSearchParams({
      key: GOOGLE_MAPS_API_KEY,
      v: 'weekly',
      language: locale.value,
      region: MAPS_REGION,
      loading: 'async',
      callback: CALLBACK_NAME,
    })
    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`
    script.async = true
    script.onerror = () => fail('network')
    document.head.append(script)
  })

export const loadGoogleMaps = (): Promise<typeof google.maps> => {
  const ready = mapsReady()
  if (ready) return Promise.resolve(ready)
  if (!GOOGLE_MAPS_API_KEY) return Promise.reject(new MapsLoadError('missingKey'))
  pending ??= start()
  return pending
}
