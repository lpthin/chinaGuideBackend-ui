import { describe, expect, it } from 'vitest';

/**
 * 「网站信息」这一页的产品纪律源码守卫（Spec-C §6.4 R-4 / §7 / §8 P5；手法照 site-brief-vocabulary.spec.ts）。
 *
 * 要钉死的三件事：
 * 1. I-1：字段中文名、来源角标中文（AI 生成 / 人工修改 / 未记录）一律来自后端词表，视图里不许抄第二份；
 * 2. 界面不许谎报：空项可由 AI 起稿，但生成只出草稿（不写配置），采用并保存才落库，来源章由服务端比对登记原文；
 * 3. 形态不许回到「让用户从零填」：robots 是勾选哪些 AI 爬虫（真相是集合、文本后端推导），
 *    覆写原文是折叠在后面的高级动作，不是页面上第一颗要人填的空。
 */

const scanned = import.meta.glob(
  ['../PortalSiteInfoView.vue', '../../../api/portalSiteInfo.ts'],
  { eager: true, query: '?raw', import: 'default' }
) as Record<string, string>;

const view = Object.entries(scanned).find(([path]) => path.endsWith('PortalSiteInfoView.vue'))?.[1] ?? '';
const adapter = Object.entries(scanned).find(([path]) => path.endsWith('portalSiteInfo.ts'))?.[1] ?? '';

describe('I-1：这一页不抄第二份中文词表', () => {
  it('扫到了视图与适配层两份文件（glob 写错会让这条静默通过）', () => {
    expect(view, '没扫到 PortalSiteInfoView.vue').not.toBe('');
    expect(adapter, '没扫到 portalSiteInfo.ts').not.toBe('');
  });

  it('后端那四个字段中文名没有一个是作为字面量写死在视图里（只显示 field.label）', () => {
    for (const label of ['AI 爬虫授权', '站点摘要（llms.txt 抬头）', 'AI 引用摘要', 'llms.txt 模板']) {
      expect(view, `视图抄了字段名「${label}」`).not.toContain(label);
    }
    // 左栏与屏头都念 title，而 title 只在 labelOf 一处取自 field.label
    expect(view).toMatch(/fieldOf\(key\)\?\.label/);
    expect(view).toMatch(/title: labelOf\(/);
  });

  it('来源角标中文（AI 生成 / 人工修改 / 未记录）只认后端，视图里一个都不出现', () => {
    for (const source of ['AI 生成', '人工修改', '未记录']) {
      expect(view, `视图抄了来源角标「${source}」`).not.toContain(source);
    }
    expect(view).toMatch(/\{\{\s*activeStep\.field\.changeSourceLabel\s*\}\}/);
  });

  it('爬虫项的中文显示来自后端 crawler.label，不自己列厂商名', () => {
    expect(view).toMatch(/\{\{\s*c\.label\s*\}\}/);
  });
});

describe('AI 补空项：只出草稿、确认才保存，来源章由服务端比对', () => {
  it('空着的三项才有入口（生成走 aiRewrite）；采用是唯一写口，且必须带来源码让后端比对登记原文', () => {
    expect(view).toMatch(/AI_DRAFT_KEYS = \['llms_summary', 'geo_citation_summary', 'privacy_notice'\]/);
    expect(view).toMatch(/siteInfoApi\.aiRewrite\(/);
    expect(view).toMatch(/siteInfoApi\.update\(\{[\s\S]*source: 'ai_brief_seo'/);
  });

  it('不能补时不让人瞎点：按钮按 ready 置灰，并把后端原话（缺什么、去哪里补）摆在旁边', () => {
    expect(view).toMatch(/basisReady\(aiFillField\.key\)/);
    expect(view).toMatch(/blockedReason/);
    // 02 的指引落到「经营大盘 → 引用与来源」页签（独立菜单已并入 analytics）
    expect(view).toMatch(/to="\/workspace\/portal\/analytics\?tab=citations"/);
  });

  it('依据可勾掉：被勾掉的条目 id 原样回传成 excludedBasis，前端不自己编资料', () => {
    expect(adapter).toMatch(/excludedBasis\?: string\[\]/);
    expect(adapter).toMatch(/aiBasis:/);
    expect(view).toMatch(/excludedBasis: excluded/);
    expect(view).toMatch(/basisChecked\[item\.id\]/);
  });

  it('generated=false 只报后端原话，不拿空结果覆盖现值', () => {
    expect(view).toMatch(/if \(!result\.generated \|\| !draft\)/);
    expect(view).toMatch(/message\.warning\(result\.message/);
  });

  it('预览把这次变化说清楚：空 → N 字 + 后端给的发布前提 + 「还没保存」', () => {
    expect(view).toMatch(/空 → \{\{ charCount/);
    expect(view).toMatch(/草稿预览 · 还没保存/);
    expect(view).toMatch(/draftByKey\[aiFillField\.key\]\?\.warning/);
  });

  it('这一页仍然没有 message.success / 没有「已重写完成」这种假成功', () => {
    expect(view).not.toMatch(/message\.success\([^)]*(重写|已重写)/);
    expect(view).not.toMatch(/重写完成|已重新生成/);
  });
});

describe('版本号按日期补：同日加序号，只进编辑态', () => {
  it('规则在视图一处：vYYYY.MM.DD；同一天已有（含带序号）就往后排，仍要用户点保存', () => {
    expect(view).toMatch(/function nextVersionByDate/);
    expect(view).toMatch(/Number\(seq\[1\]\) \+ 1/);
    expect(view).toMatch(/按日期补上/);
    expect(view).toMatch(/versionDraft\.value = nextVersionByDate\(\)/);
    // 只填进编辑态，没点保存不动库
    expect(view).toMatch(/versionEditing\.value = true/);
  });
});

describe('形态：AI 先填好、租户只在不同意时改，robots 是勾选不是从零填', () => {
  it('页面顶部原话挂「AI 先填好、这一页没有必须你从零填的项」——文案在适配层一份', () => {
    expect(adapter).toMatch(/SITE_INFO_AI_FIRST_TEXT/);
    expect(view).toMatch(/SITE_INFO_AI_FIRST_TEXT/);
  });

  it('robots 主形态是勾选 AI 爬虫（v-for 走 structured.crawlers），覆写原文是切档后才出现的高级动作', () => {
    expect(view).toMatch(/v-for="c in robotsCrawlers"/);
    expect(view).toMatch(/a-checkbox v-model:checked="crawlerChecked\[c\.id\]"/);
    // 覆写原文输入框只在切到「手工覆写」后才出现，不是页面第一顺位要人填的空
    expect(view).toMatch(/v-if="robotsPane === 'override'"/);
    expect(view).toMatch(/保存爬虫勾选/);
  });

  it('可改文本项默认只读展示 AI 的值，点「修改」才变输入框（改的是产物不是空白格）', () => {
    expect(view).toMatch(/v-if="editingKey !== activeStep\.field\?\.key"/);
    expect(view).toMatch(/activeStep\.field\?\.editable/);
    expect(view).toMatch(/@click="startEdit\(activeStep\.field\)"\s*>\s*修改/);
  });

  it('逐页 SEO 是只读镜像：写口不在这页，页面明说改它要经超管', () => {
    expect(view).toMatch(/siteInfoApi\.pagesSeo\(/);
    expect(view).toMatch(/逐页 SEO（只读）/);
    // 只读镜像的口径已交给机器人：页面只登记 key，正文只在 copy/robot.ts 一处
    expect(view).toMatch(/ROBOT_PAGE_CARDS\['portal\.site-info\.seo'\]/);
  });
});

describe('Spec-Q P3：这一页换成 C 型模板，两类读失败都在屏上有落点', () => {
  /**
   * 改之前这一屏有两发请求，失败都只弹 toast：页面照样摆一份空表，
   * 而逐格「保存」是把空值写回去（Q3 拍的「三态各说各的」拦的就是这个）。
   * 这里不放宽任何旧断言，只把「失败必须在屏上说得出」钉住。
   */
  it('一项一屏：左栏六项目录 + 右栏只摆当前一项 + 底部翻页，页头读数念「AI 已填」', () => {
    expect(view).toMatch(/v-for="step in steps"/);
    expect(view).toMatch(/class="ss-stage"/);
    expect(view).toMatch(/上一项/);
    expect(view).toMatch(/下一项/);
    expect(view).toMatch(/AI 已填/);
  })

  it('页面不再自己写 a-card / a-empty，也不再套 SettingsPage 的分组壳', () => {
    expect(view).not.toMatch(/<SettingsPage/);
    // 页面不再自己写 a-card / a-empty：一项一屏的 stage 归本页，三态块归模板
    expect(view).not.toMatch(/<a-card/);
    expect(view).not.toMatch(/<a-empty/);
  })

  it('站点信息那一发读失败：原话进 readFailed，整块由三态块撤下', () => {
    expect(view).toMatch(/readFailed\.value = `站点信息没读回来：\$\{reason\}`/);
    expect(view).toMatch(/v-else-if="readFailed \|\| notReadNotice"/);
    expect(view).toMatch(/:detail="readFailed \|\| notReadNotice"/);
    // 失败只落屏上这一处：原话进 readFailed 交给三态块撤下整块
    //（27622aa「一次故障只说一次」已删掉重复的 toast，这里跟着钉新口径）
    expect(view).not.toMatch(/加载站点信息失败/);
  })

  it('逐页 SEO 那一发失败单独摆一条，且能只重读这一发', () => {
    expect(view).toMatch(/pagesFailed\.value = `逐页 SEO 没读回来：\$\{reason\}`/);
    expect(view).toMatch(/v-if="pagesFailed"/);
    expect(view).toMatch(/state="error"/);
    expect(view).toMatch(/重新读取这一发/);
  })

  it('后端答了但里面没有站点信息：说「未取到」，不等于「什么都没填」', () => {
    expect(view).toMatch(/const notReadNotice = computed/);
    expect(view).toMatch(/里面没有站点信息/);
    expect(view).toMatch(/v-else-if="readFailed \|\| notReadNotice"/);
  })

  it('站点状态那句中文仍只来自后端词表（换模板时这颗角标差点掉进卡头写死）', () => {
    expect(view).toMatch(/siteStatusText\(view\.siteStatus\)/);
  })
})

describe('Q-P4c：覆写原文的缺口提示要在屏上，不能只留在库里（缺陷 E）', () => {
  it('提示清单只认后端 structured.warnings，前端不自己列该点名的爬虫', () => {
    expect(adapter).toMatch(/warnings:\s*string\[\]/);
    expect(view).toMatch(/robotsStructured\.value\?\.warnings \?\? \[\]/);
    expect(view).toMatch(/v-for="\(warning, index\) in robotsWarnings"/);
  });

  it('缺口提示是非阻断的（明写「不影响保存」），也不许因此变成保存失败的谎报', () => {
    expect(view).toMatch(/不影响保存/);
    expect(view).toMatch(/v-if="robotsWarnings\.length"/);
  });

  // 缺陷 F：闸只拦新的贴入、不改历史行 ⇒ 库里能躺着一份「今天存不回去」的原文，
  // 而同一屏不许对它说「不影响保存」。blocking 那一档必须从后端读出来并单独摆。
  it('读侧的 blocking 也接进来：有它会当场被拒的那一类时单独摆一条，且不再讲「不影响保存」', () => {
    expect(adapter).toMatch(/blocking\?:\s*string\[\]/);
    expect(view).toMatch(/robotsStructured\.value\?\.blocking \?\? \[\]/);
    expect(view).toMatch(/v-if="robotsBlocking\.length"/);
    expect(view).toMatch(/type="error"/);
    expect(view).toMatch(/保存闸会当场拒的/);
    // 「不影响保存」这句只能在没有 blocking 的那一档里出现（三元表达式），不许无条件摆
    expect(view).toMatch(/robotsSaveBlocked \? '这一份现在点保存会先被上面那条拒掉' : '不影响保存'/);
  });

  // 2026-10-04 浏览器现场：这条错误档同时写了 description prop 和 #description 槽，
  // ant-design-vue 里 prop 赢 ⇒ 点名的那一行（Sitemap 相对地址）一个字都没摆出来，
  // 而文案还在说「按下面点名的那一行改」——指着一份界面上不存在的清单。
  it('错误档点名的那一处必须真渲染出来：说明句和清单一起走 #description 槽，不许再挂 description prop', () => {
    const block = view.slice(view.indexOf('v-if="robotsBlocking.length"'), view.indexOf('v-if="robotsWarnings.length"'));
    expect(block).toMatch(/<template #description>/);
    expect(block).toMatch(/li v-for="\(issue, index\) in robotsBlocking"/);
    expect(block).not.toMatch(/\ndescription=/);
  });

  it('覆写框一开始就把「Sitemap 要写完整地址」说在前面——相对地址会被后端拒，不能等报错才知道', () => {
    expect(view).toMatch(/Sitemap 那行请写 https:\/\/ 开头的完整地址/);
    expect(view).toMatch(/\{sitemap\}/);
  });
});
