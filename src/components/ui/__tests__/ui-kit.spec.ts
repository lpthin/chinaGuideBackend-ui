import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import UiAmbient from '../UiAmbient.vue'
import UiCard from '../UiCard.vue'
import UiStatTile from '../UiStatTile.vue'
import UiSegmented from '../UiSegmented.vue'
import UiSheet from '../UiSheet.vue'
import UiDrawer from '../UiDrawer.vue'
import UiPopover from '../UiPopover.vue'
import UiFilterPopover from '../UiFilterPopover.vue'
import UiEmpty from '../UiEmpty.vue'
import UiToastHost from '../UiToastHost.vue'
import PageTitle from '../../PageTitle.vue'
import { dismiss, items, toast } from '../toast'

function sourceOf(relative: string): string {
  return readFileSync(join(process.cwd(), relative), 'utf8')
}

afterEach(() => {
  for (const item of [...items.value]) dismiss(item.id)
  document.body.innerHTML = ''
})

describe('Spec v1.1 设计令牌（admin-tokens.less 的 --ui-*）', () => {
  const less = sourceOf('src/styles/admin-tokens.less').replace(/\/\*[\s\S]*?\*\//g, '')
  const token = (name: string) => (less.match(new RegExp(`${name}:\\s*([^;]+);`)) || [])[1]?.trim()

  it('中等玻璃只用于导航层与浮层，内容卡片纯白不透明', () => {
    expect(token('--ui-surface')).toBe('#ffffff')
    expect(token('--ui-glass-nav-bg')).toBe('rgba(246, 246, 248, 0.72)')
    expect(token('--ui-glass-nav-blur')).toBe('22px')
    expect(token('--ui-glass-sheet-bg')).toBe('rgba(250, 251, 255, 0.84)')
    expect(token('--ui-glass-sheet-blur')).toBe('28px')
    expect(token('--ui-glass-popover-bg')).toBe('rgba(255, 255, 255, 0.78)')
    expect(token('--ui-glass-popover-blur')).toBe('22px')
  })

  it('圆角、字号、主色与动效令牌齐全', () => {
    expect(token('--ui-radius-tile')).toBe('14px')
    expect(token('--ui-radius-card')).toBe('16px')
    expect(token('--ui-radius-field')).toBe('9px')
    expect(token('--ui-radius-btn')).toBe('7px')
    expect(token('--ui-radius-sheet')).toBe('16px')
    expect(token('--ui-font-page-title')).toBe('24px')
    expect(token('--ui-font-page-title-weight')).toBe('700')
    expect(token('--ui-font-body')).toBe('13px')
    expect(token('--ui-accent')).toBe('#0071ec')
    expect(token('--ui-accent-text')).toBe('#0062ce')
    expect(token('--ui-ease-spring')).toContain('cubic-bezier')
    expect(less).toContain('prefers-reduced-motion')
    // 2027-01-02 换肤重写：深色不再跟系统 prefers-color-scheme 走，改由皮肤自己决定（墨蓝 / Linear），
    // 七套皮肤都必须在 less 里有一块整族覆盖。
    expect(less).not.toContain('prefers-color-scheme')
    for (const skin of ['frost', 'xuan', 'stone', 'ink', 'stripe', 'linear', 'notion']) {
      expect(less).toContain(`html[data-admin-skin='${skin}']`)
    }
  })
})

describe('Ui 公共组件', () => {
  it('UiAmbient 渲染背景光晕层并支持 fixed', () => {
    const w = mount(UiAmbient)
    expect(w.classes()).toContain('ui-ambient')
    expect(w.classes()).not.toContain('is-fixed')
    expect(mount(UiAmbient, { props: { fixed: true } }).classes()).toContain('is-fixed')
  })

  it('UiCard 纯白卡片支持圆角、内边距与插槽', () => {
    const w = mount(UiCard, {
      props: { radius: 'tile', padding: 'sm', hoverable: true },
      slots: { header: '<span class="h">标题</span>', default: '<p class="b">正文</p>', footer: '<span class="f">底</span>' }
    })
    expect(w.classes()).toContain('ui-card--tile')
    expect(w.classes()).toContain('ui-card--pad-sm')
    expect(w.classes()).toContain('is-hoverable')
    expect(w.find('.ui-card__header .h').text()).toBe('标题')
    expect(w.find('.ui-card__body .b').text()).toBe('正文')
    expect(w.find('.ui-card__footer .f').text()).toBe('底')
  })

  it('UiStatTile 渲染标签、读数、趋势和图标插槽', () => {
    const w = mount(UiStatTile, {
      props: { label: '已解析', value: 6, trend: '100%', tone: 'green' },
      slots: { icon: '<svg class="ico" />' }
    })
    expect(w.find('.ui-stat__label').text()).toBe('已解析')
    expect(w.find('.ui-stat__value').text()).toBe('6')
    expect(w.find('.ui-stat__trend').text()).toContain('100%')
    expect(w.find('.ui-stat__icon .ico').exists()).toBe(true)
    expect(w.classes()).toContain('ui-stat--green')
  })

  it('UiSegmented 点击与方向键切换选项并触发更新', async () => {
    const options = [
      { label: '趋势', value: 'trend' },
      { label: '分类', value: 'category' }
    ]
    const w = mount(UiSegmented, { props: { modelValue: 'trend', options, ariaLabel: '分析视图' } })
    const buttons = w.findAll('.ui-segmented__item')
    expect(buttons).toHaveLength(2)
    expect(buttons[0].attributes('aria-checked')).toBe('true')
    expect(buttons[0].attributes('tabindex')).toBe('0')
    expect(buttons[1].attributes('tabindex')).toBe('-1')

    await buttons[1].trigger('click')
    expect(w.emitted('update:modelValue')![0]).toEqual(['category'])
    expect(w.emitted('change')![0]).toEqual(['category'])

    await w.setProps({ modelValue: 'category' })
    expect(buttons[1].attributes('aria-checked')).toBe('true')
    await w.find('.ui-segmented').trigger('keydown', { key: 'ArrowLeft' })
    expect(w.emitted('update:modelValue')![1]).toEqual(['trend'])
  })

  it('PageTitle 支持摘要行，标题与摘要同时渲染', () => {
    const w = mount(PageTitle, { props: { title: '知识总览', summary: '6 份文档 · 全部解析完成' } })
    expect(w.find('.page-title__text').text()).toBe('知识总览')
    expect(w.find('.page-title__summary').text()).toBe('6 份文档 · 全部解析完成')
  })

  it('UiEmpty 渲染紧凑空态与操作插槽', () => {
    const w = mount(UiEmpty, {
      props: { title: '近 7 天暂无新增', description: '上传文档后会出现', size: 'sm' },
      slots: { icon: '<svg class="ic" />', default: '<button class="go">上传</button>' }
    })
    expect(w.classes()).toContain('ui-empty--sm')
    expect(w.find('.ui-empty__title').text()).toBe('近 7 天暂无新增')
    expect(w.find('.ui-empty__icon .ic').exists()).toBe(true)
    expect(w.find('.ui-empty__actions .go').text()).toBe('上传')
  })
})

describe('浮层组件：Sheet / Drawer / Popover / Toast', () => {
  it('UiSheet 打开时渲染标题与内容，取消与完成分别抛事件', async () => {
    const w = mount(UiSheet, {
      props: { open: true, title: '动态与说明', confirmText: '完成' },
      slots: { default: '<p class="content">内容</p>' },
      global: { stubs: { teleport: true, transition: false } }
    })
    expect(w.find('.ui-sheet__title').text()).toBe('动态与说明')
    expect(w.find('.ui-sheet__body .content').text()).toBe('内容')
    await w.find('.ui-sheet__cancel').trigger('click')
    expect(w.emitted('update:open')![0]).toEqual([false])
    expect(w.emitted('cancel')).toBeTruthy()
    await w.find('.ui-sheet__confirm').trigger('click')
    expect(w.emitted('confirm')).toBeTruthy()
  })

  it('UiSheet loading / confirmDisabled 时禁用完成按钮', async () => {
    const w = mount(UiSheet, {
      props: { open: true, title: '保存', loading: true },
      global: { stubs: { teleport: true, transition: false } }
    })
    const confirm = w.find('.ui-sheet__confirm')
    expect(confirm.attributes('disabled')).toBeDefined()
    expect(confirm.find('.ui-sheet__spinner').exists()).toBe(true)
    await confirm.trigger('click')
    expect(w.emitted('confirm')).toBeFalsy()
  })

  it('UiSheet Esc 触发取消关闭', async () => {
    const w = mount(UiSheet, {
      props: { open: true, title: '说明' },
      global: { stubs: { teleport: true, transition: false } }
    })
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(w.emitted('update:open')![0]).toEqual([false])
    expect(w.emitted('cancel')).toBeTruthy()
    w.unmount()
  })

  it('UiDrawer 渲染右侧抽屉，关闭按钮与 Esc 均关闭', async () => {
    const w = mount(UiDrawer, {
      props: { open: true, title: '文章预览', subtitle: '预览抽屉' },
      slots: { default: '<p class="content">正文</p>', footer: '<button class="act">编辑</button>' },
      global: { stubs: { teleport: true, transition: false } }
    })
    expect(w.find('.ui-drawer__title').text()).toBe('文章预览')
    expect(w.find('.ui-drawer__subtitle').text()).toBe('预览抽屉')
    expect(w.find('.ui-drawer__body .content').text()).toBe('正文')
    expect(w.find('.ui-drawer__foot .act').text()).toBe('编辑')
    await w.find('.ui-drawer__close').trigger('click')
    expect(w.emitted('update:open')![0]).toEqual([false])
    expect(w.emitted('close')).toBeTruthy()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(w.emitted('update:open')!.length).toBeGreaterThanOrEqual(2)
    w.unmount()
  })

  it('UiPopover 点击触发区打开、点击外部与 Esc 关闭', async () => {
    const w = mount(UiPopover, {
      slots: { trigger: '<button class="trigger">全部站点</button>', default: '<div class="panel-body">选项</div>' },
      global: { stubs: { teleport: true, transition: false } }
    })
    expect(w.find('.ui-popover__panel').exists()).toBe(false)
    await w.find('.trigger').trigger('click')
    await nextTick()
    expect(w.find('.ui-popover__panel').exists()).toBe(true)
    expect(w.find('.panel-body').text()).toBe('选项')
    const opens = w.emitted('update:open')!
    expect(opens[opens.length - 1]).toEqual([true])

    document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    await nextTick()
    const afterClose = w.emitted('update:open')!
    expect(afterClose[afterClose.length - 1]).toEqual([false])
    expect(w.find('.ui-popover__panel').exists()).toBe(false)
    w.unmount()
  })

  it('UiFilterPopover 筛选按钮显示计数，重置 / 完成抛事件并收起', async () => {
    const w = mount(UiFilterPopover, {
      props: { label: '高级筛选', activeCount: 2 },
      slots: { default: '<p class="filter-body">字段</p>' },
      global: { stubs: { teleport: true, transition: false } }
    })
    expect(w.find('.ui-filter-trigger__count').text()).toBe('2')
    await w.find('.ui-filter-trigger').trigger('click')
    await nextTick()
    expect(w.find('.ui-filter-panel__title').text()).toBe('高级筛选')
    expect(w.find('.filter-body').text()).toBe('字段')
    await w.find('.ui-filter-panel__reset').trigger('click')
    expect(w.emitted('reset')).toBeTruthy()
    await w.find('.ui-filter-panel__apply').trigger('click')
    expect(w.emitted('apply')).toBeTruthy()
    const updates = w.emitted('update:open')!
    expect(updates[updates.length - 1]).toEqual([false])
    w.unmount()
  })

  it('toast() 入队、UiToastHost 渲染并可点击关闭', async () => {
    const id = toast('已保存', { duration: 0 })
    expect(items.value).toHaveLength(1)
    const w = mount(UiToastHost, { global: { stubs: { teleport: true, transition: false, 'transition-group': false } } })
    expect(w.find('.ui-toast').text()).toContain('已保存')
    await w.find('.ui-toast').trigger('click')
    expect(items.value.find((item) => item.id === id)).toBeUndefined()
  })
})
