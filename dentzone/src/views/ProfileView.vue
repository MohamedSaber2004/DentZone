<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { services } from '../di/container'
import { locale, t } from '../i18n'
import AppButton from '../components/ui/AppButton.vue'
import AppInput from '../components/ui/AppInput.vue'
import AppIcon, { type IconName } from '../components/ui/AppIcon.vue'
import AppModal from '../components/ui/AppModal.vue'
import ImageLightboxModal from '../components/ui/ImageLightboxModal.vue'
import AddressFormModal, { type AddressFormPayload } from '../components/address/AddressFormModal.vue'
import AddressMapPicker from '../components/address/AddressMapPicker.vue'
import { toastService } from '../infrastructure/feedback/toast.service'
import { resolveMediaUrl } from '../utils/media'
import { googleMapsWebUrl } from '../config/maps.config'
import type { AddressDto, AreaDto, UpdateAddressDto } from '../domain/models/auth'

const { authService, addressRepository } = services
const route = useRoute()
const router = useRouter()

const TABS = ['personal', 'addresses', 'security'] as const
type ProfileTab = (typeof TABS)[number]

const TAB_ICONS: Record<ProfileTab, IconName> = {
  personal: 'user',
  addresses: 'map-pin',
  security: 'shield-check',
}

const tabButtonId = (name: ProfileTab) => `profile-tab-${name}`
const tabPanelId = (name: ProfileTab) => `profile-panel-${name}`

const tabLabel = (name: ProfileTab): string =>
  name === 'personal' ? t('profile.personalInfo') : name === 'addresses' ? t('profile.addresses') : t('profile.security')

const activeTab = ref<ProfileTab>('personal')

const tabFromQuery = (): ProfileTab | null => {
  const value = route.query.tab
  return typeof value === 'string' && (TABS as readonly string[]).includes(value) ? (value as ProfileTab) : null
}

const activateTab = (name: ProfileTab) => {
  if (activeTab.value === name) return
  activeTab.value = name
  void router.replace({ query: { ...route.query, tab: name } })
}

const onTabKeydown = async (event: KeyboardEvent) => {
  const step = locale.value === 'ar' ? -1 : 1
  const index = TABS.indexOf(activeTab.value)
  let target: ProfileTab | null = null
  if (event.key === 'ArrowRight') target = TABS[(index + step + TABS.length) % TABS.length] ?? null
  else if (event.key === 'ArrowLeft') target = TABS[(index - step + TABS.length) % TABS.length] ?? null
  else if (event.key === 'Home') target = TABS[0] ?? null
  else if (event.key === 'End') target = TABS[TABS.length - 1] ?? null
  if (!target) return
  event.preventDefault()
  activateTab(target)
  await nextTick()
  document.getElementById(tabButtonId(target))?.focus()
}

watch(
  () => route.query.tab,
  () => {
    const next = tabFromQuery()
    if (next && next !== activeTab.value) activeTab.value = next
  },
)

const showAvatarLightbox = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const fullName = ref('')
const phoneNumber = ref('')
const email = ref('')
const userName = ref('')
const isActive = ref(true)
const isPopular = ref(false)
const orderNum = ref('')
const roleNames = ref<string[]>([])
const memberSinceRaw = ref('')
const serverImageUrl = ref('')
const profileImage = ref<File | null>(null)
const previewUrl = ref('')
const error = ref('')
const loading = ref(true)
const saving = ref(false)
const baseline = ref({ fullName: '', phoneNumber: '' })

const addressList = ref<AddressDto[]>([])
const addressesLoading = ref(true)
const addressesError = ref(false)
const areas = ref<AreaDto[]>([])
const areasLoaded = ref(false)
const addressFormOpen = ref(false)
const addressFormInitial = ref<AddressDto | null>(null)
const addressFormError = ref('')
const addressSaving = ref(false)
const locationAddress = ref<AddressDto | null>(null)
const deletingAddressId = ref('')
const confirmDeleteId = ref('')
let confirmTimer: ReturnType<typeof setTimeout> | undefined

const password = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordFormError = ref('')
const passwordSaving = ref(false)

const deleteArm = ref(false)
const deletingAccount = ref(false)
let deleteArmTimer: ReturnType<typeof setTimeout> | undefined

const user = authService.user
const userInitials = () => {
  const u = user.value
  if (!u) return 'DZ'
  return `${u.firstName.charAt(0)}${u.lastName.charAt(0)}`.toUpperCase()
}

const resolveImageUrl = (path: string | null): string => resolveMediaUrl(path)

const avatarSrc = computed(() => previewUrl.value || serverImageUrl.value)

const displayName = computed(() => {
  const trimmed = fullName.value.trim()
  if (trimmed) return trimmed
  const u = user.value
  const fromSession = u ? `${u.firstName} ${u.lastName}`.trim() : ''
  return fromSession || t('profile.title')
})

const canSave = computed(() => fullName.value.trim().length > 0 && !saving.value)

const dirty = computed(
  () =>
    profileImage.value !== null ||
    fullName.value !== baseline.value.fullName ||
    phoneNumber.value !== baseline.value.phoneNumber,
)

const markClean = () => {
  baseline.value = { fullName: fullName.value, phoneNumber: phoneNumber.value }
}

const formatDate = (value: string): string => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.value === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium' }).format(date)
}

const memberSince = computed(() => (memberSinceRaw.value ? formatDate(memberSinceRaw.value) : ''))

const onPickImage = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  profileImage.value = file
  previewUrl.value = URL.createObjectURL(file)
}

const save = async () => {
  error.value = ''
  if (!fullName.value.trim()) {
    error.value = t('profile.errRequired')
    return
  }
  saving.value = true
  const parsedOrder = orderNum.value.trim() === '' ? null : Number(orderNum.value)
  const result = await authService.updateProfile({
    fullName: fullName.value.trim(),
    phoneNumber: phoneNumber.value.trim(),
    isActive: isActive.value,
    isPopular: isPopular.value,
    orderNum: Number.isFinite(parsedOrder) ? parsedOrder : null,
    profileImage: profileImage.value ?? undefined,
  })
  saving.value = false
  if (!result.ok) {
    error.value = result.error
    return
  }
  toastService.success(t('profile.savedToast'))
  profileImage.value = null
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  const refreshed = await authService.loadProfile()
  if (refreshed.ok && refreshed.profile) {
    applyProfile(refreshed.profile)
  }
  markClean()
}

const initFromSession = () => {
  const u = user.value
  if (u) {
    if (!fullName.value) fullName.value = `${u.firstName || ''} ${u.lastName || ''}`.trim()
    if (!email.value) email.value = u.email || ''
    if (!phoneNumber.value && u.phone) phoneNumber.value = u.phone
    if (!serverImageUrl.value && u.profileImage) serverImageUrl.value = resolveImageUrl(u.profileImage)
  }
  markClean()
}

const applyProfile = (profile: NonNullable<Awaited<ReturnType<typeof authService.loadProfile>>['profile']>) => {
  if (profile.fullName) fullName.value = profile.fullName
  if (profile.phoneNumber !== null && profile.phoneNumber !== undefined) phoneNumber.value = profile.phoneNumber
  if (profile.email) email.value = profile.email
  if (profile.userName) userName.value = profile.userName
  if (typeof profile.isActive === 'boolean') isActive.value = profile.isActive
  if (typeof profile.isPopular === 'boolean') isPopular.value = profile.isPopular
  if (profile.orderNum !== null && profile.orderNum !== undefined) orderNum.value = String(profile.orderNum)
  if (profile.profileImage) serverImageUrl.value = resolveImageUrl(profile.profileImage)
  roleNames.value = (profile.roles ?? []).map((role) => role.name).filter(Boolean)
  memberSinceRaw.value = profile.createdAt ?? ''
  markClean()
}

const reloadProfile = async () => {
  loading.value = true
  error.value = ''
  initFromSession()

  if (!authService.isAuthenticated) {
    loading.value = false
    void router.push({ name: 'login', query: { redirect: '/profile' } })
    return
  }

  try {
    const result = await authService.loadProfile()
    if (result.ok) {
      if (result.profile) applyProfile(result.profile)
    } else if (!user.value) {
      error.value = result.error || t('common.error')
    }
  } catch {
    if (!user.value) {
      error.value = t('common.networkError')
    }
  } finally {
    loading.value = false
  }

  void loadAddresses()
}

const loadAddresses = async () => {
  addressesLoading.value = true
  addressesError.value = false
  try {
    addressList.value = await addressRepository.getUserAddresses()
  } catch {
    addressesError.value = true
  } finally {
    addressesLoading.value = false
  }
}

const loadAreas = async () => {
  if (areasLoaded.value) return
  try {
    areas.value = await addressRepository.getAllAreas()
  } catch {
    areas.value = []
  } finally {
    areasLoaded.value = true
  }
}

const startAddAddress = () => {
  addressFormInitial.value = null
  addressFormError.value = ''
  addressFormOpen.value = true
  void loadAreas()
}

const startEditAddress = (address: AddressDto) => {
  addressFormInitial.value = address
  addressFormError.value = ''
  addressFormOpen.value = true
  void loadAreas()
}

const closeAddressForm = () => {
  addressFormOpen.value = false
  addressFormInitial.value = null
  addressFormError.value = ''
}

const createAddress = async (payload: AddressFormPayload) => {
  await addressRepository.insertAddress({
    userId: user.value?.id ?? '',
    addressLine: payload.addressLine,
    latitude: payload.latitude,
    longitude: payload.longitude,
    floorNum: payload.floorNum,
    apartmentNum: payload.apartmentNum,
    areaId: payload.areaId,
  })
  closeAddressForm()
  await loadAddresses()
}

const updateAddress = async (payload: AddressFormPayload) => {
  if (!payload.id) return
  const dto: UpdateAddressDto = { addressLine: payload.addressLine }
  await addressRepository.updateAddress(payload.id, dto)
  closeAddressForm()
  await loadAddresses()
}

const submitAddress = async (payload: AddressFormPayload) => {
  addressFormError.value = ''
  addressSaving.value = true
  try {
    if (payload.id) await updateAddress(payload)
    else await createAddress(payload)
  } catch {
    addressFormError.value = t('common.networkError')
  } finally {
    addressSaving.value = false
  }
}

const openLocation = (address: AddressDto) => {
  locationAddress.value = address
}

const closeLocation = () => {
  locationAddress.value = null
}

const mapsUrlOf = (address: AddressDto): string =>
  address.latitude != null && address.longitude != null
    ? googleMapsWebUrl(address.latitude, address.longitude)
    : ''

const onDeleteAddress = async (id: string) => {
  if (confirmDeleteId.value !== id) {
    confirmDeleteId.value = id
    clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => {
      confirmDeleteId.value = ''
    }, 3000)
    return
  }
  confirmDeleteId.value = ''
  clearTimeout(confirmTimer)
  deletingAddressId.value = id
  try {
    await addressRepository.deleteAddress(id)
    await loadAddresses()
  } catch {
    toastService.error(t('common.networkError'))
  } finally {
    deletingAddressId.value = ''
  }
}

const resetPasswordForm = () => {
  password.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  passwordFormError.value = ''
}

const submitPassword = async () => {
  passwordFormError.value = ''
  const cur = password.value
  const pw = newPassword.value
  const conf = confirmPassword.value
  if (!cur) {
    passwordFormError.value = t('profile.errRequired')
    return
  }
  if (!pw) {
    passwordFormError.value = t('auth.errPasswordRequired')
    return
  }
  if (pw.length < 8) {
    passwordFormError.value = t('auth.passwordMin')
    return
  }
  if (conf !== pw) {
    passwordFormError.value = t('auth.passwordMismatch')
    return
  }
  passwordSaving.value = true
  try {
    const result = await authService.changePassword(cur, pw)
    if (!result.ok) {
      passwordFormError.value = result.error
      return
    }
    toastService.success(t('profile.passwordUpdatedToast'))
    resetPasswordForm()
  } finally {
    passwordSaving.value = false
  }
}

const onDeleteAccount = async () => {
  if (!deleteArm.value) {
    deleteArm.value = true
    clearTimeout(deleteArmTimer)
    deleteArmTimer = setTimeout(() => {
      deleteArm.value = false
    }, 3000)
    return
  }
  deleteArm.value = false
  clearTimeout(deleteArmTimer)
  deletingAccount.value = true
  try {
    const result = await authService.deleteAccount()
    if (!result.ok) {
      toastService.error(result.error)
      return
    }
    toastService.success(t('profile.accountDeletedToast'))
    void router.push({ name: 'login' })
  } finally {
    deletingAccount.value = false
  }
}

onMounted(() => {
  const tab = tabFromQuery()
  if (tab) activeTab.value = tab
  void reloadProfile()
})

onBeforeUnmount(() => {
  clearTimeout(confirmTimer)
  clearTimeout(deleteArmTimer)
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
</script>

<template>
  <div class="profile">
    <section class="container profile__inner">
      <div v-if="loading" class="profile__layout">
        <div class="profile__card profile__skeleton-card" role="status" :aria-label="t('common.loading')">
          <span class="skeleton profile__skeleton-avatar" />
          <span class="skeleton profile__skeleton-line" />
          <span class="skeleton profile__skeleton-line profile__skeleton-line--short" />
        </div>
        <div class="profile__card profile__skeleton-body" role="status" :aria-label="t('common.loading')">
          <span class="skeleton profile__skeleton-tabs" />
          <div class="profile__skeleton-grid">
            <div v-for="i in 4" :key="i" class="profile__skeleton-field">
              <span class="skeleton profile__skeleton-label" />
              <span class="skeleton profile__skeleton-input" />
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="!user" class="profile__card profile__state" role="alert">
        <span class="profile__state-icon"><AppIcon name="user" :size="30" /></span>
        <h1 class="profile__state-title">{{ t('auth.login') }}</h1>
        <p class="profile__state-desc">{{ t('auth.errSessionExpired') }}</p>
        <AppButton variant="primary" @click="router.push({ name: 'login', query: { redirect: '/profile' } })">
          {{ t('auth.login') }}
        </AppButton>
      </div>

      <div v-else class="profile__layout">
        <header class="profile__summary">
          <p class="visually-hidden">{{ t('profile.summary') }}</p>
          <div class="profile__summary-card">
            <div
              class="profile__avatar"
              :class="{ 'profile__avatar--clickable': !!avatarSrc }"
              :style="{ '--tint': user?.tint ?? '' }"
              :title="avatarSrc ? t('profile.viewPhoto') : undefined"
              :tabindex="avatarSrc ? 0 : -1"
              :role="avatarSrc ? 'button' : undefined"
              :aria-label="avatarSrc ? t('profile.viewPhotoAria') : undefined"
              @click="avatarSrc && (showAvatarLightbox = true)"
              @keydown.enter="avatarSrc && (showAvatarLightbox = true)"
              @keydown.space.prevent="avatarSrc && (showAvatarLightbox = true)"
            >
              <img v-if="avatarSrc" :src="avatarSrc" alt="" class="profile__avatar-img" />
              <span v-else aria-hidden="true">{{ userInitials() }}</span>
              <span v-if="avatarSrc" class="profile__avatar-zoom" aria-hidden="true">
                <AppIcon name="zoom-in" :size="16" />
              </span>
            </div>

            <p class="profile__eyebrow">{{ t('profile.title') }}</p>
            <h1 class="profile__title" dir="auto">{{ displayName }}</h1>

            <ul class="profile__facts">
              <li v-if="email" class="profile__fact">
                <AppIcon name="mail" :size="15" />
                <span dir="ltr">{{ email }}</span>
              </li>
              <li v-if="phoneNumber" class="profile__fact">
                <AppIcon name="phone" :size="15" />
                <span dir="ltr">{{ phoneNumber }}</span>
              </li>
              <li v-if="userName" class="profile__fact">
                <AppIcon name="user" :size="15" />
                <span dir="ltr">{{ userName }}</span>
              </li>
              <li v-if="memberSince" class="profile__fact">
                <AppIcon name="clock" :size="15" />
                <span>{{ t('profile.memberSince', { date: memberSince }) }}</span>
              </li>
            </ul>

            <div v-if="roleNames.length" class="profile__badges">
              <span v-for="role in roleNames" :key="role" class="profile__chip" dir="auto">{{ role }}</span>
            </div>

            <div class="profile__summary-actions">
              <input
                ref="fileInput"
                class="visually-hidden"
                tabindex="-1"
                type="file"
                accept="image/*"
                :aria-label="t('profile.changePhoto')"
                @change="onPickImage"
              />
              <AppButton variant="outline" size="sm" @click="fileInput?.click()">
                <AppIcon name="camera" :size="15" />
                {{ t('profile.changePhoto') }}
              </AppButton>
            </div>
            <p v-if="profileImage" class="profile__upload-hint" dir="auto">{{ profileImage.name }}</p>
          </div>
        </header>

        <div class="profile__body">
          <div class="profile__tabs" role="tablist" :aria-label="t('profile.sections')" @keydown="onTabKeydown">
            <button
              v-for="name in TABS"
              :id="tabButtonId(name)"
              :key="name"
              type="button"
              role="tab"
              class="profile__tab"
              :class="{ 'profile__tab--active': activeTab === name }"
              :aria-selected="activeTab === name"
              :aria-controls="tabPanelId(name)"
              :tabindex="activeTab === name ? 0 : -1"
              @click="activateTab(name)"
            >
              <AppIcon :name="TAB_ICONS[name]" :size="16" />
              <span>{{ tabLabel(name) }}</span>
              <span v-if="name === 'addresses'" class="profile__tab-count" :aria-hidden="addressList.length > 0">
                {{ addressList.length }}
              </span>
              <span
                v-if="name === 'addresses' && addressList.length > 0"
                class="visually-hidden"
              >{{ t('profile.addressCount', { count: addressList.length }) }}</span>
            </button>
          </div>

          <div class="profile__card">
            <div
              v-if="activeTab === 'personal'"
              :id="tabPanelId('personal')"
              role="tabpanel"
              class="profile__panel"
              :aria-labelledby="tabButtonId('personal')"
              tabindex="0"
            >
              <h2 class="profile__panel-title">{{ t('profile.account') }}</h2>
              <p class="profile__panel-desc">{{ t('profile.personalInfoDesc') }}</p>

              <form class="profile__form" novalidate @submit.prevent="save">
                <div class="profile__grid">
                  <AppInput v-model="fullName" :label="t('checkout.fullName')" required autocomplete="name" />
                  <AppInput v-model="phoneNumber" :label="t('profile.phone')" type="tel" autocomplete="tel" />
                  <AppInput :model-value="email" :label="t('profile.email')" type="email" disabled />
                </div>

                <p class="profile__note">
                  <AppIcon name="shield-check" :size="15" />
                  {{ t('profile.emailReadOnly') }}
                </p>

                <div class="profile__savebar">
                  <p v-if="error" class="profile__error" role="alert">
                    <AppIcon name="alert-circle" :size="16" />
                    {{ error }}
                  </p>
                  <p v-else-if="dirty" class="profile__hint" role="status">
                    <AppIcon name="alert-circle" :size="16" />
                    {{ t('profile.unsavedChanges') }}
                  </p>
                  <span v-else aria-hidden="true" />
                  <AppButton type="submit" :disabled="!canSave">
                    <AppIcon v-if="saving" name="refresh" :size="17" class="profile__spinner" />
                    {{ saving ? t('profile.saving') : t('profile.saveChanges') }}
                  </AppButton>
                </div>
              </form>
            </div>

            <div
              v-else-if="activeTab === 'addresses'"
              :id="tabPanelId('addresses')"
              role="tabpanel"
              class="profile__panel"
              :aria-labelledby="tabButtonId('addresses')"
              tabindex="0"
            >
              <div class="profile__panel-head">
                <div>
                  <h2 class="profile__panel-title">{{ t('profile.addresses') }}</h2>
                  <p class="profile__panel-desc">{{ t('profile.addressesDesc') }}</p>
                </div>
                <button type="button" class="profile__add" @click="startAddAddress">
                  <AppIcon name="plus" :size="15" />
                  {{ t('profile.addAddress') }}
                </button>
              </div>

              <div
                v-if="addressesLoading"
                class="profile__skeleton-addresses"
                role="status"
                :aria-label="t('common.loading')"
              >
                <div v-for="i in 2" :key="i" class="profile__skeleton-address-card">
                  <span class="skeleton profile__skeleton-address-pin" />
                  <div class="profile__skeleton-address-body">
                    <span class="skeleton profile__skeleton-line profile__skeleton-line--addr-title" />
                    <span class="skeleton profile__skeleton-line profile__skeleton-line--addr-sub" />
                  </div>
                </div>
              </div>

              <div v-else-if="addressesError" class="profile__error">
                <AppIcon name="alert-circle" :size="16" />
                <span>{{ t('categories.errorDescription') }}</span>
                <button type="button" class="profile__retry" @click="loadAddresses">
                  <AppIcon name="refresh" :size="13" />
                  {{ t('categories.retry') }}
                </button>
              </div>

              <div v-else-if="addressList.length === 0" class="profile__addresses-empty">
                <span class="profile__addresses-empty-icon"><AppIcon name="map-pin" :size="22" /></span>
                <p>{{ t('profile.addressesEmpty') }}</p>
                <button type="button" class="profile__add" @click="startAddAddress">
                  <AppIcon name="plus" :size="15" />
                  {{ t('profile.addAddress') }}
                </button>
              </div>

              <div v-else class="profile__addresses">
                <article
                  v-for="address in addressList"
                  :key="address.id"
                  class="profile__address"
                  :aria-labelledby="`profile-address-${address.id}`"
                >
                  <header class="profile__address-head">
                    <span class="profile__address-pin" aria-hidden="true">
                      <AppIcon name="map-pin" :size="16" />
                    </span>
                    <h3 :id="`profile-address-${address.id}`" class="profile__address-line" dir="auto">
                      {{ address.addressLine }}
                    </h3>
                    <div class="profile__address-actions">
                      <button
                        type="button"
                        class="profile__address-btn"
                        :aria-label="`${t('profile.editAddress')} — ${address.addressLine}`"
                        @click="startEditAddress(address)"
                      >
                        <AppIcon name="pencil" :size="15" />
                      </button>
                      <button
                        type="button"
                        class="profile__address-btn profile__address-btn--danger"
                        :class="{ 'profile__address-btn--confirm': confirmDeleteId === address.id }"
                        :disabled="deletingAddressId === address.id"
                        :aria-label="
                          confirmDeleteId === address.id
                            ? `${t('profile.confirmDelete')} — ${address.addressLine}`
                            : `${t('profile.deleteAddress')} — ${address.addressLine}`
                        "
                        @click="onDeleteAddress(address.id)"
                      >
                        <AppIcon
                          v-if="deletingAddressId === address.id"
                          name="refresh"
                          :size="15"
                          class="profile__spinner"
                        />
                        <AppIcon v-else name="trash" :size="15" />
                      </button>
                    </div>
                  </header>

                  <div class="profile__address-chips">
                    <span class="profile__chip" dir="auto">{{ address.area?.name ?? '—' }}</span>
                    <span v-if="address.floorNum != null" class="profile__chip">
                      {{ t('profile.floor') }}: {{ address.floorNum }}
                    </span>
                    <span v-if="address.apartmentNum != null" class="profile__chip">
                      {{ t('profile.apartment') }}: {{ address.apartmentNum }}
                    </span>
                  </div>

                  <footer class="profile__address-foot">
                    <template v-if="mapsUrlOf(address)">
                      <button type="button" class="profile__address-link" @click="openLocation(address)">
                        <AppIcon name="map-pin" :size="15" />
                        {{ t('maps.viewOnMap') }}
                      </button>
                      <a
                        class="profile__address-link"
                        :href="mapsUrlOf(address)"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <AppIcon name="external-link" :size="15" />
                        {{ t('maps.openInMaps') }}
                      </a>
                    </template>
                    <span v-else class="profile__address-noloc">
                      <AppIcon name="alert-circle" :size="15" />
                      {{ t('maps.noExactLocation') }}
                    </span>
                  </footer>
                </article>
              </div>
            </div>

            <div
              v-else
              :id="tabPanelId('security')"
              role="tabpanel"
              class="profile__panel"
              :aria-labelledby="tabButtonId('security')"
              tabindex="0"
            >
              <h2 class="profile__panel-title">{{ t('profile.security') }}</h2>

              <section class="profile__block">
                <h3 class="profile__block-title">{{ t('profile.changePassword') }}</h3>
                <p class="profile__panel-desc">{{ t('profile.changePasswordDesc') }}</p>
                <form class="profile__form" novalidate @submit.prevent="submitPassword">
                  <div class="profile__grid">
                    <AppInput
                      v-model="password"
                      :label="t('profile.currentPassword')"
                      type="password"
                      autocomplete="current-password"
                    />
                    <AppInput
                      v-model="newPassword"
                      :label="t('profile.newPassword')"
                      type="password"
                      autocomplete="new-password"
                    />
                    <AppInput
                      v-model="confirmPassword"
                      :label="t('profile.confirmNewPassword')"
                      type="password"
                      autocomplete="new-password"
                    />
                  </div>
                  <p class="profile__note">
                    <AppIcon name="shield-check" :size="15" />
                    {{ t('profile.changePasswordNote') }}
                  </p>
                  <div class="profile__savebar">
                    <p v-if="passwordFormError" class="profile__error" role="alert">
                      <AppIcon name="alert-circle" :size="16" />
                      {{ passwordFormError }}
                    </p>
                    <span v-else aria-hidden="true" />
                    <AppButton type="submit" variant="primary" :disabled="passwordSaving">
                      <AppIcon v-if="passwordSaving" name="refresh" :size="16" class="profile__spinner" />
                      {{ t('profile.updatePassword') }}
                    </AppButton>
                  </div>
                </form>
              </section>

              <section class="profile__block profile__block--danger">
                <h3 class="profile__block-title">{{ t('profile.deleteAccount') }}</h3>
                <p class="profile__panel-desc">{{ t('profile.deleteAccountDesc') }}</p>
                <AppButton
                  type="button"
                  variant="danger"
                  :class="{ 'profile__delete-confirm': deleteArm }"
                  :disabled="deletingAccount"
                  @click="onDeleteAccount"
                >
                  <AppIcon v-if="deletingAccount" name="refresh" :size="16" class="profile__spinner" />
                  {{ deleteArm ? t('profile.deleteAccountConfirm') : t('profile.deleteAccount') }}
                </AppButton>
              </section>
            </div>
          </div>
        </div>
      </div>
    </section>

    <AddressFormModal
      :open="addressFormOpen"
      :areas="areas"
      :initial="addressFormInitial"
      :saving="addressSaving"
      :error="addressFormError"
      @close="closeAddressForm"
      @submit="submitAddress"
    />

    <AppModal
      :model-value="locationAddress !== null"
      :title="t('maps.title')"
      :subtitle="locationAddress?.addressLine ?? ''"
      panel-width="620px"
      @update:model-value="closeLocation"
    >
      <AddressMapPicker
        v-if="locationAddress"
        :latitude="locationAddress.latitude"
        :longitude="locationAddress.longitude"
        read-only
      />
    </AppModal>

    <ImageLightboxModal
      v-if="avatarSrc"
      v-model="showAvatarLightbox"
      :images="[avatarSrc]"
      :title="displayName"
    />
  </div>
</template>

<style scoped>
.profile {
  min-height: calc(100vh - var(--dz-header-height));
  background:
    radial-gradient(40rem 22rem at 15% -5%, var(--dz-primary-soft) 0%, transparent 60%), var(--dz-paper);
  padding-block: var(--dz-page-py) var(--dz-page-pb);
}

.profile__inner {
  max-width: 1080px;
}

.profile__layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.profile__card {
  padding: 1.5rem;
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-lg);
  box-shadow: var(--dz-shadow-lg);
}

.profile__summary-card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1.5rem 1.25rem;
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-lg);
  box-shadow: var(--dz-shadow);
}

.profile__eyebrow {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--dz-primary-strong);
}

.profile__title {
  font-family: var(--dz-font-display);
  font-size: 1.3rem;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.profile__facts {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin: 0.25rem 0 0;
  padding: 0;
  list-style: none;
}

.profile__fact {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  color: var(--dz-muted);
  overflow-wrap: anywhere;
}

.profile__fact svg {
  flex-shrink: 0;
  color: var(--dz-primary-strong);
}

.profile__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.profile__summary-actions {
  display: flex;
  margin-top: 0.25rem;
}

.profile__upload-hint {
  font-size: 0.72rem;
  color: var(--dz-muted);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.skeleton {
  display: block;
  background: var(--dz-surface-soft);
  animation: skeleton-pulse 1.4s ease-in-out infinite;
  border-radius: var(--dz-radius);
}

@keyframes skeleton-pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.45;
  }
}

.profile__skeleton-card,
.profile__skeleton-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.profile__skeleton-avatar {
  width: 5rem;
  height: 5rem;
  border-radius: var(--dz-radius-full);
}

.profile__skeleton-tabs {
  width: 100%;
  height: 2.75rem;
  border-radius: var(--dz-radius-full);
}

.profile__skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 1.25rem;
}

.profile__skeleton-field {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.profile__skeleton-label {
  width: 30%;
  height: 0.85rem;
}

.profile__skeleton-input {
  width: 100%;
  height: 2.75rem;
  border-radius: var(--dz-radius-md);
}

.profile__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
  padding: 3rem 1rem;
  text-align: center;
}

.profile__state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 4rem;
  height: 4rem;
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface-soft);
  color: var(--dz-muted);
  margin-bottom: 0.4rem;
}

.profile__state-title {
  font-family: var(--dz-font-display);
  font-size: 1.15rem;
  font-weight: 600;
}

.profile__state-desc {
  font-size: 0.88rem;
  color: var(--dz-muted);
  max-width: 32ch;
}

.profile__state .app-button {
  margin-top: 0.8rem;
}

.profile__spinner {
  animation: profile-spin 0.8s linear infinite;
}

@keyframes profile-spin {
  to {
    transform: rotate(360deg);
  }
}

.profile__tabs {
  position: sticky;
  top: calc(var(--dz-header-height) + 0.5rem);
  z-index: 20;
  display: flex;
  gap: 0.35rem;
  margin-bottom: 0.85rem;
  padding: 0.35rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface);
  box-shadow: var(--dz-shadow-sm);
  overflow-x: auto;
  scrollbar-width: none;
}

.profile__tabs::-webkit-scrollbar {
  display: none;
}

.profile__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 0 auto;
  min-height: var(--dz-touch-target);
  padding: 0.5rem 1rem;
  border: none;
  border-radius: var(--dz-radius-full);
  background: transparent;
  color: var(--dz-muted);
  font-size: 0.86rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.profile__tab:hover {
  color: var(--dz-primary-strong);
  background: var(--dz-primary-faint);
}

.profile__tab--active {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  box-shadow: var(--dz-shadow-primary);
}

.profile__tab--active:hover {
  color: var(--dz-on-primary);
  background: var(--dz-primary);
}

.profile__tab:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 3px;
}

.profile__tab-count {
  min-width: 1.35rem;
  padding: 0.1rem 0.4rem;
  border-radius: var(--dz-radius-full);
  background: color-mix(in srgb, currentcolor 18%, transparent);
  font-size: 0.72rem;
  font-weight: 700;
  text-align: center;
}

.profile__panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.profile__panel:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 6px;
  border-radius: var(--dz-radius);
}

.profile__panel-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.profile__panel-title {
  font-family: var(--dz-font-display);
  font-size: 1.15rem;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.profile__panel-desc {
  font-size: 0.82rem;
  color: var(--dz-muted);
  margin-top: 0.2rem;
}

.profile__block {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 1.1rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  background: var(--dz-surface-soft);
}

.profile__block--danger {
  border-color: color-mix(in srgb, var(--dz-danger) 35%, var(--dz-border));
  background: var(--dz-danger-soft);
}

.profile__block-title {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--dz-ink);
}

.profile__form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.profile__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.85rem;
}

.profile__savebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.profile__savebar .app-button {
  margin-inline-start: auto;
}

.profile__note {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.75rem;
  color: var(--dz-muted);
}

.profile__hint {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--dz-warning);
}

.profile__avatar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 5rem;
  height: 5rem;
  flex-shrink: 0;
  border-radius: var(--dz-radius-full);
  background: color-mix(in srgb, var(--tint) 16%, var(--dz-surface-soft));
  border: 1px solid color-mix(in srgb, var(--tint) 26%, var(--dz-border));
  color: color-mix(in srgb, var(--tint) 80%, var(--dz-ink));
  font-family: var(--dz-font-display);
  font-size: 1.2rem;
  font-weight: 700;
  overflow: hidden;
  transition: transform 0.2s, box-shadow 0.2s;
}

.profile__avatar--clickable {
  cursor: zoom-in;
}

.profile__avatar--clickable:hover {
  transform: scale(1.04);
  box-shadow: 0 4px 14px rgb(27 78 119 / 0.2);
}

.profile__avatar:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 3px;
}

.profile__avatar-zoom {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  opacity: 0;
  transition: opacity 0.2s ease;
  border-radius: var(--dz-radius-full);
}

.profile__avatar--clickable:hover .profile__avatar-zoom,
.profile__avatar--clickable:focus-visible .profile__avatar-zoom {
  opacity: 1;
}

.profile__avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.profile__chip {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.55rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface-soft);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--dz-muted);
  max-width: 100%;
  overflow-wrap: anywhere;
}

.profile__add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: var(--dz-touch-target);
  padding: 0.5rem 1rem;
  border-radius: var(--dz-radius-full);
  border: 1px solid var(--dz-primary);
  background: var(--dz-surface);
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--dz-primary-strong);
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.profile__add:hover {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
}

.profile__add:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 2px;
}

.profile__skeleton-addresses {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 0.85rem;
}

.profile__skeleton-address-card {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 0.95rem 1rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-lg);
}

.profile__skeleton-address-pin {
  width: 2rem;
  height: 2rem;
  border-radius: var(--dz-radius-sm);
  flex-shrink: 0;
}

.profile__skeleton-address-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.profile__skeleton-line {
  height: 0.85rem;
}

.profile__skeleton-line--short {
  width: 60%;
}

.profile__skeleton-line--addr-title {
  width: 45%;
  height: 0.95rem;
}

.profile__skeleton-line--addr-sub {
  width: 70%;
  height: 0.75rem;
}

.profile__addresses-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.7rem;
  padding: 2rem 1rem;
  border: 1px dashed var(--dz-border-strong);
  border-radius: var(--dz-radius-lg);
  text-align: center;
  font-size: 0.88rem;
  color: var(--dz-muted);
}

.profile__addresses-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3rem;
  height: 3rem;
  border-radius: var(--dz-radius-full);
  background: var(--dz-primary-faint);
  color: var(--dz-primary-strong);
}

.profile__addresses {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 0.85rem;
}

.profile__retry {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.25rem;
  padding: 0.35rem 0.85rem;
  margin-inline-start: auto;
  border: 1px solid color-mix(in srgb, var(--dz-danger) 40%, var(--dz-border));
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface);
  color: var(--dz-danger);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.2s, color 0.2s;
}

.profile__retry:hover {
  background: var(--dz-danger);
  color: var(--dz-white);
}

.profile__retry:focus-visible {
  outline: 3px solid var(--dz-danger);
  outline-offset: 2px;
}

.profile__address {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.95rem 1rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-lg);
  background: var(--dz-surface);
  box-shadow: var(--dz-shadow-sm);
  transition: border-color 0.2s, box-shadow 0.2s;
}

.profile__address:hover {
  border-color: var(--dz-primary-soft);
  box-shadow: var(--dz-shadow);
}

.profile__address-head {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.profile__address-pin {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
  border-radius: var(--dz-radius-full);
  background: var(--dz-primary-faint);
  color: var(--dz-primary-strong);
}

.profile__address-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.profile__address-line {
  flex: 1;
  min-width: 0;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.45;
  color: var(--dz-ink);
  overflow-wrap: anywhere;
}

.profile__address-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: auto;
  padding-top: 0.5rem;
  border-top: 1px dashed var(--dz-border);
}

.profile__address-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.25rem;
  padding: 0;
  border: none;
  background: none;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--dz-primary-strong);
  text-decoration: none;
  cursor: pointer;
}

.profile__address-link:hover {
  text-decoration: underline;
}

.profile__address-link:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 2px;
  border-radius: var(--dz-radius-sm);
}

.profile__address-noloc {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.75rem;
  color: var(--dz-muted);
}

.profile__address-actions {
  display: flex;
  gap: 0.35rem;
  flex-shrink: 0;
}

.profile__address-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--dz-touch-target);
  height: var(--dz-touch-target);
  border-radius: var(--dz-radius);
  border: 1px solid var(--dz-border);
  background: var(--dz-surface);
  color: var(--dz-muted);
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background-color 0.2s;
}

.profile__address-btn:hover {
  color: var(--dz-primary-strong);
  border-color: var(--dz-primary-soft);
}

.profile__address-btn:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 2px;
}

.profile__address-btn--danger {
  color: var(--dz-danger);
}

.profile__address-btn--danger:hover,
.profile__address-btn--confirm {
  background: var(--dz-danger);
  border-color: var(--dz-danger);
  color: var(--dz-white);
}

.profile__error {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
  color: var(--dz-danger);
  padding: 0.6rem 0.8rem;
  border-radius: var(--dz-radius);
  background: var(--dz-danger-soft);
}

.profile__delete-confirm {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dz-danger) 30%, transparent);
  animation: profile-delete-pulse 1s ease-in-out infinite;
}

@keyframes profile-delete-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dz-danger) 30%, transparent);
  }

  50% {
    box-shadow: 0 0 0 6px color-mix(in srgb, var(--dz-danger) 15%, transparent);
  }
}

@media (max-width: 900px) {
  .profile__layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .profile__summary-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.35rem 1.1rem;
    align-items: center;
  }

  .profile__avatar {
    grid-row: span 4;
    width: 4.25rem;
    height: 4.25rem;
  }

  .profile__facts,
  .profile__badges,
  .profile__summary-actions,
  .profile__upload-hint {
    grid-column: 2;
  }

  .profile__tabs {
    top: calc(var(--dz-header-height) + 0.25rem);
  }
}

@media (max-width: 640px) {
  .profile__card,
  .profile__summary-card {
    padding: 1.1rem 0.9rem;
    border-radius: var(--dz-radius);
  }

  .profile__tabs {
    border-radius: var(--dz-radius);
  }

  .profile__tab {
    padding: 0.5rem 0.7rem;
    font-size: 0.8rem;
  }

  .profile__savebar .app-button {
    flex: 1 1 100%;
  }

  .profile__addresses,
  .profile__skeleton-addresses {
    grid-template-columns: minmax(0, 1fr);
  }

  .profile__panel:focus-visible {
    outline-offset: 2px;
  }
}
</style>
