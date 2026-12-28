# 专项环境矩阵（2026-12-28 拍板：主门禁 + 专项环境档，解决 clean-skip 用例前置环境互相冲突）
#
# 背景：J05b(需 GEO_CAMPAIGN_ENABLED=true)、J09b(需后端 AI_DEFAULT_MONTHLY_QUOTA=1)、
#       W07B/w07-faults(需 E2E_ALLOW_DB_FAULT=1，且在线/离线两组分别要求 sidecar 7071 开/停)、
#       W06 真域名(需 prod-like staging 与 E2E_REAL_DOMAIN)、J05R(需一张跑完出方案的 brief)
#       不能与主门禁同一个后端进程/同一次全量同时满足；本脚本按档位逐档跑并把证据落 out/gate-<runId>/。
#
# 前置（脚本不替你重启服务；各档所需后端/前端启动参数见 README「专项环境矩阵」）：
#   - 基础：后端 8080、前端 5190、MySQL geocms、sidecar 7071（故障档离线组除外）
#   - geo：后端带 GEO_CAMPAIGN_ENABLED=true（GEO 轮次/机会真调模型，约 1h+）
#   - quota：后端带 AI_DEFAULT_MONTHLY_QUOTA=1，且真实租户 15 delivered 且无 ACTIVE 套餐
#   - fault-online / fault-offline：E2E_ALLOW_DB_FAULT=1；fault-offline 需先停 sidecar 7071
#   - real-domain：设置 E2E_REAL_DOMAIN / E2E_REAL_DOMAIN_BASE（见 .env.example）
#   - resume：传入 -J05BriefId / -J05TenantId / -J05TenantCode（J05 跑完后留下的那张单）
#
# 用法（在 chinaGuideBackend-ui 目录）：
#   powershell -File systemtest/scripts/gate-matrix.ps1 -Mode geo
#   powershell -File systemtest/scripts/gate-matrix.ps1 -Mode quota
#   powershell -File systemtest/scripts/gate-matrix.ps1 -Mode fault-online -Mode fault-offline   # 需人工在中间停/起 sidecar
#   powershell -File systemtest/scripts/gate-matrix.ps1 -Mode real-domain
#   powershell -File systemtest/scripts/gate-matrix.ps1 -Mode resume -J05BriefId 123 -J05TenantId 45 -J05TenantCode E2E-xxx

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('geo', 'quota', 'fault-online', 'fault-offline', 'real-domain', 'resume')]
  [string[]]$Mode,
  [string]$RunId = ("gate-" + (Get-Date -Format 'MMdd-HHmmss')),
  [string]$ApiBase = 'http://127.0.0.1:8080',
  [string]$UiBase = 'http://localhost:5190',
  [string]$AdminPassword = 'admin123',
  [string]$DbPassword = 'root',
  [int]$J05BriefId = 0,
  [int]$J05TenantId = 0,
  [string]$J05TenantCode = '',
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$Repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Node = if ($env:NODE_EXE) { $env:NODE_EXE } else { 'node' }
$Cli = 'node_modules/@playwright/test/cli.js'

function Set-BaseEnv([string]$tag) {
  $env:E2E_RUN_ID = "$RunId-$tag"
  $env:E2E_EVIDENCE_DIR = "systemtest/out/gate-$RunId/$tag"
  $env:E2E_ADMIN_PASSWORD = $AdminPassword
  $env:DB_PASSWORD = $DbPassword
  $env:E2E_API_BASE = $ApiBase
  $env:E2E_UI_BASE = $UiBase
  $env:E2E_SCREEN_TENANT_ID = if ($env:E2E_SCREEN_TENANT_ID) { $env:E2E_SCREEN_TENANT_ID } else { '1070' }
  $env:E2E_SNAPSHOT_SITE_ID = if ($env:E2E_SNAPSHOT_SITE_ID) { $env:E2E_SNAPSHOT_SITE_ID } else { '1146' }
  $env:E2E_KNOWLEDGE_TENANT_ID = if ($env:E2E_KNOWLEDGE_TENANT_ID) { $env:E2E_KNOWLEDGE_TENANT_ID } else { '1070' }
  $env:E2E_CANDIDATE_SITE_ID = if ($env:E2E_CANDIDATE_SITE_ID) { $env:E2E_CANDIDATE_SITE_ID } else { '1135' }
  if (-not $DryRun) {
    New-Item -ItemType Directory -Force -Path $env:E2E_EVIDENCE_DIR | Out-Null
  }
}

function Invoke-Specs([string[]]$specs) {
  $argsList = @($Cli, 'test', '--config=systemtest/playwright.config.ts') + $specs
  Write-Host ("> {0} {1}" -f $Node, ($argsList -join ' '))
  if ($DryRun) { return 0 }
  # 注意：函数里不要把 Tee-Object 的输出留在返回值流里，否则 $code 会变成「日志行数组 + 退出码」
  & $Node @argsList 2>&1 | Tee-Object -FilePath (Join-Path $env:E2E_EVIDENCE_DIR 'run.log') | Out-Host
  return $LASTEXITCODE
}

Push-Location $Repo
$failed = @()
try {
  foreach ($m in $Mode) {
    $tag = $m
    Set-BaseEnv $tag
    $specs = @()
    switch ($m) {
      'geo' {
        Write-Host '[geo] 需要后端带 GEO_CAMPAIGN_ENABLED=true（GEO 轮次/判定真调模型，约 1h+）'
        $specs = @('systemtest/specs/journey-j05b-geo-loop.spec.ts')
      }
      'quota' {
        Write-Host '[quota] 需要后端带 AI_DEFAULT_MONTHLY_QUOTA=1（租户 15 无 ACTIVE 套餐）'
        $specs = @('systemtest/specs/journey-j09b-quota-gate.spec.ts')
      }
      'fault-online' {
        Write-Host '[fault-online] 需要 sidecar 7071 在线；本档跑在线故障用例，离线组自动 skip'
        $env:E2E_ALLOW_DB_FAULT = '1'
        $specs = @('systemtest/specs/journey-w07-faults.spec.ts', 'systemtest/specs/screen-w07b-publish-ui.spec.ts')
      }
      'fault-offline' {
        Write-Host '[fault-offline] 请确认 sidecar 7071 已停；本档跑离线/例外发布用例，在线组自动 skip'
        $env:E2E_ALLOW_DB_FAULT = '1'
        $specs = @('systemtest/specs/journey-w07-faults.spec.ts', 'systemtest/specs/screen-w07b-publish-ui.spec.ts')
      }
      'real-domain' {
        if (-not $env:E2E_REAL_DOMAIN -or -not $env:E2E_REAL_DOMAIN_BASE) {
          throw 'real-domain 档需要先设置 E2E_REAL_DOMAIN 与 E2E_REAL_DOMAIN_BASE（prod-like staging，见 systemtest/.env.example）'
        }
        $specs = @('systemtest/specs/screen-j06-real-domain.spec.ts')
      }
      'resume' {
        if ($J05BriefId -le 0 -or $J05TenantId -le 0 -or -not $J05TenantCode) {
          throw 'resume 档需要 -J05BriefId / -J05TenantId / -J05TenantCode（来自一张已跑完出方案的 J05 需求单）'
        }
        $env:E2E_J05_BRIEF_ID = "$J05BriefId"
        $env:E2E_J05_TENANT_ID = "$J05TenantId"
        $env:E2E_J05_TENANT_CODE = $J05TenantCode
        $specs = @('systemtest/specs/journey-j05-resume.spec.ts')
      }
    }
    $code = Invoke-Specs $specs
    if ($code -ne 0) { $failed += $m }
    # 清掉本档专项变量，避免串到下一档（尤其 E2E_ALLOW_DB_FAULT）
    Remove-Item Env:E2E_ALLOW_DB_FAULT -ErrorAction SilentlyContinue
    Remove-Item Env:E2E_J05_BRIEF_ID, Env:E2E_J05_TENANT_ID, Env:E2E_J05_TENANT_CODE -ErrorAction SilentlyContinue
  }
} finally {
  Pop-Location
}

if ($failed.Count -gt 0) {
  Write-Host ("专项矩阵未通过档位: " + ($failed -join ', '))
  exit 1
}
Write-Host '专项矩阵完成（各档证据在 systemtest/out/gate-*/）'
exit 0


