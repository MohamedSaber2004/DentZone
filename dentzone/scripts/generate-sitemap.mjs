#!/usr/bin/env node
/**
 * DentZone Production Sitemap Generator
 * Fetches all categories and active products from the API,
 * encrypts their route IDs to match frontend URL schemes,
 * and generates a comprehensive sitemap.xml for Google & search engines.
 */

import { writeFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = resolve(__dirname, '..')
const PUBLIC_SITEMAP = resolve(ROOT_DIR, 'public', 'sitemap.xml')
const DIST_SITEMAP = resolve(ROOT_DIR, 'dist', 'sitemap.xml')

const SITE_URL = 'https://dentzone.shop'
const API_BASE = 'https://dentzoneapi.runasp.net'
const SECRET_KEY = 'DentZone$Secure#Route@Key!2026'
const PREFIX = 'dze_'

function stringToBytes(str) {
  return new TextEncoder().encode(str)
}

function bytesToBase64Url(bytes) {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function generateKeystream(key, salt, length) {
  const stream = new Uint8Array(length)
  let state = (salt ^ 0x5a) >>> 0
  for (let i = 0; i < length; i++) {
    const keyChar = key.charCodeAt(i % key.length)
    state = (state * 1664525 + 1013904223 + keyChar + i) >>> 0
    stream[i] = (state >>> 16) & 0xff
  }
  return stream
}

function computeChecksum(bytes) {
  let sum = 0xaa
  for (let i = 0; i < bytes.length; i++) {
    sum = (sum ^ bytes[i]) & 0xff
  }
  return sum
}

function stableSalt(value) {
  const input = `${SECRET_KEY}:${value}`
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash & 0xff
}

export function encryptId(id) {
  if (id === null || id === undefined) return ''
  const strId = String(id).trim()
  if (!strId) return ''
  if (strId === 'default') return 'default'
  if (strId.startsWith(PREFIX)) return strId

  try {
    const rawBytes = stringToBytes(strId)
    const salt = stableSalt(strId)
    const checksum = computeChecksum(rawBytes)
    const keystream = generateKeystream(SECRET_KEY, salt, rawBytes.length)

    const cipherBytes = new Uint8Array(rawBytes.length)
    for (let i = 0; i < rawBytes.length; i++) {
      cipherBytes[i] = (rawBytes[i] ^ keystream[i]) & 0xff
    }

    const packed = new Uint8Array(2 + cipherBytes.length)
    packed[0] = salt
    packed[1] = checksum
    packed.set(cipherBytes, 2)

    return `${PREFIX}${bytesToBase64Url(packed)}`
  } catch {
    return strId
  }
}

async function fetchCategories() {
  try {
    console.log('Fetching categories from API...')
    const res = await fetch(`${API_BASE}/api/Categories?lang=1`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    return Array.isArray(data) ? data : []
  } catch (err) {
    console.error('Failed to fetch categories:', err.message)
    return []
  }
}

async function fetchAllProducts() {
  console.log('Fetching products from API...')
  const allProducts = []
  const seenIds = new Set()
  let page = 1
  const pageSize = 100

  while (true) {
    try {
      const url = `${API_BASE}/api/Products/search-product?page=${page}&pageSize=${pageSize}`
      const res = await fetch(url)
      if (!res.ok) {
        console.warn(`Page ${page} failed with HTTP ${res.status}`)
        break
      }
      const items = await res.json()
      if (!Array.isArray(items) || items.length === 0) break

      for (const item of items) {
        const id = item.productId || item.id
        if (id && !seenIds.has(id)) {
          seenIds.add(id)
          allProducts.push(item)
        }
      }

      process.stdout.write(`\rFetched ${allProducts.length} unique products (page ${page})...`)

      if (items.length < pageSize) break
      page++
    } catch (err) {
      console.error(`\nError fetching page ${page}:`, err.message)
      break
    }
  }

  console.log(`\nCompleted fetching ${allProducts.length} products.`)
  return allProducts
}

async function fetchAllArticles() {
  try {
    console.log('Fetching articles from API...')
    const res = await fetch(`${API_BASE}/api/Articles?PageSize=100`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const items = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : [])
    console.log(`Fetched ${items.length} articles.`)
    return items
  } catch (err) {
    console.error('Failed to fetch articles:', err.message)
    return []
  }
}

async function fetchArticleTags() {
  try {
    console.log('Fetching article tags from API...')
    const res = await fetch(`${API_BASE}/api/Articles/tags`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    const items = Array.isArray(data) ? data : []
    console.log(`Fetched ${items.length} article tags.`)
    return items
  } catch (err) {
    console.error('Failed to fetch article tags:', err.message)
    return []
  }
}

function escapeXml(unsafe) {
  return String(unsafe).replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '&': return '&amp;'
      case '\'': return '&apos;'
      case '"': return '&quot;'
      default: return c
    }
  })
}

async function buildSitemap() {
  const today = new Date().toISOString().split('T')[0]
  const urls = []

  // Static high-priority pages
  urls.push({
    loc: `${SITE_URL}/`,
    lastmod: today,
    changefreq: 'daily',
    priority: '1.0',
  })
  urls.push({
    loc: `${SITE_URL}/products`,
    lastmod: today,
    changefreq: 'daily',
    priority: '0.9',
  })
  urls.push({
    loc: `${SITE_URL}/categories`,
    lastmod: today,
    changefreq: 'weekly',
    priority: '0.9',
  })
  urls.push({
    loc: `${SITE_URL}/offers`,
    lastmod: today,
    changefreq: 'daily',
    priority: '0.8',
  })
  urls.push({
    loc: `${SITE_URL}/vendors`,
    lastmod: today,
    changefreq: 'weekly',
    priority: '0.7',
  })
  urls.push({
    loc: `${SITE_URL}/articles`,
    lastmod: today,
    changefreq: 'daily',
    priority: '0.9',
  })
  urls.push({
    loc: `${SITE_URL}/privacy-policy`,
    lastmod: today,
    changefreq: 'monthly',
    priority: '0.3',
  })
  urls.push({
    loc: `${SITE_URL}/terms-and-conditions`,
    lastmod: today,
    changefreq: 'monthly',
    priority: '0.3',
  })
  urls.push({
    loc: `${SITE_URL}/refund-policy`,
    lastmod: today,
    changefreq: 'monthly',
    priority: '0.3',
  })

  // Categories
  const categories = await fetchCategories()
  for (const cat of categories) {
    const catId = cat.id || cat.categoryId
    if (!catId) continue
    const encCatId = encryptId(catId)
    urls.push({
      loc: `${SITE_URL}/categories/${encCatId}`,
      lastmod: today,
      changefreq: 'weekly',
      priority: '0.8',
    })
  }

  // Products
  const products = await fetchAllProducts()
  for (const product of products) {
    const prodId = product.productId || product.id
    if (!prodId) continue
    const encProdId = encryptId(prodId)
    const invId = product.inventoryId || product.inventoryUserId
    const encInvId = invId ? encryptId(invId) : 'default'

    urls.push({
      loc: `${SITE_URL}/categories/inventory/${encInvId}/product/${encProdId}`,
      lastmod: today,
      changefreq: 'weekly',
      priority: '0.8',
    })
  }

  // Articles
  const articles = await fetchAllArticles()
  for (const article of articles) {
    if (!article?.id) continue
    const lastmod = article.publishedAt ? String(article.publishedAt).split('T')[0] : today
    urls.push({
      loc: `${SITE_URL}/articles/${article.id}`,
      lastmod,
      changefreq: 'weekly',
      priority: '0.8',
    })
  }

  // Article Tags
  const tags = await fetchArticleTags()
  for (const tag of tags) {
    if (!tag?.slug) continue
    urls.push({
      loc: `${SITE_URL}/articles?tag=${encodeURIComponent(tag.slug)}`,
      lastmod: today,
      changefreq: 'weekly',
      priority: '0.7',
    })
  }

  const xmlEntries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
    )
    .join('\n')

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlEntries}
</urlset>
`

  writeFileSync(PUBLIC_SITEMAP, xml, 'utf-8')
  console.log(`Saved ${urls.length} URLs to: ${PUBLIC_SITEMAP}`)

  if (existsSync(resolve(ROOT_DIR, 'dist'))) {
    writeFileSync(DIST_SITEMAP, xml, 'utf-8')
    console.log(`Saved ${urls.length} URLs to: ${DIST_SITEMAP}`)
  }
}

buildSitemap().then(() => {
  console.log('Sitemap generation complete!')
}).catch((err) => {
  console.error('Fatal error during sitemap generation:', err)
  process.exit(1)
})
