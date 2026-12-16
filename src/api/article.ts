// 文章系统模块 API
import http from './http'
import type { AxiosProgressEvent } from 'axios'
import type {
  ArticleKnowledgeSource,
  Article,
  ImageLibrary,
  ImageLibraryProject,
  ImageLibraryStats,
  ArticleQuery,
  ImageLibraryQuery,
  ArticleForm,
  ArticlePublish,
  ArticleUnpublishResult,
  ArticleLocaleVersion,
  ArticleTranslationFreshness,
  ArticleLocaleStatus,
  PageResult
} from '../types/article'

// 文章管理 API
export const articleManageApi = {
  // 获取文章列表（分页）
  list: (params: ArticleQuery) =>
    http.get<PageResult<Article>>('/articles', { params }),

  // 获取文章详情
  get: (id: number) =>
    http.get<Article>(`/articles/${id}`),

  // 创建文章
  create: (data: ArticleForm) =>
    http.post<Article>('/articles', data),

  // 更新文章
  update: (id: number, data: ArticleForm) =>
    http.put<Article>(`/articles/${id}`, data),

  // 删除文章
  delete: (id: number) =>
    http.delete(`/articles/${id}`),

  // 批量删除
  batchDelete: (ids: number[]) =>
    http.delete('/articles/batch', { data: ids }),

  // 发布文章
  publish: (id: number, data?: ArticlePublish) =>
    http.put<Article>(`/articles/${id}/publish`, data || {}),

  // 撤回发布：内容从门户下架并在发布记录上留下撤回时间
  unpublish: (id: number) =>
    http.post<ArticleUnpublishResult>(`/articles/${id}/unpublish`, {}),

  /**
   * 这一篇有哪几档语言（article_version 一行一档）。
   * 详情页正文摆的是源语言那一版，其余档以前只有这条口读得到、界面上看不见。
   */
  versions: (id: number) =>
    http.get<ArticleLocaleVersion[]>(`/articles/${id}/versions`),

  /**
   * 一次读一批文章的译文状态（文章管理列表的印章与「只看译文过期 / 缺译」用）。
   * 只读、不改任何一行；ids 传空数组时后端回空数组。
   */
  localeStatuses: (ids: number[], tenantId?: number | null) =>
    http.get<ArticleLocaleStatus[]>('/articles/locale-statuses', {
      params: { ids: ids.join(','), tenantId: tenantId ?? undefined }
    }),

  /** 译文是否过期：源稿 updatedAt 比译文 updatedAt 新即过期；详情页与发布前提示共用 */
  translationFreshness: (id: number, tenantId?: number) =>
    http.get<ArticleTranslationFreshness>(`/articles/${id}/translation-freshness`, {
      params: tenantId ? { tenantId } : undefined
    }),

  /** 把这一篇翻译到指定语言（不传 locale 则翻成站点启用语言里除源语言外的全部） */
  translate: (id: number, locale?: string) =>
    http.post<{ articleId: number; targetLocales: string[]; versions: ArticleLocaleVersion[] }>(
      `/articles/${id}/translate`,
      locale ? { locale } : {}
    ),

  /**
   * 这一篇 AI 稿引用了哪几份企业资料（M-P13 走查 #232）。
   * 位次与生成时注入提示词的先后同一口径，界面照 quoteIndex 摆，不再自己排一遍。
   */
  knowledgeSources: (id: number) =>
    http.get<ArticleKnowledgeSource[]>(`/articles/${id}/sources`),

  /**
   * 改某一档语言的标题/摘要/正文（Q-P3 定稿 a）。
   * 写的是点名的那一行，不动整篇状态位——发布仍然按整篇走、公开口仍只出源语言。
   */
  updateVersion: (id: number, versionId: number, data: { title?: string; summary?: string; contentMd?: string }) =>
    http.put<ArticleLocaleVersion>(`/articles/${id}/versions/${versionId}`, data)
}

// 素材库 API（Spec-J J3：原「图片库」）
export const imageLibraryApi = {
  // 获取图片列表
  list: (params: ImageLibraryQuery) =>
    http.get<PageResult<ImageLibrary>>('/media', { params }),

  // 搜索图片
  search: (params: ImageLibraryQuery) =>
    http.get<PageResult<ImageLibrary>>('/media', { params }),

  // 获取图片详情
  get: (id: number) =>
    http.get<ImageLibrary>(`/media/${id}`),

  // 真实类别列表（Spec-J：筛选项不再硬编码。系统素材组由服务端排除，这里不抄名单）
  categories: (tenantId?: number) =>
    http.get<{ category: string; count: number }[]>('/media/categories', { params: { tenantId } }),

  // 分类聚合（GEN-17/Q6：旧 /workspace/media/projects 并入素材库）
  projects: (tenantId?: number) =>
    http.get<ImageLibraryProject[]>('/media/projects', { params: { tenantId } }),

  // 类型统计（全档聚合，不是当前页累加）
  stats: (tenantId?: number) =>
    http.get<ImageLibraryStats>('/media/stats', { params: { tenantId } }),

  // 上传图片
  upload: (formData: FormData, onProgress?: (progress: number) => void) =>
    http.post<ImageLibrary>('/media/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent: AxiosProgressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          onProgress(progress)
        }
      }
    }),

  // 批量上传
  uploadBatch: (formData: FormData, onProgress?: (progress: number) => void) =>
    http.post<ImageLibrary[]>('/media/upload-batch', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent: AxiosProgressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          onProgress(progress)
        }
      }
    }),

  // 删除图片
  delete: (id: number, tenantId?: number) =>
    http.delete(`/media/${id}`, { params: { tenantId } }),

  // 批量删除
  batchDelete: (ids: number[], tenantId?: number) =>
    http.delete('/media/batch', { data: ids, params: { tenantId } })
}

export default {
  article: articleManageApi,
  image: imageLibraryApi
}
