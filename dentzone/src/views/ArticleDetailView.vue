<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { articleRepository } from '../di/container'
import type { ArticleDetailDto, ArticleListItemDto } from '../domain/models/article.model'
import { locale, t } from '../i18n'
import { resolveMediaUrl } from '../utils/media'
import { applySeo, absoluteUrl } from '../utils/seo'
import AppIcon from '../components/ui/AppIcon.vue'

const route = useRoute()

const article = ref<ArticleDetailDto | null>(null)
const loading = ref(true)
const errorMessage = ref<string | null>(null)

const articleId = computed(() => String(route.params.id ?? ''))

const sanitizeHtml = (raw: string | null | undefined): string => {
  if (!raw) return ''
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(raw, 'text/html')
    const blocked = doc.querySelectorAll('script, style, iframe, object, embed, link, meta')
    blocked.forEach((el) => el.remove())
    const allElements = doc.body.querySelectorAll('*')
    allElements.forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase()
        const value = attr.value.trim().toLowerCase()
        if (name.startsWith('on') || (name === 'href' && value.startsWith('javascript:')) || (name === 'src' && value.startsWith('javascript:'))) {
          el.removeAttribute(attr.name)
        }
      }
    })
    return doc.body.innerHTML
  } catch {
    return ''
  }
}

const safeContent = computed(() => sanitizeHtml(article.value?.content))

const relatedList = computed<ArticleListItemDto[]>(() => {
  if (!article.value) return []
  const related = article.value.relatedArticles ?? []
  if (related.length > 0) return related
  return (article.value.latestArticles ?? []).filter((a) => a.id !== article.value?.id).slice(0, 3)
})

const formatDate = (iso: string | undefined) => {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat(locale.value === 'ar' ? 'ar-EG' : 'en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

const setKeywordsMeta = (keywords: string) => {
  if (typeof document === 'undefined') return
  let el = document.head.querySelector<HTMLMetaElement>('meta[name="keywords"]')
  if (!keywords) {
    el?.remove()
    return
  }
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute('name', 'keywords')
    document.head.appendChild(el)
  }
  el.setAttribute('content', keywords)
}

const applyArticleSeo = (data: ArticleDetailDto) => {
  const title = data.metaTitle?.trim() || data.title?.trim() || ''
  const description = data.metaDescription?.trim() || data.excerpt?.trim() || ''
  const image = data.coverImageUrl ? resolveMediaUrl(data.coverImageUrl) : undefined
  const tagNames = (data.tags ?? []).map((tag) => tag.name?.trim()).filter((n): n is string => Boolean(n))
  const metaKw = data.metaKeywords?.trim()
  const keywords = metaKw || tagNames.join(', ')

  setKeywordsMeta(keywords)

  applySeo({
    title,
    description,
    canonicalPath: data.canonicalUrl || `/articles/${data.id}`,
    image,
    type: 'article',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: title,
      description,
      ...(image ? { image: absoluteUrl(image) } : {}),
      datePublished: data.publishedAt,
      dateModified: data.updatedAt || data.publishedAt,
      ...(keywords ? { keywords } : {}),
    },
  })
}

const loadArticle = async () => {
  if (!articleId.value) {
    errorMessage.value = t('articles.errorLoading')
    loading.value = false
    return
  }
  loading.value = true
  errorMessage.value = null
  try {
    const data = await articleRepository.getArticleById(articleId.value, true)
    article.value = data
    if (data) {
      applyArticleSeo(data)
    }
  } catch {
    article.value = null
    errorMessage.value = t('articles.errorLoading')
  } finally {
    loading.value = false
  }
}

watch(articleId, () => {
  void loadArticle()
  window.scrollTo({ top: 0, behavior: 'smooth' })
})

onMounted(() => {
  void loadArticle()
})

onUnmounted(() => {
  if (typeof document === 'undefined') return
  document.head.querySelector('meta[name="keywords"]')?.remove()
  document.head.querySelectorAll('script[data-dz-seo-jsonld]').forEach((el) => el.remove())
})
</script>

<template>
  <main class="article-detail-page">
    <div class="container article-detail__container">
      <nav class="article-detail__breadcrumb" aria-label="Breadcrumb">
        <RouterLink to="/articles" class="article-detail__back">
          ← {{ t('articles.backToArticles') }}
        </RouterLink>
      </nav>

      <div v-if="loading" class="article-detail__skeleton" aria-busy="true">
        <div class="article-detail__skeleton-title" />
        <div class="article-detail__skeleton-meta" />
        <div class="article-detail__skeleton-media" />
        <div class="article-detail__skeleton-line" />
        <div class="article-detail__skeleton-line" />
        <div class="article-detail__skeleton-line article-detail__skeleton-line--short" />
      </div>

      <div v-else-if="errorMessage || !article" class="article-detail__state" role="alert">
        <p class="article-detail__state-text">{{ errorMessage || t('articles.errorLoading') }}</p>
        <div class="article-detail__state-actions">
          <button type="button" class="article-detail__btn" @click="loadArticle">
            {{ t('common.retry') }}
          </button>
          <RouterLink to="/articles" class="article-detail__btn article-detail__btn--secondary">
            {{ t('articles.backToArticles') }}
          </RouterLink>
        </div>
      </div>

      <div v-else class="article-detail__layout">
        <article class="article-detail">
        <header class="article-detail__header">
          <span v-if="article.categoryName" class="article-detail__category">
            {{ article.categoryName }}
          </span>
          <h1 class="article-detail__title">{{ article.title }}</h1>
          <div class="article-detail__meta">
            <span>{{ t('articles.publishedOn', { date: formatDate(article.publishedAt) }) }}</span>
            <span aria-hidden="true">·</span>
            <span>{{ t('articles.views', { count: article.viewCount }) }}</span>
          </div>
          <div v-if="article.tags && article.tags.length > 0" class="article-detail__tags">
            <RouterLink
              v-for="tag in article.tags"
              :key="tag.id"
              :to="{ name: 'articles', query: { tag: tag.slug || tag.name || '' } }"
              class="article-detail__tag"
            >
              {{ tag.name || tag.slug }}
            </RouterLink>
          </div>
        </header>

        <figure v-if="article.coverImageUrl" class="article-detail__cover">
          <img
            :src="resolveMediaUrl(article.coverImageUrl)"
            :alt="article.coverImageAlt || article.title || ''"
            class="article-detail__cover-img"
          />
        </figure>

        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="article-detail__content" v-html="safeContent" />
        </article>

        <aside
          v-if="relatedList.length > 0"
          class="article-related"
          aria-labelledby="related-articles-heading"
        >
          <h2 id="related-articles-heading" class="article-related__heading">
            {{ t('articles.relatedArticles') }}
          </h2>
          <div class="article-related__grid">
            <article v-for="item in relatedList" :key="item.id" class="article-related__card">
              <RouterLink :to="{ name: 'article-detail', params: { id: item.id } }" class="article-related__link">
                <div class="article-related__media">
                  <img
                    v-if="item.coverImageUrl"
                    :src="resolveMediaUrl(item.coverImageUrl)"
                    :alt="item.coverImageAlt || item.title || ''"
                    class="article-related__img"
                    loading="lazy"
                  />
                  <div v-else class="article-related__placeholder" aria-hidden="true">
                    <AppIcon name="article" :size="24" />
                  </div>
                </div>
                <div class="article-related__body">
                  <span class="article-related__date">{{ formatDate(item.publishedAt) }}</span>
                  <h3 class="article-related__title">{{ item.title }}</h3>
                  <span class="article-related__more">
                    <span>{{ t('articles.readMore') }}</span>
                    <AppIcon :name="locale === 'ar' ? 'arrow-left' : 'arrow-right'" :size="15" class="article-related__more-icon" />
                  </span>
                </div>
              </RouterLink>
            </article>
          </div>
        </aside>
      </div>
    </div>
  </main>
</template>

<style scoped>
.article-detail-page {
  min-height: 70vh;
  padding: 2rem 0 var(--dz-page-pb, 4.5rem);
  background: var(--dz-paper);
}

.article-detail__container {
  max-width: 1200px;
}

.article-detail__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2rem;
  align-items: start;
}

@media (min-width: 1024px) {
  .article-detail__layout {
    grid-template-columns: minmax(0, 1fr) 400px;
  }

  .article-related {
    position: sticky;
    top: 5.5rem;
    margin-top: 0;
  }
}

.article-detail__breadcrumb {
  margin-bottom: 1.5rem;
}

.article-detail__back {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.92rem;
  font-weight: 600;
  color: var(--dz-primary);
  text-decoration: none;
}

.article-detail__back:hover {
  text-decoration: underline;
}

.article-detail__back:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
  border-radius: 4px;
}

.article-detail {
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  padding: 2rem;
}

@media (max-width: 640px) {
  .article-detail {
    padding: 1.25rem;
  }
}

.article-detail__header {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.article-detail__category {
  align-self: flex-start;
  background: var(--dz-primary-soft);
  color: var(--dz-primary);
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.25rem 0.75rem;
  border-radius: var(--dz-radius-full);
}

.article-detail__title {
  margin: 0;
  font-size: clamp(1.6rem, 3vw, 2.25rem);
  font-weight: 800;
  color: var(--dz-ink-strong);
  line-height: 1.25;
}

.article-detail__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  color: var(--dz-muted);
}

.article-detail__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.article-detail__tag {
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.3rem 0.8rem;
  border-radius: var(--dz-radius-full);
  background: var(--dz-primary-soft);
  color: var(--dz-primary);
  border: 1px solid color-mix(in srgb, var(--dz-primary) 28%, transparent);
  text-decoration: none;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.article-detail__tag:hover {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
}

.article-detail__tag:focus-visible {
  outline: 2px solid var(--dz-primary);
  outline-offset: 2px;
}

.article-detail__cover {
  margin: 0 0 1.5rem;
  border-radius: var(--dz-radius-sm);
  overflow: hidden;
  background: var(--dz-surface-soft);
}

.article-detail__cover-img {
  width: 100%;
  max-height: 440px;
  object-fit: cover;
  display: block;
}

.article-detail__content {
  color: var(--dz-ink);
  font-size: 1.02rem;
  line-height: 1.75;
  overflow-wrap: break-word;
}

.article-detail__content :deep(h2),
.article-detail__content :deep(h3) {
  margin: 1.5rem 0 0.75rem;
  color: var(--dz-ink-strong);
}

.article-detail__content :deep(p) {
  margin: 0 0 1rem;
}

.article-detail__content :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: var(--dz-radius-sm);
}

.article-detail__content :deep(a) {
  color: var(--dz-primary);
  text-decoration: underline;
}

.article-detail__skeleton {
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  padding: 2rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.article-detail__skeleton-title {
  height: 2rem;
  width: 75%;
  border-radius: 6px;
  background: var(--dz-surface-soft);
}

.article-detail__skeleton-meta {
  height: 1rem;
  width: 35%;
  border-radius: 6px;
  background: var(--dz-surface-soft);
}

.article-detail__skeleton-media {
  height: 280px;
  border-radius: var(--dz-radius-sm);
  background: var(--dz-surface-soft);
}

.article-detail__skeleton-line {
  height: 1rem;
  border-radius: 6px;
  background: var(--dz-surface-soft);
}

.article-detail__skeleton-line--short {
  width: 60%;
}

.article-detail__state {
  text-align: center;
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  padding: 3rem 1rem;
}

.article-detail__state-text {
  margin: 0 0 1rem;
  color: var(--dz-ink-soft);
}

.article-detail__state-actions {
  display: flex;
  justify-content: center;
  gap: 0.75rem;
}

.article-detail__btn {
  border: none;
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  font-weight: 600;
  padding: 0.6rem 1.25rem;
  border-radius: var(--dz-radius-sm);
  text-decoration: none;
  cursor: pointer;
}

.article-detail__btn--secondary {
  background: var(--dz-surface-soft);
  color: var(--dz-ink);
}

.article-related {
  margin-top: 3rem;
}

.article-related__heading {
  margin: 0 0 1.25rem;
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--dz-ink-strong);
}

.article-related {
  background: var(--dz-surface);
  border: 1px solid var(--dz-border);
  border-radius: var(--dz-radius);
  padding: 1.25rem 1.35rem;
  box-shadow: var(--dz-shadow);
}

.article-related__heading {
  margin: 0 0 0.75rem;
  padding-inline-start: 0.75rem;
  border-inline-start: 4px solid var(--dz-primary);
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--dz-ink-strong);
  text-align: start;
}

.article-related__grid {
  display: flex;
  flex-direction: column;
}

.article-related__card {
  border-bottom: 1px solid var(--dz-border);
  transition: background-color 0.15s ease;
}

.article-related__card:last-child {
  border-bottom: none;
}

.article-related__link {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: 0.85rem;
  padding: 0.85rem 0.25rem;
  text-decoration: none;
  color: inherit;
  text-align: start;
}

.article-related__card:last-child .article-related__link {
  padding-bottom: 0.15rem;
}

.article-related__link:hover .article-related__title {
  color: var(--dz-primary);
}

.article-related__media {
  width: 120px;
  height: 90px;
  flex-shrink: 0;
  border-radius: var(--dz-radius-sm);
  overflow: hidden;
  background: var(--dz-surface-soft);
}

.article-related__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.article-related__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--dz-muted);
}

.article-related__body {
  padding: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: start;
  gap: 0.4rem;
  flex: 1;
}

.article-related__date {
  font-size: 0.78rem;
  color: var(--dz-muted);
}

.article-related__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--dz-ink-strong);
}

.article-related__more {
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

.article-related__link:hover .article-related__more {
  background: var(--dz-primary);
  color: var(--dz-on-primary);
  border-color: var(--dz-primary);
}

.article-related__more-icon {
  transition: transform 0.15s ease;
}

.article-related__link:hover .article-related__more-icon {
  transform: translateX(-3px);
}

:dir(ltr) .article-related__link:hover .article-related__more-icon {
  transform: translateX(3px);
}
</style>
