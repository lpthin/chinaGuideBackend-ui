<script setup lang="ts">
import { computed, ref } from 'vue'
import MediaImageLibraryModal from './MediaImageLibraryModal.vue'

/**
 * 图片字段的统一入口：手填地址仍然可以（外链与刚上传还没入库的图要用），
 * 但多给两条真路——从素材库挑一张，或在挑图弹窗里就地上传。
 *
 * <p>为什么必须有「挑」这条路：区块/Banner/案例封面的图槽此前只有一个 URL 输入框，
 * 运营要么手抄地址（抄错就是一张碎图），要么先跑去别的页面上传再回来粘。</p>
 */
const props = withDefaults(defineProps<{
  modelValue?: string
  placeholder?: string
  /** 不传则按当前登录态推断（超管取右上角选定的客户，租户取自己） */
  tenantId?: number | null
  size?: 'small' | 'middle'
  /** 视频槽（横幅视频）：素材库只列视频，上传也只收 mp4/webm */
  fileType?: 'image' | 'video'
}>(), {
  modelValue: '',
  placeholder: '图片地址，可从素材库挑或就地上传',
  tenantId: null,
  size: 'middle',
  fileType: 'image'
})

const emit = defineEmits<{ 'update:modelValue': [string] }>()

const visible = ref(false)
const preview = computed(() => (props.modelValue || '').trim())
const isVideo = computed(() => props.fileType === 'video')
const mediaWord = computed(() => isVideo.value ? '视频' : '图片')

function write(url: string) {
  emit('update:modelValue', url)
}

function clear() {
  emit('update:modelValue', '')
}
</script>

<template>
  <div class="media-field">
    <a-input :value="modelValue" :size="size" :placeholder="placeholder" @update:value="write($event)">
      <template #addonAfter>
        <a-button type="link" size="small" @click="visible = true">从素材库选</a-button>
      </template>
    </a-input>
    <div v-if="preview" class="media-field__preview">
      <video v-if="isVideo" :src="preview" class="media-field__video" controls preload="metadata"></video>
      <img v-else :src="preview" alt="" @error="(event:any) => (event.target.style.opacity = 0.25)">
      <div class="media-field__preview-meta">
        <span class="media-field__url">{{ preview }}</span>
        <a-button type="link" size="small" @click="clear">清空</a-button>
      </div>
    </div>
    <p v-else class="media-field__empty">
      还没配{{ mediaWord }}：空的{{ mediaWord }}位在访客那里就是一块空白。
    </p>

    <!-- v-if：不打开就不挂载——挑图弹窗一挂载就会去列素材库 -->
    <MediaImageLibraryModal
      v-if="visible"
      v-model:open="visible"
      :tenant-id="tenantId"
      :file-type="fileType"
      :title="isVideo ? '从素材库挑一条视频' : '从素材库挑一张图'"
      @pick="write"
    />
  </div>
</template>

<style scoped>
.media-field__preview {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.media-field__preview img,
.media-field__video {
  width: 96px;
  height: 54px;
  object-fit: cover;
  border: 1px solid var(--ant-color-border, var(--ui-hairline, rgba(60, 60, 67, 0.14)));
  border-radius: 4px;
  background: var(--ui-surface-subtle, #f7f8fb);
}
.media-field__preview-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.media-field__url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
}
.media-field__empty {
  margin: 6px 0 0;
  color: var(--ui-label-3, rgba(60, 60, 67, 0.5));
  font-size: var(--ui-font-caption, 12.5px);
}
</style>
