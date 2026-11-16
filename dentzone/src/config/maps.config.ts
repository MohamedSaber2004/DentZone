export const GOOGLE_MAPS_API_KEY = ((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '').trim()

export const isMapsConfigured = (): boolean => GOOGLE_MAPS_API_KEY.length > 0

export const MAPS_REGION = 'EG'

export const MAPS_DEFAULT_CENTER = { lat: 30.0444, lng: 31.2357 }

export const MAPS_DEFAULT_ZOOM = 11

export const MAPS_SELECTED_ZOOM = 17

export const googleMapsWebUrl = (lat: number, lng: number): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`
