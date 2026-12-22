/**
 * 门户前端的界面文案（空态 / 加载 / 翻页 / 筛选这类「不属于内容」的字）。
 *
 * <p>为什么单独一份：内容是客户与 AI 写的（站点语言由生成链保证），但这些界面字写死在组件里，
 * 于是英文站上会出现「还没有发布新闻」「上一页」这种中文残留（第 2 轮候选站实测）。
 * 站点主语言从公开壳 {@code shell.locale} 来，这里只做「同一句话的两种说法」，不做整站翻译。</p>
 *
 * <p>默认回中文：历史站点与画廊演示壳没有 locale，行为与改造前逐字一致。</p>
 */
export interface PortalCopy {
  filterAll: string
  filterByCategory: string
  filterByIndustry: string
  newsLoading: string
  newsLoadFailed: string
  newsEmpty: string
  newsEmptyCategory: string
  casesLoading: string
  casesLoadFailed: string
  casesEmpty: string
  casesEmptyIndustry: string
  previousPage: string
  nextPage: string
  pagePosition: (page: number, total: number) => string
  contactPhone: string
  contactEmail: string
  contactAddress: string
  /* 文章详情页 */
  articleLoading: string
  articleNotFound: string
  articleLoadFailed: string
  backToHome: string
  articleSource: string
  /** 5.1 第 8 项「Last verified」的前缀，日期跟在后面 */
  lastVerified: string
  keyPoints: string
  articleBodyEmpty: string
  previousArticle: string
  nextArticle: string
  articlePreviewNote: string
  /** 详情页包装（Spec §4.4）：面包屑、相关阅读、尾部咨询入口、回顶环 */
  breadcrumbHome: string
  breadcrumbCapabilities: string
  articleRelated: string
  articleCtaTitle: string
  /** 传站点品牌/公司名；没有名字时回落到「联系我们」口径 */
  articleCtaText: (company: string) => string
  articleCtaButton: string
  backToTop: string
  /* 文章底下评论区与点赞 */
  commentsTitle: string
  likeLabel: string
  likedAlready: string
  likeFailed: string
  commentsLoading: string
  commentsLoadFailed: string
  anonymousReader: string
  commentsEmpty: string
  commentsMore: (remaining: number) => string
  commentLoadingMore: string
  commentNickname: string
  commentNicknameHint: string
  commentWebsite: string
  commentLabel: string
  commentRequired: string
  commentSending: string
  commentSubmit: string
  commentScreening: string
  commentMinLength: (min: number) => string
  commentMaxLength: (max: number) => string
  commentSubmitted: string
  commentSubmitFailed: string
  /* 动态页加载与失败（后端报错原文是中文，英文站只念这句本地化文案） */
  pageLoading: string
  pageLoadFailed: string
  /** PUB-08：站点壳服务 503/连不上时说的话——与「这一页不存在」是两件事，不能混用 */
  siteUnavailable: string
  /* 留资表单（inquiry-form 区块）：英文站不再显示中文标签 */
  inquiryWebsite: string
  inquiryName: string
  inquiryPhone: string
  inquiryEmail: string
  inquiryCompany: string
  inquiryBudget: string
  inquiryContent: string
  inquiryBudgetPlaceholder: string
  inquiryBudgetUnavailable: string
  inquirySubmit: string
  inquirySubmitting: string
  inquirySubmitted: string
  inquiryFailed: string
  inquiryRequired: string
  /* 留资隐私告知（Spec v3 §5.6）：站点设置没配正文时用 inquiryPrivacy 兜底；勾选始终必选 */
  inquiryPrivacy: string
  inquiryPrivacyConsent: string
  inquiryPrivacyRequired: string
  /* 语言切换与缺失译文提示 */
  languageSwitch: string
  translationFallback: string
}

const ZH: PortalCopy = {
  filterAll: '全部',
  filterByCategory: '按分类筛选',
  filterByIndustry: '按行业筛选',
  newsLoading: '新闻加载中…',
  newsLoadFailed: '新闻加载失败：',
  newsEmpty: '还没有发布新闻',
  newsEmptyCategory: '这个分类还没有新闻',
  casesLoading: '案例加载中…',
  casesLoadFailed: '案例加载失败：',
  casesEmpty: '还没有发布案例',
  casesEmptyIndustry: '这个行业还没有案例',
  previousPage: '上一页',
  nextPage: '下一页',
  pagePosition: (page, total) => `第 ${page} / ${total} 页`,
  contactPhone: '电话',
  contactEmail: '邮箱',
  contactAddress: '地址',
  articleLoading: '内容加载中…',
  articleNotFound: '这篇文章不存在或已下架',
  articleLoadFailed: '内容加载失败',
  backToHome: '返回站点首页',
  articleSource: '来源：',
  lastVerified: '最后核对：',
  keyPoints: '本文要点',
  articleBodyEmpty: '这篇内容还没有可显示的正文。',
  previousArticle: '上一篇：',
  nextArticle: '下一篇：',
  articlePreviewNote: '这一套方案还在预览阶段，评论与点赞要等它被选定、上线之后才开通。',
  breadcrumbHome: '首页',
  breadcrumbCapabilities: '能力详解',
  articleRelated: '相关阅读',
  articleCtaTitle: '需要进一步帮助？',
  articleCtaText: (company) => (company
    ? `如果你正在处理类似的问题，欢迎联系${company}，说明你的情况，我们会给出具体建议。`
    : '如果你正在处理类似的问题，欢迎联系我们，说明你的情况，我们会给出具体建议。'),
  articleCtaButton: '联系我们',
  backToTop: '回到顶部',
  commentsTitle: '读者评论',
  likeLabel: '赞',
  likedAlready: '你已经点过赞了',
  likeFailed: '点赞没成功，请稍后再试',
  commentsLoading: '评论加载中…',
  commentsLoadFailed: '评论加载失败',
  anonymousReader: '匿名读者',
  commentsEmpty: '还没有评论，来说两句。',
  commentsMore: remaining => `还有 ${remaining} 条，展开看`,
  commentLoadingMore: '加载中…',
  commentNickname: '昵称',
  commentNicknameHint: '不填就显示「匿名读者」。',
  commentWebsite: '网站',
  commentLabel: '评论',
  commentRequired: '必填',
  commentSending: '提交中…',
  commentSubmit: '提交评论',
  commentScreening: '评论内容会先经过检查，再决定要不要站主确认。',
  commentMinLength: min => `评论至少写 ${min} 个字`,
  commentMaxLength: max => `评论不超过 ${max} 个字`,
  commentSubmitted: '已提交，感谢留言',
  commentSubmitFailed: '提交失败，请稍后重试',
  pageLoading: '页面加载中…',
  pageLoadFailed: '页面加载失败',
  siteUnavailable: '站点服务暂时不可用，请稍后重试',
  inquiryWebsite: '网站',
  inquiryName: '姓名',
  inquiryPhone: '电话',
  inquiryEmail: '邮箱',
  inquiryCompany: '公司',
  inquiryBudget: '预算范围',
  inquiryContent: '需求内容',
  inquiryBudgetPlaceholder: '请选择（可跳过）',
  inquiryBudgetUnavailable: '档位暂时取不到，可在留言里说明',
  inquirySubmit: '提交需求',
  inquirySubmitting: '提交中…',
  inquirySubmitted: '已收到，运营会尽快联系你',
  inquiryFailed: '提交失败，请稍后重试',
  inquiryRequired: '必填',
  inquiryPrivacy: '你填写的信息仅用于本次业务联系，不会用于其它用途，也不会提供给无关第三方。',
  inquiryPrivacyConsent: '我已阅读并同意上述隐私说明',
  inquiryPrivacyRequired: '请先勾选同意隐私说明',
  languageSwitch: '语言',
  translationFallback: '这一页暂无当前语言的版本，下面显示的是默认语言内容。'
}

const EN: PortalCopy = {
  filterAll: 'All',
  filterByCategory: 'Filter by category',
  filterByIndustry: 'Filter by industry',
  newsLoading: 'Loading news…',
  newsLoadFailed: 'News failed to load',
  newsEmpty: 'No news published yet',
  newsEmptyCategory: 'No news in this category yet',
  casesLoading: 'Loading case studies…',
  casesLoadFailed: 'Case studies failed to load',
  casesEmpty: 'No case studies published yet',
  casesEmptyIndustry: 'No case studies in this industry yet',
  previousPage: 'Previous',
  nextPage: 'Next',
  pagePosition: (page, total) => `Page ${page} of ${total}`,
  contactPhone: 'Phone',
  contactEmail: 'Email',
  contactAddress: 'Address',
  articleLoading: 'Loading article…',
  articleNotFound: 'This article does not exist or is no longer available',
  articleLoadFailed: 'Article failed to load',
  backToHome: 'Back to home',
  articleSource: 'Source: ',
  lastVerified: 'Last verified: ',
  keyPoints: 'Key takeaways',
  articleBodyEmpty: 'This article has no published body yet.',
  previousArticle: 'Previous: ',
  nextArticle: 'Next: ',
  articlePreviewNote: 'This site is still in preview. Comments and likes open once it is approved and launched.',
  breadcrumbHome: 'Home',
  breadcrumbCapabilities: 'Capabilities',
  articleRelated: 'Related reading',
  articleCtaTitle: 'Need further help?',
  articleCtaText: (company) => (company
    ? `Dealing with something similar? Get in touch with ${company} and tell us your situation — we will give you concrete advice.`
    : 'Dealing with something similar? Get in touch and tell us your situation — we will give you concrete advice.'),
  articleCtaButton: 'Contact us',
  backToTop: 'Back to top',
  commentsTitle: 'Reader comments',
  likeLabel: 'Like',
  likedAlready: 'You already liked this article',
  likeFailed: 'Like failed, please try again later',
  commentsLoading: 'Loading comments…',
  commentsLoadFailed: 'Comments failed to load',
  anonymousReader: 'Anonymous reader',
  commentsEmpty: 'No comments yet — be the first to share your thoughts.',
  commentsMore: remaining => `Show ${remaining} more`,
  commentLoadingMore: 'Loading…',
  commentNickname: 'Nickname',
  commentNicknameHint: 'Leave blank to appear as “Anonymous reader”.',
  commentWebsite: 'Website',
  commentLabel: 'Comment',
  commentRequired: 'Required',
  commentSending: 'Submitting…',
  commentSubmit: 'Post comment',
  commentScreening: 'Comments are screened first, then the site owner decides whether to publish them.',
  commentMinLength: min => `Please write at least ${min} characters`,
  commentMaxLength: max => `Please keep the comment under ${max} characters`,
  commentSubmitted: 'Submitted — thanks for your comment',
  commentSubmitFailed: 'Submission failed, please try again later',
  pageLoading: 'Loading page…',
  pageLoadFailed: 'This page is not available right now. Please try again later.',
  siteUnavailable: 'The site service is temporarily unavailable. Please try again later.',
  inquiryWebsite: 'Website',
  inquiryName: 'Name',
  inquiryPhone: 'Phone',
  inquiryEmail: 'Email',
  inquiryCompany: 'Company',
  inquiryBudget: 'Budget',
  inquiryContent: 'What do you need?',
  inquiryBudgetPlaceholder: 'Select one (optional)',
  inquiryBudgetUnavailable: 'Budget options are unavailable right now; describe it in the message',
  inquirySubmit: 'Send inquiry',
  inquirySubmitting: 'Sending…',
  inquirySubmitted: 'Received — our team will contact you shortly',
  inquiryFailed: 'Submission failed, please try again later',
  inquiryRequired: 'Required',
  inquiryPrivacy: 'The information you provide is used only to contact you about this inquiry. It is not used for other purposes or shared with unrelated third parties.',
  inquiryPrivacyConsent: 'I have read and agree to the privacy notice above',
  inquiryPrivacyRequired: 'Please agree to the privacy notice first',
  languageSwitch: 'Language',
  translationFallback: 'This page has no version in the selected language yet; the default-language content is shown below.'
}

/** 站点主语言是不是英文；其余（含缺失）一律按中文，与改造前一致 */
export function isEnglishLocale(locale: string | null | undefined): boolean {
  return typeof locale === 'string' && locale.trim().toLowerCase().startsWith('en')
}

/** 这一站该用的界面文案 */
export function portalCopy(locale: string | null | undefined): PortalCopy {
  return isEnglishLocale(locale) ? EN : ZH
}

/**
 * 把站点语言写到 {@code <html lang>}：静态 index.html 写的是 zh-CN，
 * 英文站不覆盖的话读屏器与搜索引擎仍按中文理解整页。
 */
export function applyDocumentLocale(locale: string | null | undefined): void {
  if (typeof document === 'undefined') {
    return
  }
  const lang = typeof locale === 'string' && locale.trim() ? locale.trim() : 'zh-CN'
  document.documentElement.setAttribute('lang', lang)
}
