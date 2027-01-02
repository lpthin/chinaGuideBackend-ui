import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import UiMarkdownEditor from '../UiMarkdownEditor.vue'

describe('UiMarkdownEditor 双视图 Markdown 编辑器', () => {
  it('默认左右分屏：左侧编辑、右侧实时预览并净化脚本', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '# 标题\n\n**加粗**' },
      attachTo: document.body
    })
    expect(wrapper.find('textarea').exists()).toBe(true)
    expect(wrapper.find('.ui-md-editor__preview h1').text()).toBe('标题')
    expect(wrapper.find('.ui-md-editor__preview strong').text()).toBe('加粗')

    await wrapper.find('textarea').setValue('# 新标题\n\n<script>alert(1)</script>')
    const emitted = wrapper.emitted('update:modelValue') || []
    expect(emitted[emitted.length - 1]).toEqual(['# 新标题\n\n<script>alert(1)</script>'])

    await wrapper.setProps({ modelValue: '# 新标题\n\n<script>alert(1)</script>' })
    expect(wrapper.find('.ui-md-editor__preview h1').text()).toBe('新标题')
    expect(wrapper.find('.ui-md-editor__preview script').exists()).toBe(false)
    wrapper.unmount()
  })

  it('工具栏加粗按钮包裹选中文本并更新 v-model', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '你好世界' },
      attachTo: document.body
    })
    const ta = wrapper.find('textarea').element as HTMLTextAreaElement
    ta.setSelectionRange(0, 2)
    await wrapper.find('button[aria-label="加粗"]').trigger('click')
    const emitted = wrapper.emitted('update:modelValue') || []
    expect(emitted[emitted.length - 1]).toEqual(['**你好**世界'])
    wrapper.unmount()
  })

  it('可切换仅编辑 / 仅预览，另一侧预览面板随之显隐', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '内容' },
      attachTo: document.body
    })
    expect(wrapper.find('.ui-md-editor__pane--edit').isVisible()).toBe(true)
    expect(wrapper.find('.ui-md-editor__pane--preview').isVisible()).toBe(true)

    await wrapper.find('[data-testid="md-mode-edit"]').trigger('click')
    expect(wrapper.find('.ui-md-editor__pane--preview').isVisible()).toBe(false)
    expect(wrapper.find('.ui-md-editor__pane--edit').isVisible()).toBe(true)

    await wrapper.find('[data-testid="md-mode-preview"]').trigger('click')
    expect(wrapper.find('.ui-md-editor__pane--edit').isVisible()).toBe(false)
    expect(wrapper.find('.ui-md-editor__pane--preview').isVisible()).toBe(true)
    wrapper.unmount()
  })

  it('工具栏含图片、视频、表格、分割线入口，表格与分割线可插入光标处', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '' },
      attachTo: document.body
    })
    expect(wrapper.find('[data-testid="md-insert-image"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="md-insert-video"]').exists()).toBe(true)

    await wrapper.find('button[aria-label="插入表格"]').trigger('click')
    const afterTable = (wrapper.emitted('update:modelValue') || []).slice(-1)[0]?.[0] as string
    expect(afterTable).toContain('| 列 1 | 列 2 | 列 3 |')
    expect(afterTable).toContain('| --- | --- | --- |')

    await wrapper.setProps({ modelValue: '' })
    await wrapper.find('button[aria-label="插入分割线"]').trigger('click')
    expect((wrapper.emitted('update:modelValue') || []).slice(-1)[0]).toEqual(['\n---\n'])
    wrapper.unmount()
  })

  it('从素材库挑视频后插入 ![说明](url.mp4)，预览按视频渲染', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '' },
      attachTo: document.body,
      global: {
        stubs: {
          MediaImageLibraryModal: {
            props: ['open', 'fileType'],
            emits: ['pick', 'update:open'],
            template:
              '<button v-if="open" class="stub-media-pick" @click="$emit(\'pick\', fileType === \'video\' ? \'/uploads/demo.mp4\' : \'/uploads/a.png\', fileType === \'video\' ? \'演示视频\' : \'封面图\')">pick</button>'
          }
        }
      }
    })
    await wrapper.find('[data-testid="md-insert-video"]').trigger('click')
    await wrapper.find('.stub-media-pick').trigger('click')
    const emitted = wrapper.emitted('update:modelValue') || []
    expect(emitted[emitted.length - 1]).toEqual(['\n![演示视频](/uploads/demo.mp4)\n'])

    await wrapper.setProps({ modelValue: '\n![演示视频](/uploads/demo.mp4)\n' })
    const video = wrapper.find('.ui-md-editor__preview video')
    expect(video.exists()).toBe(true)
    expect(video.attributes('src')).toBe('/uploads/demo.mp4')
    expect(video.attributes('controls')).toBeDefined()
    wrapper.unmount()
  })

  it('全屏按钮可进入与退出全屏（原生 Fullscreen API 不可用时退回铺满视口）', async () => {
    const wrapper = mount(UiMarkdownEditor, {
      props: { modelValue: '内容' },
      attachTo: document.body
    })
    const btn = wrapper.find('[data-testid="md-fullscreen"]')
    expect(btn.text()).toContain('全屏')

    await btn.trigger('click')
    await nextTick()
    expect(wrapper.classes()).toContain('is-fullscreen')
    expect(btn.text()).toContain('退出全屏')

    await btn.trigger('click')
    await nextTick()
    expect(wrapper.classes()).not.toContain('is-fullscreen')
    expect(btn.text()).toContain('全屏')
    wrapper.unmount()
  })
})
