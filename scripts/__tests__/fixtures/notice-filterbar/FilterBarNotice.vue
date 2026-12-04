<template>
  <a-card>
    <a-tabs>
      <a-tab-pane key="candidates" tab="发布候选">
        <FilterBar class="toolbar">
          <a-alert
            message="这一段是页面级口径，不该常驻在筛选栏里"
            type="info"
            show-icon
          />
          <template #actions>
            <a-button>操作</a-button>
          </template>
        </FilterBar>
      </a-tab-pane>
    </a-tabs>
  </a-card>
</template>
