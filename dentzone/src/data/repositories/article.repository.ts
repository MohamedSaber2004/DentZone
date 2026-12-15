import type { IArticleRepository } from '../../domain/ports/article.repository'
import type {
  ArticleDetailDto,
  ArticleListItemDto,
  ArticlesQuery,
  PagedArticlesDto,
  TagDto,
} from '../../domain/models/article.model'
import { ARTICLES } from '../../config/api.config'
import type { HttpClient } from '../../infrastructure/http/http-client'

export class ArticleRepository implements IArticleRepository {
  constructor(private readonly http: HttpClient) {}

  getArticles(query?: ArticlesQuery): Promise<PagedArticlesDto> {
    const params = new URLSearchParams()
    if (query?.search) params.set('Search', query.search)
    if (query?.tag) params.set('Tag', query.tag)
    if (query?.category) params.set('Category', query.category)
    if (query?.includeUnpublished !== undefined) {
      params.set('IncludeUnpublished', String(query.includeUnpublished))
    }
    if (query?.page !== undefined) params.set('Page', String(query.page))
    if (query?.pageSize !== undefined) params.set('PageSize', String(query.pageSize))

    const suffix = params.toString()
    const url = `${ARTICLES.LIST}${suffix ? `?${suffix}` : ''}`
    return this.http.get<PagedArticlesDto>(url, { showFeedback: false })
  }

  getLatestArticles(count = 3): Promise<ArticleListItemDto[]> {
    const params = new URLSearchParams({ count: String(count) })
    return this.http.get<ArticleListItemDto[]>(`${ARTICLES.LATEST}?${params.toString()}`, {
      showFeedback: false,
    })
  }

  getTags(): Promise<TagDto[]> {
    return this.http.get<TagDto[]>(ARTICLES.TAGS, { showFeedback: false })
  }

  getArticleById(id: string, trackView = true): Promise<ArticleDetailDto> {
    const params = new URLSearchParams({ trackView: String(trackView) })
    return this.http.get<ArticleDetailDto>(`${ARTICLES.BY_ID(id)}?${params.toString()}`, {
      showFeedback: false,
    })
  }
}
