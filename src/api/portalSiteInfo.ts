import http from './http';

/**
 * 租户侧「网站信息」适配层（Spec-C §6.4 / §7 那张表里 GeoSeoConfigView+GeoSeoCompanyView 并入的那一页，
 * §8 P5 行的验收对象；后端契约 = SiteInfoController，路径 /api/portal/site-info）。
 *
 * 为什么所有形状都收在这一个文件：这一页对的是另一路并行、仍在写的后端（cgBackendP5）。
 * 契约一旦变（DTO 字段名、路径、动词），只需要改这一份，视图不动。视图里也不抄第二份中文词表（I-1）：
 * 字段名、来源标签、可勾选项、状态中文一律来自这里读回的接口，取不到就露原码，绝不本地编一份。
 *
 * 观察自后端的真实端点（http 实例 baseURL 已是 /api，这里不再写 /api 前缀）：
 * - GET    /portal/site-info?siteId=            → SiteInfoView（每项当前值 + 是谁写的 + 能不能改）
 * - GET    /portal/site-info/fields             → { key: 中文名 }
 * - GET    /portal/site-info/change-sources     → { key: 中文标签 }（ai_brief_seo→AI 生成、tenant_edit→人工修改）
 * - GET    /portal/site-info/crawler-options    → [{ id, userAgent, vendor, label }]（表单初始化，不含允许状态）
 * - PUT    /portal/site-info                    body { siteId, fields: { key: FieldPatch } } → SiteInfoView
 * - GET    /portal/site-info/ai-basis?field=    → AiBasisView（这一项能不能补、会用到哪些系统资料）
 * - POST   /portal/site-info/ai-rewrite         body { siteId, fields: [key], instruction, excludedBasis } → RewriteResult
 *   （只出草稿、不写配置；采用时再走 PUT，并带 source=ai_brief_seo 让服务端比对登记表里的草稿原文）
 * - GET    /portal/site-info/pages/seo?siteId=  → 逐页 SEO 只读镜像（租户看得到，写仍只在超管页面搭建）
 */

/** 信息项的 key（后端 SiteInfoFields）；robots 是唯一带结构化形态的那一项 */
export const SITE_INFO_FIELD_KEYS = [
  'robots',
  'llms_summary',
  'geo_citation_summary',
  'geo_citation_summary_en',
  'privacy_notice',
  'privacy_version',
  'llms_txt_template'
] as const;

/** robots 的档位（后端 RobotsTxtPolicy）：勾选集合推导 或 人工覆写原文，一次只认一档 */
export const ROBOTS_MODE_STRUCTURED = 'structured';
export const ROBOTS_MODE_RAW_OVERRIDE = 'raw_override';

/** 「AI 先填好、租户只在不同意时改它」——这一页没有一项是租户必须从零填的（R-4 / §6.4） */
export const SITE_INFO_AI_FIRST_TEXT =
  '下面这些站点信息是 AI 按你的需求单先填好的，你不用从头填——只有不同意时才改它。这一页没有任何一项是「必须你来填」的。';

/** /crawler-options 一行 */
export interface CrawlerOption {
  id: string;
  userAgent: string;
  vendor: string;
  label: string;
}

/** robots.structured.crawlers 一行（比 /crawler-options 多一个 allowed 当前状态） */
export interface CrawlerState extends CrawlerOption {
  allowed: boolean;
}

/** robots 那一项的结构化状态（后端 robotsState） */
export interface RobotsStructured {
  mode: string;
  crawlers: CrawlerState[];
  overrideText: string | null;
  exportedText: string;
  /**
   * 覆写原文「少了哪一段 AI 爬虫」的点名清单（后端 RobotsTxtPolicy.inspectOverride）。
   * 这些不会因为提示拦人（客户有权少勾一家），但必须看得见；结构化档恒为空数组。
   */
  warnings: string[];
  /**
   * 这一份原文「今天再存一次就会被拒」的形状错清单（同一次体检的另一档）。
   * 闸只拦新的贴入、不改历史行，所以库里可能躺着一份改造前就存下的非法原文 ——
   * 界面必须据此改口：有 blocking 时不许再说「不影响保存」。
   */
  blocking?: string[];
}

/** 一个信息项的读回（后端 SiteInfoService.FieldView） */
export interface SiteInfoFieldView {
  key: string;
  label: string;
  editable: boolean;
  /** ai_brief_seo / tenant_edit / null（未记录，不猜） */
  changeSource: string | null;
  /** 后端给的中文标签，含「未记录」这一如实说法 */
  changeSourceLabel: string;
  text: string | null;
  structured?: RobotsStructured | null;
}

/** 整页读回（后端 SiteInfoService.SiteInfoView） */
export interface SiteInfoView {
  tenantId: number | null;
  siteId: number | null;
  siteName: string | null;
  siteStatus: string | null;
  configId: number | null;
  fields: Record<string, SiteInfoFieldView>;
}

/** 一个信息项的写入内容（后端 SiteInfoService.FieldPatch）：robots 用 crawlers/overrideText（二选一），文本项用 text */
export interface FieldPatch {
  crawlers?: string[];
  overrideText?: string;
  text?: string;
  /**
   * 只有采用 AI 草稿时才传 ai_brief_seo：服务端会回查这一项最近一份生成的草稿，
   * 正文对得上才盖上「AI 写的」章，对不上（改过或已重新生成过）直接拒——客户端伪造不了来源。
   * 人工改的内容不传这一格，后端按人工修改记来源。
   */
  source?: string;
}

/** 依据条目（后端 SiteInfoAiService.BasisItem）：id 形如 brief:12 / page:3 / citation:5，勾掉时原样回传 */
export interface AiBasisItem {
  id: string;
  /** 机器码（site / brief / page / article / citation / config），只作分类，不上屏当中文 */
  source: string;
  /** 后端给的中文来源标签，界面只认这一个 */
  sourceLabel: string;
  title: string;
  updatedAt: string;
}

/** 这一项现在能不能补、会用到系统里的哪些资料（后端 basis） */
export interface AiBasisView {
  siteId: number;
  key: string;
  label: string;
  ready: boolean;
  /** ready=false 时的原话：缺什么、去哪里补（如「近 90 天还没有可用的引用监测记录」） */
  blockedReason: string | null;
  basis: AiBasisItem[];
}

/** 一份草稿（后端 AiDraft）：text 只进预览，采用并保存后才写进站点信息 */
export interface AiDraft {
  requestId: number;
  /** 这次外呼的审计行的 id：草稿只登记、不写配置，靠它可追 */
  aiCallLogId: number | null;
  key: string;
  label: string;
  text: string;
  /** 后端给的发布前提（如隐私告知须经人工与法务确认）；不写进正文 */
  warning: string | null;
  basis: AiBasisItem[];
}

/** 「AI 补空项」结果（后端 RewriteResult）：generated=true 只表示出了草稿，geoseo_config 一行都没动 */
export interface RewriteResult {
  requestId: number;
  aiCallLogId: number | null;
  fields: string[];
  generated: boolean;
  drafts: AiDraft[];
  message: string;
}

/** 逐页 SEO 只读镜像一行（后端 pagesSeo 的一行 Map） */
export interface PageSeoRow {
  pageId: number;
  slug: string;
  title: string;
  pageKind: string;
  status: string;
  seoTitle: string | null;
  seoDescription: string | null;
  seoKeywords: string | null;
}

export interface SiteLocaleOption {
  code: string
  label: string
  isDefault: boolean
}

export interface SiteLocaleSettings {
  siteId: number
  siteName: string | null
  defaultLocale: string
  enabledLocales: SiteLocaleOption[]
  availableLocales: Array<{ code: string; label: string }>
}

export const siteInfoApi = {
  read: (siteId?: number | null) =>
    http.get<SiteInfoView>('/portal/site-info', { params: { siteId: siteId ?? undefined } }),

  /** 站点语言设置：默认语言 + 启用语言（中英双语改造，租户可用） */
  locales: (siteId?: number | null) =>
    http.get<SiteLocaleSettings>('/portal/site-info/locales', { params: { siteId: siteId ?? undefined } }),

  updateLocales: (body: { siteId?: number | null; defaultLocale: string; enabledLocales: string[] }) =>
    http.put<SiteLocaleSettings>('/portal/site-info/locales', body),

  /** 信息项词表 key→中文名：界面显示字段名只认这里（I-1，视图不抄第二份） */
  fields: () => http.get<Record<string, string>>('/portal/site-info/fields'),

  /** 来源词表 key→中文标签：那个「AI 生成 / 人工修改」角标只有这一个来源 */
  changeSources: () => http.get<Record<string, string>>('/portal/site-info/change-sources'),

  crawlerOptions: () => http.get<CrawlerOption[]>('/portal/site-info/crawler-options'),

  update: (body: { siteId?: number | null; fields: Record<string, FieldPatch> }) =>
    http.put<SiteInfoView>('/portal/site-info', body),

  /** 「AI 补空项」第一步：这一项能不能补、会用到系统里的哪些资料（field 必填，siteId 可选） */
  aiBasis: (field: string, siteId?: number | null) =>
    http.get<AiBasisView>('/portal/site-info/ai-basis', {
      params: { field, siteId: siteId ?? undefined }
    }),

  /**
   * 「AI 补空项」：从系统里的资料写出草稿，不写站点信息。
   * excludedBasis 是依据面板里被勾掉（不想用）的条目 id；不传等于全部可用资料都用。
   */
  aiRewrite: (body: {
    siteId?: number | null;
    fields: string[];
    instruction?: string | null;
    excludedBasis?: string[];
  }) => http.post<RewriteResult>('/portal/site-info/ai-rewrite', body),

  pagesSeo: (siteId?: number | null) =>
    http.get<PageSeoRow[]>('/portal/site-info/pages/seo', { params: { siteId: siteId ?? undefined } })
};

/**
 * 把读回的 fields 按后端词表顺序摊成数组给界面循环（不依赖 Object.keys 顺序，也不在前端重排语义）。
 * 只认后端给过的 key，多出来的（将来新字段）原样附在尾部，绝不丢弃、也不补一个后端没给过的字段。
 */
export function siteInfoFieldRows(view: SiteInfoView | null): SiteInfoFieldView[] {
  if (!view?.fields) return [];
  const entries = Object.entries(view.fields);
  const byKey = new Map(entries);
  const rows: SiteInfoFieldView[] = [];
  SITE_INFO_FIELD_KEYS.forEach(key => {
    const row = byKey.get(key);
    if (row) rows.push(row);
  });
  entries.forEach(([key, row]) => {
    if (!(SITE_INFO_FIELD_KEYS as readonly string[]).includes(key)) rows.push(row);
  });
  return rows;
}

/**
 * 来源角标的颜色：只按后端那个 ASCII 码上色（颜色是装饰，不是「是谁说的」的说法——说法来自 changeSourceLabel）。
 * 认不出的码一律走默认灰，不猜语义。
 */
export function changeSourceColor(source: string | null | undefined): string {
  if (source === 'ai_brief_seo') return 'blue';
  if (source === 'tenant_edit') return 'orange';
  return 'default';
}
