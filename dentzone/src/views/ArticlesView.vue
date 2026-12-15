<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { articleRepository } from '../di/container'
import type { ArticleListItemDto, PagedArticlesDto, TagDto } from '../domain/models/article.model'
import { locale, t } from '../i18n'
import { resolveMediaUrl } from '../utils/media'
import AppIcon from '../components/ui/AppIcon.vue'

const route = useRoute()
const router = useRouter()

const PAGE_SIZE = 12
const TAGS_COLLAPSED_COUNT = 6

const searchInput = ref(typeof route.query.search === 'string' ? route.query.search : '')
const activeSearch = ref(searchInput.value.trim())
const selectedTag = ref(typeof route.query.tag === 'string' ? route.query.tag : '')
const currentPage = ref(
  typeof route.query.page === 'string' && parseInt(route.query.page, 10) > 0
    ? parseInt(route.query.page, 10)
    : 1,
)

const latestArticles = ref<ArticleListItemDto[]>([])
const tags = ref<TagDto[]>([])
const showAllTags = ref(false)
const visibleTags = computed(() =>
  showAllTags.value ? tags.value : tags.value.slice(0, TAGS_COLLAPSED_COUNT),
)
const pagedData = ref<PagedArticlesDto | null>(null)

const loadingInitial = ref(true)
const loadingList = ref(true)
const errorMessage = ref<string | null>(null)

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null

const articles = computed(() => pagedData.value?.items ?? [])
const totalPages = computed(() => Math.max(1, pagedData.value?.totalPages ?? 1))
const hasPreviousPage = computed(() => pagedData.value?.hasPreviousPage ?? false)
const hasNextPage = computed(() => pagedData.value?.hasNextPage ?? false)

const showLatestSection = computed(
  () => !activeSearch.value && !selectedTag.value && currentPage.value === 1 && latestArticles.value.length > 0,
)

const formatDate = (iso: string) => {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat(locale.value === 'ar' ? 'ar-EG' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

const syncQuery = () => {
  const query: Record<string, string> = {}
  if (activeSearch.value) query.search = activeSearch.value
  if (selectedTag.value) query.tag = selectedTag.value
  if (currentPage.value > 1) query.page = String(currentPage.value)
  void router.replace({ query })
}

const fetchArticles = async () => {
  loadingList.value = true
  errorMessage.value = null
  try {
    pagedData.value = await articleRepository.getArticles({
      search: activeSearch.value || undefined,
      tag: selectedTag.value || undefined,
      page: currentPage.value,
      pageSize: PAGE_SIZE,
    })
  } catch {
    errorMessage.value = t('articles.errorLoading')
  } finally {
    loadingList.value = false
  }
}

const fetchInitialData = async () => {
  loadingInitial.value = true
  try {
    const [latest, tagList] = await Promise.all([
      articleRepository.getLatestArticles(3).catch(() => [] as ArticleListItemDto[]),
      articleRepository.getTags().catch(() => [] as TagDto[]),
    ])
    latestArticles.value = latest
    tags.value = tagList
  } finally {
    loadingInitial.value = false
  }
}

const onSearchSubmit = () => {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer)
    searchDebounceTimer = null
  }
  activeSearch.value = searchInput.value.trim()
  currentPage.value = 1
  syncQuery()
  void fetchArticles()
}

watch(searchInput, (val) => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
  searchDebounceTimer = setTimeout(() => {
    const trimmed = val.trim()
    if (trimmed !== activeSearch.value) {
      activeSearch.value = trimmed
      currentPage.value = 1
      syncQuery()
      void fetchArticles()
    }
  }, 350)
})

const selectTag = (slug: string) => {
  if (selectedTag.value === slug) return
  selectedTag.value = slug
  currentPage.value = 1
  syncQuery()
  void fetchArticles()
}

const goToPage = (page: number) => {
  if (page < 1 || page === currentPage.value) return
  currentPage.value = page
  syncQuery()
  void fetchArticles()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const retryLoad = () => {
  void fetchInitialData()
  void fetchArticles()
}

onMounted(() => {
  void fetchInitialData()
  void fetchArticles()
})

onUnmounted(() => {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer)
})
</script>

<template>
  <main class="articles-page">
    <section class="articles-hero">
      <div class="container articles-hero__inner">
        <div class="articles-hero__copy">
          <h1 class="articles-hero__title">{{ t('articles.title') }}</h1>
          <p class="articles-hero__subtitle">{{ t('articles.subtitle') }}</p>
        </div>

        <form class="articles-search" role="search" @submit.prevent="onSearchSubmit">
          <span class="articles-search__icon" aria-hidden="true">
            <AppIcon name="search" :size="18" />
          </span>
          <input
            v-model="searchInput"
            type="search"
            class="articles-search__input"
            :placeholder="t('articles.searchPlaceholder')"
            :aria-label="t('articles.searchPlaceholder')"
          />
          <button type="submit" class="articles-search__btn">
            {{ t('common.search') }}
          </button>
        </form>

        <div
          v-if="tags.length > 0"
          class="articles-tags"
          role="group"
          :aria-label="t('articles.allTags')"
        >
          <button
            type="button"
            class="articles-tag"
            :class="{ 'articles-tag--active': selectedTag === '' }"
            :aria-pressed="selectedTag === ''"
            @click="selectTag('')"
          >
            {{ t('articles.allTags') }}
          </button>
          <button
            v-for="tag in visibleTags"
            :key="tag.id"
            type="button"
            class="articles-tag"
            :class="{ 'articles-tag--active': selectedTag === (tag.slug || tag.name || '') }"
            :aria-pressed="selectedTag === (tag.slug || tag.name || '')"
            @click="selectTag(tag.slug || tag.name || '')"
          >
            {{ tag.name || tag.slug }}
          </button>
          <button
            v-if="tags.length > TAGS_COLLAPSED_COUNT"
            type="button"
            class="articles-tag articles-tag--toggle"
            :aria-expanded="showAllTags"
            @click="showAllTags = !showAllTags"
          >
            {{ showAllTags ? (locale === 'ar' ? 'عرض أقل' : 'Show less') : (locale === 'ar' ? `عرض المزيد (${tags.length - TAGS_COLLAPSED_COUNT}+)` : `Show more (+${tags.length - TAGS_COLLAPSED_COUNT})`) }}
          </button>
        </div>
      </div>
    </section>

    <div class="container articles-content">
      <section v-if="showLatestSection && !loadingInitial" class="articles-latest" aria-labelledby="latest-articles-heading">
        <h2 id="latest-articles-heading" class="articles-section-title">
          {{ t('articles.latestTitle') }}
        </h2>
        <div class="articles-latest__grid">
          <article
            v-for="item in latestArticles"
            :key="item.id"
            class="article-card article-card--featured"
          >
            <RouterLink :to="{ name: 'article-detail', params: { id: item.id } }" class="article-card__link">
              <div class="article-card__media">
                <img
                  v-if="item.coverImageUrl"
                  :src="resolveMediaUrl(item.coverImageUrl)"
                  :alt="item.coverImageAlt || item.title || ''"
                  class="article-card__img"
                  loading="lazy"
                />
                <div v-else class="article-card__placeholder" aria-hidden="true">
                  <AppIcon name="sparkles" :size="28" />
                </div>
                <span v-if="item.categoryName" class="article-card__category">
                  {{ item.categoryName }}
                </span>
              </div>
              <div class="article-card__body">
                <div class="article-card__meta">
                  <span>{{ formatDate(item.publishedAt) }}</span>
                  <span aria-hidden="true">·</span>
                  <span>{{ t('articles.views', { count: item.viewCount }) }}</span>
                </div>
                <h3 class="article-card__title">{{ item.title }}</h3>
                <p v-if="item.excerpt" class="article-card__excerpt">{{ item.excerpt }}</p>
                <span class="article-card__read-more">
                  <span>{{ t('articles.readMore') }}</span>
                  <AppIcon :name="locale === 'ar' ? 'arrow-left' : 'arrow-right'" :size="15" class="article-card__read-more-icon" />
                </span>
              </div>
            </RouterLink>
          </article>
        </div>
      </section>

      <section class="articles-main" aria-label="Articles list">
        <div v-if="loadingList" class="articles-grid" aria-busy="true">
          <div v-for="n in 6" :key="n" class="article-skeleton">
            <div class="article-skeleton__media" />
            <div class="article-skeleton__body">
              <div class="article-skeleton__line article-skeleton__line--short" />
              <div class="article-skeleton__line article-skeleton__line--title" />
              <div class="article-skeleton__line" />
              <div class="article-skeleton__line article-skeleton__line--short" />
            </div>
          </div>
        </div>

        <div v-else-if="errorMessage" class="articles-state" role="alert">
          <p class="articles-state__text">{{ errorMessage }}</p>
          <button type="button" class="articles-state__btn" @click="retryLoad">
            {{ t('common.retry') }}
          </button>
        </div>

        <div v-else-if="articles.length === 0" class="articles-state articles-empty" role="status" aria-live="polite">
          <div class="articles-empty__icon" aria-hidden="true">
            <AppIcon name="article" :size="32" />
          </div>
          <h2 class="articles-empty__title">
            {{ activeSearch || selectedTag ? t('articles.noResults') : t('articles.emptyTitle') }}
          </h2>
          <p class="articles-state__text">
            {{ activeSearch || selectedTag ? t('articles.subtitle') : t('articles.emptySubtitle') }}
          </p>
          <div class="articles-empty__actions">
            <button
              v-if="activeSearch || selectedTag"
              type="button"
              class="articles-state__btn"
              @click="() => { searchInput = ''; activeSearch = ''; selectedTag = ''; currentPage = 1; syncQuery(); fetchArticles() }"
            >
              {{ t('articles.allTags') }}
            </button>
            <RouterLink v-else to="/" class="articles-state__btn">
              {{ t('nav.home') }}
            </RouterLink>
          </div>
        </div>

        <template v-else>
          <div class="articles-grid">
            <article
              v-for="item in articles"
              :key="item.id"
              class="article-card"
            >
              <RouterLink :to="{ name: 'article-detail', params: { id: item.id } }" class="article-card__link">
                <div class="article-card__media">
                  <img
                    v-if="item.coverImageUrl"
                    :src="resolveMediaUrl(item.coverImageUrl)"
                    :alt="item.coverImageAlt || item.title || ''"
                    class="article-card__img"
                    loading="lazy"
                  />
                  <div v-else class="article-card__placeholder" aria-hidden="true">
                    <AppIcon name="sparkles" :size="28" />
                  </div>
                  <span v-if="item.categoryName" class="article-card__category">
                    {{ item.categoryName }}
                  </span>
                </div>
                <div class="article-card__body">
                  <div class="article-card__meta">
                    <span>{{ formatDate(item.publishedAt) }}</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ t('articles.views', { count: item.viewCount }) }}</span>
                  </div>
                  <h3 class="article-card__title">{{ item.title }}</h3>
                  <p v-if="item.excerpt" class="article-card__excerpt">{{ item.excerpt }}</p>
                  <div v-if="item.tags && item.tags.length > 0" class="article-card__tags">
                    <span v-for="tag in item.tags.slice(0, 3)" :key="tag.id" class="article-card__tag">
                      {{ tag.name || tag.slug }}
                    </span>
                  </div>
                  <span class="article-card__read-more">
                  <span>{{ t('articles.readMore') }}</span>
                  <AppIcon :name="locale === 'ar' ? 'arrow-left' : 'arrow-right'" :size="15" class="article-card__read-more-icon" />
                </span>
                </div>
              </RouterLink>
            </article>
          </div>

          <nav
            v-if="hasPreviousPage || hasNextPage"
            class="articles-pagination"
            aria-label="Pagination"
          >
            <button
              type="button"
              class="articles-pagination__btn"
              :disabled="!hasPreviousPage"
              @click="goToPage(currentPage - 1)"
            >
              {{ t('articles.previous') }}
            </button>
            <span class="articles-pagination__info">
              {{ t('articles.pageOf', { page: currentPage, total: totalPages }) }}
            </span>
            <button
              type="button"
              class="articles-pagination__btn"
              :disabled="!hasNextPage"
              @click="goToPage(currentPage + 1)"
            >
              {{ t('articles.next') }}
            </button>
          </nav>
        </template>
      </section>
    </div>
  </main>
</template>

<style scoped>
.articles-page {
  min-height: 70vh;
  padding-bottom: var(--dz-page-pb, 4.5rem);
  background: var(--dz-paper);
}

.articles-hero {
  background: var(--dz-surface);
  border-bottom: 1px solid var(--dz-border);
  padding: var(--dz-page-py, 2.5rem) 0 2rem;
}

.articles-hero__inner {
  display: flex;
  flex-direction: column;
  gap: var(--space-5, 1.25rem);
}

.articles-hero__title {
  margin: 0;
  font-size: clamp(1.75rem, 3vw, 2.35rem);
  font-weight: 800;
  color: var(--dz-ink-strong);
  line-height: 1.2;
}

.articles-hero__subtitle {
  margin: 0.5rem 0 0;
  font-size: 1rem;
  color: var(--dz-ink-soft);
  max-width: 62ch;
}

.articles-search {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  max-width: 560px;
  background: var(--dz-paper);
  border: 1px solid var(--dz-border-strong);
  border-radius: var(--dz-radius);
  padding: 0.35rem 0.35rem 0.35rem 0.85rem;
}

.articles-search:focus-within {
  border-color: var(--dz-primary);
  box-shadow: var(--dz-ring);
}

.articles-search__icon {
  color: var(--dz-muted);
  display: inline-flex;
  align-items: center;
}

.articles-search__input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--dz-ink);
  font-size: 0.95rem;
  outline: none;
}

.articles-search__btn {
  border: none;
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  font-weight: 600;
  font-size: 0.875rem;
  padding: 0.55rem 1rem;
  border-radius: var(--dz-radius-sm);
  cursor: pointer;
  transition: opacity 0.15s ease;
}

.articles-search__btn:hover {
  opacity: 0.92;
}

.articles-search__btn:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
}

.articles-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.articles-tag {
  border: 1px solid var(--dz-border-strong);
  background: var(--dz-surface);
  color: var(--dz-ink-soft);
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0.4rem 0.85rem;
  border-radius: var(--dz-radius-full);
  cursor: pointer;
  transition: all 0.15s ease;
}

.articles-tag:hover {
  border-color: var(--dz-primary);
  color: var(--dz-primary);
}

.articles-tag--toggle {
  background: var(--dz-primary-soft);
  color: var(--dz-primary);
  border-color: color-mix(in srgb, var(--dz-primary) 30%, transparent);
  font-weight: 700;
}

.articles-tag--toggle:hover {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  border-color: var(--dz-primary);
}

.articles-tag--active {
  background: var(--dz-primary);
  border-color: var(--dz-primary);
  color: var(--dz-on-primary);
}

.articles-tag:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
}

.articles-content {
  padding-top: 2rem;
  display: flex;
  flex-direction: column;
  gap: 2.5rem;
}

.articles-section-title {
  margin: 0 0 1rem;
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--dz-ink-strong);
}

.articles-latest__grid,
.articles-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-6, 1.5rem);
}

@media (max-width: 1024px) {
  .articles-latest__grid,
  .articles-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .articles-latest__grid,
  .articles-grid {
    grid-template-columns: 1fr;
  }
}

.article-card {
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.article-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--dz-shadow);
  border-color: var(--dz-primary);
}

.article-card__link {
  display: flex;
  flex-direction: column;
  height: 100%;
  text-decoration: none;
  color: inherit;
}

.article-card__link:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: -2px;
}

.article-card__media {
  position: relative;
  aspect-ratio: 16 / 9;
  background: var(--dz-surface-soft);
  overflow: hidden;
}

.article-card__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.article-card__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dz-muted);
}

.article-card__category {
  position: absolute;
  top: 0.75rem;
  inset-inline-start: 0.75rem;
  background: rgb(12 32 53 / 0.82);
  color: var(--dz-white);
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.25rem 0.65rem;
  border-radius: var(--dz-radius-full);
}

.article-card__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  padding: 1.25rem;
  gap: 0.5rem;
}

.article-card__meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  color: var(--dz-muted);
}

.article-card__title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--dz-ink-strong);
  line-height: 1.35;
}

.article-card__excerpt {
  margin: 0;
  font-size: 0.9rem;
  color: var(--dz-ink-soft);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.article-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.25rem;
  margin-bottom: 0.75rem;
}

.article-card__tag {
  font-size: 0.75rem;
  padding: 0.15rem 0.55rem;
  border-radius: var(--dz-radius-full);
  background: var(--dz-surface-soft);
  color: var(--dz-ink-soft);
}

.article-card__read-more {
  margin-top: auto;
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.45rem 0.95rem;
  border-radius: var(--dz-radius-full);
  background: var(--dz-primary-soft);
  color: var(--dz-primary);
  border: 1px solid color-mix(in srgb, var(--dz-primary) 25%, transparent);
  font-size: 0.85rem;
  font-weight: 700;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.article-card__link:hover .article-card__read-more {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  border-color: var(--dz-primary);
}

.article-card__read-more-icon {
  transition: transform 0.15s ease;
}

.article-card__link:hover .article-card__read-more-icon {
  transform: translateX(-3px);
}

:dir(ltr) .article-card__link:hover .article-card__read-more-icon {
  transform: translateX(3px);
}

.article-skeleton {
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  overflow: hidden;
}

.article-skeleton__media {
  aspect-ratio: 16 / 9;
  background: var(--dz-surface-soft);
  animation: pulse 1.4s ease-in-out infinite;
}

.article-skeleton__body {
  padding: var(--space-5, 1.25rem);
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.article-skeleton__line {
  height: 0.85rem;
  border-radius: 6px;
  background: var(--dz-surface-soft);
  animation: pulse 1.4s ease-in-out infinite;
}

.article-skeleton__line--short {
  width: 45%;
}

.article-skeleton__line--title {
  height: 1.2rem;
  width: 85%;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}

.articles-state {
  text-align: center;
  padding: 3rem 1rem;
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
}

.articles-state__text {
  margin: 0 0 1rem;
  color: var(--dz-ink-soft);
  font-size: 1rem;
}

.articles-state__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  border: none;
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  font-weight: 600;
  padding: 0.6rem 1.25rem;
  border-radius: var(--dz-radius-sm);
  cursor: pointer;
}

.articles-state__btn:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
}

.articles-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  border-style: dashed;
}

.articles-empty__icon {
  width: 64px;
  height: 64px;
  border-radius: var(--dz-radius-full);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--dz-primary-soft);
  color: var(--dz-primary);
  margin-bottom: 1rem;
}

.articles-empty__title {
  margin: 0 0 0.5rem;
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--dz-ink-strong);
}

.articles-empty__actions {
  display: flex;
  justify-content: center;
  gap: 0.75rem;
}

.articles-pagination {
  margin-top: 2rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
}

.articles-pagination__btn {
  border: 1px solid var(--dz-border-strong);
  background: var(--dz-surface);
  color: var(--dz-ink);
  font-weight: 600;
  font-size: 0.9rem;
  padding: 0.5rem 1rem;
  border-radius: var(--dz-radius-sm);
  cursor: pointer;
}

.articles-pagination__btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.articles-pagination__btn:not(:disabled):hover {
  border-color: var(--dz-primary);
  color: var(--dz-primary);
}

.articles-pagination__btn:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
}

.articles-pagination__info {
  font-size: 0.9rem;
  color: var(--dz-ink-soft);
}
</style>
