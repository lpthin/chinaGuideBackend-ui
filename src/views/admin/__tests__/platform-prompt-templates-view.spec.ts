import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Button } from 'ant-design-vue'
import PromptTemplatesView from '../PromptTemplatesView.vue'
import { platformPromptApi, type PlatformPromptDetail, type PlatformPromptSummary } from '../../../api/platformPrompts'

/**
 * 平台默认提示词页（Spec-M D2 / P1）钉的几件事：
 *
 * 1. 进页面只读两份清单（两条 GET）：正文与覆盖行都等人点了那一份才读；
 * 2. 没有 prompt:template:manage 时一条请求都不发，也不许演成「读失败」或「一份都没有」；
 * 3. 库里缺那一行时，缺的原因用后端原话挂出来，且不摆编辑器（免得把「没迁移」演成「空正文」）；
 * 4. 变量清单只用后端回的那一份：回两个就摆两个，前端不抄建站那一族的清单；
 * 5. 保存前必问一次（这一发影响所有租户），一个字都没改时那颗按钮是灭的；
 * 6. 四道闸的后端原话整条挂出来，正文留在眼前不丢；
 * 7. 建站那一族与其它用途共用一张表：顶部切域只换列与行，不再并排两张表。
 *
 * 挂真实控件：真 Button（读 DOM 的 disabled）、真 textarea（读 DOM 的 value 与 disabled）。
 */

const httpMock = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn()
}))
vi.mock('../../../api/http', () => ({
  default: { get: httpMock.get, post: httpMock.post, put: httpMock.put, patch: vi.fn(), delete: httpMock.delete },
  // 视图在「其它用途」区读失败时会拿它拼后端原话；这里给个最小可用实现
  describeHttpError: (error: any) => (error as { message?: string })?.message || '未知原因'
}))

const authState = vi.hoisted(() => ({
  permissions: ['prompt:template:manage'] as string[],
  superAdmin: true
}))
vi.mock('../../../stores/auth', () => ({
  useAuthStore: () => ({
    hasPermission: (code: string) => authState.permissions.includes(code),
    isSuperAdmin: authState.superAdmin
  })
}))

vi.mock('../../../api/platformPrompts', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../api/platformPrompts')>()
  return { ...actual, platformPromptApi: { list: vi.fn(), detail: vi.fn(), save: vi.fn(), overrides: vi.fn() } }
})

const modalConfirm = vi.hoisted(() => vi.fn())
vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    Modal: { confirm: modalConfirm }
  }
})

const PURPOSES = ['site_spec_draft_v1', 'site_brief_section_advice_v1', 'site_brief_plan_v1',
  'site_brief_copy_v1', 'site_brief_seo_v1', 'site_brief_copy_fix_v1',
  'site_showcase_v1', 'site_brief_image_v1']

function summary(purpose: string, overrides: Partial<PlatformPromptSummary> = {}): PlatformPromptSummary {
  return {
    id: 11,
    purpose,
    title: `后端给的标题 ${purpose}`,
    stage: '出方案第 4 步',
    name: '逐页文案',
    version: 'v1',
    enabled: true,
    isSystem: true,
    updatedAt: '2026-10-09T02:00:00',
    charCount: 7,
    placeholders: ['requirementsSummary', 'nonsense'],
    unknownPlaceholders: ['nonsense'],
    ...overrides
  }
}

function detail(purpose: string, overrides: Partial<PlatformPromptDetail> = {}): PlatformPromptDetail {
  const summaryRow = overrides.summary ?? summary(purpose)
  return {
    templateText: '这一份的正文',
    variables: { requirementsSummary: '需求单那段中文摘要' },
    note: '每页一次。输出契约由后端念。',
    notices: [],
    ...overrides,
    summary: summaryRow
  }
}

const PASS_THROUGH = (name: string) => ({
  name,
  props: ['title', 'label', 'message', 'type', 'description', 'spinning', 'column', 'size', 'gutter', 'span'],
  template: `<div class="${name}-stub"><slot name="title" /><slot name="label" /><slot name="message" /><slot name="description" /><slot /></div>`
})

const TEXTAREA_STUB = {
  name: 'a-textarea',
  props: ['value', 'rows', 'placeholder', 'disabled'],
  emits: ['update:value'],
  template: '<textarea :value="value" :disabled="disabled" @input="$emit(\'update:value\', $event.target.value)"></textarea>'
}

/** 弹窗按 open 挂卸内容：关着的弹窗不该把正文与证据表漏进页面 */
const MODAL_STUB = {
  name: 'a-modal',
  props: ['open', 'title', 'width', 'footer', 'bodyStyle', 'maskClosable', 'centered', 'destroyOnClose'],
  emits: ['cancel', 'update:open'],
  template: `<div v-if="open" class="a-modal-stub">
    <h2 class="modal-title">{{ title }}</h2>
    <slot />
    <slot name="footer" />
  </div>`
}

/** 表格只摆后端回的那些行；#bodyCell 要真跑，否则「站点行读不到」那一格就永远测不到 */
const TABLE_STUB = {
  name: 'a-table',
  props: ['dataSource', 'columns', 'rowKey', 'size', 'pagination'],
  template: `<div class="a-table-stub">
    <div v-for="(record, index) in (dataSource || [])" :key="index" class="table-row">
      <template v-for="column in (columns || [])" :key="column.key">
        <slot name="bodyCell" :column="column" :record="record">{{ record[column.dataIndex] }}</slot>
      </template>
    </div>
  </div>`
}

const INPUT_STUB = {
  name: 'a-input',
  props: ['value', 'disabled', 'size', 'placeholder'],
  emits: ['update:value'],
  template: '<input :value="value" :disabled="disabled" @input="$emit(\'update:value\', $event.target.value)">'
}

/** 「其它用途」这一域行内「编辑 / 删除」套在 a-space 里：空壳 stub 不渲 slot，按钮就整颗消失 */
const SPACE_STUB = {
  name: 'a-space',
  template: '<div class="a-space-stub"><slot /></div>'
}

/** 「其它用途」这一域的「新建 / 编辑」弹窗要靠它选用途：渲成原生 select 才能像用户那样改值 */
const SELECT_STUB = {
  name: 'a-select',
  props: ['value', 'options', 'disabled', 'showSearch', 'placeholder'],
  emits: ['update:value'],
  template: `<select :value="value" :disabled="disabled" @change="$emit('update:value', $event.target.value)">
    <option v-for="option in (options || [])" :key="option.value" :value="option.value">{{ option.label }}</option>
  </select>`
}

function mounted() {
  return mount(PromptTemplatesView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-card': PASS_THROUGH('a-card'),
        'a-alert': PASS_THROUGH('a-alert'),
        'a-spin': PASS_THROUGH('a-spin'),
        'a-tag': PASS_THROUGH('a-tag'),
        'a-descriptions': PASS_THROUGH('a-descriptions'),
        'a-descriptions-item': PASS_THROUGH('a-descriptions-item'),
        'a-row': PASS_THROUGH('a-row'),
        'a-col': PASS_THROUGH('a-col'),
        'a-button': Button,
        'a-textarea': TEXTAREA_STUB,
        'a-table': TABLE_STUB,
        'a-select': SELECT_STUB,
        'a-space': SPACE_STUB,
        'a-input': INPUT_STUB,
        'a-modal': MODAL_STUB
      }
    }
  })
}

function buttons(scope: ParentNode = document.body) {
  return [...scope.querySelectorAll('button')] as HTMLButtonElement[]
}

/** antd 会给两个字的按钮自动插一个空格（「保存」→「保 存」），这里统一抹掉空白再比 */
function plainText(node: { textContent?: string | null }) {
  return (node.textContent || '').replace(/\s+/g, '')
}

function buttonThat(text: string) {
  const needle = text.replace(/\s+/g, '')
  return buttons().find(node => plainText(node).includes(needle))
}

async function click(node: HTMLButtonElement | undefined) {
  expect(node, `界面上应有点得到「${'…'}」的那颗`).toBeTruthy()
  node!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await flushPromises()
}

function bodyText() {
  return document.body.textContent || ''
}

/** 列表某一行的抓手：purpose 只出现在这一行的副标题里，认行不会认到弹窗 */
function listRows() {
  return [...document.querySelectorAll('.prompt-page__list-wrap .table-row')] as HTMLElement[]
}

function listRowThat(purpose: string) {
  return listRows().find(node => (node.textContent || '').includes(purpose))
}

/** 顶部切域条上的按钮：「域标签 + 份数」都在同一颗原生按钮里 */
function scopeTab(label: string) {
  const tabs = [...document.querySelectorAll('.prompt-page__scope-tab')] as HTMLButtonElement[]
  const node = tabs.find(tab => plainText(tab).includes(label))
  expect(node, `顶部应有「${label}」这一域`).toBeTruthy()
  return node!
}

/** 切域不发请求：两批行挂载时已一起读回来，这里只是换「现在看哪一批」 */
async function switchScope(label: string) {
  const node = scopeTab(label)
  node.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await flushPromises()
}

async function openRow(purpose: string) {
  const row = listRowThat(purpose)
  expect(row, `列表里应有 ${purpose} 这一行`).toBeTruthy()
  const action = [...row!.querySelectorAll('button')]
    .find(node => (node.textContent || '').includes('查看 / 编辑'))
  expect(action, `列表行 ${purpose} 应有「查看 / 编辑」`).toBeTruthy()
  action!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await flushPromises()
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
  authState.permissions = ['prompt:template:manage']
  authState.superAdmin = true
  vi.mocked(platformPromptApi.list).mockResolvedValue(PURPOSES.map(purpose => summary(purpose)))
  vi.mocked(platformPromptApi.detail).mockImplementation(async purpose => detail(purpose))
  vi.mocked(platformPromptApi.overrides).mockResolvedValue([])
  vi.mocked(platformPromptApi.save).mockImplementation(async purpose => detail(purpose))
  // 「其它用途」这一域走 /api/admin/prompts（全量分页）；默认空表，具体用例再喂数据
  httpMock.get.mockResolvedValue({ records: [], total: 0 })
  httpMock.post.mockResolvedValue(undefined)
  httpMock.put.mockResolvedValue(undefined)
  httpMock.delete.mockResolvedValue(undefined)
})

describe('进页面只读列表，正文等人点', () => {
  it('挂载只发列表那两条 GET，一份正文都不读', async () => {
    mounted()
    await flushPromises()

    expect(platformPromptApi.list).toHaveBeenCalledTimes(1)
    // 「其它用途」这一域一次拿全（size=200），同样只读清单不读正文
    expect(httpMock.get).toHaveBeenCalledTimes(1)
    expect(httpMock.get).toHaveBeenCalledWith('/admin/prompts', { params: { page: 1, size: 200 } })
    expect(platformPromptApi.detail).not.toHaveBeenCalled()
    expect(platformPromptApi.overrides).not.toHaveBeenCalled()
    expect(platformPromptApi.save).not.toHaveBeenCalled()
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
    expect(bodyText()).toContain('点「查看 / 编辑」才读正文')
  })

  it('清单按后端回的顺序与标题摆出来，界面上一个 purpose 都不自己编', async () => {
    mounted()
    await flushPromises()

    for (const purpose of PURPOSES) {
      expect(bodyText()).toContain(`后端给的标题 ${purpose}`)
    }
    expect(listRows()).toHaveLength(8)
    expect(listRows()[0].textContent).toContain('后端给的标题 site_spec_draft_v1')
  })

  it('点了某一份才读它的正文与覆盖行，两处各一次', async () => {
    mounted()
    await flushPromises()

    await openRow(PURPOSES[3])

    expect(platformPromptApi.detail).toHaveBeenCalledTimes(1)
    expect(platformPromptApi.detail).toHaveBeenCalledWith(PURPOSES[3])
    expect(platformPromptApi.overrides).toHaveBeenCalledWith(PURPOSES[3])
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
  })

  it('没有 prompt:template:manage 时一条请求都不发，也不说成「读失败」或「一份都没有」', async () => {
    authState.permissions = []

    mounted()
    await flushPromises()

    expect(platformPromptApi.list).not.toHaveBeenCalled()
    expect(httpMock.get).not.toHaveBeenCalled()
    expect(bodyText()).toContain('没有 prompt:template:manage')
    expect(bodyText()).not.toContain('清单没读到')
    expect(bodyText()).not.toContain('点「查看 / 编辑」才读正文')
  })
})

describe('库里缺这一行：念缺，不演空正文', () => {
  it('列表行标出「库里没有这一行」，点进去摆的是后端原话而不是编辑器', async () => {
    vi.mocked(platformPromptApi.list).mockResolvedValue([
      summary('site_brief_image_v1', { id: null, enabled: false, charCount: 0 })
    ])
    vi.mocked(platformPromptApi.detail).mockRejectedValue(new Error(
      '配图提示词（purpose=site_brief_image_v1）在提示词表里没有全局默认行：这一步现在读的是系统内置的默认措辞，界面上要补这一份得先走迁移'
    ))

    mounted()
    await flushPromises()
    expect(bodyText()).toContain('库里没有这一行')

    await openRow('site_brief_image_v1')

    expect(bodyText()).toContain('在提示词表里没有全局默认行')
    expect(bodyText()).toContain('先走迁移')
    expect(document.querySelectorAll('textarea')).toHaveLength(0)
    expect(buttonThat('保存这一份')).toBeUndefined()
  })

  it('停用与填不上的位在列表与详情里都点名，两处读的是同一份回包', async () => {
    vi.mocked(platformPromptApi.list).mockResolvedValue([
      summary('site_brief_plan_v1', { enabled: false, unknownPlaceholders: ['brandColorX'] })
    ])
    vi.mocked(platformPromptApi.detail).mockResolvedValue(detail('site_brief_plan_v1', {
      summary: summary('site_brief_plan_v1', { enabled: false, unknownPlaceholders: ['brandColorX'] }),
      notices: ['这一行是停用状态。生成时 render 只读启用的行，所以这一步实际读的不是它']
    }))

    mounted()
    await flushPromises()
    expect(bodyText()).toContain('停用')
    expect(bodyText()).toContain('1 个位填不上')

    await openRow('site_brief_plan_v1')
    expect(bodyText()).toContain('生成时 render 只读启用的行')
  })
})

describe('变量清单只用后端那一份', () => {
  it('后端回两个位就摆两个，前端不把自己记得那份塞进去', async () => {
    vi.mocked(platformPromptApi.detail).mockResolvedValue(detail('site_brief_copy_v1', {
      variables: { requirementsSummary: '需求单那段中文摘要', candidateNo: '第几套（1~3）' }
    }))

    mounted()
    await flushPromises()
    await openRow('site_brief_copy_v1')

    const variableRows = document.querySelectorAll('.prompt-page__variables .table-row')
    expect(variableRows).toHaveLength(2)
    expect(bodyText()).toContain('第几套（1~3）')
    expect(variableRows[0].textContent).toContain('{{requirementsSummary}}')
  })

  it('占着的位里，系统不会填那几个标红；说明来自后端那份 unknownPlaceholders', async () => {
    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    expect(bodyText()).toContain('nonsense')
    expect(bodyText()).toContain('requirementsSummary')
  })
})

describe('保存：改的是全局，先问一次', () => {
  it('一个字都没改时那颗按钮是灭的', async () => {
    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    expect(buttonThat('保存这一份')!.disabled).toBe(true)
  })

  it('改正文后先弹「影响所有租户」那一句，点了确定才发 PUT', async () => {
    const wrapper = mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    await wrapper.find('textarea').setValue('  改后的正文（首尾空格留着）  ')
    const save = buttonThat('保存这一份')
    expect(save!.disabled).toBe(false)
    await click(save)

    expect(modalConfirm).toHaveBeenCalledTimes(1)
    expect(modalConfirm.mock.calls[0][0].content).toContain('每一个客户')
    expect(platformPromptApi.save).not.toHaveBeenCalled()

    await modalConfirm.mock.calls[0][0].onOk()
    await flushPromises()
    expect(platformPromptApi.save).toHaveBeenCalledWith(PURPOSES[0], {
      name: '逐页文案',
      version: 'v1',
      templateText: '  改后的正文（首尾空格留着）  ',
      enabled: true
    })
    expect(buttonThat('保存这一份')!.disabled).toBe(true)
  })

  it('非超管能读不能写：正文框是灭的，保存按不下去，页面上写着为什么', async () => {
    authState.superAdmin = false

    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    expect((document.querySelector('textarea') as HTMLTextAreaElement).disabled).toBe(true)
    expect(buttonThat('保存这一份')!.disabled).toBe(true)
    expect(bodyText()).toContain('不是超级管理员')
    expect(platformPromptApi.save).not.toHaveBeenCalled()
  })

  it('四道闸拦下来时后端原话整条挂出来，正文一个字都不丢', async () => {
    vi.mocked(platformPromptApi.save).mockRejectedValue(new Error(
      '定方案里有系统不会填的占位符：brandColorX。发出去模型看到的就是这串字面量。'
    ))
    const wrapper = mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    await wrapper.find('textarea').setValue('带一个 {{brandColorX}} 的正文')
    await click(buttonThat('保存这一份'))
    await modalConfirm.mock.calls[0][0].onOk()
    await flushPromises()

    const { message } = await import('ant-design-vue')
    const shown = vi.mocked(message.error).mock.calls.map(call => String(call[0])).join('\n')
    expect(shown).toContain('没存进去')
    expect(shown).toContain('系统不会填的占位符：brandColorX')
    expect(shown).not.toContain('保存失败')
    expect((document.querySelector('textarea') as HTMLTextAreaElement).value).toBe('带一个 {{brandColorX}} 的正文')
  })
})

describe('各站盖着这一份的行（只读）', () => {
  it('摆站点名与「填不上的位」，并说明这里只给看', async () => {
    vi.mocked(platformPromptApi.overrides).mockResolvedValue([
      {
        id: 30, siteId: 7, siteName: '纳欣广告', name: '文案覆盖', version: 'v2',
        enabled: true, updatedAt: '2026-10-01', charCount: 120, unknownPlaceholders: ['brandColorX']
      },
      {
        id: 31, siteId: 9, siteName: null, name: '覆盖', version: 'v1',
        enabled: true, updatedAt: null, charCount: 40, unknownPlaceholders: []
      }
    ])

    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    const overrideTable = document.querySelector('.prompt-page__overrides')
    expect(overrideTable, '弹窗里应有站点覆盖行那张表').toBeTruthy()
    expect([...overrideTable!.querySelectorAll('.table-row')]).toHaveLength(2)
    expect(bodyText()).toContain('纳欣广告')
    expect(bodyText()).toContain('站点 #9（站点行读不到）')
    expect(bodyText()).toContain('这里只给看')
    expect(overrideTable!.querySelectorAll('input, textarea')).toHaveLength(0)
  })

  it('一家都没盖时说的是「每一家读的都是全局这一份」', async () => {
    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    expect(bodyText()).toContain('还没有任何站点覆盖这一份')
  })

  it('覆盖行读不到时挂后端原话，不演成「一家都没盖」', async () => {
    vi.mocked(platformPromptApi.overrides).mockRejectedValue(new Error('这一页不管这个 purpose'))

    mounted()
    await flushPromises()
    await openRow(PURPOSES[0])

    expect(bodyText()).toContain('覆盖行没读到')
    expect(bodyText()).not.toContain('还没有任何站点覆盖这一份')
  })
})

/* ══════════════ 2026-12-14 合并入口：切到「其它用途」这一域 ══════════════ */

const OTHER_ROWS: any[] = [
  {
    id: 40, name: '关键词蒸馏模板', purpose: 'keyword_distill', version: 'v2',
    templateText: '关键词正文', enabled: true, updatedAt: '2026-11-01T09:00:00'
  },
  {
    id: 41, name: '旧的文章草稿', purpose: 'article_draft', version: 'v1',
    templateText: '文章正文', enabled: false, updatedAt: '2026-10-02T10:00:00'
  },
  // 建站那一族的行也在这张表里：切到「其它用途」必须把它剔掉，同一行不许占两个域
  {
    id: 42, name: '定方案的旧稿', purpose: 'site_brief_plan_v1', version: 'v1',
    templateText: '建站正文', enabled: true, updatedAt: '2026-10-03T10:00:00'
  }
]

/** 「其它用途」那一域的行：先 switchScope('其它用途')，页面上始终只有一张清单 */
function otherRows() {
  return listRows()
}

function otherRowThat(name: string) {
  return otherRows().find(node => (node.textContent || '').includes(name))
}

describe('「其它用途」这一域：非建站那一族的全局行也在这页改', () => {
  it('页面只有一张表：切域才换行，建站那一族从这一域剔掉', async () => {
    httpMock.get.mockResolvedValue({ records: OTHER_ROWS, total: OTHER_ROWS.length })

    mounted()
    await flushPromises()

    // 默认停在「建站那一族」：只有一份清单，摆的是后端回的那 8 份
    expect(document.querySelectorAll('.prompt-page__list-wrap')).toHaveLength(1)
    expect(listRows()).toHaveLength(8)
    expect(httpMock.get).toHaveBeenCalledTimes(1)

    await switchScope('其它用途')

    expect(otherRows()).toHaveLength(2)
    const otherText = otherRows().map(row => row.textContent || '').join('\n')
    expect(otherText).toContain('关键词蒸馏')
    expect(otherText).toContain('文章草稿')
    expect(otherText).not.toContain('site_brief_plan_v1')
    expect(otherText).not.toContain('定方案的旧稿')
    // 切域只换行：不再多发一条 GET；两个域的份数都摆在切域条上（8 / 2）
    expect(httpMock.get).toHaveBeenCalledTimes(1)
    expect(platformPromptApi.list).toHaveBeenCalledTimes(1)
    expect(plainText(scopeTab('建站那一族'))).toContain('8份')
    expect(plainText(scopeTab('其它用途'))).toContain('2份')

    await switchScope('建站那一族')
    expect(listRows()).toHaveLength(8)
  })

  it('点行内「编辑」改的是那一行：保存发 PUT 到 /admin/prompts/{id}', async () => {
    httpMock.get.mockResolvedValue({ records: OTHER_ROWS, total: OTHER_ROWS.length })
    const wrapper = mounted()
    await flushPromises()
    await switchScope('其它用途')

    const row = otherRowThat('关键词蒸馏模板')
    expect(row, '「其它用途」应有「关键词蒸馏模板」这一行').toBeTruthy()
    const edit = [...row!.querySelectorAll('button')].find(node => plainText(node) === '编辑')
    expect(edit, '这一行应有「编辑」').toBeTruthy()
    edit!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    const textarea = wrapper.find('textarea')
    expect((textarea.element as HTMLTextAreaElement).value).toBe('关键词正文')
    await textarea.setValue('改后的关键词正文')
    await click(buttonThat('保存'))

    expect(httpMock.put).toHaveBeenCalledWith('/admin/prompts/40', expect.objectContaining({
      name: '关键词蒸馏模板',
      purpose: 'keyword_distill',
      templateText: '改后的关键词正文'
    }))
    // 存完重新读一遍清单，不拿本地草稿冒充后端
    expect(httpMock.get).toHaveBeenCalledTimes(2)
  })

  it('「新建模板」三格没填不发请求；填齐后发 POST，值都从表单来', async () => {
    const wrapper = mounted()
    await flushPromises()
    await switchScope('其它用途')

    await click(buttonThat('新建模板'))
    await click(buttonThat('保存'))
    expect(httpMock.post).not.toHaveBeenCalled()

    const inputs = [...document.querySelectorAll('.a-modal-stub input')] as HTMLInputElement[]
    inputs[0].value = '新的文章草稿'
    inputs[0].dispatchEvent(new Event('input'))
    const selects = [...document.querySelectorAll('.a-modal-stub select')] as HTMLSelectElement[]
    selects[0].value = 'article_draft'
    selects[0].dispatchEvent(new Event('change'))
    await wrapper.find('textarea').setValue('新写的正文')
    await flushPromises()
    await click(buttonThat('保存'))

    expect(httpMock.post).toHaveBeenCalledWith('/admin/prompts', expect.objectContaining({
      name: '新的文章草稿',
      purpose: 'article_draft',
      templateText: '新写的正文'
    }))
  })

  it('删除是不可逆写入：先问一次（危险按钮），点确定才发 DELETE', async () => {
    httpMock.get.mockResolvedValue({ records: OTHER_ROWS, total: OTHER_ROWS.length })
    mounted()
    await flushPromises()
    await switchScope('其它用途')

    const row = otherRowThat('旧的文章草稿')
    expect(row, '「其它用途」应有「旧的文章草稿」这一行').toBeTruthy()
    const del = [...row!.querySelectorAll('button')].find(node => plainText(node) === '删除')
    expect(del, '这一行应有「删除」').toBeTruthy()
    del!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(modalConfirm).toHaveBeenCalledTimes(1)
    expect(modalConfirm.mock.calls[0][0].okButtonProps).toEqual({ danger: true })
    expect(httpMock.delete).not.toHaveBeenCalled()

    await modalConfirm.mock.calls[0][0].onOk()
    await flushPromises()
    expect(httpMock.delete).toHaveBeenCalledWith('/admin/prompts/41')
  })
})
