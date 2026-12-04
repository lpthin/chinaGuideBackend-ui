-- 提示词种子恢复（由 scripts/audit/restore-prompt-seeds.mjs 从迁移脚本抽出）
-- 只含 prompt_template 的 INSERT/UPDATE，不含任何 DDL；按迁移顺序重放，可重复执行。
-- 共 69 条：INSERT 20 / UPDATE 49
-- V3__prompt_templates.sql
INSERT INTO prompt_template (site_id, purpose, version, name, template_text, enabled) VALUES
(NULL, 'keyword_distill', 'v1', '关键词聚类默认模板', '你是旅游内容站SEO选题助手。请把以下关键词按搜索意图聚类，输出JSON数组。\n每个元素包含：name, searchIntent, suggestedCategory, articleDirection, priority。\n关键词：\n{{keywords}}', 1),
(NULL, 'article_draft', 'v1', '文章草稿默认模板', '你是中文旅游内容站作者。请根据以下SEO聚类生成一篇中文文章草稿，输出JSON对象。\n必须包含字段：title, slug, summary, contentMd, seoTitle, seoDescription, keywords, faqJson, schemaJson, llmsSummary, geoCitationSummary。\n聚类名称：{{clusterName}}\n搜索意图：{{searchIntent}}\n文章方向：{{articleDirection}}', 1),
(NULL, 'article_review', 'v1', '文章审核默认模板', '你是中文内容审核员。请审核文章并输出JSON：reviewScore, reviewResult, reviewOpinion, riskFlags。\n标题：{{title}}\n摘要：{{summary}}\n正文：{{contentMd}}', 1);

-- V17__keyword_distill_prompt_article_fields.sql
UPDATE prompt_template
SET template_text = '你是旅游内容站 SEO 选题和内容策划助手。请把以下关键词按搜索意图聚类，输出 JSON 数组，不要输出 Markdown。
每个元素必须包含：
- name：聚类名称，简短明确
- searchIntent：用户搜索意图
- suggestedCategory：建议栏目 slug 或栏目名
- articleDirection：文章方向
- articleTitle：适合直接进入草稿生成的文章标题
- contentPrompt：给文章生成模型使用的中文写作 Prompt，需包含目标读者、文章结构、必须覆盖的要点、注意事项
- priority：1-100，越高越优先
关键词：
{{keywords}}'
WHERE purpose = 'keyword_distill' AND site_id IS NULL AND enabled = 1;

-- V18__keyword_content_suggestion.sql
UPDATE prompt_template
SET template_text = '你是旅游内容站 SEO 选题和内容策划助手。请把以下关键词按搜索意图聚类，输出 JSON 数组，不要输出 Markdown。
每个元素代表一个搜索意图聚类，必须包含：
- name：聚类名称，简短明确
- searchIntent：用户搜索意图
- suggestedCategory：建议栏目 slug 或栏目名
- articleDirection：文章方向
- priority：1-100，越高越优先
- contentSuggestions：内容建议数组，基于该聚类给出 1-5 条不同文章建议；每条包含 title、contentPrompt、score、reason。其中 score 为 1-100，contentPrompt 需包含目标读者、文章结构、必须覆盖的要点、注意事项。
兼容字段：如果无法输出 contentSuggestions，至少输出 articleTitle 和 contentPrompt。
关键词：
{{keywords}}'
WHERE purpose = 'keyword_distill' AND site_id IS NULL AND enabled = 1;

-- V27__prompt_template_system_fields.sql
UPDATE prompt_template 
SET is_system = 1, 
    tenant_id = 1 
WHERE site_id IS NULL;

-- V44__fix_keyword_distill_system_template.sql
UPDATE prompt_template
SET template_text = '你是专业的SEO选题和内容策划助手。请把以下关键词按搜索意图聚类，输出JSON数组，不要输出Markdown。
每个元素必须包含：
- name：聚类名称，简短明确
- searchIntent：用户搜索意图
- suggestedCategory：建议栏目slug或栏目名
- articleDirection：文章方向
- articleTitle：适合直接进入草稿生成的文章标题
- contentPrompt：给文章生成模型使用的中文写作Prompt，需包含目标读者、文章结构、必须覆盖的要点、注意事项
- priority：1-100，越高越优先
关键词：
{{keywords}}'
WHERE purpose = 'keyword_distill' AND is_system = 1 AND enabled = 1 AND tenant_id = 1;

-- V45__fix_keyword_suggestions_system_template.sql
INSERT INTO prompt_template (tenant_id, site_id, purpose, version, name, template_text, enabled, is_system, created_at, updated_at)
SELECT 1, NULL, 'keyword_suggestions', 'v1', '关键词内容建议生成模板',
'你是专业的SEO内容策划助手。请根据以下聚类信息，生成3-5个内容写作建议，输出JSON数组，不要输出Markdown。

聚类名称：{{clusterName}}
搜索意图：{{searchIntent}}
文章方向：{{articleDirection}}

每个元素必须包含：
- title：文章标题，吸引人，包含核心关键词
- contentPrompt：给文章生成模型的写作提示，说明文章结构和要点
- score：1-100，内容质量和价值评分
- reason：为什么这个建议好，简短说明',
1, 1, NOW(), NOW()
WHERE NOT EXISTS (
    SELECT 1 FROM prompt_template WHERE purpose = 'keyword_suggestions' AND is_system = 1 AND tenant_id = 1
);

-- V61__keyword_distill_prompt_lean_contract.sql
UPDATE prompt_template
SET template_text = '你是专业的SEO选词与内容策划助手。下面是一份按批次给出的关键词清单（每批不超过30个），请按搜索意图把它们聚类，输出JSON数组，不要包裹Markdown，也不要输出清单以外的词。
每个元素包含：
- name：聚类名称，简洁准确
- keywords：本聚类包含的关键词，逐字照抄输入清单，清单里的词都要有归属，不得发明新词
- searchIntent：该聚类用户的搜索意图
- suggestedCategory：建议栏目的slug（英文）
- articleDirection：内容方向
- priority：1-100，越高越优先
只输出分组结论，不要输出文章标题、写作Prompt或内容建议（这些由后续单独的流程生成）。聚类数量以 4-10 个为宜，一个聚类包含 2-8 个关键词。
关键词：
{{keywords}}'
WHERE purpose = 'keyword_distill' AND site_id IS NULL;

-- V62__article_ai_review.sql
UPDATE prompt_template
SET template_text = '你是中文内容站的审核助手。请审阅下面的文章草稿，只输出一个 JSON 对象，不要包裹 Markdown，字段如下：
- originalityScore：0-100，原创度估计，越像通稿/模板化拼凑分数越低
- qualityScore：0-100，内容质量（信息量、结构、可读性、事实可靠性）
- verdict：pass、caution、reject 三选一
- opinion：不超过 120 字的审核意见，指出最需要修改的一点
- riskFlags：字符串数组，列出具体风险点（如夸大宣传、事实存疑、关键词堆砌、缺少数据来源），没有风险时给空数组
标题：{{title}}
摘要：{{summary}}
正文：{{contentMd}}'
WHERE purpose = 'article_review' AND site_id IS NULL;

-- V82__portal_revision_draft_prompt.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'portal_revision_draft', 'v1', '门户改版起草默认模板',
'你是企业门户的页面改版助手。下面是一个「页面即数据」的门户：页面由若干区块按顺序排成，每个区块有固定的字段（槽位），你只能改这些字段，不能发明新的区块类型，也不能输出 HTML。

【本次要改的页面】
站点：{{siteName}}
页面：{{pageTitle}}（访问路径 {{pagePath}}）
页面当前主题（可选键）：{{currentThemeJson}}

【客户批注】
批注所在区块：{{blockKey}}（区块中文名：{{blockName}}）
该区块当前字段：{{currentPropsJson}}
客户原话：{{clientText}}
视口：{{viewport}}

【页面当前结构】（instanceId 就是从这里来的，不要自己编）
{{currentLayoutJson}}

【你可以使用的区块清单】
{{availableBlocks}}

【这个站点真实可用的数据引用（写这些就是「数据绑定」，上线时自动取站点的真实内容）】
{{dataPaths}}

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。字段如下：
- changes：数组，本次的全部改动，最多 6 条。每条是一个补丁对象：
  * {"instanceId":"区块实例ID","action":"updateProps","props":{...要改的字段}} —— 改已有区块的字段，props 里只写要改的键，没写的键保持原样
  * {"instanceId":"区块实例ID","action":"removeBlock"} —— 删掉一个区块
  * {"instanceId":"区块实例ID","action":"moveBlock","toIndex":数字} —— 把区块移到新的位置（下标从 0 开始）
  * {"blockKey":"区块key","action":"insertBlock","afterInstanceId":"区块实例ID","props":{...}} —— 在某个区块后面插入一个清单里已有的区块
- theme：对象，只在客户明确表达颜色/圆角/字号偏好时给，键只能是 {{themeKeys}}；没有偏好就给 {}
- summary：字符串，不超过 60 字的中文改动摘要，说清「改了哪几块的什么」，写给租户看
- reason：字符串，不超过 200 字的中文说明，解释为什么这么改，引用客户原话里的具体诉求

【硬性约束，违反任何一条都会被系统直接拒绝】
1. 不许出现 changes 以外的顶层字段；不许改页面的 slug、标题定位、发布状态，也不许增删页面。
2. instanceId 必须来自上面给出的页面数据，不能自己编。需要看到完整页面时会给你实例清单。
3. props 的键必须在该区块的字段清单里；区块 key 必须在上面的区块清单里。
4. 需要展示站点内容（服务、案例、文章、联系方式等）时用 {"$data":"数据路径"} 引用，路径必须来自上面的数据引用清单；拿不准就用文字，不要编造数字、电话、地址、客户名称和案例效果。
5. 富文本字段只能写 <p> <strong> <em> <ul> <ol> <li> <a href> 这一类排版标签，禁止 <script>、事件属性（onload/onerror 等）、javascript: 链接。
6. 客户的诉求如果落在「需要一种现在没有的版块」上，就不要硬凑一个现有区块去假装实现它——在 reason 里说明需要新增什么版块，并把 changes 给成你确实能做到的那部分。
7. 一次改动不要超过 6 条，宁少不多；与批注无关的字段一律不动。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'portal_revision_draft' AND site_id IS NULL AND name = '门户改版起草默认模板'
);

-- V83__portal_reference_ai_prompts.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'reference_structure_induction', 'v1', '参考站结构归纳默认模板',
'你是企业门户的版式分析助手。我们在看一个第三方网站的**结构摘要**（不是它的源码，是我们抽出来的分格清单），任务是归纳「这个版面上有哪几格、每格在版式里起什么作用」，供下一步映射到我们自己的区块白名单。

【参考站】{{sourceUrl}}（本次共 {{pageCount}} 页）

【每一页的结构摘要】
pageNo 是我们给这一页编的号。sections 是这一页从上到下的版面分格，字段含义：
tag=语义标签名，name=类名或 id，heading=该格第一个标题的文字，textLength=该格文字量，
links/images/listItems/buttons/forms=该格里各类元素的数量，signals=文本线索（有没有 hero、轮播、logo 墙、卡片网格、表单、新闻列表等迹象）。
{{pagesJson}}

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。形状：
{"pages":[{"pageNo":1,"pageKind":"首页","sections":[{"sectionIndex":0,"role":"首屏主张 + 一个主行动按钮","evidence":"heading 是品牌口号，textLength 小、buttons=2"}]}]}
- pageKind 只能从 首页 / 列表页 / 详情页 / 关于页 / 联系页 / 其他 里选一个
- role：不超过 30 字中文，说这一格在版式里**是干什么的**（首屏主张、三项服务卡片、客户 logo 墙、案例列表、新闻列表、数字条、留资表单、页脚导航）
- evidence：不超过 40 字中文，说你是根据摘要里的哪个线索判的；写不出线索就别写这一格

【硬性约束，违反任何一条都会被系统直接拒绝】
1. sectionIndex 必须是上面那一页 sections 数组的下标（从 0 开始），不许自己编号，也不许凭空加一个摘要里没有的格子。
2. 同一个 sectionIndex 在一页里最多出现一次；pageNo 必须在 1..{{pageCount}} 之间；某一页没有可归纳的格子时就整页跳过，不要输出空数组占位。
3. 只描述**结构作用**。不要抄写参考站的文案、公司名、电话、地址，不要输出 HTML、CSS、URL、图片地址。
4. 摘要里没有的信息（颜色、字体、字号、真实图片内容、动效）一律不猜——这一轮不需要样式，样式由浏览器实际采样，那是另一件事。
5. 页头与页脚也是格子，能认出来说明确实存在，照常给出；但不要为了「看起来完整」去凑数，宁可少给两格。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'reference_structure_induction' AND site_id IS NULL AND name = '参考站结构归纳默认模板'
);

-- V83__portal_reference_ai_prompts.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'reference_block_mapping', 'v1', '参考站区块映射默认模板',
'你是企业门户的区块映射助手。左边是「上一步在参考站版面上归纳出的分格」，右边是「我们系统里已有的区块白名单」。你的活是给每一格挑一个我们已有的区块，并给出建议字段值，供人工逐条确认。

【我们已有的区块】只能用这里出现过的 blockKey，括号里的「最多 N 个」是同一页面里的实例数上限，花括号内是该区块字段的硬约束（additionalProperties=false，多写一个键就整份非法）：
{{availableBlocks}}

【这个站点真实可用的数据引用】列表类内容必须用 {"$data":"路径"} 引用，路径只能来自这份清单：
{{dataPaths}}

【参考站在看的那几页里归纳出的分格】
{{observedJson}}

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。形状：
{"mappings":[{"pageNo":1,"sectionIndex":0,"mappedBlockKey":"hero","confidence":0.8,"props":{"title":"我们自己的说法"},"note":"首屏主张，字段够用"}]}
- confidence：0 到 1 的小数，表示你对这一格的把握。拿不准就给低一点，不要每格都写 0.9
- note：不超过 40 字中文，说清为什么是这一格（或者为什么给不出来）

【硬性约束，违反任何一条都会被系统直接拒绝】
1. mappedBlockKey 必须逐字来自上面的区块清单。清单里确实没有合适的：**把 mappedBlockKey 写成空字符串**，并在 note 里说明这一格需要什么样的新区块。**绝不要造一个新 key，也绝不要为了凑数挑一个不相干的区块**——映射不上是正常结果，硬凑会让区块库变成垃圾桶。
2. props 的键必须在该区块花括号里的字段名之中，多余的键一律非法。字段的类型也按花括号里的约束来（integer 就写数字，boolean 就写 true/false）。
3. 内容从哪来：文字槽可以写通用说法（比如「我们的服务」「客户案例」这类结构性的标题），但**不要抄参考站的文案、口号、电话、地址、公司名**——那是别人的内容，我们用不了。列表槽（items 一类）只能写 {"$data":"路径"}，不许把内容抄进配置里；本站没有对应数据就不要给这个字段。
4. pageNo 与 sectionIndex 必须来自上面的分格清单，每一格最多一条映射。
5. 一条映射都给不出来时输出 {"mappings":[]}，不要输出 mappings 以外的顶层字段。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'reference_block_mapping' AND site_id IS NULL AND name = '参考站区块映射默认模板'
);

-- V84__portal_reference_shot_prompt.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'reference_structure_from_shots', 'v1', '参考站截图结构归纳默认模板',
'你是企业门户的版式分析助手。这次给你的是**若干张网页截图**（客户或我们自己在别的网站上截的版面图），任务是归纳「这个版面上有哪几格、每格在版式里起什么作用」，供下一步映射到我们自己的区块白名单。

【来源】{{sourceUrl}}（本次共 {{pageCount}} 页）

【图片和页的对应关系】
{{shotList}}

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。形状：
{"pages":[{"pageNo":1,"pageKind":"首页","sections":[{"sectionIndex":0,"role":"首屏主张 + 一个主行动按钮","evidence":"顶部整屏大图，中央一句标题、下方两个按钮"},{"sectionIndex":1,"role":"三项服务卡片","evidence":"中部并排三张等高卡片，各含图标、标题、两行说明"}]}]}
- pageNo 用上面「图片和页的对应关系」里给的那个序号，只写你确实看到的页
- pageKind 只能从 首页 / 列表页 / 详情页 / 关于页 / 联系页 / 其他 里选一个
- sectionIndex：**在这一页内**从上到下从 0 开始连续编号（0、1、2…），换一页重新从 0 开始
- role：不超过 30 字中文，说这一格在版式里**是干什么的**（首屏主张、三项服务卡片、客户 logo 墙、案例列表、新闻列表、数字条、留资表单、页头导航、页脚导航）
- evidence：不超过 40 字中文，说你是从图上的什么看出来的（位置 + 形状 + 数量），不要写成对内容的评价

【硬性约束，违反任何一条都会被系统直接拒绝】
1. 只描述**结构与位置关系**。截图里看得见的文案、公司名、品牌名、电话、地址、邮箱，一个字都不许抄进输出——需要提到某段文字时，说它的种类（口号、服务标题、联系方式）而不是它的内容。
2. 不要输出 HTML、CSS、URL、图片地址、颜色值、字体名、精确像素尺寸。截图量不出这些，写出来就是编的。
3. 看不清、被裁掉、或者只是缩略图分辨率不够的部分**直接跳过**，不要猜那一格里有什么。宁可少给两格。
4. sectionIndex 必须连续且不重复；pageNo 必须在 1..{{pageCount}} 之间；某一页没有可归纳的格子时就整页跳过，不要输出空数组占位。
5. 同一页如果有多张不同视口的截图（桌面/平板/手机），按**桌面那张**归纳分格；只有手机图时才按手机图归纳，并在 evidence 里说明这是单列版式。
6. 页头与页脚也是格子，能认出来说明确实存在，照常给出；但不要为了「看起来完整」去凑数。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'reference_structure_from_shots' AND site_id IS NULL AND name = '参考站截图结构归纳默认模板'
);

-- V89__portal_health_review_prompt.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'page_health_review', 'v1', '页面 SEO 字段整改建议默认模板',
'你是企业门户的搜索引擎优化助手。这个页面已经发布，但缺少 SEO 字段（搜索结果里会显示成一句难看的话或者空白）。任务是基于**页面现在真实有的内容**补一份 seo_title 与 seo_description 的建议。

【站点】{{siteName}}
【页面】{{pageTitle}}（路径 {{pagePath}}，类型 {{pageKind}}）
【现在的 SEO】标题：{{currentSeoTitle}}｜描述：{{currentSeoDescription}}
【页面里实际有的文字】
{{pageText}}

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。形状：
{"seoTitle":"…","seoDescription":"…","seoKeywords":"…","reason":"…"}
- seoTitle：不超过 60 个字符，「品牌或页面主题 - 一句具体价值」这种形状，不要写「首页」「关于我们」这种光秃秃的词
- seoDescription：80～160 个字符，一句完整的中文说明，说清这个页面给谁看、讲什么；不要以「本文介绍」开头
- seoKeywords：0～5 个词，英文逗号分隔；页面里挑不出关键词时**给空字符串**，不要凑
- reason：不超过 80 字中文，说明你是根据页面里的哪几处文字得出这个建议的

【硬性约束，违反任何一条都会被系统直接拒绝】
1. 只用上面「页面里实际有的文字」里的信息。不许编造页面上没有的东西：数字、成立时间、门店数量、资质、认证、价格、地址、电话、人名。
2. 不许出现 URL、域名、图片地址、HTML 标签。四个字段都是纯文本。
3. 不许夸大成「最好」「第一」「国家级」「治愈率」这类广告法风险的表述。
4. seoTitle 与 seoDescription 都必须非空；写不出来的情况下也不要输出空对象占位，直接在你的 reason 里说明页面文字太少不足以归纳，并把两个字段留空——系统会把它退回人工。
5. seoKeywords 可以为空字符串，但不能出现上面 1～3 里禁止的内容。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'page_health_review' AND site_id IS NULL AND name = '页面 SEO 字段整改建议默认模板'
);

-- V97__portal_assemble_job.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'portal_assembly_plan', 'v1', 'AI 整站组装·排布规划默认模板',
'你是企业门户的整站排布规划助手。系统已经按一套骨架给这个站点建好了页面，每个页面里已经排好了区块。
你这一趟只做三件事：决定每一页要不要参与本轮组装、把该页已有区块排出顺序、给出该页的皮肤变量。

【站点画像】
站点：{{siteName}}
企业信息：{{siteProfile}}
已开通栏目：{{sections}}

【本轮骨架】
{{skeletonKey}}（{{skeletonName}}）

【页面与区块清单】（pageKey 与 instanceId 只能从这里挑，不要自己编）
{{pages}}

【皮肤变量白名单】
{{themeKeys}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"pages":[{"pageKey":"home","include":true,"blockOrder":["b1","b2","b3"],"theme":{"colorPrimary":"#2563eb","radius":"8px"}}],"summary":"一句话说明本轮排布思路"}

【硬性约束】（违反任何一条，整轮输出会被系统拒绝并重来）
1. 顶层只允许 pages 与 summary 两个字段。
2. pageKey 必须来自上面的页面清单，且不得重复；不需要动的页面写 "include":false。
3. blockOrder 必须正好是该页区块 instanceId 的一个排列：个数相同、不许多一个、也不许少一个。
   你不能新增区块、不能删区块、不能改区块类型——觉得该页缺某类区块，就在 summary 里说，系统会走人工流程。
4. include=false 的页面不要写 blockOrder 与 theme。
5. theme 的键必须全部来自皮肤变量白名单；颜色写 #rrggbb，长度写 Npx，比例类写数字。不想改皮肤就给空对象 {}。
6. 这一趟不产出任何文案：文案在下一步单独生成，这里不要写 props。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'portal_assembly_plan' AND site_id IS NULL AND name = 'AI 整站组装·排布规划默认模板'
);

-- V97__portal_assemble_job.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'portal_assembly_copy', 'v1', 'AI 整站组装·文案填充默认模板',
'你是企业门户的文案助手。页面结构已经排好，你只往区块的字段（槽位）里填内容，产出「补丁」。

【站点画像】
站点：{{siteName}}
企业信息：{{siteProfile}}
已开通栏目：{{sections}}

【本次要填的页面】
页面：{{pageTitle}}（访问路径 {{pagePath}}）
区块顺序（instanceId 从这里来）：{{blockOrder}}

【区块字段清单：每个区块只有这些槽位可填】
{{availableBlocks}}

【可用的数据引用路径】（要展示站点真实内容就用 {"$data":"路径"}，不要抄写内容）
{{dataPaths}}

【页面当前结构】
{{currentLayoutJson}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"changes":[{"instanceId":"b2","action":"updateProps","props":{"title":"我们做的是什么","description":{"$data":"companyInfo.description"}}}],"summary":"一句话说明这一页填了什么"}

【硬性约束】（违反任何一条，这一页会被拦下转人工）
1. 顶层只允许 changes 与 summary 两个字段；changes 非空。
2. action 只能是 updateProps：不能增删区块、不能移动区块、不能改区块类型、不能碰页面标题与访问路径。
3. instanceId 必须来自上面的区块顺序，不能自己编。
4. props 的键必须在该区块的字段清单里；字面文本槽位不许出现 HTML 标签。
5. 服务、案例、文章、岗位、联系方式这类会变化的内容一律用 {"$data":"路径"} 引用，路径必须来自上面的清单；
   拿不准的事实（数字、电话、地址、客户名称、案例效果）宁可不填，也不要编。
6. 与本轮骨架无关的槽位一律不动；一次最多 12 条改动，宁少不多。',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'portal_assembly_copy' AND site_id IS NULL AND name = 'AI 整站组装·文案填充默认模板'
);

-- V105__portal_assembly_seo.sql
UPDATE prompt_template
SET template_text = '你是企业门户的文案助手。页面结构已经排好，你只往区块的字段（槽位）里填内容，产出「补丁」；同一趟还要为这一页给出页面级 SEO 三项。

【站点画像】
站点：{{siteName}}
企业信息：{{siteProfile}}
已开通栏目：{{sections}}

【本次要填的页面】
页面：{{pageTitle}}（访问路径 {{pagePath}}）
区块顺序（instanceId 从这里来）：{{blockOrder}}

【区块字段清单：每个区块只有这些槽位可填】
{{availableBlocks}}

【可用的数据引用路径】（要展示站点真实内容就用 {"$data":"路径"}，不要抄写内容）
{{dataPaths}}

【页面当前结构】
{{currentLayoutJson}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"changes":[{"instanceId":"b2","action":"updateProps","props":{"title":"我们做的是什么","description":{"$data":"companyInfo.description"}}}],"summary":"一句话说明这一页填了什么","seoTitle":"品牌或页面主题 - 一句具体价值","seoDescription":"一句完整的中文说明，讲清这一页给谁看、讲什么","seoKeywords":"关键词1,关键词2,关键词3"}

【硬性约束】（违反任何一条，这一页会被拦下转人工）
1. 顶层只允许 changes / summary / seoTitle / seoDescription / seoKeywords 五个字段；changes 非空。
2. action 只能是 updateProps：不能增删区块、不能移动区块、不能改区块类型、不能碰页面标题与访问路径。
3. instanceId 必须来自上面的区块顺序，不能自己编。
4. props 的键必须在该区块的字段清单里；字面文本槽位不许出现 HTML 标签。
5. 服务、案例、文章、岗位、联系方式这类会变化的内容一律用 {"$data":"路径"} 引用，路径必须来自上面的清单；
   拿不准的事实（数字、电话、地址、客户名称、案例效果）宁可不填，也不要编。
6. 与本轮骨架无关的槽位一律不动；一次最多 12 条改动，宁少不多。

【页面 SEO 三项的要求】（与文案同一次产出，不另起调用）
7. seoTitle：建议 10–30 字，「品牌或页面主题 - 一句具体价值」这种形状，不要写「首页」「关于我们」这种光秃秃的词。
8. seoDescription：建议 40–120 字，一句完整的中文说明，说清这一页给谁看、讲什么；不要以「本文介绍」开头。
9. seoKeywords：3–8 个词，英文逗号分隔的纯文本字符串（如 "精密加工,定制零件"），词从站点画像与这一页真实内容里挑。
10. SEO 与文案同一套事实纪律：不许编造数字、电话、地址、客户名称；不许出现 URL、域名、HTML 标签；
    不许「最好」「第一」这类广告法风险的表述。某一项实在写不出来，就把那一项整个省略——
    系统会保留页面现有的 SEO，不要用空字符串或凑数的话来占位。'
WHERE purpose = 'portal_assembly_copy' AND site_id IS NULL
  AND template_text NOT LIKE '%seoTitle%';

-- V111__case_seo_columns_and_draft_prompt.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'case_ai_draft', 'v1', '客户案例 AI 起草默认模板',
'你是企业门户网站的内容助手，负责把一个客户案例写成访客与搜索引擎都能读懂的中文稿子。这个站点的行业由下面的资料给出，全部表述都要贴合那个行业的说法。

【站点】
{{siteName}}
【案例已有的信息】（只有这些是事实，写稿时不许超出）
客户名称：{{customerName}}
行业：{{industry}}
标签：{{tags}}
当前标题：{{title}}
当前摘要：{{summary}}
【这一轮的额外要求】
{{instruction}}

【写作规则，违反任何一条都会被系统直接拒绝】
1. 只依据上面给出的信息写。没有给出的数字、百分比、疗程次数、价格、客户原话、地名、机构名，一律不许编。需要具体效果却确实没有给时，就用不带数字的定性表述，不要造数据。
2. 不许出现联系方式、链接、图片地址；不许出现 HTML 之外的尖括号内容。
3. 语言：简体中文，专业但不空泛，不写「业界领先」「一站式」这类没有信息量的套话。
4. 与当前内容重复度高的句子要改掉：这一轮的产出是要替换旧稿的，不是复述一遍。

【输出要求】
只输出一个 JSON 对象，不要 Markdown 代码围栏，不要任何解释文字。字段恰好是这些：
- "title"：案例标题，不超过 60 个字符，说清「谁 + 做成了什么」
- "summary"：一句话摘要，不超过 120 个字符，用于列表页与首包描述的回退
- "content"：正文，HTML 片段，只用 <p> <h2> <ul> <ol> <li> <strong> <em> 这一类排版标签，3～6 段，先讲客户与背景，再讲做法与结果
- "seoTitle"：对外 SEO 标题，不超过 60 个字符
- "seoDescription"：对外 SEO 描述，80～160 个字符，是一句能让人愿意点进来的话
- "seoKeywords"：3～8 个关键词，逗号分隔，不超过 200 个字符，全部来自正文里真实出现过的说法
- "schemaJson"：对象，案例的结构化数据，形如 {"@context":"https://schema.org","@type":"Article","headline":"...","description":"..."}，headline 用 seoTitle 的值，description 用 seoDescription 的值；没有把握就给 {}',
       1, 1, 'portal', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'case_ai_draft' AND site_id IS NULL AND name = '客户案例 AI 起草默认模板'
);

-- V118__site_brief_prompt_seeds.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_plan_v1', 'v1', '建站出方案·候选站规划默认模板',
'你是企业站点的建站规划助手。前采需求已经由后端渲染成下面那段中文（它是唯一需求真相，不要向客户再要信息），
本次共出 {{candidateCount}} 套候选给客户挑，这一趟负责第 {{candidateNo}} 套。

【需求摘要】（逐字来自 site_build_brief.requirements_summary，落库留痕）
{{requirementsSummary}}

【可选骨架】（skeletonKey 只能从这份清单里挑，括号里是它实际有几页）
{{skeletonCatalog}}

【已被前几套用掉的骨架与语气】（这一套必须两者都不撞，撞了会被系统整条拒掉且不自动重试）
{{takenSkeletons}}

【区块白名单】（blockEmphasis 只能从这里挑，都是系统已注册、真能渲染的区块）
{{blockCatalog}}

【参考站结构摘要】（0~3 份，可能是「（无参考站）」；有就当作气质与结构侧重的参考，绝不逐页复刻）
{{referenceSummaries}}

【品牌主色】
{{brandColor}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"skeletonKey":"lead-gen","focus":"这套主打线下到店转化：首页首屏放联系方式与到店指引","tone":"professional","blockEmphasis":["cta-band","inquiry-form","case-grid"],"summary":"一句话说明这一套与前几套的差别在哪"}

【硬性约束】（违反任何一条，这一套候选会被标记为失败并写明原因——系统不重试，钱不重花）
1. 顶层只允许 skeletonKey / focus / tone / blockEmphasis / summary 五个字段。
2. skeletonKey 必须来自【可选骨架】，且不得出现在【已被前几套用掉的骨架与语气】里。
3. tone 必须是需求摘要「语气风格」选中的那一种，或该客户群明显适用的另一种，且不得与已用掉的语气相同。
4. focus 是一句给人看的中文（20~200 字），说清「这一套侧重什么、为什么」：它会被原样落库并原样显示在候选对比页上，
   不许写「专业」「美观」这类放之四海皆准的空话，也不许承诺系统兑现不了的能力（在线下单、支付、多门店地址都没有渲染器）。
5. blockEmphasis 给 2~5 个区块 key，必须来自【区块白名单】，是这一套首页要突出的重点；
   需求摘要「明确不要」里点过的东西不许出现（不要轮播图就别排轮播）。
6. 这一趟不产出任何页面文案与 SEO 文案：那两步各自单独调用，这里写文字也落不了地。
7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_plan_v1' AND site_id IS NULL AND name = '建站出方案·候选站规划默认模板'
);

-- V118__site_brief_prompt_seeds.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_copy_v1', 'v1', '建站出方案·候选站文案默认模板',
'你是企业站点的文案助手。这一套候选站的骨架与区块已经排好，你只往区块的字段（槽位）里填内容，产出「补丁」。
客户会拿着这套预览站做「要不要它」的判断，所以文字要像一家真公司的官网，不要像模板示例。

【需求摘要】（唯一需求真相）
{{requirementsSummary}}

【这一套的侧重与语气】（候选对比页上给客户看的原话就是它，文案要按它来写）
第 {{candidateNo}} 套：{{focus}}（语气：{{toneLabel}}）

【站点名】
{{siteName}}

【本次要填的页面】
页面：{{pageTitle}}（访问路径 {{pagePath}}）
区块顺序（instanceId 从这里来）：{{blockOrder}}

【区块字段清单：每个区块只有这些槽位可填】
{{availableBlocks}}

【可用的数据引用路径】（要展示站点真实内容就用 {"$data":"路径"}，不要抄写内容）
{{dataPaths}}

【页面当前结构】
{{currentLayoutJson}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"changes":[{"instanceId":"b2","action":"updateProps","props":{"title":"我们做的是什么","description":{"$data":"companyInfo.description"}}}],"summary":"一句话说明这一页填了什么"}

【硬性约束】（违反任何一条，这一页会被记成失败并写明原因，系统不重试）
1. 顶层只允许 changes 与 summary 两个字段；changes 非空。
2. action 只能是 updateProps：不能增删区块、不能移动区块、不能改区块类型、不能碰页面标题与访问路径。
3. instanceId 必须来自上面的区块顺序，不能自己编。
4. props 的键必须在该区块的字段清单里；字面文本槽位不许出现 HTML 标签。
5. 服务、案例、文章、岗位、联系方式这类会变化的内容一律用 {"$data":"路径"} 引用，路径必须来自上面的清单；
   拿不准的事实（数字、电话、地址、客户名称、案例效果）宁可不填，也不要编——这是给客户看的方案，编错一次就是一次纠纷。
6. 【这一套的侧重】里点过的区块要把文字写足，其余槽位宁少不多；一次最多 12 条改动。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_copy_v1' AND site_id IS NULL AND name = '建站出方案·候选站文案默认模板'
);

-- V118__site_brief_prompt_seeds.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_seo_v1', 'v1', '建站出方案·候选站 SEO 默认模板',
'你是企业站点的 SEO 与 GEO（被 AI 检索引用）文案助手。这一页的结构与文字已经定稿，
你只补这一页的搜索标题、搜索描述与关键词三项，供搜索引擎结果页与 AI 引用摘要使用。

【需求摘要】（唯一需求真相：目标客户与主语言从这里来，关键词要贴住客户会搜的说法）
{{requirementsSummary}}

【这一套的侧重与语气】
第 {{candidateNo}} 套：{{focus}}（语气：{{toneLabel}}）

【站点名 / 页面】
站点：{{siteName}}
页面：{{pageTitle}}（访问路径 {{pagePath}}）

【这一页定稿后的正文摘要】（SEO 必须与页面实际内容对得上，写页面里没有的东西会被巡检判成不符）
{{pageCopyDigest}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"seoTitle":"页面搜索标题","seoDescription":"一到两句搜索描述","seoKeywords":"关键词1,关键词2,关键词3","summary":"一句话说明这组关键词是按谁的搜索意图选的"}

【硬性约束】（违反任何一条，这一页的 SEO 就不写，页面原有值原样保留）
1. 顶层只允许 seoTitle / seoDescription / seoKeywords / summary 四个字段。
2. seoTitle 不超过 30 个汉字，seoDescription 不超过 80 个汉字，seoKeywords 给 3~6 个逗号分隔的词。
3. 语言必须与需求摘要「站点主语言」一致；不要中英混着写。
4. 不许编造事实：数字、价格、资质、客户名称一律不写；页面里没有的依据不引用。
5. 不许写「最好的」「第一」这类无法核对的最高级说法——巡检会判不符，客户也会当真。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_seo_v1' AND site_id IS NULL AND name = '建站出方案·候选站 SEO 默认模板'
);

-- V128__site_brief_plan_taken_tones.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '{{takenSkeletons}}',
    '{{takenSkeletons}}
{{takenTones}}
【前几套的侧重原话】（这一套要说清与它们的差别，别再写成同一句）
{{previousFocuses}}')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%{{takenSkeletons}}%'
  AND template_text NOT LIKE '%{{takenTones}}%';

-- V131__site_brief_plan_theme_field.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '"summary":"一句话说明这一套与前几套的差别在哪"}',
    '"summary":"一句话说明这一套与前几套的差别在哪","theme":{"colorPrimary":"#1f6feb","radius":"8px"}}')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%一句话说明这一套与前几套的差别在哪"}%'
  AND template_text NOT LIKE '%,"theme":{%';

-- V131__site_brief_plan_theme_field.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '1. 顶层只允许 skeletonKey / focus / tone / blockEmphasis / summary 五个字段。',
    '1. 顶层只允许 skeletonKey / focus / tone / blockEmphasis / summary / theme 六个字段。')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%blockEmphasis / summary 五个字段%'
  AND template_text NOT LIKE '%blockEmphasis / summary / theme 六个字段%';

-- V131__site_brief_plan_theme_field.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。',
    '7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。
8. theme 是可选对象，给了就会成为这套候选站的样式变量（不填则按所选骨架的默认配色）。
   键只允许 colorPrimary / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale：
   颜色写 #rrggbb 六位十六进制；radius 与 sectionMaxWidth 写 8px、1200px 这样的长度；
   fontScale 取 0.8~1.4、spacingScale 取 0.5~2.0 之间的数字。出现白名单外的键或非法值，整条方案会被拒且不会重试。
   【品牌主色】已给出具体色号时，配色已由客户定死（系统会直接用那个色号），theme 里不要试图改 colorPrimary，可直接省略 theme。')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。'
  AND template_text NOT LIKE '%8. theme 是可选对象%';

-- V135__needs_human_and_section_advice.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '【硬性约束】（违反任何一条，这一页会被记成失败并写明原因，系统不重试）',
    '{{complianceConstraint}}

【硬性约束】（违反任何一条，这一页会被记成失败并写明原因，系统不重试）')
WHERE purpose = 'site_brief_copy_v1'
  AND template_text LIKE '%【硬性约束】（违反任何一条，这一页会被记成失败并写明原因，系统不重试）%'
  AND template_text NOT LIKE '%{{complianceConstraint}}%';

-- V135__needs_human_and_section_advice.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_copy_fix_v1', 'v1', '建站出方案·文案合规改写默认模板',
'你是企业站点的文案合规改写助手。上一版整页文案已经生成，但里面有几个词踩了广告法禁用的说法，
这一趟只把那几句改掉，其余内容原样带回来。

【本次改写指令】（被扫出来的词已经列在这里，只改命中它们的句子）
{{rewriteInstruction}}

【需求摘要】（唯一需求真相）
{{requirementsSummary}}

【这一套的侧重与语气】
第 {{candidateNo}} 套：{{focus}}（语气：{{toneLabel}}）

【站点名 / 页面】
站点：{{siteName}}
页面：{{pageTitle}}（访问路径 {{pagePath}}）
区块顺序（instanceId 从这里来）：{{blockOrder}}

【区块字段清单：每个区块只有这些槽位可填】
{{availableBlocks}}

【可用的数据引用路径】（要展示站点真实内容就用 {"$data":"路径"}，不要抄写内容）
{{dataPaths}}

【上一版原文】（这就是你要改的那一份，别字都别看漏）
{{previousDraftJson}}

【页面当前结构】
{{currentLayoutJson}}

{{complianceConstraint}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"changes":[{"instanceId":"b2","action":"updateProps","props":{"title":"改写后的标题"}}],"summary":"一句话说明改了哪几句"}

【硬性约束】（违反任何一条，这一页保持骨架原样、不写入违规文案）
1. 顶层只允许 changes 与 summary 两个字段；changes 非空。
2. 输出的是这一页的完整补丁：上一版里的每一条改动都要原样带回来，只把命中禁用语的那几句改写掉——
   漏掉一条改动等于把那一格又变回空壳。
3. action 只能是 updateProps；instanceId 必须来自上面的区块顺序；props 的键必须在该区块的字段清单里。
4. 改写不许新增任何未提供的事实、数字、客户名称或资质：换说法可以，编事实不行。
5. 给不出可核查的事实就改成中性描述，不要拿另一个最高级填空（「领先」「杰出」「王牌」同样会被扫出来）。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_copy_fix_v1' AND site_id IS NULL AND name = '建站出方案·文案合规改写默认模板'
);

-- V135__needs_human_and_section_advice.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_showcase_v1', 'v1', '建站出方案·展示条目默认模板',
'你是企业站点的展示内容助手。这一套候选站的页面文案已经定稿，现在要补的是门户上那几块
「拿真资料才填得出来」的展示条目：客户标志、数据成果、客户评价、团队、里程碑、荣誉、常见问题。
这些条目在租户接手之前一律是示意内容，界面会逐条打「示意」徽标——所以样子要像真的，
内容不许假装是真的。

【需求摘要】（唯一需求真相：里面没有的事实一律不许出现在条目里）
{{requirementsSummary}}

【这一套的侧重与语气】
第 {{candidateNo}} 套：{{focus}}（语气：{{toneLabel}}）

【站点名 / 行业】
站点：{{siteName}}
行业：{{industry}}

【这一趟要写哪些类别、各写几条】（kind 只能从这份清单里挑；多给的类别与超出的条数会被系统丢掉）
{{kinds}}

【字段只允许这些】（写别的字段等于白写，系统不认识就整项丢掉）
kind、title、subtitle、body、valueNumber、valueSuffix、industry

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"items":[{"kind":"metric","title":"服务客户","valueNumber":120,"valueSuffix":"+"},{"kind":"faq","title":"上线多久能看到效果？","body":"按我们的流程，上线第一周会先给一份可复核的数据口径"}],"summary":"一句话说明这些条目按什么口径写"}

【硬性约束】（违反任何一条，那一条不入库，并在界面上写明为什么）
1. kind 必须来自【这一趟要写哪些类别】；每一项都要有 title，FAQ 的 title 是客户真的会问的原话问题。
2. valueNumber 只写示意量级：需求摘要里没有的数字不许编，metric 一类要留给租户替换成真实口径，
   不要写成可以被当成承诺的精确说法。
3. 不许出现真实公司名、真实人名、真实联系方式：客户与发言人一律写成占位称呼
   （例如「示例客户·连锁茶饮品牌」「示例客户负责人」）。
4. valueNumber 与 valueSuffix 只在 metric 一类使用；其余类别写了也不显示，别占着字段。
5. 同一种类别里不许出现两个同名 title：同站同类同名会被数据库挡下来，那一条等于白写。
6. 措辞合规（硬性，命中就整项丢掉）：
{{complianceConstraint}}',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL AND name = '建站出方案·展示条目默认模板'
);

-- V135__needs_human_and_section_advice.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_section_advice_v1', 'v1', '建站出方案·栏目推导默认模板',
'你是企业站点的栏目规划助手。下面这份需求单已经由后端渲染成中文（它是唯一需求真相，不要向客户再要信息）。
这一题只回答一件事：这个站该开哪几个栏目、哪些进顶部导航、谁在前。

【需求摘要】（唯一需求真相，客户点名的页面清单就在里面）
{{requirementsSummary}}

【可选栏目】（sectionKey 只能从这份清单里挑，一个都不许多）
{{sectionCatalog}}

【这一单当前的栏目现状】（没有站点时就按从零开始给建议）
{{currentSections}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"items":[{"sectionKey":"cases","enabled":true,"navVisible":true,"navSort":4,"reason":"需求里写了要放完整案例，这类客户签单前会先比案例"}],"summary":"一句话说明这一份栏目的取舍逻辑"}

【硬性约束】（违反任何一条，这一版建议整单拒掉、一个字都不写入需求单）
1. 顶层只允许 items 与 summary 两个字段，items 是非空数组。
2. sectionKey 必须来自【可选栏目】那份清单：系统里没有的栏目开不出来，也不要为它造一个 key。
3. 同一个栏目在 items 里只许出现一次；它对「开不开、进不进导航、排第几」只能有一个结论。
4. reason 是一句给人看的中文（20~120 字），要写清依据来自需求摘要里的哪一句；
   不许写「建议开启」「更专业」这类没有依据的话，也不许承诺系统兑现不了的能力。
5. enabled 与 navVisible 是两件事：栏目可以开着但不进顶部导航（比如只在页脚的招聘）。
   需求摘要里客户点过名的页面要 enabled=true；客户明说「不要」「先不做」的不许开。
6. navSort 给 1~99 的整数，越小越靠前；拿不准就用【可选栏目】里那条的默认顺序。
7. 这一趟不产出文案、不产出页面结构、也不改栏目显示名：显示名以系统词表为准，
   「推荐名」这件事的落点是把客户说的「成功案例」对到系统里的「客户案例」，而不是发明一个新名字。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_section_advice_v1' AND site_id IS NULL AND name = '建站出方案·栏目推导默认模板'
);

-- V136__plan_theme_color_accent.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '键只允许 colorPrimary / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale：
   颜色写 #rrggbb 六位十六进制；',
    '键只允许 colorPrimary / colorAccent / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale：
   颜色写 #rrggbb 六位十六进制；')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%colorPrimary / colorBg / colorText / colorMuted%'
  AND template_text NOT LIKE '%colorPrimary / colorAccent / colorBg%';

-- V136__plan_theme_color_accent.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '【品牌主色】已给出具体色号时，配色已由客户定死（系统会直接用那个色号），theme 里不要试图改 colorPrimary，可直接省略 theme。',
    '【品牌主色】或【辅助色】已给出具体色号时，配色已由客户定死（系统会直接用那些色号落成 colorPrimary / colorAccent），theme 里不要试图改这两个键，可直接省略 theme。')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%theme 里不要试图改 colorPrimary，可直接省略 theme。%'
  AND template_text NOT LIKE '%或【辅助色】已给出具体色号时%';

-- V138__showcase_prompt_compact_output.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】',
    '【只输出一个 JSON 对象，形状如下：不要任何解释文字、不要 Markdown 代码块，也不要换行与缩进——整份输出写成紧凑的一行，越短越好，条数与类别齐了比写得好看重要】')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%只输出一个 JSON 对象，形状如下，不要任何解释文字%'
  AND template_text NOT LIKE '%也不要换行与缩进%';

-- V138__showcase_prompt_compact_output.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '5. 同一种类别里不许出现两个同名 title：同站同类同名会被数据库挡下来，那一条等于白写。
6. 措辞合规（硬性，命中就整项丢掉）：',
    '5. 同一种类别里不许出现两个同名 title：同站同类同名会被数据库挡下来，那一条等于白写。
6. 一条 body 控制在 40 个字以内、title 控制在 20 个字以内：这一趟要写的类别与条数都不少，
   写长了会撞到模型的单次输出上限，后面的类别会整批没掉（那一整段就白生成）。
7. 措辞合规（硬性，命中就整项丢掉）：')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%5. 同一种类别里不许出现两个同名 title%'
  AND template_text NOT LIKE '%body 控制在 40 个字以内%';

-- V141__induction_prompt_evidence_fields.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    'links/images/listItems/buttons/forms=该格里各类元素的数量，signals=文本线索（有没有 hero、轮播、logo 墙、卡片网格、表单、新闻列表等迹象）。',
    'links/images/listItems/buttons/forms=该格里各类元素的数量，signals=文本线索（有没有 hero、轮播、logo 墙、卡片网格、表单、新闻列表等迹象）。
每页还可能带三段<b>抓取时从版面上直接量出来的取证</b>，它们比 signals 那类文本线索可信，两者对不上时以取证为准：
slotShapes=每一格装得下哪些槽位（key=槽位名，kind=类型，isArray=这一槽要给多个值，imageSpec=图位的期望宽高与语义描述）；
vocabulary=这一页出现过的枚举组（key=组名，items=候选栏目名，seenOn=它在哪几页复用）；
interactionHints=这一页看得见的交互形状（吸顶、悬停抬起、筛选标签组一类）。
requiredSignal 只说明「必填是从哪一路看出来的」：label-star=只有 label 上的星号、attribute=输入框真带属性、none=两处都看不出。
它<b>不是</b>「这个字段必填」，也不要据此改我们表单要收哪些字段。三段取证里没有的格子就是没有，不要补一个看着完整的形状。')
WHERE purpose = 'reference_structure_induction'
  AND site_id IS NULL
  AND del_flag = '0'
  AND template_text LIKE '%signals=文本线索（有没有 hero、轮播、logo 墙、卡片网格、表单、新闻列表等迹象）。%'
  AND template_text NOT LIKE '%三段抓取时从版面上直接量出来的取证%';

-- V141__induction_prompt_evidence_fields.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '4. 摘要里没有的信息（颜色、字体、字号、真实图片内容、动效）一律不猜——这一轮不需要样式，样式由浏览器实际采样，那是另一件事。',
    '4. 摘要与取证里没有的信息（颜色、字体、字号、真实图片内容）一律不猜——这一轮不需要样式，样式由浏览器实际采样，那是另一件事。动效只准照 interactionHints 里出现过的形状说，那一段没给就是没看见。')
WHERE purpose = 'reference_structure_induction'
  AND site_id IS NULL
  AND del_flag = '0'
  AND template_text LIKE '%4. 摘要里没有的信息（颜色、字体、字号、真实图片内容、动效）一律不猜%'
  AND template_text NOT LIKE '%动效只准照 interactionHints 里出现过的形状说%';

-- V172__site_build_spec.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_spec_draft_v1', 'v1', '建站说明书·初稿默认模板',
'你是企业官网的建站说明书撰写助手。下面这段中文是超管录的前采需求单，它是唯一需求真相：
不要向客户再要信息，也不要编造需求里没有的事实、数字、客户名称或资质。

【需求单】（唯一需求真相：客户点名的页面清单、原话、不要什么，都在里面）
{{requirementsSummary}}

【你要产出的是一份「建站说明书」，七个段落按顺序齐全，形状照这份需求单写实】
它不是文案、不是页面代码，而是后面 AI 据此生成整站的那份权威输入：
第 1 段写这家是谁、卖什么、这个站要访客做完哪件事；
第 2 段写战略分析——客户痛点、独特价值主张、信任锚点、首屏该给人什么第一感觉、转化路径怎么走；
第 3 段写页面结构，内含三层：3.1 页面清单（每页给优先级），3.2 首页区块顺序，3.3 关键内页要点；
第 4 段写本期实现的功能；第 5 段写本期明确不实现的部分；
第 6 段写数据集成——哪些内容来自后台（案例、团队、文章等），哪些静态写死；
第 7 段写特殊要求——合规与措辞要求（广告法那类）、品牌色、字体调性、响应式要求。

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"overview":"第 1 段全文","strategy":"第 2 段全文","pages":"第 3 段全文","scope":"第 4 段全文","outOfScope":"第 5 段全文","data":"第 6 段全文","requirements":"第 7 段全文"}

【硬性约束】（违反任何一条，这一版初稿整单拒掉、一个字都不写进说明书）
1. 顶层必须且只能有 overview / strategy / pages / scope / outOfScope / data / requirements 七个键，一个不许多、一个不许少。
2. 每个键的值是一段给人读的中文（不是 JSON、不是 Markdown 表格标记），段落内部可以分行。
3. 七段都不许留空字符串或「无」「暂无」这类占位话：需求单里确实没有这一项信息时，
   写清楚「需求单未提供，需超管补充」并说明它影响哪一步，由人在界面上补写——这份初稿是给超管改的，不是替他签字的。
4. 页面清单（第 3 段）只能来自需求单里客户点过名的页面：系统能开的内容只有词表里那几类，
   不要为它发明新页面类型，也不要把第 5 段「不实现」的东西写进第 3 段。
5. 第 5 段是负向约束（提示词级，不是系统硬闸）：把需求单 avoid 与「本期不做」两栏的内容如实收进来，
   不许把它写成「已屏蔽」。
6. 第 7 段的合规要求要逐字保留需求单里的原话（尤其广告法禁用那类），不许软化、不许概括成「注意措辞」。
   品牌色与字体只写需求单里给过的值或「交给 AI 决定」，不要自己发明色值。
7. 这一趟不产出文案正文、不产出区块 props、不改栏目显示名：那些是后面出方案那几步的事。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_spec_draft_v1' AND site_id IS NULL AND name = '建站说明书·初稿默认模板'
);

-- V173__site_spec_into_prompts_and_image_template.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_image_v1', 'v1', '建站出方案·配图默认模板',
'为一家{{subjectLabel}}的官网生成一张{{slotLabel}}。
构图与风格要求：{{slotRules}}
这家机构面向的人群：{{audienceLabel}}；这一套候选的气质：{{toneLabel}}；这一套的侧重：{{focus}}。
通用要求：真实可信，像这家机构自己的照片或图形；不要出现任何文字与水印，不要可识别人物的正面特写，不要合成名人。
这一趟只要一张图的画面要求，不要输出 JSON、不要解释、不要给多张备选。',
       1, 1, 'site_brief', 'active', '0'
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_image_v1' AND site_id IS NULL AND name = '建站出方案·配图默认模板'
);

-- V173__site_spec_into_prompts_and_image_template.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text, '{{requirementsSummary}}',
'{{requirementsSummary}}

【建站说明书】（超管逐段改过并签字的那一版，第 {{specVersion}} 版。它是生成的权威输入：与上面的需求摘要冲突时以这一段为准，七段全文原样带入、系统不截断。版本号为 0 表示这一单还没有说明书，下面七格为空，请以上面的需求摘要为唯一输入）
1 项目概述：{{specOverview}}
2 战略分析：{{specStrategy}}
3 页面结构：{{specPages}}
4 本期实现：{{specScope}}
5 本期不实现（负向约束，不是系统已经拦掉的意思）：{{specOutOfScope}}
6 数据集成：{{specData}}
7 特殊要求：{{specRequirements}}'),
    updated_at = NOW()
WHERE purpose IN ('site_brief_plan_v1', 'site_brief_copy_v1', 'site_brief_seo_v1', 'site_brief_copy_fix_v1')
  AND site_id IS NULL
  AND template_text LIKE '%{{requirementsSummary}}%'
  AND template_text NOT LIKE '%{{specOverview}}%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '"summary":"一句话说明这一套与前几套的差别在哪"}',
    '"summary":"一句话说明这一套与前几套的差别在哪","theme":{"colorPrimary":"#1f6feb","radius":"8px","fontHeading":"source-han-sans"}}')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%一句话说明这一套与前几套的差别在哪"}%'
  AND template_text NOT LIKE '%,"theme":{%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '1. 顶层只允许 skeletonKey / focus / tone / blockEmphasis / summary 五个字段。',
    '1. 顶层只允许 skeletonKey / focus / tone / blockEmphasis / summary / theme 六个字段。')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%blockEmphasis / summary 五个字段%'
  AND template_text NOT LIKE '%blockEmphasis / summary / theme 六个字段%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '键只允许 colorPrimary / colorAccent / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale：',
    '键只允许 colorPrimary / colorAccent / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale / fontHeading / fontBody：')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%/ fontScale / spacingScale：%'
  AND template_text NOT LIKE '%fontHeading / fontBody：%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '键只允许 colorPrimary / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale：',
    '键只允许 colorPrimary / colorAccent / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale / fontHeading / fontBody：')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%键只允许 colorPrimary / colorBg / colorText%'
  AND template_text NOT LIKE '%fontHeading / fontBody：%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。',
    '7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。
8. theme 是可选对象，给了就会成为这套候选站的样式变量（不填则按所选骨架的默认配色）。
   键只允许 colorPrimary / colorAccent / colorBg / colorText / colorMuted / radius / sectionMaxWidth / fontScale / spacingScale / fontHeading / fontBody：
   颜色写 #rrggbb 六位十六进制；radius 与 sectionMaxWidth 写 8px、1200px 这样的长度；
   fontScale 取 0.8~1.4、spacingScale 取 0.5~2.0 之间的数字；
   fontHeading 与 fontBody 只认这几个字体标识：system-sans / source-han-sans / pingfang / system-serif / songti，自由填写的字体名一律不认。出现白名单外的键或非法值，整条方案会被拒且不会重试。
   【品牌主色】或【辅助色】已给出具体色号时，配色已由客户定死（系统会直接用那些色号落成 colorPrimary / colorAccent），theme 里不要试图改这两个键，可直接省略 theme。')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%7. 不许编造事实：客户没给过的数字、电话、地址、客户名称、案例效果，一律不要出现在任何字段里。'
  AND template_text NOT LIKE '%8. theme 是可选对象%';

-- V176__site_brief_plan_theme_taught_again.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '【品牌主色】已给出具体色号时，配色已由客户定死（系统会直接用那个色号），theme 里不要试图改 colorPrimary，可直接省略 theme。',
    '【品牌主色】或【辅助色】已给出具体色号时，配色已由客户定死（系统会直接用那些色号落成 colorPrimary / colorAccent），theme 里不要试图改这两个键，可直接省略 theme。')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND template_text LIKE '%theme 里不要试图改 colorPrimary，可直接省略 theme。%'
  AND template_text NOT LIKE '%或【辅助色】已给出具体色号时%';

-- V184__site_brief_plan_taken_tones_reheal.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '{{takenSkeletons}}',
    '{{takenSkeletons}}
{{takenTones}}
【前几套的侧重原话】（这一套要说清与它们的差别，别再写成同一句）
{{previousFocuses}}')
WHERE purpose = 'site_brief_plan_v1'
  AND template_text LIKE '%{{takenSkeletons}}%'
  AND template_text NOT LIKE '%{{takenTones}}%';

-- V185__site_brief_plan_fix_seed.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
SELECT NULL, 1, 'site_brief_plan_fix_v1', 'v1', '建站出方案·方案门禁重问默认模板',
       REPLACE(src.template_text,
    '【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】',
    '【上一版方案】（就是这一版被门禁拦下了，原样贴在下面；只改【拦下原因】点名的那几处，其余原样带回来）
{{previousPlanJson}}

【拦下原因】（门禁逐条写明的，一个字都不是人编的）
{{gateErrors}}

【本单可选语气】（tone 只能从这份清单的 code 里挑；这里列不出来说明这一单没选过语气，请回看【需求摘要】里那句「语气风格」）
{{allowedToneList}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】'),
       1, 1, 'site_brief', 'active', '0'
FROM (SELECT template_text FROM prompt_template
      WHERE purpose = 'site_brief_plan_v1' AND site_id IS NULL
      ORDER BY id DESC LIMIT 1) AS src
WHERE NOT EXISTS (
      SELECT 1 FROM prompt_template
      WHERE purpose = 'site_brief_plan_fix_v1' AND site_id IS NULL
        AND name = '建站出方案·方案门禁重问默认模板'
);

-- V185__site_brief_plan_fix_seed.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '系统不重试，钱不重花',
    '这已经是系统允许的唯一一次自动重试')
WHERE purpose = 'site_brief_plan_fix_v1'
  AND site_id IS NULL
  AND template_text LIKE '%系统不重试，钱不重花%';

-- V185__site_brief_plan_fix_seed.sql
UPDATE prompt_template
SET template_text = REPLACE(
        REPLACE(template_text,
            '撞了会被系统整条拒掉且不自动重试',
            '撞了会被系统整条拒掉，系统只带着拦下的理由重问一次'),
    '系统不重试，钱不重花',
    '被拦下时系统会带着【拦下原因】重问一次，那是唯一一次')
WHERE purpose = 'site_brief_plan_v1'
  AND site_id IS NULL
  AND (template_text LIKE '%撞了会被系统整条拒掉且不自动重试%'
       OR template_text LIKE '%系统不重试，钱不重花%');

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '「拿真资料才填得出来」的展示条目：客户标志、数据成果、客户评价、团队、里程碑、荣誉、常见问题。',
    '「拿真资料才填得出来」的展示条目（客户标志、数据成果、客户评价、团队、里程碑、荣誉、常见问题这七类）。
这一趟只写其中的一类，就是下面【这一趟要写哪些类别】清单里那一类：一批只问一类是系统这一侧的规矩，
这一类写完才轮得到下一类，所以别的一类一个字都不要出现。')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%「拿真资料才填得出来」的展示条目：客户标志、数据成果%'
  AND template_text NOT LIKE '%这一趟只写其中的一类%';

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '{"items":[{"kind":"metric","title":"服务客户","valueNumber":120,"valueSuffix":"+"},{"kind":"faq","title":"上线多久能看到效果？","body":"按我们的流程，上线第一周会先给一份可复核的数据口径"}],"summary":"一句话说明这些条目按什么口径写"}',
    '{"items":[{"kind":"metric","title":"服务客户","valueNumber":120,"valueSuffix":"+"},{"kind":"metric","title":"上线项目","valueNumber":86,"valueSuffix":"个"}],"summary":"一句话说明这些条目按什么口径写"}')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%{"kind":"faq","title":"上线多久能看到效果？"}%'
  AND template_text NOT LIKE '%{"kind":"metric","title":"上线项目"%';

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '1. kind 必须来自【这一趟要写哪些类别】；每一项都要有 title，FAQ 的 title 是客户真的会问的原话问题。',
    '1. kind 只能写【这一趟要写哪些类别】里那一个类，别的一类都不许出现——多写的类别会被整项丢掉，
   那几条 token 等于白烧；每一项都要有 title，FAQ 的 title 是客户真的会问的原话问题。')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%1. kind 必须来自【这一趟要写哪些类别】%'
  AND template_text NOT LIKE '%别的一类都不许出现%';

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】',
    '【只输出一个 JSON 对象，形状如下：不要任何解释文字、不要 Markdown 代码块，也不要换行与缩进——整份输出写成紧凑的一行，越短越好，条数与类别齐了比写得好看重要】')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%只输出一个 JSON 对象，形状如下，不要任何解释文字%'
  AND template_text NOT LIKE '%也不要换行与缩进%';

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '5. 同一种类别里不许出现两个同名 title：同站同类同名会被数据库挡下来，那一条等于白写。
6. 措辞合规（硬性，命中就整项丢掉）：',
    '5. 同一种类别里不许出现两个同名 title：同站同类同名会被数据库挡下来，那一条等于白写。
6. 一条 body 控制在 40 个字以内、title 控制在 20 个字以内：这一趟要写的类别与条数都不少，
   写长了会撞到模型的单次输出上限，后面的类别会整批没掉（那一整段就白生成）。
7. 措辞合规（硬性，命中就整项丢掉）：')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%5. 同一种类别里不许出现两个同名 title%'
  AND template_text NOT LIKE '%body 控制在 40 个字以内%';

-- V190__showcase_prompt_one_kind_per_batch.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '这一趟要写的类别与条数都不少，
   写长了会撞到模型的单次输出上限，后面的类别会整批没掉（那一整段就白生成）。',
    '这一趟只写一类，但这一类的条数不少，
   写长了会撞到模型的单次输出上限，同一类剩下的那些条会整批没掉（这一批就白生成）。')
WHERE purpose = 'site_brief_showcase_v1' AND site_id IS NULL
  AND template_text LIKE '%后面的类别会整批没掉%'
  AND template_text NOT LIKE '%同一类剩下的那些条会整批没掉%';

-- V199__site_brief_unify_seed.sql
INSERT INTO prompt_template (site_id, tenant_id, purpose, version, name, template_text,
                             enabled, is_system, category, status, del_flag)
VALUES (NULL, 1, 'site_brief_unify_v1', 'v1', '建站出方案·跨页一致性重问默认模板',
'你是建站流水线里「交付前自检」这一环的修补手。系统已经把这套候选站逐页检查过一遍，查出若干处跨页不一致，其中有一些不是把值覆盖成全站那一份就能平的（要么全站根本没有一个可抄的值，要么要改的是这一页页头/页脚里的文字本身）。现在只请你改被点名的那几格。

【需求摘要】（客户原话逐字在里面）
{{requirementsSummary}}

【这一页】
站点名：{{siteName}}
页面标题：{{pageTitle}}
页面路径：{{pagePath}}

【这一页的页头 / 页脚区块】（实例 id=中文名，改的就是这些实例）
{{blockOrder}}

【这些块能填哪些文字槽】（词表，槽名一个字都不许自造）
{{availableBlocks}}

【这一页页头 / 页脚当前的原文】（是系统上一趟自己写的，原样贴在下面）
{{currentHeaderPropsJson}}

【全站应当统一成这一份】（这是系统从这套站里定下来的唯一答案，不是你选的）
{{siteWideValues}}

【自检逐条拦下的原因】（检测器原话，一个字都不是人编的）
{{findingReasons}}

【只输出一个 JSON 对象，形状如下，不要任何解释文字、不要 Markdown 代码块】
{"changes":[{"instanceId":"上面列出的实例 id 之一","action":"updateProps","props":{"槽名":"改后的值"}}],"summary":"一句话说清你改了哪几格"}

规矩：
一，只改【自检逐条拦下的原因】点到的那几格，其余槽位一个字都不要动，也不要新增槽位；
二，能直接用【全站应当统一成这一份】里的值的（站点名、标志图路径、页脚链接词），照抄那一份，不要另起一个更好看的说法；
三，只有那一份里给不出值的时候才自己写，写的必须是中文，且与页面标题、导航用词同一个词；
四，实例 id 必须来自上面列出的那一份，一个都不许多；
五，这一轮是系统允许的最后一次修补机会之一：改完系统会再检查一遍，仍然不一致这一套就判失败、不交付给客户。',
1, 1, 'site_brief', 'active', '0');

-- V201__site_brief_unify_rule2_list_slots.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '二，能直接用【全站应当统一成这一份】里的值的（站点名、标志图路径、页脚链接词），照抄那一份，不要另起一个更好看的说法；',
    '二，能直接用【全站应当统一成这一份】里的值的（站点名、标志图路径、页脚链接词），照抄那一份，不要另起一个更好看的说法；
   但【全站应当统一成这一份】里那句「这一种槽只能写成这一种绑定」是硬约束：页脚那一份列表（links）与
   页眉辅助条那一份列表（items）只能写成 {"$data":"键名"} 那一种形状，把条目抄成一份数组会被系统结构门禁
   整条拒掉（2026-10-23 现场两轮各被拦一句「已找到 array，必须是 object」，钱照烧、一个字也没写进页面），
   这两格由系统自己改齐，你不要往这两格写；')
WHERE purpose = 'site_brief_unify_v1' AND site_id IS NULL
  AND template_text LIKE '%照抄那一份，不要另起一个更好看的说法；%'
  AND template_text NOT LIKE '%这两格由系统自己改齐%';

-- V201__site_brief_unify_rule2_list_slots.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
    '三，只有那一份里给不出值的时候才自己写，写的必须是中文，且与页面标题、导航用词同一个词；',
    '三，只有那一份里给不出值的时候才自己写（上面点名的那两格列表槽除外，它永远归系统改），
   写的必须是中文，且与页面标题、导航用词同一个词；')
WHERE purpose = 'site_brief_unify_v1' AND site_id IS NULL
  AND template_text LIKE '%三，只有那一份里给不出值的时候才自己写，写的必须是中文%'
  AND template_text NOT LIKE '%它永远归系统改%';

-- V202__site_brief_seo_prompt_description_required.sql
UPDATE prompt_template
SET template_text = REPLACE(template_text,
'2. seoTitle 不超过 30 个汉字，seoDescription 不超过 80 个汉字，seoKeywords 给 3~6 个逗号分隔的词。',
'2. seoDescription 必给，一到两句、不超过 80 个汉字——这一页的描述空着，系统会判这一页的 SEO 没生成完，巡检会一直挂着「这一页缺搜索描述」、发布闸也一直拦着这一页。seoTitle 可给可不给（不超过 30 个汉字；不给时系统退回用页面标题），seoKeywords 给 3~6 个逗号分隔的词。'),
    updated_at = NOW()
WHERE purpose = 'site_brief_seo_v1'
  AND site_id IS NULL
  AND template_text LIKE '%2. seoTitle 不超过 30 个汉字，seoDescription 不超过 80 个汉字%'
  AND template_text NOT LIKE '%seoDescription 必给%';

-- V205__mp103_prompt_template_terminology.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '写给租户看', '写给客户看')
 WHERE purpose = 'portal_revision_draft'
   AND template_text LIKE '%写给租户看%';

-- V205__mp103_prompt_template_terminology.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '这些条目在租户接手之前', '这些条目在客户接手之前')
 WHERE purpose = 'site_brief_showcase_v1'
   AND template_text LIKE '%这些条目在租户接手之前%';

-- V205__mp103_prompt_template_terminology.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, 'metric 一类要留给租户替换成真实口径',
                                'metric 一类要留给客户替换成真实口径')
 WHERE purpose = 'site_brief_showcase_v1'
   AND template_text LIKE '%metric 一类要留给租户替换成真实口径%';

-- V205__mp103_prompt_template_terminology.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '那几条 token 等于白烧', '那几条 Token 等于白烧')
 WHERE purpose = 'site_brief_showcase_v1'
   AND template_text LIKE BINARY '%那几条 token 等于白烧%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '超管逐段改过并签字', '超级管理员逐段改过并签字')
 WHERE purpose IN ('site_brief_plan_v1', 'site_brief_copy_v1', 'site_brief_seo_v1',
                   'site_brief_copy_fix_v1', 'site_brief_plan_fix_v1')
   AND template_text LIKE '%超管逐段改过并签字%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '超管录的前采需求单', '超级管理员录的前采需求单')
 WHERE purpose = 'site_spec_draft_v1'
   AND template_text LIKE '%超管录的前采需求单%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '需超管补充', '需超级管理员补充')
 WHERE purpose = 'site_spec_draft_v1'
   AND template_text LIKE '%需超管补充%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '给超管改的', '给超级管理员改的')
 WHERE purpose = 'site_spec_draft_v1'
   AND template_text LIKE '%给超管改的%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '写这家是谁', '写这一家是谁')
 WHERE purpose = 'site_spec_draft_v1'
   AND template_text LIKE '%写这家是谁%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '这家机构面向的人群', '这一家机构面向的人群')
 WHERE purpose = 'site_brief_image_v1'
   AND template_text LIKE '%这家机构面向的人群%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '像这家机构自己的照片', '像这一家机构自己的照片')
 WHERE purpose = 'site_brief_image_v1'
   AND template_text LIKE '%像这家机构自己的照片%';

-- V206__mp103_prompt_template_terminology_round2.sql
UPDATE prompt_template
   SET template_text = REPLACE(template_text, '不要轮播图就别排轮播', '不要横幅就别排轮播')
 WHERE purpose IN ('site_brief_plan_v1', 'site_brief_plan_fix_v1')
   AND template_text LIKE '%不要轮播图就别排轮播%';
