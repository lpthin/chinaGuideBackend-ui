<script setup lang="ts">
/**
 * Markdown 双视图编辑器（2027-01-02）：左侧编辑、右侧实时预览，支持仅编辑 / 分屏 / 仅预览与全屏。
 *
 * 不引第三方编辑器包：项目已装 marked，预览复用 portalMarkdown 的 renderMarkdown（白名单净化），
 * 样式全部读 --ui-* 令牌，七套皮肤（含墨蓝 / Linear 深色）自动跟着变。
 * 全屏优先走原生 Fullscreen API（只放大编辑器本身，不把整个后台放大）；环境不支持时退回 fixed 铺满视口。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  BoldOutlined,
  CodeOutlined,
  EditOutlined,
  EyeOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  ItalicOutlined,
  LinkOutlined,
  MinusOutlined,
  OrderedListOutlined,
  PictureOutlined,
  SplitCellsOutlined,
  StrikethroughOutlined,
  TableOutlined,
  UnderlineOutlined,
  UnorderedListOutlined,
  VideoCameraOutlined
} from '@ant-design/icons-vue'
import { renderMarkdown } from '../../portal/portalMarkdown'
import MediaImageLibraryModal from '../MediaImageLibraryModal.vue'

type EditorMode = 'edit' | 'split' | 'preview'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    /** 非全屏时编辑区高度 */
    height?: string
  }>(),
  {
    modelValue: '',
    placeholder: '在这里编写 Markdown 内容，左侧编辑、右侧实时预览…',
    height: '340px'
  }
)

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const rootEl = ref<HTMLElement | null>(null)
const textareaEl = ref<HTMLTextAreaElement | null>(null)
const mode = ref<EditorMode>('split')
const fullscreen = ref(false)
const showImageModal = ref(false)
const showVideoModal = ref(false)

/** 全屏时弹窗要挂进编辑器根节点，否则会被原生全屏挡在屏幕外 */
function getModalContainer(): HTMLElement {
  return rootEl.value || document.body
}

const text = computed({
  get: () => props.modelValue ?? '',
  set: (value: string) => emit('update:modelValue', value)
})

const renderedHtml = computed(() => {
  if (!text.value.trim()) return ''
  try {
    return renderMarkdown(text.value)
  } catch {
    return ''
  }
})

const modeLabel = computed(() => {
  if (mode.value === 'edit') return '仅编辑'
  if (mode.value === 'preview') return '仅预览'
  return '左右分屏'
})

function focusSelection(start: number, end: number): void {
  void nextTick(() => {
    const el = textareaEl.value
    if (!el) return
    el.focus()
    el.setSelectionRange(start, end)
  })
}

function wrapSelection(prefix: string, suffix: string, placeholder: string): void {
  const source = text.value
  const el = textareaEl.value
  const start = el?.selectionStart ?? source.length
  const end = el?.selectionEnd ?? source.length
  const selected = source.slice(start, end) || placeholder
  const next = source.slice(0, start) + prefix + selected + suffix + source.slice(end)
  text.value = next
  focusSelection(start + prefix.length, start + prefix.length + selected.length)
}

/** 在光标所在行（或选中的多行）行首加前缀；有序列表按行号递增 */
function prefixLines(prefix: string, placeholder = '文本'): void {
  const source = text.value
  const el = textareaEl.value
  const start = el?.selectionStart ?? source.length
  const end = el?.selectionEnd ?? source.length
  const lineStart = source.lastIndexOf('\n', Math.max(0, start - 1)) + 1
  let lineEnd = source.indexOf('\n', end)
  if (lineEnd === -1) lineEnd = source.length
  const block = source.slice(lineStart, lineEnd) || placeholder
  const prefixed = block
    .split('\n')
    .map((line, index) => (prefix === '1. ' ? `${index + 1}. ${line}` : `${prefix}${line}`))
    .join('\n')
  text.value = source.slice(0, lineStart) + prefixed + source.slice(lineEnd)
  focusSelection(lineStart + prefixed.length, lineStart + prefixed.length)
}

function insertLink(): void {
  const source = text.value
  const el = textareaEl.value
  const start = el?.selectionStart ?? source.length
  const end = el?.selectionEnd ?? source.length
  const label = source.slice(start, end) || '链接文字'
  const snippet = `[${label}](https://)`
  text.value = source.slice(0, start) + snippet + source.slice(end)
  const urlStart = start + label.length + 3
  focusSelection(urlStart, urlStart + 8)
}

function insertAtCursor(snippet: string): number {
  const source = text.value
  const el = textareaEl.value
  const start = el?.selectionStart ?? source.length
  const end = el?.selectionEnd ?? source.length
  text.value = source.slice(0, start) + snippet + source.slice(end)
  return start
}

/**
 * 从素材库挑图/挑视频后插一条 Markdown 媒体语法。
 * 视频也写成 ![说明](url.mp4)：渲染层（门户与预览共用 renderMarkdown）会按扩展名转成 <video controls>。
 * alt 用文件名起头并选中，插入的人当场就能改——alt 是爬虫和读屏软件唯一能读到的一句话。
 */
function insertMedia(url: string, name: string | undefined, kind: 'image' | 'video'): void {
  if (!url) return
  const fallback = kind === 'video' ? '视频说明' : '图片说明'
  const alt = (name || fallback)
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[\[\]()]/g, '')
    .trim() || fallback
  const snippet = `\n![${alt}](${url})\n`
  const start = insertAtCursor(snippet)
  focusSelection(start + 3, start + 3 + alt.length)
}

function onPickImage(url: string, name?: string): void {
  insertMedia(url, name, 'image')
}

function onPickVideo(url: string, name?: string): void {
  insertMedia(url, name, 'video')
}

function insertTable(): void {
  const snippet = '\n| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 内容 | 内容 | 内容 |\n'
  const start = insertAtCursor(snippet)
  focusSelection(start + 3, start + 6)
}

function insertHr(): void {
  const snippet = '\n---\n'
  const start = insertAtCursor(snippet)
  focusSelection(start + snippet.length, start + snippet.length)
}

function onFullscreenChange(): void {
  fullscreen.value = document.fullscreenElement === rootEl.value
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && fullscreen.value && document.fullscreenElement !== rootEl.value) {
    fullscreen.value = false
  }
}

async function toggleFullscreen(): Promise<void> {
  const el = rootEl.value
  if (!el) return
  if (fullscreen.value) {
    if (document.fullscreenElement === el) {
      await document.exitFullscreen?.().catch(() => undefined)
    }
    fullscreen.value = false
    return
  }
  fullscreen.value = true
  try {
    await el.requestFullscreen?.()
  } catch {
    // 原生全屏被拒（iframe / 策略限制）时保留 fixed 铺满视口的退路
  }
}

onMounted(() => {
  document.addEventListener('fullscreenchange', onFullscreenChange)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  document.removeEventListener('keydown', onKeydown)
  if (document.fullscreenElement === rootEl.value) {
    void document.exitFullscreen?.().catch(() => undefined)
  }
})
</script>

<template>
  <div
    ref="rootEl"
    class="ui-md-editor"
    :class="[`is-mode-${mode}`, { 'is-fullscreen': fullscreen }]"
  >
    <div class="ui-md-editor__bar">
      <div class="ui-md-editor__tools">
        <button type="button" class="md-tool" title="加粗" aria-label="加粗" @click="wrapSelection('**', '**', '加粗文本')">
          <BoldOutlined />
        </button>
        <button type="button" class="md-tool" title="斜体" aria-label="斜体" @click="wrapSelection('*', '*', '斜体文本')">
          <ItalicOutlined />
        </button>
        <button type="button" class="md-tool" title="下划线" aria-label="下划线" @click="wrapSelection('<u>', '</u>', '下划线文本')">
          <UnderlineOutlined />
        </button>
        <button type="button" class="md-tool" title="删除线" aria-label="删除线" @click="wrapSelection('~~', '~~', '删除线文本')">
          <StrikethroughOutlined />
        </button>
        <span class="md-sep"></span>
        <button type="button" class="md-tool md-tool--text" title="一级标题" @click="prefixLines('# ', '标题')">H1</button>
        <button type="button" class="md-tool md-tool--text" title="二级标题" @click="prefixLines('## ', '标题')">H2</button>
        <button type="button" class="md-tool md-tool--text" title="三级标题" @click="prefixLines('### ', '标题')">H3</button>
        <span class="md-sep"></span>
        <button type="button" class="md-tool" title="无序列表" aria-label="无序列表" @click="prefixLines('- ', '列表项')">
          <UnorderedListOutlined />
        </button>
        <button type="button" class="md-tool" title="有序列表" aria-label="有序列表" @click="prefixLines('1. ', '列表项')">
          <OrderedListOutlined />
        </button>
        <button type="button" class="md-tool md-tool--text" title="引用" @click="prefixLines('> ', '引用内容')">引用</button>
        <button type="button" class="md-tool" title="代码块" aria-label="代码块" @click="wrapSelection('```\n', '\n```', '代码')">
          <CodeOutlined />
        </button>
        <button type="button" class="md-tool" title="插入链接" aria-label="插入链接" @click="insertLink">
          <LinkOutlined />
        </button>
        <span class="md-sep"></span>
        <button
          type="button"
          class="md-tool"
          title="插入图片（从素材库选或上传）"
          aria-label="插入图片"
          data-testid="md-insert-image"
          @click="showImageModal = true"
        >
          <PictureOutlined />
        </button>
        <button
          type="button"
          class="md-tool"
          title="插入视频（从素材库选或上传）"
          aria-label="插入视频"
          data-testid="md-insert-video"
          @click="showVideoModal = true"
        >
          <VideoCameraOutlined />
        </button>
        <button type="button" class="md-tool" title="插入表格" aria-label="插入表格" @click="insertTable">
          <TableOutlined />
        </button>
        <button type="button" class="md-tool" title="插入分割线" aria-label="插入分割线" @click="insertHr">
          <MinusOutlined />
        </button>
      </div>
      <div class="ui-md-editor__actions">
        <div class="md-modes" role="group" aria-label="编辑模式">
          <button
            type="button"
            class="md-mode"
            :class="{ 'is-active': mode === 'edit' }"
            title="仅编辑"
            data-testid="md-mode-edit"
            @click="mode = 'edit'"
          >
            <EditOutlined /><span>编辑</span>
          </button>
          <button
            type="button"
            class="md-mode"
            :class="{ 'is-active': mode === 'split' }"
            title="左右分屏预览"
            data-testid="md-mode-split"
            @click="mode = 'split'"
          >
            <SplitCellsOutlined /><span>分屏</span>
          </button>
          <button
            type="button"
            class="md-mode"
            :class="{ 'is-active': mode === 'preview' }"
            title="仅预览"
            data-testid="md-mode-preview"
            @click="mode = 'preview'"
          >
            <EyeOutlined /><span>预览</span>
          </button>
        </div>
        <button
          type="button"
          class="md-mode md-fullscreen"
          :class="{ 'is-active': fullscreen }"
          :title="fullscreen ? '退出全屏（Esc）' : '全屏编辑'"
          aria-label="全屏编辑"
          data-testid="md-fullscreen"
          @click="toggleFullscreen"
        >
          <FullscreenExitOutlined v-if="fullscreen" />
          <FullscreenOutlined v-else />
          <span>{{ fullscreen ? '退出全屏' : '全屏' }}</span>
        </button>
      </div>
    </div>

    <div class="ui-md-editor__body" :style="{ height: fullscreen ? undefined : height }">
      <div v-show="mode !== 'preview'" class="ui-md-editor__pane ui-md-editor__pane--edit">
        <textarea
          ref="textareaEl"
          v-model="text"
          class="ui-md-editor__textarea"
          :placeholder="placeholder"
          spellcheck="false"
          aria-label="Markdown 内容"
        ></textarea>
      </div>
      <div v-show="mode !== 'edit'" class="ui-md-editor__pane ui-md-editor__pane--preview">
        <div v-if="renderedHtml" class="ui-md-editor__preview" v-html="renderedHtml"></div>
        <p v-else class="ui-md-editor__hint">右侧会实时预览左侧的 Markdown 内容</p>
      </div>
    </div>

    <div class="ui-md-editor__foot">
      <span>{{ text.length }} 字符</span>
      <span>Markdown · {{ modeLabel }}<template v-if="fullscreen"> · 按 Esc 退出全屏</template></span>
    </div>

    <MediaImageLibraryModal
      v-if="showImageModal"
      v-model:open="showImageModal"
      title="插入图片"
      :get-container="getModalContainer"
      @pick="onPickImage"
    />
    <MediaImageLibraryModal
      v-if="showVideoModal"
      v-model:open="showVideoModal"
      title="插入视频"
      file-type="video"
      :get-container="getModalContainer"
      @pick="onPickVideo"
    />
  </div>
</template>

<style scoped lang="less">
.ui-md-editor {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  color: var(--ui-label, #1d1d1f);
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-tile, 14px);
  transition: border-color var(--ui-dur-fast, 0.16s) ease, box-shadow var(--ui-dur-fast, 0.16s) ease;

  &:focus-within {
    border-color: var(--ui-accent-line, rgba(0, 113, 236, 0.22));
    box-shadow: 0 0 0 3px var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
  }

  /* 原生全屏与退路都走同一套铺满样式 */
  &.is-fullscreen {
    position: fixed;
    inset: 0;
    z-index: 2200;
    width: 100vw;
    height: 100vh;
    background: var(--ui-surface, #ffffff);
    border: 0;
    border-radius: 0;
    box-shadow: none;

    .ui-md-editor__body {
      flex: 1;
      height: auto;
      min-height: 0;
    }
  }
}

.ui-md-editor__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 10px;
  padding: 6px 8px;
  background: var(--ui-surface-subtle, #f7f8fb);
  border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.ui-md-editor__tools,
.ui-md-editor__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.ui-md-editor__actions {
  gap: 6px;
}

.md-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: var(--ui-radius-btn, 7px);
  transition: color var(--ui-dur-fast, 0.16s) ease, background var(--ui-dur-fast, 0.16s) ease;

  &:hover {
    color: var(--ui-label, #1d1d1f);
    background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  }

  &:focus-visible {
    outline: 2px solid var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
    outline-offset: 1px;
  }

  &--text {
    padding: 0 7px;
    font-size: 12px;
  }
}

.md-sep {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.md-modes {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  background: var(--ui-fill-hover, rgba(120, 120, 128, 0.08));
  border-radius: var(--ui-radius-btn, 7px);
}

.md-mode {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 5px;
  transition: color var(--ui-dur-fast, 0.16s) ease, background var(--ui-dur-fast, 0.16s) ease;

  &:hover {
    color: var(--ui-label, #1d1d1f);
  }

  &.is-active {
    color: var(--ui-accent-text, #0062ce);
    background: var(--ui-surface, #ffffff);
    box-shadow: var(--ui-shadow-control, 0 2px 8px rgba(31, 64, 120, 0.06));
  }

  &:focus-visible {
    outline: 2px solid var(--ui-focus-ring, rgba(0, 122, 255, 0.24));
    outline-offset: 1px;
  }
}

.md-fullscreen {
  height: 28px;
  padding: 0 10px;
  background: var(--ui-surface, #ffffff);
  border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  border-radius: var(--ui-radius-btn, 7px);

  &:hover {
    color: var(--ui-accent-text, #0062ce);
    border-color: var(--ui-accent, #0071ec);
  }

  &.is-active {
    color: var(--ui-accent-text, #0062ce);
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    border-color: var(--ui-accent-line, rgba(0, 113, 236, 0.22));
    box-shadow: none;
  }
}

.ui-md-editor__body {
  display: flex;
  min-height: 0;
}

.ui-md-editor__pane {
  flex: 1 1 50%;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

.ui-md-editor__pane--preview {
  background: var(--ui-surface-subtle, #f7f8fb);
  border-left: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

.is-mode-edit .ui-md-editor__pane--edit,
.is-mode-preview .ui-md-editor__pane--preview {
  flex-basis: 100%;
}

.is-mode-preview .ui-md-editor__pane--preview {
  border-left: 0;
}

.ui-md-editor__textarea {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 100%;
  padding: 12px 14px;
  color: var(--ui-label, #1d1d1f);
  font-family: var(--ui-font-family, inherit);
  font-size: var(--ui-font-body, 13px);
  line-height: 1.75;
  resize: none;
  background: transparent;
  border: 0;
  outline: none;

  &::placeholder {
    color: var(--ui-placeholder, rgba(60, 60, 67, 0.62));
  }
}

.ui-md-editor__preview {
  padding: 12px 16px;
  font-size: var(--ui-font-body, 13px);
  line-height: 1.75;
  color: var(--ui-label, #1d1d1f);
  overflow-wrap: break-word;

  :deep(> :first-child) {
    margin-top: 0;
  }

  :deep(h1) {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 700;
    line-height: 1.35;
  }

  :deep(h2) {
    margin: 18px 0 10px;
    padding-bottom: 6px;
    font-size: 16px;
    font-weight: 650;
    line-height: 1.4;
    border-bottom: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  :deep(h3) {
    margin: 14px 0 8px;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.4;
  }

  :deep(p) {
    margin: 0 0 10px;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 10px;
    padding-left: 20px;
  }

  :deep(li) {
    margin: 4px 0;
  }

  :deep(blockquote) {
    margin: 0 0 10px;
    padding: 6px 12px;
    color: var(--ui-label-2, rgba(60, 60, 67, 0.73));
    background: var(--ui-accent-soft, rgba(0, 113, 236, 0.1));
    border-left: 3px solid var(--ui-accent, #0071ec);
    border-radius: 0 var(--ui-radius-sm, 6px) var(--ui-radius-sm, 6px) 0;
  }

  :deep(code) {
    padding: 1px 5px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));
    border-radius: 4px;
  }

  :deep(pre) {
    margin: 0 0 12px;
    padding: 10px 12px;
    overflow: auto;
    background: var(--ui-fill, rgba(120, 120, 128, 0.12));
    border-radius: var(--ui-radius-sm, 6px);

    code {
      padding: 0;
      background: transparent;
    }
  }

  :deep(a) {
    color: var(--ui-accent-text, #0062ce);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  :deep(img) {
    max-width: 100%;
    border-radius: var(--ui-radius-sm, 6px);
  }

  :deep(video) {
    display: block;
    max-width: 100%;
    margin: 0 0 12px;
    background: #000;
    border-radius: var(--ui-radius-sm, 6px);
  }

  :deep(table) {
    width: 100%;
    margin: 0 0 12px;
    border-collapse: collapse;

    th,
    td {
      padding: 6px 10px;
      text-align: left;
      border: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    }

    th {
      font-weight: 600;
      background: var(--ui-surface-subtle, #f7f8fb);
    }
  }

  :deep(hr) {
    margin: 14px 0;
    border: 0;
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
  }

  :deep(u) {
    text-decoration: underline;
  }
}

.ui-md-editor__hint {
  margin: 0;
  padding: 16px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
}

.ui-md-editor__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 5px 10px;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-micro, 11.5px);
  background: var(--ui-surface-subtle, #f7f8fb);
  border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
}

@media (max-width: 720px) {
  .ui-md-editor__body {
    flex-direction: column;
  }

  .ui-md-editor__pane--preview {
    border-top: 1px solid var(--ui-hairline, rgba(60, 60, 67, 0.14));
    border-left: 0;
  }
}
</style>
