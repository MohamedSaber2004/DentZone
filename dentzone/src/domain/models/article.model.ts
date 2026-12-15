export interface TagDto {
  id: string
  name: string | null
  slug: string | null
}

export interface ArticleListItemDto {
  id: string
  title: string | null
  slug: string | null
  excerpt: string | null
  coverImageUrl: string | null
  coverImageAlt: string | null
  categoryName: string | null
  focusKeyword: string | null
  isPublished: boolean
  publishedAt: string
  viewCount: number
  tags: TagDto[] | null
}

export interface ArticleDetailDto extends ArticleListItemDto {
  content: string | null
  relatedKeywords: string[] | null
  metaTitle: string | null
  metaDescription: string | null
  metaKeywords: string | null
  canonicalUrl: string | null
  createdAt: string
  updatedAt: string | null
  latestArticles: ArticleListItemDto[] | null
  relatedArticles: ArticleListItemDto[] | null
}

export interface PagedArticlesDto {
  items: ArticleListItemDto[] | null
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface ArticlesQuery {
  search?: string
  tag?: string
  category?: string
  includeUnpublished?: boolean
  page?: number
  pageSize?: number
}
