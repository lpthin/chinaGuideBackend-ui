<template>
  <div class="company-info-page">
  <!-- 「维护企业信息与画像」的口径已搬进引导机器人（SPEC-UI-11 R-9）：首访说一句，全文在页头问号里 -->
  <div class="company-info-layout" :class="{ 'has-preview': showPreview }">
    <aside v-if="showPreview" class="company-info-preview" aria-label="企业信息即时预览">
      <UiCard class="preview-card" radius="card" padding="md">
        <template #header>
          <div class="preview-head">
            <span class="preview-kicker">即时预览</span>
            <span class="preview-note">输入后自动更新</span>
          </div>
        </template>
        <div class="preview-identity">
          <div class="preview-logo">
            <img v-if="preview.logoUrl" :src="preview.logoUrl" alt="公司 Logo" />
            <span v-else class="preview-logo__initial">{{ previewInitial }}</span>
          </div>
          <div class="preview-name">
            <h3 class="preview-name__main">{{ preview.companyName || '公司名称' }}</h3>
            <p v-if="preview.englishName || preview.shortName" class="preview-name__sub">
              {{ preview.englishName || preview.shortName }}
            </p>
          </div>
        </div>
        <p class="preview-intro" :class="{ 'is-empty': !preview.introduction }">
          {{ preview.introduction || '还没有填写公司简介，右侧填写后会显示在这里。' }}
        </p>
        <dl v-if="previewContactRows.length" class="preview-contact">
          <div v-for="row in previewContactRows" :key="row.label" class="preview-contact__row">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
        <p v-else class="preview-contact__empty">填写联系方式后会显示在这里</p>
      </UiCard>
    </aside>
    <div class="company-info-config">
  <SettingsPage
    :groups="groups"
    :progress-bands="PROGRESS_BANDS"
    two-column
    :loading="loading"
    :not-sent="notSentNotice"
    :read-failed="readFailed"
    :embedded="embedded"
  >
    <template #actions>
      <a-space>
        <a-select
          :value="translationLocale || sourceLocale"
          style="width: 150px"
          data-company-locale-select
          @change="onCompanyLocaleChange"
        >
          <a-select-option :value="sourceLocale">{{ sourceLocale === 'zh-CN' ? '中文（源语言）' : sourceLocale }}</a-select-option>
          <a-select-option v-if="sourceLocale !== 'en'" value="en">English（译文）</a-select-option>
        </a-select>
        <a-button v-if="translationLocale && translationLocale !== sourceLocale" @click="openTranslationModal">
          编辑译文
        </a-button>
        <a-button :disabled="!canEdit" @click="handleReset">重置</a-button>
        <a-button
          v-if="companyRecordId"
          :loading="translating"
          :disabled="translating"
          @click="translateCompany"
        >翻译企业信息</a-button>
        <a-button
          type="primary"
          class="company-save-btn"
          :class="{ 'is-saved': saveDone && !saving }"
          :loading="saving"
          :disabled="saving || !canEdit"
          @click="handleSave"
        >
          <template #icon>
            <CheckOutlined v-if="saveDone && !saving" />
          </template>
          保存修改
        </a-button>
      </a-space>
    </template>

    <template #retry>
      <a-button type="primary" :disabled="requestedTenantId === null" @click="loadCompanyInfo">
        重新读取
      </a-button>
    </template>

    <template #basic>
      <a-alert
        v-if="translationLocale && translationLocale !== sourceLocale"
        type="info"
        show-icon
        style="margin-bottom: 12px"
        :message="`当前查看：${translationLocale} 译文 · 状态：${localeStateText(translationState)}`"
        description="中文源文是企业信息的主档；英文译文单独存在 portal_company_info_translation 一行，未填不会拿中文冒充。"
      />
      <a-form layout="vertical" :model="form">
        <a-row :gutter="16">
          <a-col :xs="24" :sm="12">
            <a-form-item label="公司名称" required>
              <a-input v-model:value="form.companyName" placeholder="请输入公司名称" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="英文名称">
              <a-input v-model:value="form.englishName" placeholder="请输入英文名称" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="公司简称">
              <a-input v-model:value="form.shortName" placeholder="请输入公司简称" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="成立日期">
              <a-date-picker
                v-model:value="foundedDateVal"
                style="width: 100%"
                placeholder="选择成立日期"
                value-format="YYYY-MM-DD"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="统一社会信用代码">
              <a-input v-model:value="form.creditCode" placeholder="请输入统一社会信用代码" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="法人代表">
              <a-input v-model:value="form.legalRepresentative" placeholder="请输入法人代表姓名" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="公司地址">
              <a-input v-model:value="form.address" placeholder="请输入详细地址" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="8">
            <a-form-item label="所在省份">
              <!-- 省份清单的唯一出处是后端 GET /company/provinces（Spec-Q P3）。
                   改之前这一格在模板里只列了 8 个省，河南 / 福建 / 天津的客户选不到自己那一省。 -->
              <a-select
                v-model:value="form.provinceName"
                style="width: 100%"
                placeholder="选择省份"
                allow-clear
                filterable
                :options="provinceOptions"
                :not-found-content="provinceHint"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="8">
            <a-form-item label="所在城市">
              <!-- 城市不列清单：地级市三百多个，仓里没有权威的一份，写死任何一版都是「选不到」的来源。
                   这一格后端本来就是一列自由文本（company_info.city_name）。 -->
              <a-input v-model:value="form.cityName" placeholder="请输入所在城市，如 郑州市" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="8">
            <a-form-item label="邮政编码">
              <a-input v-model:value="form.postalCode" placeholder="请输入邮政编码" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="ICP备案号">
              <a-input v-model:value="form.icpNumber" placeholder="如 浙ICP备2026000001号" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </template>

    <template #contact>
      <a-form layout="vertical" :model="form">
        <a-row :gutter="16">
          <a-col :xs="24" :sm="12">
            <a-form-item label="联系电话">
              <a-input v-model:value="form.phone" placeholder="请输入联系电话" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="传真号码">
              <a-input v-model:value="form.fax" placeholder="请输入传真号码" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="电子邮箱">
              <a-input v-model:value="form.email" placeholder="请输入电子邮箱" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="官方网站">
              <a-input v-model:value="form.website" placeholder="请输入官方网站" />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="客服热线">
              <a-input v-model:value="form.serviceHotline" placeholder="请输入客服热线" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </template>

    <template #intro>
      <a-form layout="vertical" :model="form">
        <a-form-item label="公司简介">
          <a-textarea
            v-model:value="form.introduction"
            :rows="5"
            placeholder="请输入公司简介"
            :maxlength="2000"
            show-count
          />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :xs="24" :sm="12">
            <a-form-item label="主营业务">
              <a-textarea
                v-model:value="form.business"
                :rows="3"
                placeholder="请输入主营业务"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="企业文化">
              <a-textarea
                v-model:value="form.culture"
                :rows="3"
                placeholder="请输入企业文化"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </template>

    <template #profile>
      <a-alert v-if="profileFailed" type="error" show-icon style="margin-bottom: 16px">
        <template #message>
          画像词表没取到，刷新重试：行业 / 目标市场 / 目标用户 / 商业模式的下拉暂时是空的，不是没有可选项。
          <a-button size="small" type="link" @click="loadProfileVocabulary">重新取词表</a-button>
        </template>
      </a-alert>
      <div class="advanced-toggle-row">
        <button
          type="button"
          class="advanced-toggle"
          :aria-expanded="profileOpen"
          @click="profileOpen = !profileOpen"
        >
          <span>{{ profileOpen ? '收起高级字段' : '展开高级字段' }}</span>
          <DownOutlined class="advanced-toggle__chev" :class="{ 'is-open': profileOpen }" />
        </button>
        <span class="advanced-toggle__hint">行业画像与搜索语言，可选</span>
      </div>
      <a-form v-show="profileOpen" layout="vertical" :model="form">
        <a-row :gutter="16">
          <a-col :xs="24" :sm="12">
            <a-form-item label="行业分类">
              <a-cascader
                v-model:value="industryPath"
                :options="industryOptions"
                :not-found-content="profileHint(PROFILE_QUESTION_KEYS.industry)"
                filterable
                clearable
                style="width:100%"
                placeholder="选择主行业 / 细分行业"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="目标市场">
              <a-select
                v-model:value="targetRegionsList"
                mode="multiple"
                :options="regionOptions"
                :not-found-content="profileHint(PROFILE_QUESTION_KEYS.targetRegions)"
                filterable
                allow-clear
                style="width:100%"
                placeholder="多选，可输入自定义市场"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="目标用户">
              <a-select
                v-model:value="targetAudienceList"
                mode="multiple"
                :options="audienceOptions"
                :not-found-content="profileHint(PROFILE_QUESTION_KEYS.targetAudience)"
                filterable
                allow-clear
                style="width:100%"
                placeholder="多选，可输入自定义用户"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="商业模式">
              <a-select
                v-model:value="businessModelList"
                mode="multiple"
                :options="businessModelOptions"
                :not-found-content="profileHint(PROFILE_QUESTION_KEYS.businessModel)"
                filterable
                allow-clear
                style="width:100%"
                placeholder="多选，可输入自定义模式"
              />
            </a-form-item>
          </a-col>
          <a-col :xs="24" :sm="12">
            <a-form-item label="搜索语言">
              <a-select
                v-model:value="searchLocalesList"
                mode="multiple"
                :options="localeOptions"
                filterable
                allow-clear
                style="width:100%"
                placeholder="多选，如 en/ja/ko"
              />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="核心产品/栏目">
              <a-textarea
                v-model:value="form.coreProducts"
                :rows="2"
                placeholder="后续用于判断该收集哪些行业主题"
              />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </template>

    <template #keywords>
      <div class="advanced-toggle-row">
        <button
          type="button"
          class="advanced-toggle"
          :aria-expanded="keywordsOpen"
          @click="keywordsOpen = !keywordsOpen"
        >
          <span>{{ keywordsOpen ? '收起高级字段' : '展开高级字段' }}</span>
          <DownOutlined class="advanced-toggle__chev" :class="{ 'is-open': keywordsOpen }" />
        </button>
        <span class="advanced-toggle__hint">竞品域名与关键词，可选</span>
      </div>
      <a-form v-show="keywordsOpen" layout="vertical" :model="form">
        <a-form-item label="竞品域名">
          <div class="list-editor">
            <div
              v-for="(_, index) in competitorDomainsList"
              :key="`competitor-${index}`"
              class="list-editor-row"
            >
              <a-input
                v-model:value="competitorDomainsList[index]"
                placeholder="如 travelchinaguide.com"
              />
              <a-button type="primary" variant="link" @click="addListItem(competitorDomainsList)">
                添加
              </a-button>
              <a-button variant="link" danger @click="removeListItem(competitorDomainsList, index)">
                删除
              </a-button>
            </div>
          </div>
        </a-form-item>
        <a-form-item label="种子关键词">
          <div class="list-editor">
            <div
              v-for="(_, index) in seedKeywordsList"
              :key="`seed-${index}`"
              class="list-editor-row"
            >
              <a-input
                v-model:value="seedKeywordsList[index]"
                placeholder="用于启动行业热词收集"
              />
              <a-button type="primary" variant="link" @click="addListItem(seedKeywordsList)">
                添加
              </a-button>
              <a-button variant="link" danger @click="removeListItem(seedKeywordsList, index)">
                删除
              </a-button>
            </div>
          </div>
        </a-form-item>
        <a-form-item label="排除关键词">
          <div class="list-editor">
            <div
              v-for="(_, index) in excludedKeywordsList"
              :key="`excluded-${index}`"
              class="list-editor-row"
            >
              <a-input
                v-model:value="excludedKeywordsList[index]"
                placeholder="不希望采集/生成的词，如无关品牌、成人、灰产词"
              />
              <a-button type="primary" variant="link" @click="addListItem(excludedKeywordsList)">
                添加
              </a-button>
              <a-button variant="link" danger @click="removeListItem(excludedKeywordsList, index)">
                删除
              </a-button>
            </div>
          </div>
        </a-form-item>
      </a-form>
    </template>

    <template #brand>
      <div class="logo-upload-section">
        <div class="upload-item">
          <div class="upload-label">公司Logo</div>
          <a-upload
            list-type="picture-card"
            :file-list="logoFileList"
            :before-upload="beforeUpload"
            :max-count="1"
            :disabled="!canEdit"
            @change="handleLogoChange"
          >
            <div>
              <PlusOutlined />
              <div style="margin-top: 8px">上传Logo</div>
            </div>
          </a-upload>
          <div class="upload-tip">建议尺寸：200x200像素</div>
        </div>

        <div class="upload-item upload-item--gap">
          <div class="upload-label">站点图标（Favicon）</div>
          <a-upload
            list-type="picture-card"
            :file-list="faviconFileList"
            :before-upload="beforeFaviconUpload"
            :max-count="1"
            :disabled="!canEdit"
            @change="handleFaviconChange"
          >
            <div>
              <PlusOutlined />
              <div style="margin-top: 8px">上传图标</div>
            </div>
          </a-upload>
          <div class="upload-tip">建议尺寸：64x64像素</div>
        </div>
      </div>
    </template>

    <template #social>
      <a-form layout="vertical" :model="form">
        <a-form-item label="微信公众号">
          <a-input v-model:value="form.wechat" placeholder="请输入微信公众号名称">
            <template #prefix>
              <WechatOutlined />
            </template>
          </a-input>
        </a-form-item>
        <a-form-item label="微博">
          <a-input v-model:value="form.weibo" placeholder="请输入微博账号">
            <template #prefix>
              <WeiboCircleOutlined />
            </template>
          </a-input>
        </a-form-item>
        <a-form-item label="抖音">
          <a-input v-model:value="form.douyin" placeholder="请输入抖音账号">
            <template #prefix>
              <PlayCircleOutlined />
            </template>
          </a-input>
        </a-form-item>
        <a-form-item label="LinkedIn">
          <a-input v-model:value="form.linkedin" placeholder="请输入LinkedIn账号">
            <template #prefix>
              <LinkedinFilled />
            </template>
          </a-input>
        </a-form-item>
        <a-form-item label="GitHub">
          <a-input v-model:value="form.github" placeholder="请输入GitHub账号">
            <template #prefix>
              <GithubFilled />
            </template>
          </a-input>
        </a-form-item>
      </a-form>
    </template>

    <template #qualification>
      <a-form layout="vertical" :model="form">
        <a-form-item label="资质文件">
          <a-upload
            v-model:file-list="certificateFileList"
            :before-upload="beforeCertificateUpload"
            multiple
            list-type="picture-card"
            :disabled="!canEdit"
          >
            <div>
              <PlusOutlined />
              <div style="margin-top: 8px">上传资质</div>
            </div>
          </a-upload>
          <div class="upload-tip">支持上传营业执照、资质证书、荣誉证书等</div>
        </a-form-item>
      </a-form>
    </template>
  </SettingsPage>
    </div>
  </div>

  <a-modal
    v-model:open="translationModalOpen"
    :title="`编辑企业信息译文（${translationLocale}）`"
    width="680px"
    :confirm-loading="translationSaving"
    @ok="saveCompanyTranslation"
  >
    <a-form layout="vertical" :model="translationForm">
      <a-row :gutter="16">
        <a-col :span="12">
          <a-form-item label="公司名称（译文）">
            <a-input v-model:value="translationForm.companyName" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="公司简称（译文）">
            <a-input v-model:value="translationForm.shortName" />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="公司地址（译文）">
            <a-input v-model:value="translationForm.address" />
          </a-form-item>
        </a-col>
        <a-col :span="8">
          <a-form-item label="省份（译文）">
            <a-input v-model:value="translationForm.provinceName" />
          </a-form-item>
        </a-col>
        <a-col :span="8">
          <a-form-item label="城市（译文）">
            <a-input v-model:value="translationForm.cityName" />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="公司简介（译文）">
            <a-textarea v-model:value="translationForm.introduction" :rows="4" />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="主营业务（译文）">
            <a-textarea v-model:value="translationForm.business" :rows="3" />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="企业文化（译文）">
            <a-textarea v-model:value="translationForm.culture" :rows="3" />
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>
  </a-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, type Ref } from 'vue'
import { localeStateText } from '../../utils/localeStamps'
import message from 'ant-design-vue/es/message'
import {
  PlusOutlined,
  WechatOutlined,
  WeiboCircleOutlined,
  PlayCircleOutlined,
  LinkedinFilled,
  GithubFilled,
  CheckOutlined,
  DownOutlined,
} from '@ant-design/icons-vue'
import { companyInfoApi } from '@/api/portal'
import { portalTranslationApi } from '@/api/portalTranslations'
import { describeHttpError } from '@/api/http'
import { PROFILE_QUESTION_KEYS, findProfileQuestion, vocabularyApi } from '@/api/siteBriefs'
import type { BriefVocabularyQuestion, SiteBriefVocabulary } from '@/api/siteBriefs'
import type { CompanyInfo, CompanyInfoForm } from '@/types/portal'
import { useAuthStore } from '../../stores/auth'
import { logError } from '../../utils/errorLog'
import SettingsPage from '../../components/SettingsPage.vue'
import { UiCard } from '../../components/ui'
import {
  COMPANY_GROUPS,
  COMPANY_MULTI_VALUE_KEYS,
  buildCompanyGroups,
  defaultCompanyForm
} from './companyInfoFields'
import { ROBOT_PAGE_CARDS } from '../../copy/robot'
import { useRobotNotices } from '../../composables/useRobotNotices'

// 嵌在「站点资料」的 tab 里时由外层页画标题，这一页不再重复一条页头
defineProps<{ embedded?: boolean }>()

// 首访那一句与页头问号读的是 copy/robot.ts 里的同一张卡（SPEC-UI-11 R-9）
const robot = useRobotNotices()

/**
 * 分组进度条（批 2 UI 收敛）：37 项按信息域聚合成 6 条彩条——前五条各取一组，
 * 右列三组（品牌资产 / 社媒账号 / 资质文件）合成一条「品牌与资质」，8 张卡的纯文字锚点排不再占首屏。
 * 分子分母仍由 SettingsPage 按同一份字段清单算，这里只声明聚法；点击跳到该带第一组的卡。
 */
const PROGRESS_BANDS = [
  { label: '基础信息', keys: ['basic'] },
  { label: '联系方式', keys: ['contact'] },
  { label: '公司简介', keys: ['intro'] },
  { label: '行业与画像', keys: ['profile'] },
  { label: '竞品与关键词', keys: ['keywords'] },
  { label: '品牌与资质', keys: ['brand', 'social', 'qualification'] }
] as const

const auth = useAuthStore()
// 超管要选定一家客户才发请求；原来这里用「没选就退回 1 号家」，读的和保存的都落到了 1 号家。
const requestedTenantId = computed<number | null>(() => {
  if (auth.isSuperAdmin) return auth.selectedTenantId ?? null
  return auth.user?.tenantId ?? null
})
/**
 * 没选定客户才在页头说这一句；选了一家时它不该出现在屏上（旧测试钉的就是这个）。
 * 「这一屏只摆编号 X 那一家」那句话原来挂在同一个 alert 上，但那时它压根不渲（`v-if` 只认 null 那一支），
 * 现在收成这一个 computed，少一个永远不会被念到的分支。
 */
const notSentNotice = computed(() => {
  if (requestedTenantId.value !== null) return ''
  return auth.isSuperAdmin
    ? '当前没有选定客户，这一屏不发请求、也不摆任何一家的企业信息，表单里是空的。请在右上角选一家客户。'
    : '登录信息里没有客户编号，这一屏不发请求、也不摆数。'
})
const loading = ref(false)
const saving = ref(false)
/** 读失败的后端原话。非空时整组卡退场，保存也一起锁住——见 loadCompanyInfo 那一段的说明 */
const readFailed = ref('')

/** 能改的前提有两条：选定了客户，而且这一屏真读回来过（没读回来时表单是空的，保存等于覆盖） */
const canEdit = computed(() => requestedTenantId.value !== null && !readFailed.value)

const logoFileList = ref<any[]>([])
const faviconFileList = ref<any[]>([])
const certificateFileList = ref<any[]>([])

/**
 * 行业/市场/用户/商业模式的下拉词表唯一真相在后端（Spec §5 回写补充第 1 条）：
 * 这里与站点管理读的是同一份 `GET /portal/vocabulary` 的 questions——以前这两页各抄一份
 * 中文清单（同一值两处可填的病），现在只按题目 key 取题、把 code→label 透传给控件。
 * 取不到词表时下拉里明说「词表没取到，刷新重试」，绝不退回写死的默认值（I-1）。
 */
const profileVocabulary = ref<SiteBriefVocabulary | null>(null)
const profileFailed = ref(false)
const profileLoading = ref(true)

async function loadProfileVocabulary() {
  profileFailed.value = false
  try {
    profileVocabulary.value = await vocabularyApi.portalVocabulary()
  } catch (error) {
    profileVocabulary.value = null
    profileFailed.value = true
  } finally {
    profileLoading.value = false
  }
}

function profileQuestion(key: string): BriefVocabularyQuestion | null {
  return findProfileQuestion(profileVocabulary.value, key)
}

function profileOptions(key: string) {
  return (profileQuestion(key)?.options ?? []).map(option => ({ value: option.code, label: option.label }))
}

function profileHint(key: string): string {
  if (profileLoading.value) return '词表加载中…'
  if (profileFailed.value) return '词表没取到，刷新重试'
  if (!profileQuestion(key)) return '词表里没这道题，刷新重试'
  return '没有可选项'
}

const industryOptions = computed(() => {
  const question = profileQuestion(PROFILE_QUESTION_KEYS.industry)
  return (question?.options ?? []).map(option => ({
    value: option.code,
    label: option.label,
    children: (option.children ?? []).map(child => ({ value: child.code, label: child.label }))
  }))
})

const regionOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.targetRegions))
const audienceOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.targetAudience))
const businessModelOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.businessModel))

// 语言清单同样只认后端那一份词表（见 PROFILE_QUESTION_KEYS.languages 上的注释）
const localeOptions = computed(() => profileOptions(PROFILE_QUESTION_KEYS.languages))

/**
 * 省份清单读后端那一份（`GET /company/provinces`，Spec-Q P3）。
 * 三态和词表那一格同一条口径：加载中 / 没取到（读失败，说清不是「没有省」）/ 真回空清单。
 */
const provinceList = ref<string[]>([])
const provinceFailed = ref(false)
const provinceLoading = ref(true)

async function loadProvinces() {
  provinceFailed.value = false
  provinceLoading.value = true
  try {
    const data = await companyInfoApi.provinces()
    // 后端答了但回空（回包不是异常）不算读失败，只算「这一份清单是空的」
    provinceList.value = Array.isArray(data) ? data : []
  } catch (error) {
    provinceList.value = []
    provinceFailed.value = true
  } finally {
    provinceLoading.value = false
  }
}

const provinceOptions = computed(() =>
  provinceList.value.map(name => ({ value: name, label: name }))
)

function provinceHintText(): string {
  if (provinceLoading.value) return '省份清单加载中…'
  if (provinceFailed.value) return '省份清单没取到，刷新重试（不是没有省份）'
  if (!provinceList.value.length) return '后端这份省份清单是空的，请提工单'
  return '没有可选项'
}

const provinceHint = computed(provinceHintText)

const form = reactive<CompanyInfoForm>(defaultCompanyForm())
const companyRecordId = ref<number | null>(null)
/** 当前企业信息所属站点：读回后固定住，后续保存/译文/上传都显式带 ?siteId=，避免默认站切换写错站 */
const activeSiteId = ref<number | null>(null)
const translating = ref(false)

/** P1 语言档：企业信息单条记录，按源语言/译文切换查看；英文译文可单独编辑 */
const sourceLocale = ref('zh-CN')
const translationLocale = ref('')
const translationState = ref('ok')
const translationModalOpen = ref(false)
const translationSaving = ref(false)
const translationForm = reactive({
  companyName: '',
  shortName: '',
  address: '',
  cityName: '',
  provinceName: '',
  introduction: '',
  business: '',
  culture: '',
  copyrightText: '',
})

async function onCompanyLocaleChange(value: string) {
  translationLocale.value = value === sourceLocale.value ? '' : value
  if (!translationLocale.value || requestedTenantId.value === null) {
    translationState.value = 'ok'
    return
  }
  try {
    const data = await companyInfoApi.getLocalized(requestedTenantId.value, translationLocale.value, activeSiteId.value)
    sourceLocale.value = data?.sourceLocale || sourceLocale.value
    translationState.value = data?.translationState || 'missing'
    Object.assign(translationForm, {
      companyName: data?.companyName || '',
      shortName: data?.shortName || '',
      address: data?.address || '',
      cityName: data?.cityName || '',
      provinceName: data?.provinceName || '',
      introduction: data?.introduction || '',
      business: data?.business || '',
      culture: data?.culture || '',
      copyrightText: data?.copyrightText || '',
    })
    if (translationState.value === 'missing' || translationState.value === 'failed') {
      message.info(`该语言${localeStateText(translationState.value)}：可点「编辑译文」补填，或点「翻译企业信息」重新生成`)
    }
  } catch (error) {
    message.error(`读取译文失败：${describeHttpError(error)}`)
  }
}

function openTranslationModal() {
  translationModalOpen.value = true
}

async function saveCompanyTranslation() {
  if (!translationLocale.value || requestedTenantId.value === null) return
  translationSaving.value = true
  try {
    const data = await companyInfoApi.saveTranslation(translationLocale.value, { ...translationForm }, requestedTenantId.value, activeSiteId.value)
    translationState.value = data?.translationState || 'ok'
    message.success('译文已保存')
    translationModalOpen.value = false
  } catch (error) {
    message.error(`保存译文失败：${describeHttpError(error)}`)
  } finally {
    translationSaving.value = false
  }
}

async function translateCompany() {
  if (!companyRecordId.value || translating.value) {
    return
  }
  translating.value = true
  try {
    const result = await portalTranslationApi.translate('company', companyRecordId.value)
    message.success(`已生成译文：${(result.targetLocales || []).join(' / ') || '无目标语言'}`)
  } catch (error) {
    message.error(`翻译失败：${describeHttpError(error)}`)
  } finally {
    translating.value = false
  }
}
const industryPath = ref<string[]>([])
const targetRegionsList = ref<string[]>([])
const targetAudienceList = ref<string[]>([])
const businessModelList = ref<string[]>([])
const searchLocalesList = ref<string[]>([])
const competitorDomainsList = ref<string[]>([''])
const seedKeywordsList = ref<string[]>([''])
const excludedKeywordsList = ref<string[]>([''])

/** 完成度读数取值时，这 7 格来自逐行/多选控件，得先折算成后端那一列的字符串 */
const multiValueLists: Record<string, Ref<string[]>> = {
  targetRegions: targetRegionsList,
  targetAudience: targetAudienceList,
  businessModel: businessModelList,
  searchLocales: searchLocalesList,
  competitorDomains: competitorDomainsList,
  seedKeywords: seedKeywordsList,
  excludedKeywords: excludedKeywordsList
}

const foundedDateVal = computed({
  get: () => form.foundedDate || undefined,
  set: (val: any) => {
    form.foundedDate = val || ''
  }
})

/** 高级字段折叠（行业画像 / 竞品关键词默认收起） */
const profileOpen = ref(false)
const keywordsOpen = ref(false)

/** 左侧 300px 即时预览：输入后 0.15s 刷新，不阻塞表单 */
const preview = reactive({
  companyName: '',
  englishName: '',
  shortName: '',
  logoUrl: '',
  introduction: '',
  phone: '',
  email: '',
  website: '',
  serviceHotline: '',
  address: ''
})
let previewTimer: ReturnType<typeof setTimeout> | null = null

function syncPreview() {
  Object.assign(preview, {
    companyName: form.companyName || '',
    englishName: form.englishName || '',
    shortName: form.shortName || '',
    logoUrl: form.logoUrl || '',
    introduction: form.introduction || '',
    phone: form.phone || '',
    email: form.email || '',
    website: form.website || '',
    serviceHotline: form.serviceHotline || '',
    address: form.address || ''
  })
}

watch(
  () => [
    form.companyName,
    form.englishName,
    form.shortName,
    form.logoUrl,
    form.introduction,
    form.phone,
    form.email,
    form.website,
    form.serviceHotline,
    form.address
  ],
  () => {
    if (previewTimer) clearTimeout(previewTimer)
    previewTimer = setTimeout(syncPreview, 150)
  }
)

const showPreview = computed(() => requestedTenantId.value !== null && !readFailed.value)

const previewInitial = computed(() => {
  const source = (preview.shortName || preview.companyName || '企').trim()
  return source.charAt(0) || '企'
})

const previewContactRows = computed(() =>
  [
    { label: '联系电话', value: preview.phone },
    { label: '电子邮箱', value: preview.email },
    { label: '官方网站', value: preview.website },
    { label: '客服热线', value: preview.serviceHotline },
    { label: '公司地址', value: preview.address }
  ].filter(row => row.value.trim() !== '')
)

/** 保存成功后的对勾反馈（短暂显示，按钮文案不变） */
const saveDone = ref(false)
let saveDoneTimer: ReturnType<typeof setTimeout> | null = null
function markSaved() {
  saveDone.value = true
  if (saveDoneTimer) clearTimeout(saveDoneTimer)
  saveDoneTimer = setTimeout(() => {
    saveDone.value = false
  }, 1800)
}

function parseList(value?: string): string[] {
  const items = (value || '')
    .split(/[，,\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
  return items.length ? items : ['']
}

function joinList(items: string[]): string {
  return items.map((item) => item.trim()).filter(Boolean).join(',')
}

function addListItem(items: string[]) {
  items.push('')
}

function removeListItem(items: string[], index: number) {
  if (items.length === 1) {
    items[0] = ''
    return
  }
  items.splice(index, 1)
}

/** 这一格现在算不算有值——级联、多选、逐行编辑那 9 格走它们自己的控件值 */
function fieldValueOf(key: string): string {
  if (key === 'industry') return industryPath.value[0] || ''
  if (key === 'subIndustry') return industryPath.value[1] || ''
  if ((COMPANY_MULTI_VALUE_KEYS as readonly string[]).includes(key)) {
    return joinList(multiValueLists[key].value)
  }
  const raw = (form as Record<string, unknown>)[key]
  return raw == null ? '' : String(raw)
}

const groups = computed(() => {
  const values: Record<string, string> = {}
  for (const group of COMPANY_GROUPS) {
    for (const field of group.fields) {
      values[field.key] = fieldValueOf(field.key)
    }
  }
  return buildCompanyGroups(values)
})

function clearForm() {
  Object.assign(form, defaultCompanyForm())
  activeSiteId.value = null
  industryPath.value = []
  targetRegionsList.value = []
  targetAudienceList.value = []
  businessModelList.value = []
  searchLocalesList.value = []
  competitorDomainsList.value = ['']
  seedKeywordsList.value = ['']
  excludedKeywordsList.value = ['']
  logoFileList.value = []
  faviconFileList.value = []
  certificateFileList.value = []
  syncPreview()
}

function fillFormFromData(data: CompanyInfo) {
  Object.assign(form, defaultCompanyForm(), data)
  companyRecordId.value = Number((data as unknown as { id?: number }).id) || null
  activeSiteId.value = Number((data as unknown as { siteId?: number }).siteId) || null
  industryPath.value = [data.industry, data.subIndustry].filter(Boolean) as string[]
  targetRegionsList.value = parseList(data.targetRegions).filter(Boolean)
  targetAudienceList.value = parseList(data.targetAudience).filter(Boolean)
  businessModelList.value = parseList(data.businessModel).filter(Boolean)
  searchLocalesList.value = parseList(data.searchLocales).filter(Boolean)
  competitorDomainsList.value = parseList(data.competitorDomains)
  seedKeywordsList.value = parseList(data.seedKeywords)
  excludedKeywordsList.value = parseList(data.excludedKeywords)

  if (data.logoUrl) {
    logoFileList.value = [{
      uid: '-1',
      name: 'logo.png',
      status: 'done',
      url: data.logoUrl
    }]
  }
  if (data.faviconUrl) {
    faviconFileList.value = [{
      uid: '-1',
      name: 'favicon.png',
      status: 'done',
      url: data.faviconUrl
    }]
  }
  const certificates = parseList(data.certificateUrls).filter(Boolean)
  certificateFileList.value = certificates.map((url, index) => ({
    uid: `certificate-${index}`,
    name: `资质文件${index + 1}`,
    status: 'done',
    url
  }))
  syncPreview()
}

async function loadCompanyInfo() {
  const id = requestedTenantId.value
  if (id === null) {
    // 没选定客户：不发这一发，也不把上一家的表单继续摆着
    clearForm()
    readFailed.value = ''
    loading.value = false
    return
  }
  loading.value = true
  // 这一次要重新判断读回来没有：先撤掉上一条失败说法，免得读成功后还挂着「读失败」那一块
  readFailed.value = ''
  try {
    // 首次读不指定站点（后端按默认站定位）；读回后记住所属站点，后续保存/译文/上传都显式带它
    const data = activeSiteId.value
      ? await companyInfoApi.get(id, activeSiteId.value)
      : await companyInfoApi.get(id)
    if (data) {
      fillFormFromData(data)
    }
  } catch (error) {
    const reason = describeHttpError(error)
    readFailed.value = `企业信息没读回来：${reason}`
    logError('portal/company-info-view', error)
  } finally {
    loading.value = false
  }
}

async function handleSave() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，保存这一发没发出去。请在右上角选一家客户。')
    return
  }
  if (readFailed.value) {
    message.warning('这一屏的企业信息没读回来，保存没发出去。请先点「重新读取」。')
    return
  }
  if (!form.companyName?.trim()) {
    message.warning('请填写公司名称')
    return
  }
  saving.value = true
  try {
    const payload: CompanyInfoForm = {
      ...form,
      industry: industryPath.value[0] || '',
      subIndustry: industryPath.value[1] || '',
      targetRegions: joinList(targetRegionsList.value),
      targetAudience: joinList(targetAudienceList.value),
      businessModel: joinList(businessModelList.value),
      searchLocales: joinList(searchLocalesList.value),
      competitorDomains: joinList(competitorDomainsList.value),
      seedKeywords: joinList(seedKeywordsList.value),
      excludedKeywords: joinList(excludedKeywordsList.value)
    }
    await companyInfoApi.update(payload, requestedTenantId.value, activeSiteId.value)
    message.success('保存成功')
    markSaved()
    await loadCompanyInfo()
  } catch (error) {
    message.error(`保存失败：${describeHttpError(error)}`)
    logError('portal/company-info-view', error)
  } finally {
    saving.value = false
  }
}

function handleReset() {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，没有可重置的表单。请在右上角选一家客户。')
    return
  }
  loadCompanyInfo()
  message.info('已重置表单')
}

function checkImage(file: File): boolean {
  if (!file.type.startsWith('image/')) {
    message.error('只能上传图片文件')
    return false
  }
  if (file.size / 1024 / 1024 >= 2) {
    message.error('图片大小不能超过 2MB')
    return false
  }
  return true
}

async function uploadCompanyImage(
  kind: 'logo' | 'favicon' | 'certificate',
  file: File,
  onUploaded: (url: string) => void,
  successText: string
) {
  if (requestedTenantId.value === null) {
    message.warning('当前没有选定客户，图片没有上传。请在右上角选一家客户。')
    return
  }
  try {
    const res = await companyInfoApi.uploadImage(kind, file, requestedTenantId.value, activeSiteId.value) as any
    onUploaded(res?.url || '')
    message.success(successText)
  } catch (error) {
    message.error(`上传失败：${describeHttpError(error)}`)
  }
}

function beforeUpload(file: File) {
  if (!checkImage(file)) return false
  uploadCompanyImage('logo', file, (url) => {
    form.logoUrl = url
    logoFileList.value = [{ uid: 'logo', name: file.name, status: 'done', url }]
  }, 'Logo 上传成功')
  return false
}

function beforeFaviconUpload(file: File) {
  if (!checkImage(file)) return false
  uploadCompanyImage('favicon', file, (url) => {
    form.faviconUrl = url
    faviconFileList.value = [{ uid: 'favicon', name: file.name, status: 'done', url }]
  }, '站点图标上传成功')
  return false
}

function beforeCertificateUpload(file: File) {
  if (!checkImage(file)) return false
  uploadCompanyImage('certificate', file, (url) => {
    const existing = parseList(form.certificateUrls).filter(Boolean)
    existing.push(url)
    form.certificateUrls = existing.join(',')
    certificateFileList.value = existing.map((item, index) => ({
      uid: `certificate-${index}`,
      name: `资质文件${index + 1}`,
      status: 'done',
      url: item
    }))
  }, '资质文件上传成功')
  return false
}

function handleLogoChange(info: any) {
  logoFileList.value = info.fileList
  if (!info.fileList.length) form.logoUrl = ''
}

function handleFaviconChange(info: any) {
  faviconFileList.value = info.fileList
  if (!info.fileList.length) form.faviconUrl = ''
}

watch(requestedTenantId, () => {
  loadCompanyInfo()
})

onMounted(() => {
  // 这一页做什么与这一屏的数据无关，挂载说一句；同会话只说一次
  const card = ROBOT_PAGE_CARDS['page.company-info.intro']
  robot.announce(
    { key: 'page.company-info.intro', category: 'scope', text: card.text, detail: card.detail, once: 'session' },
    { ready: true }
  )
  loadCompanyInfo()
  loadProfileVocabulary()
  loadProvinces()
})

onBeforeUnmount(() => {
  if (previewTimer) clearTimeout(previewTimer)
  if (saveDoneTimer) clearTimeout(saveDoneTimer)
})
</script>

<style scoped lang="less">
.company-info-page {
  width: 100%;
  min-width: 0;
}

.company-info-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--ui-gap);
  align-items: start;

  &.has-preview {
    grid-template-columns: 300px minmax(0, 1fr);
  }
}

.company-info-preview {
  position: sticky;
  top: var(--ui-gap);
  min-width: 0;
}

.preview-card {
  background: var(--ui-surface);
  border-radius: var(--ui-radius-card);

  :deep(.ui-card__header) {
    align-items: center;
    margin-bottom: 14px;
  }
}

.preview-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

.preview-kicker {
  color: var(--ui-label);
  font-size: var(--ui-font-body);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.preview-note {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.preview-identity {
  display: flex;
  align-items: center;
  gap: 12px;
}

.preview-logo {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 52px;
  overflow: hidden;
  color: var(--ui-accent-text);
  font-size: 20px;
  font-weight: 650;
  background: var(--ui-accent-soft);
  border: 1px solid var(--ui-hairline);
  border-radius: var(--ui-radius-tile);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.preview-name {
  min-width: 0;
}

.preview-name__main {
  margin: 0;
  overflow: hidden;
  color: var(--ui-label);
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-name__sub {
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-intro {
  max-height: 168px;
  margin: 14px 0 0;
  overflow: hidden;
  color: var(--ui-label-2);
  font-size: var(--ui-font-caption);
  line-height: 1.65;
  white-space: pre-wrap;
  word-break: break-word;

  &.is-empty {
    color: var(--ui-label-3);
  }
}

.preview-contact {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);

  &__row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
  }

  dt {
    color: var(--ui-label-3);
    font-size: var(--ui-font-micro);
  }

  dd {
    margin: 0;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    line-height: 1.5;
    word-break: break-all;
  }
}

.preview-contact__empty {
  margin: 14px 0 0;
  padding-top: 12px;
  border-top: 1px solid var(--ui-hairline);
  color: var(--ui-label-3);
  font-size: var(--ui-font-caption);
}

.company-info-config {
  min-width: 0;

  :deep(.settings-page) {
    width: 100%;
    max-width: none;
  }

  :deep(.settings-page__card) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.settings-page__card-title) {
    color: var(--ui-label);
    font-size: var(--ui-font-body);
    font-weight: 600;
  }

  :deep(.settings-page__card-note) {
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-card-head) {
    border-bottom-color: var(--ui-hairline);
  }

  :deep(.settings-page__bar) {
    margin-bottom: var(--ui-gap);
    padding: 14px 16px;
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.settings-page__bands) {
    margin-bottom: 8px;
  }

  :deep(.settings-page__band-label) {
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
  }

  :deep(.settings-page__band-num) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-micro);
  }

  :deep(.settings-page__band-track) {
    background: var(--ui-fill);
  }

  :deep(.settings-page__band-fill) {
    background: var(--ui-accent);
  }

  :deep(.settings-page__band-fill--done) {
    background: var(--ui-green-text);
  }

  :deep(.settings-page__progress) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.settings-page__progress-num) {
    color: var(--ui-label);
  }

  :deep(.settings-page__required) {
    color: var(--ui-danger-text);
  }

  :deep(.settings-page__jump) {
    color: var(--ui-accent-text);
  }

  :deep(.settings-page__notice) {
    border-radius: var(--ui-radius-tile);
  }

  :deep(.settings-page__state) {
    background: var(--ui-surface);
    border: 1px solid var(--ui-hairline);
    border-radius: var(--ui-radius-card);
    box-shadow: var(--ui-shadow-card);
  }

  :deep(.ant-form-item-label > label) {
    color: var(--ui-label-2);
    font-size: var(--ui-font-caption);
  }

  :deep(.ant-input),
  :deep(.ant-input-affix-wrapper),
  :deep(.ant-select-selector),
  :deep(.ant-picker) {
    color: var(--ui-label);
    background: var(--ui-control-bg) !important;
    border-color: var(--ui-control-border) !important;
    border-radius: var(--ui-radius-field) !important;
  }
}

.advanced-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.advanced-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: var(--ui-control-height-sm);
  padding: 0 10px;
  color: var(--ui-label);
  font-family: inherit;
  font-size: var(--ui-font-caption);
  font-weight: 500;
  line-height: 1;
  background: var(--ui-control-bg);
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-btn);
  box-shadow: var(--ui-shadow-control);
  cursor: pointer;
  transition:
    background var(--ui-dur-fast) ease,
    transform var(--ui-dur-press) var(--ui-ease-press);

  &:hover {
    background: var(--ui-control-bg-hover);
  }

  &:active {
    transform: scale(0.97);
  }

  &:focus-visible {
    outline: 3px solid var(--ui-accent);
    outline-offset: 2px;
  }
}

.advanced-toggle__chev {
  color: var(--ui-label-3);
  font-size: 11px;
  transition: transform var(--ui-dur-fast) ease;

  &.is-open {
    transform: rotate(180deg);
  }
}

.advanced-toggle__hint {
  color: var(--ui-label-3);
  font-size: var(--ui-font-micro);
}

.list-editor {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.list-editor-row {
  display: flex;
  gap: 8px;
  align-items: center;

  :deep(.ant-input) {
    flex: 1;
  }
}

.logo-upload-section {
  .upload-item--gap {
    margin-top: var(--ui-gap);
  }

  .upload-label {
    margin-bottom: 6px;
    color: var(--ui-label);
    font-size: var(--ui-font-caption);
    font-weight: 500;
  }

  .upload-tip {
    margin-top: 6px;
    color: var(--ui-label-3);
    font-size: var(--ui-font-caption);
  }
}

@media (max-width: 1180px) {
  .company-info-layout.has-preview {
    grid-template-columns: minmax(0, 1fr);
  }

  .company-info-preview {
    position: static;
  }
}

@media (prefers-reduced-motion: reduce) {
  .advanced-toggle,
  .advanced-toggle__chev {
    transition: none;
  }
}
</style>
