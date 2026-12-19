<template>
  <a-dropdown placement="bottomRight" trigger="click">
    <a-button type="text" class="skin-btn" data-testid="admin-skin-trigger">
      <span class="skin-btn__dot" :style="{ background: currentOption.swatch }" />
      <span class="skin-btn__name">{{ currentOption.name }}</span>
      <DownOutlined />
    </a-button>
    <template #overlay>
      <a-menu class="skin-menu" :selected-keys="[skin]">
        <a-menu-item
          v-for="option in SKIN_OPTIONS"
          :key="option.key"
          :data-testid="`admin-skin-${option.key}`"
          @click="setSkin(option.key)"
        >
          <span class="skin-menu__dot" :style="{ background: option.swatch }" />
          <span class="skin-menu__name">{{ option.name }}</span>
          <span class="skin-menu__desc">{{ option.desc }}</span>
          <CheckOutlined v-if="skin === option.key" class="skin-menu__check" />
        </a-menu-item>
      </a-menu>
    </template>
  </a-dropdown>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CheckOutlined, DownOutlined } from '@ant-design/icons-vue'
import { useAdminSkinStore, type AdminSkin } from '../stores/adminSkin'

interface SkinOption {
  key: AdminSkin
  name: string
  desc: string
  swatch: string
}

// 色板只在这里当「示意块」：dot 是每套肤的「侧栏 → 画布」过渡，具体色值仍只落在令牌里
const SKIN_OPTIONS: SkinOption[] = [
  { key: 'frost', name: '霜白', desc: '冷光 · 默认', swatch: 'linear-gradient(135deg, #ffffff 0%, #dbe5f6 100%)' },
  { key: 'xuan', name: '宣纸', desc: '暖光', swatch: 'linear-gradient(135deg, #fffdf7 0%, #e8dcc6 100%)' },
  { key: 'stone', name: '青石', desc: '硬光', swatch: 'linear-gradient(135deg, #ffffff 0%, #cfd8d5 100%)' },
  { key: 'ink', name: '墨蓝', desc: '深色', swatch: 'linear-gradient(135deg, #0e1b30 0%, #245bff 100%)' },
  { key: 'stripe', name: 'Stripe', desc: '靛紫 · 渐变网格', swatch: 'linear-gradient(135deg, #0a2540 0%, #533afd 100%)' },
  { key: 'linear', name: 'Linear', desc: '深色 · 工程感', swatch: 'linear-gradient(135deg, #0f1011 0%, #5e6ad2 100%)' },
  { key: 'notion', name: 'Notion', desc: '暖白 · 深蓝粉彩', swatch: 'linear-gradient(135deg, #0a1530 0%, #ffe8d4 55%, #e6e0f5 100%)' }
]

const skinStore = useAdminSkinStore()
const skin = computed(() => skinStore.skin)
const setSkin = skinStore.setSkin

const currentOption = computed(() => SKIN_OPTIONS.find((option) => option.key === skin.value) || SKIN_OPTIONS[0])
</script>

<style scoped>
.skin-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 6px;
  color: var(--admin-text-secondary);
}

.skin-btn__dot {
  width: 14px;
  height: 14px;
  border-radius: 4px;
  border: 1px solid var(--admin-border-soft);
}

.skin-btn__name {
  font-size: var(--admin-font-size-dense);
  font-weight: 500;
}

.skin-menu {
  min-width: 216px;
  padding: 6px;
  background: var(--admin-surface);
  border-radius: 10px;
}

/* 注意：Dropdown 里的菜单项类名是 ant-dropdown-menu-item，不是 ant-menu-item——
   用后者的选择器挂不上（错挂过一次，圆点被挤成 2px 的竖线） */
.skin-menu :deep(.ant-dropdown-menu-item) {
  height: auto;
  line-height: 1.4;
  padding: 8px 10px;
  border-radius: var(--admin-radius-control);
}

.skin-menu :deep(.ant-dropdown-menu-item .ant-dropdown-menu-title-content) {
  display: flex;
  align-items: center;
  gap: 8px;
}

.skin-menu :deep(.ant-dropdown-menu-item-selected) {
  background: var(--admin-primary-soft) !important;
}

.skin-menu__dot {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1px solid var(--admin-border-soft);
}

.skin-menu__name {
  font-size: var(--admin-font-size-body);
  font-weight: 600;
  color: var(--admin-text-primary);
}

.skin-menu__desc {
  font-size: var(--admin-font-size-caption);
  color: var(--admin-text-muted);
}

.skin-menu__check {
  margin-left: auto;
  color: var(--admin-primary);
  font-size: var(--admin-font-size-caption);
}
</style>
