<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { t } from '../../i18n'
import AppIcon from './AppIcon.vue'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    title: string
    subtitle?: string
    panelWidth?: string
  }>(),
  { subtitle: '', panelWidth: '560px' },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const dialogRef = ref<HTMLDivElement | null>(null)
let previouslyFocused: HTMLElement | null = null

const close = () => {
  emit('update:modelValue', false)
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !props.modelValue) return
  event.stopPropagation()
  close()
}

watch(
  () => props.modelValue,
  async (open) => {
    if (open) {
      previouslyFocused = document.activeElement as HTMLElement | null
      document.body.style.overflow = 'hidden'
      await nextTick()
      dialogRef.value?.focus()
      return
    }
    document.body.style.overflow = ''
    if (previouslyFocused) {
      previouslyFocused.focus()
      previouslyFocused = null
    }
  },
)

onMounted(() => window.addEventListener('keydown', onKeydown))

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
})
</script>

<template>
  <Teleport to="body">
    <Transition name="app-modal">
      <div v-if="modelValue" class="app-modal__backdrop" @click.self="close">
        <div
          ref="dialogRef"
          class="app-modal"
          :style="{ '--app-modal-width': panelWidth }"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
        >
          <header class="app-modal__header">
            <div class="app-modal__heading">
              <h2 class="app-modal__title">{{ title }}</h2>
              <p v-if="subtitle" class="app-modal__subtitle">{{ subtitle }}</p>
            </div>
            <button type="button" class="app-modal__close" :aria-label="t('common.close')" @click="close">
              <AppIcon name="close" :size="18" />
            </button>
          </header>

          <div class="app-modal__body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="app-modal__footer">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.app-modal__backdrop {
  position: fixed;
  inset: 0;
  z-index: 240;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(15, 23, 42, 0.65);
  backdrop-filter: blur(4px);
}

.app-modal {
  display: flex;
  flex-direction: column;
  width: min(var(--app-modal-width), 100%);
  max-height: 92vh;
  padding: 1.5rem;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-lg);
  background: var(--dz-surface);
  box-shadow: var(--dz-shadow-lg);
  overflow-y: auto;
}

.app-modal:focus {
  outline: none;
}

.app-modal__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.1rem;
}

.app-modal__heading {
  min-width: 0;
}

.app-modal__title {
  font-family: var(--dz-font-display);
  font-size: 1.15rem;
  font-weight: 600;
  color: var(--dz-ink);
}

.app-modal__subtitle {
  margin-top: 0.25rem;
  font-size: 0.82rem;
  color: var(--dz-muted);
}

.app-modal__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2.35rem;
  height: 2.35rem;
  flex-shrink: 0;
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface);
  color: var(--dz-muted);
  cursor: pointer;
  transition: color 0.2s, border-color 0.2s, background-color 0.2s;
}

.app-modal__close:hover {
  color: var(--dz-ink);
  border-color: var(--dz-border-strong);
  background: var(--dz-surface-soft);
}

.app-modal__close:focus-visible {
  outline: 3px solid var(--dz-primary);
  outline-offset: 2px;
}

.app-modal__body {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.app-modal__footer {
  display: flex;
  gap: 0.6rem;
  margin-top: 1.2rem;
}

.app-modal__footer > * {
  flex: 1;
}

.app-modal-enter-active,
.app-modal-leave-active {
  transition: opacity 0.2s ease;
}

.app-modal-enter-from,
.app-modal-leave-to {
  opacity: 0;
}

.app-modal-enter-active .app-modal,
.app-modal-leave-active .app-modal {
  transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;
}

.app-modal-enter-from .app-modal,
.app-modal-leave-to .app-modal {
  opacity: 0;
  transform: scale(0.96) translateY(8px);
}

@media (max-width: 640px) {
  .app-modal__backdrop {
    padding: 0.5rem;
    align-items: flex-end;
  }

  .app-modal {
    padding: 1.15rem 1rem;
    max-height: 94vh;
    border-radius: var(--dz-radius);
  }

  .app-modal__footer {
    flex-wrap: wrap;
  }

  .app-modal__footer > * {
    flex: 1 1 100%;
  }
}
</style>
