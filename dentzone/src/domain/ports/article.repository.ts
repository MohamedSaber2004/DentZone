import type {
  ArticleDetailDto,
  ArticleListItemDto,
  ArticlesQuery,
  PagedArticlesDto,
  TagDto,
} from '../models/article.model'

export interface IArticleRepository {
  getArticles(query?: ArticlesQuery): Promise<PagedArticlesDto>
  getLatestArticles(count?: number): Promise<ArticleListItemDto[]>
  getTags(): Promise<TagDto[]>
  getArticleById(id: string, trackView?: boolean): Promise<ArticleDetailDto>
}
