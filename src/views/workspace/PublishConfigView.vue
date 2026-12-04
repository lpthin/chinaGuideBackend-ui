<template>
  <div class="publish-config-page">
    <PageTitle :embedded="embedded" />
    <!-- 平台档前置条件：未选客户就读不了、也存不进去。轻量内联，不交给机器人（SPEC-UI-11 B 类） -->
    <p v-if="isPlatformMode" class="scope-hint">
      发布配置按客户分开存：请先在右上角切到「客户」并选一家，再读、再改。平台档这里不发业务请求。
    </p>
    <a-tabs v-model:activeKey="activeTab">
      <a-tab-pane key="mode" tab="发布模式配置">
        <a-card :bordered="false">
          <a-form :model="configForm" layout="vertical">
            <a-form-item label="发布模式">
              <a-radio-group v-model:value="configForm.publishMode">
                <a-radio-button value="AUTO">自动发布</a-radio-button>
                <a-radio-button value="MANUAL">人工审核</a-radio-button>
              </a-radio-group>
            </a-form-item>

            <a-form-item label="自动发布开关">
              <a-switch v-model:checked="configForm.autoPublishEnabled" />
              <span class="switch-hint">开启后，文章审核通过将自动发布</span>
            </a-form-item>

            <a-form-item label="审核流程">
              <a-select v-model:value="configForm.reviewFlow" style="width: 300px">
                <a-select-option value="NONE">无需审核</a-select-option>
                <a-select-option value="PRE_REVIEW">发布前审核</a-select-option>
                <a-select-option value="POST_REVIEW">发布后审核</a-select-option>
              </a-select>
            </a-form-item>

            <a-form-item label="发布频率限制">
              <a-input v-model:value="configForm.publishFrequency" placeholder="如: 每小时最多5篇" style="width: 300px" />
            </a-form-item>

            <a-form-item>
              <a-space>
                <a-button @click="loadConfig" :disabled="isPlatformMode">重置</a-button>
                <a-button type="primary" @click="saveConfig" :disabled="isPlatformMode">保存配置</a-button>
              </a-space>
            </a-form-item>
          </a-form>
        </a-card>
      </a-tab-pane>

      <a-tab-pane key="platform" tab="发布平台配置">
        <a-card :bordered="false">
          <template #extra>
            <a-button type="primary" @click="showAddPlatformModal" :disabled="isPlatformMode">
              <template #icon><PlusOutlined /></template>
              新增发布平台
            </a-button>
          </template>

          <DataTable
            :scroll="{ x: 'max-content' }"
            :columns="platformColumns"
            :data-source="platformList"
            :loading="platformLoading"
            :error="platformError"
            :retry="loadPlatforms"
            empty-line="这一栏还没有配置内容。"
            :pagination="{ pageSize: 10 }"
            row-key="id"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'type'">
                <a-tag :color="getPlatformTypeColor(record.type)">
                  {{ getPlatformTypeName(record.type) }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'status'">
                <a-tag :color="record.status === 1 ? 'green' : 'default'">
                  {{ record.status === 1 ? '启用' : '禁用' }}
                </a-tag>
              </template>
              <template v-else-if="column.key === 'createdAt'">
                {{ formatDateTime(record.createdAt) }}
              </template>
              <template v-else-if="column.key === 'actions'">
                <a-space>
                  <a-button type="link" size="small" @click="testPlatform(record)" :disabled="isPlatformMode">
                    <ExperimentOutlined /> 测试
                  </a-button>
                  <a-button type="link" size="small" @click="editPlatform(record)" :disabled="isPlatformMode">
                    <EditOutlined /> 编辑
                  </a-button>
                  <a-button type="link" size="small" danger @click="deletePlatform(record)" :disabled="isPlatformMode">
                    <DeleteOutlined /> 删除
                  </a-button>
                </a-space>
              </template>
            </template>
          </DataTable>
        </a-card>
      </a-tab-pane>
    </a-tabs>

    <a-modal
      v-model:open="platformModalVisible"
      :title="editingPlatform ? '编辑发布平台' : '新增发布平台'"
      @ok="handlePlatformModalOk"
      @cancel="platformModalVisible = false"
      :confirmLoading="platformSaving"
      :maskClosable="false"
      :destroyOnClose="true"
      width="600px"
    >
      <a-form :model="platformForm" layout="vertical">
        <a-form-item label="平台名称" required>
          <a-input v-model:value="platformForm.name" placeholder="请输入平台名称" />
        </a-form-item>
        <a-form-item label="平台类型" required>
          <a-select v-model:value="platformForm.type" style="width: 100%" placeholder="选择平台类型">
            <a-select-option value="WORDPRESS">WordPress</a-select-option>
            <a-select-option value="WECHAT">微信公众号</a-select-option>
            <a-select-option value="ZHIHU">知乎</a-select-option>
            <a-select-option value="JIANSHU">简书</a-select-option>
            <a-select-option value="CSDN">CSDN</a-select-option>
            <a-select-option value="JUEJIN">掘金</a-select-option>
            <a-select-option value="CUSTOM">自定义</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item label="API 地址">
          <a-input v-model:value="platformForm.apiUrl" placeholder="请输入 API 地址" />
        </a-form-item>
        <a-form-item label="用户名 / AppID">
          <a-input v-model:value="platformForm.username" placeholder="请输入用户名或 AppID" />
        </a-form-item>
        <a-form-item label="密码 / API Key">
          <a-input-password v-model:value="platformForm.password" placeholder="请输入密码或 API Key" />
        </a-form-item>
        <a-form-item label="状态">
          <a-radio-group v-model:value="platformForm.status">
            <a-radio :value="1">启用</a-radio>
            <a-radio :value="0">禁用</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model:value="platformForm.remark" :rows="3" placeholder="请输入备注信息" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { message, Modal } from 'ant-design-vue'
import {
  PlusOutlined, DeleteOutlined,
  ExperimentOutlined, EditOutlined,
} from '@ant-design/icons-vue'
import { publishConfigApi } from '../../api/workspace'
import { useAuthStore } from '../../stores/auth'
import { formatDateTime } from '../../utils/format'
import PageTitle from '../../components/PageTitle.vue'
import DataTable from '../../components/DataTable.vue'

// 嵌进「发布中心 → 发布设置」tab 时不重复渲染屏名；独立成页时仍是普通页头（2026-11-25）
defineProps<{ embedded?: boolean }>()

const authStore = useAuthStore()

const activeTab = ref('mode')
const loading = ref(false)
const platformLoading = ref(false)
const platformSaving = ref(false)
const platformModalVisible = ref(false)
const editingPlatform = ref<any>(null)

// publish_config 主键：读取后必须回传，否则后端会插入重复配置行
const configId = ref<number | null>(null)

const configForm = reactive({
  publishMode: 'MANUAL' as 'AUTO' | 'MANUAL',
  autoPublishEnabled: false,
  reviewFlow: 'NONE' as 'NONE' | 'PRE_REVIEW' | 'POST_REVIEW',
  publishFrequency: '',
})

const requestedTenantId = computed(() => (authStore.isSuperAdmin ? authStore.selectedTenantId : authStore.tenantId))
/** 平台档 = 超管没选客户：配置和平台清单都按客户存，这一档不发请求、写口全灰 */
const isPlatformMode = computed(() => requestedTenantId.value === null)

const tenantId = computed(() => requestedTenantId.value ?? undefined)

const platformList = ref<any[]>([])
const platformError = ref<string | null>(null)

const platformForm = reactive({
  name: '',
  type: 'WORDPRESS',
  apiUrl: '',
  username: '',
  password: '',
  status: 1,
  remark: '',
})

const platformColumns = [
  { title: 'ID', dataIndex: 'id', key: 'id', width: 80 },
  { title: '平台名称', dataIndex: 'name', key: 'name' },
  { title: '平台类型', key: 'type', width: 120 },
  { title: '状态', key: 'status', width: 100 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
  { title: '操作', key: 'actions', width: 200, fixed: 'right' as const },
]

function getPlatformTypeColor(type?: string) {
  const colorMap: Record<string, string> = {
    WORDPRESS: 'blue',
    WECHAT: 'green',
    ZHIHU: 'geekblue',
    JIANSHU: 'orange',
    CSDN: 'red',
    JUEJIN: 'cyan',
    CUSTOM: 'purple',
  }
  return colorMap[type || ''] || 'default'
}

function getPlatformTypeName(type?: string) {
  const nameMap: Record<string, string> = {
    WORDPRESS: 'WordPress',
    WECHAT: '微信公众号',
    ZHIHU: '知乎',
    JIANSHU: '简书',
    CSDN: 'CSDN',
    JUEJIN: '掘金',
    CUSTOM: '自定义',
  }
  return nameMap[type || ''] || type
}

async function loadConfig() {
  if (isPlatformMode.value) {
    configId.value = null
    configForm.publishMode = 'MANUAL'
    configForm.autoPublishEnabled = false
    configForm.reviewFlow = 'NONE'
    configForm.publishFrequency = ''
    return
  }
  loading.value = true
  try {
    const data = await publishConfigApi.get(tenantId.value) as any
    if (data) {
      configId.value = data.id ?? null
      configForm.publishMode = data.publishMode || 'MANUAL'
      configForm.autoPublishEnabled = !!data.autoPublishEnabled
      configForm.reviewFlow = data.reviewFlow || 'NONE'
      configForm.publishFrequency = data.publishFrequency || ''
    } else {
      configId.value = null
    }
  } catch (error: any) {
    message.error(error?.message || '加载配置失败')
  } finally {
    loading.value = false
  }
}

async function saveConfig() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  loading.value = true
  try {
    const saved = await publishConfigApi.update({
      id: configId.value,
      publishMode: configForm.publishMode,
      autoPublishEnabled: configForm.autoPublishEnabled ? 1 : 0,
      reviewFlow: configForm.reviewFlow,
      publishFrequency: configForm.publishFrequency,
    }, tenantId.value) as any
    if (saved?.id) configId.value = saved.id
    message.success('配置保存成功')
  } catch (error: any) {
    message.error(error?.message || '保存配置失败')
  } finally {
    loading.value = false
  }
}

async function loadPlatforms() {
  platformError.value = null
  if (isPlatformMode.value) {
    platformList.value = []
    return
  }
  platformLoading.value = true
  try {
    const data = await publishConfigApi.listPlatforms({ tenantId: tenantId.value }) as any
    platformList.value = Array.isArray(data) ? data : []
  } catch (error: any) {
    platformList.value = []
    platformError.value = (error as { message?: string })?.message || '加载发布平台失败'
  } finally {
    platformLoading.value = false
  }
}

function showAddPlatformModal() {
  editingPlatform.value = null
  platformForm.name = ''
  platformForm.type = 'WORDPRESS'
  platformForm.apiUrl = ''
  platformForm.username = ''
  platformForm.password = ''
  platformForm.status = 1
  platformForm.remark = ''
  platformModalVisible.value = true
}

function editPlatform(record: any) {
  editingPlatform.value = record
  platformForm.name = record.name
  platformForm.type = record.type
  platformForm.apiUrl = record.apiUrl || ''
  platformForm.username = record.username || ''
  platformForm.password = ''
  platformForm.status = Number(record.status ?? 1)
  platformForm.remark = record.remark || ''
  platformModalVisible.value = true
}

async function handlePlatformModalOk() {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  if (!platformForm.name) {
    message.error('请输入平台名称')
    return
  }
  if (!platformForm.type) {
    message.error('请选择平台类型')
    return
  }
  platformSaving.value = true
  try {
    // 编辑时不回填密码框：留空表示沿用原值，避免把明文密码显示出来
    const payload: any = { ...platformForm }
    if (editingPlatform.value) {
      if (!payload.password) delete payload.password
      await publishConfigApi.updatePlatform(editingPlatform.value.id, payload, tenantId.value)
      message.success('更新成功')
    } else {
      await publishConfigApi.createPlatform(payload, tenantId.value)
      message.success('创建成功')
    }
    platformModalVisible.value = false
    await loadPlatforms()
  } catch (error: any) {
    message.error(error?.message || '操作失败')
  } finally {
    platformSaving.value = false
  }
}

function deletePlatform(record: any) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  Modal.confirm({
    title: '确认删除',
    content: `确定删除发布平台「${record.name}」吗？删除后不可恢复。`,
    okText: '确定',
    cancelText: '取消',
    onOk: async () => {
      try {
        await publishConfigApi.deletePlatform(record.id, tenantId.value)
        message.success('删除成功')
        await loadPlatforms()
      } catch (error: any) {
        message.error(error?.message || '删除失败')
      }
    },
  })
}

async function testPlatform(record: any) {
  if (isPlatformMode.value) {
    message.warning('请先在右上角选择客户')
    return
  }
  try {
    const res = await publishConfigApi.testPlatform(record.id, tenantId.value) as any
    if (res?.success) {
      message.success(res.message || '连接测试成功')
    } else {
      message.error(res?.message || '连接测试失败')
    }
  } catch (error: any) {
    message.error(error?.message || '连接测试失败')
  }
}

onMounted(() => {
  loadConfig()
  loadPlatforms()
})

// 顶栏切客户不会重挂这一屏：不盯着它，切过去之后配置和平台清单还是上一家的
watch(requestedTenantId, () => {
  loadConfig()
  loadPlatforms()
})
</script>

<style scoped lang="less">
.publish-config-page {
  width: 100%;
  padding: 8px 0;
}

.scope-hint {
  margin-bottom: 16px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
  line-height: 20px;
}

.switch-hint {
  margin-left: 12px;
  color: var(--admin-text-muted);
  font-size: var(--admin-font-size-dense);
}
</style>
