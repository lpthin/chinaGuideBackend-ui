import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { Button } from 'ant-design-vue'
import RecipeLibraryView from '../RecipeLibraryView.vue'
import { recipesApi, type RecipeDetail, type RecipeSummary, type RecipeUsageRow, type RecipeValidation, type RecipeVersionRow } from '../../../api/recipes'
import { themePresetsApi } from '../../../api/themePresets'
import { useAuthStore } from '../../../stores/auth'

/**
 * 配方库（SPEC-T T-07）的最小前端用例。
 *
 * 钉两件事：
 * 1. 列表把接口回来的配方名、recipeKey 与状态中文摆出来（状态词只认这一页那三档）；
 * 2. 「发布」前必须校验：校验没通过时一发 publish 都不发，errors 逐条出现在抽屉里；
 *    校验通过才真的发 publish，并重取列表与详情。
 */

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, any>>('ant-design-vue')
  return {
    ...actual,
    message: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
  }
})

vi.mock('../../../api/recipes', () => ({
  recipesApi: {
    list: vi.fn(),
    options: vi.fn(),
    detail: vi.fn(),
    validation: vi.fn(),
    usage: vi.fn(),
    quality: vi.fn(),
    rateUsage: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    publish: vi.fn(),
    disable: vi.fn(),
    clone: vi.fn(),
    versions: vi.fn(),
    rollback: vi.fn(),
    updateOwner: vi.fn(),
    licenses: vi.fn(),
    saveLicenses: vi.fn()
  }
}))

vi.mock('../../../api/themePresets', () => ({
  themePresetsApi: { list: vi.fn() }
}))

/** 按 dataSource 逐行走 bodyCell 插槽的表壳：真 a-table 在这个环境里渲不出表体 */
const TABLE_STUB = {
  name: 'ATable',
  props: { dataSource: { type: Array, default: () => [] }, columns: { type: Array, default: () => [] } },
  template: `
    <div class="table-stub">
      <div v-for="(record, rowIndex) in dataSource" :key="rowIndex" class="row">
        <template v-for="column in columns" :key="column.key">
          <slot v-if="$slots.bodyCell" name="bodyCell" :column="column" :record="record" />
        </template>
      </div>
    </div>`
}

const PASS_THROUGH = (name: string) => ({
  name,
  props: ['title', 'message', 'type', 'description', 'label', 'size', 'spinning', 'open', 'placement', 'options', 'value'],
  template: `<div class="${name}-stub"><span>{{ message }}{{ description }}</span>`
    + '<slot name="title" /><slot name="message" /><slot /></div>'
})

/** 抽屉内容保持挂载（与 SkeletonLibraryView 用例同一纪律）：不必先点开就能对到里面的按钮与文本 */
const DRAWER_STUB = {
  name: 'ADrawerStub',
  props: ['open', 'title', 'width', 'placement'],
  template: '<div class="a-drawer-stub"><slot /></div>'
}

/** 点击气泡到容器就当作确认：回滚按钮挂在 popconfirm 的 confirm 上，桩里没有真气泡菜单 */
const POPCONFIRM_STUB = {
  name: 'APopconfirm',
  props: ['title', 'disabled'],
  template: '<div class="a-popconfirm-stub" @click="$emit(\'confirm\')"><slot /></div>'
}

/** 抽检评分控件：只回传 value 与 change 事件，用例自己发 change 去驱动提交 */
const RATE_STUB = {
  name: 'ARateStub',
  props: ['value', 'disabled'],
  emits: ['change'],
  template: '<div class="a-rate-stub" :data-value="value" />'
}

function summary(overrides: Partial<RecipeSummary> = {}): RecipeSummary {
  return {
    id: 1,
    recipeKey: 'dental-clinic-v1',
    name: '牙科诊所·信任型',
    category: 'industry',
    industryCode: 'dental',
    ownerProduct: '沈舟',
    ownerDesign: '顾清',
    ownerFrontend: '陆遥',
    styleCode: 'trust',
    skeletonKey: 'base-skeleton',
    status: 'draft',
    version: 2,
    publicVisible: false,
    updatedAt: '2026-11-27T10:00:00',
    ...overrides
  }
}

function detailOf(overrides: Partial<RecipeDetail> = {}): RecipeDetail {
  return {
    ...summary(),
    themePresetId: null,
    designSystemJson: '{"colors":{"accent":"#2563eb"}}',
    pageBlueprintJson: '{"pages":[{"pageKey":"home","blocks":["hero"]}]}',
    variablesSchemaJson: '{"variables":[{"key":"BRAND","required":true}]}',
    promptBindingJson: null,
    assetManifestJson: null,
    licenseCode: 'self',
    attributionText: '示例署名：平台素材',
    approvedBy: null,
    approvedAt: null,
    createdAt: '2026-11-20T09:00:00',
    ...overrides
  }
}

function usageRow(overrides: Partial<RecipeUsageRow> = {}): RecipeUsageRow {
  return {
    id: 1,
    stage: 'generated',
    briefId: 101,
    siteId: 202,
    candidateId: null,
    aiTokens: 1200,
    passed: true,
    revisionRounds: 1,
    rating: null,
    createdAt: '2026-11-26T12:00:00',
    ...overrides
  }
}

function versionRow(overrides: Partial<RecipeVersionRow> = {}): RecipeVersionRow {
  return {
    id: 1,
    version: 2,
    changeNote: '发布 v2',
    createdBy: 'tester',
    createdAt: '2026-11-27T10:00:00',
    ...overrides
  }
}

interface Extra {
  detail?: RecipeDetail
  usage?: RecipeUsageRow[]
  versions?: RecipeVersionRow[]
  validation?: RecipeValidation
  permissions?: string[]
}

async function mountView(list: RecipeSummary[], extra: Extra = {}) {
  const auth = useAuthStore()
  auth.user = {
    id: 1,
    username: 'tester',
    roles: ['SUPER_ADMIN'],
    permissions: extra.permissions ?? ['portal:recipe:read', 'portal:recipe:manage']
  } as any

  vi.mocked(recipesApi.list).mockResolvedValue(list)
  vi.mocked(recipesApi.detail).mockResolvedValue(extra.detail ?? detailOf())
  vi.mocked(recipesApi.usage).mockResolvedValue(extra.usage ?? [usageRow()])
  vi.mocked(recipesApi.versions).mockResolvedValue(extra.versions ?? [])
  vi.mocked(recipesApi.licenses).mockResolvedValue([])
  vi.mocked(recipesApi.validation).mockResolvedValue(extra.validation ?? { ok: true, errors: [] })
  vi.mocked(recipesApi.publish).mockResolvedValue(detailOf({ status: 'published' }))
  vi.mocked(recipesApi.disable).mockResolvedValue(detailOf({ status: 'disabled' }))
  vi.mocked(recipesApi.rollback).mockResolvedValue(detailOf({ status: 'draft', version: 3 }))
  vi.mocked(themePresetsApi.list).mockResolvedValue([{ id: 4, name: '诊所蓝' }] as any)

  const wrapper = mount(RecipeLibraryView, {
    attachTo: document.body,
    global: {
      stubs: {
        'a-table': TABLE_STUB,
        'a-button': Button,
        'a-input': PASS_THROUGH('AInput'),
        'a-form-item': PASS_THROUGH('AFormItem'),
        'a-space': PASS_THROUGH('ASpace'),
        'a-alert': PASS_THROUGH('AAlert'),
        'a-tag': PASS_THROUGH('ATag'),
        'a-spin': PASS_THROUGH('ASpin'),
        'a-drawer': DRAWER_STUB,
        'a-popconfirm': POPCONFIRM_STUB,
        'a-collapse': PASS_THROUGH('ACollapse'),
        'a-collapse-panel': PASS_THROUGH('ACollapsePanel'),
        'a-select': PASS_THROUGH('ASelect'),
        'a-rate': RATE_STUB
      }
    }
  })
  await flushPromises()
  return wrapper
}

/** 取第一行里那颗指定按钮：抽屉里也有「发布」，不能按整页文本数 */
function rowButton(text: string) {
  const row = document.querySelectorAll('.table-stub .row')[0]
  expect(row, '列表里没有行').toBeTruthy()
  return [...row.querySelectorAll('button')].find(
    node => (node.textContent || '').replace(/\s+/g, '') === text
  )
}

beforeEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('列表来自接口，状态中文只认那三档', () => {
  it('配方名、recipeKey、草稿/已发布两种状态都摆出来', async () => {
    const wrapper = await mountView([
      summary(),
      summary({ id: 2, recipeKey: 'legal-firm-v1', name: '律所·专业型', status: 'published' })
    ])
    expect(recipesApi.list).toHaveBeenCalled()
    const rows = document.querySelectorAll('.table-stub .row')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent || '').toContain('牙科诊所·信任型')
    expect(rows[0].textContent || '').toContain('dental-clinic-v1')
    expect(rows[0].textContent || '').toContain('产品 沈舟 · 设计 顾清 · 前端 陆遥')
    expect(rows[0].textContent || '').toContain('草稿')
    expect(rows[1].textContent || '').toContain('律所·专业型')
    expect(rows[1].textContent || '').toContain('已发布')
    expect(wrapper.text()).toContain('配方库')
  })
})

describe('发布前校验：没过就一条 publish 都不发', () => {
  it('校验没通过时把 errors 逐条摆出来并拦住发布', async () => {
    const wrapper = await mountView([summary()], {
      validation: {
        ok: false,
        errors: [
          '所引骨架不存在或未发布：base-skeleton',
          'licenseCode 只能是 self/authorized/customer/reference_only'
        ]
      }
    })
    const publishButton = rowButton('发布')
    expect(publishButton, '列表行上没有发布按钮').toBeTruthy()
    publishButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.validation).toHaveBeenCalledWith('dental-clinic-v1')
    expect(recipesApi.publish).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('校验没通过，发布已经拦下')
    expect(wrapper.text()).toContain('所引骨架不存在或未发布：base-skeleton')
    expect(wrapper.text()).toContain('licenseCode 只能是 self/authorized/customer/reference_only')
  })

  it('校验通过后才发 publish，并重取列表与详情', async () => {
    const wrapper = await mountView([summary()])
    const publishButton = rowButton('发布')
    publishButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.validation).toHaveBeenCalledWith('dental-clinic-v1')
    expect(recipesApi.publish).toHaveBeenCalledWith('dental-clinic-v1')
    // 初始一次 + 发布后重取一次；详情也在发布后被重新读了一次
    expect(recipesApi.list).toHaveBeenCalledTimes(2)
    expect(recipesApi.detail).toHaveBeenCalledTimes(2)
  })
})

describe('详情抽屉：三段 JSON 与使用记录', () => {
  it('设计系统/页面蓝图/变量契约按格式化 JSON 摆出来，使用记录显示生成阶段', async () => {
    const wrapper = await mountView([summary()])
    const detailButton = rowButton('详情')
    detailButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.detail).toHaveBeenCalledWith('dental-clinic-v1')
    expect(recipesApi.usage).toHaveBeenCalledWith('dental-clinic-v1')
    expect(wrapper.text()).toContain('"accent": "#2563eb"')
    expect(wrapper.findAll('.recipe-library__json-body')).toHaveLength(3)
    expect(wrapper.text()).toContain('生成')
    expect(wrapper.text()).toContain('#101')
    expect(wrapper.text()).toContain('1,200')
  })
})

describe('版本记录：发布快照可回滚成草稿', () => {
  it('版本记录显示快照，回滚调用 rollback 后重取列表与详情', async () => {
    const wrapper = await mountView([summary()], { versions: [versionRow()] })
    rowButton('详情')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.versions).toHaveBeenCalledWith('dental-clinic-v1')
    expect(wrapper.text()).toContain('发布 v2')
    expect(wrapper.text()).toContain('tester')

    const rollbackButton = [...document.querySelectorAll('button')].find(
      node => (node.textContent || '').replace(/\s+/g, '') === '回滚到草稿'
    )
    expect(rollbackButton, '版本行上没有回滚按钮').toBeTruthy()
    rollbackButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.rollback).toHaveBeenCalledWith('dental-clinic-v1', 2)
    // 初始一次 + 回滚后重取一次
    expect(recipesApi.list).toHaveBeenCalledTimes(2)
    expect(recipesApi.detail).toHaveBeenCalledTimes(2)
  })
})

describe('人工抽检评分（b4）', () => {
  it('已交付记录打分后调 rateUsage 并重取使用记录', async () => {
    const wrapper = await mountView([summary()], { usage: [usageRow({ id: 7, stage: 'delivered' })] })
    rowButton('详情')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    // 生成阶段的记录不给评分控件；这里只有已交付那一行渲染 a-rate
    const rates = wrapper.findAllComponents({ name: 'ARateStub' })
    expect(rates).toHaveLength(1)
    rates[0].vm.$emit('change', 5)
    await flushPromises()

    expect(recipesApi.rateUsage).toHaveBeenCalledWith(7, 5)
    // 初始一次 + 评分后重取一次（评分以服务端那一行为准）
    expect(recipesApi.usage).toHaveBeenCalledTimes(2)
  })

  it('已有评分可撤销（传 null）；生成阶段不渲染评分控件', async () => {
    const wrapper = await mountView([summary()], {
      usage: [usageRow({ id: 7, stage: 'delivered', rating: 4 }), usageRow({ id: 8 })]
    })
    rowButton('详情')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    const rates = wrapper.findAllComponents({ name: 'ARateStub' })
    expect(rates).toHaveLength(1)
    expect(rates[0].props('value')).toBe(4)

    const cancelButton = [...document.querySelectorAll('button')].find(
      node => (node.textContent || '').replace(/\s+/g, '') === '撤销'
    )
    expect(cancelButton, '已评分记录上没有撤销按钮').toBeTruthy()
    cancelButton!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(recipesApi.rateUsage).toHaveBeenCalledWith(7, null)
    expect(recipesApi.usage).toHaveBeenCalledTimes(2)
  })
})
