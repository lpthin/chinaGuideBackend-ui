# E2E 夜间跑（W-09）：一条命令跑完六条旅程 + 两条 W-06/W-07 补屏，结果自动聚合。
#
# 前置（脚本不替你起服务，起了也不该由测试脚本来管）：
#   后端 8080 用当前代码 + 四个能力开关（见 Spec W-03 runbook）
#   前端 5190（npm run dev）
#   sidecar 7071（node scripts/pre-publish-review/server.mjs）
#   prod-like staging（可选，跑 W-06 时）：18090 + 同源代理 18091 + 环境变量见 systemtest/.env.example
#
# 用法（PowerShell，在 chinaGuideBackend-ui 目录）：
#   powershell -File systemtest/scripts/nightly.ps1 -RunId 1212-0200
# 结果：systemtest/out/results-*.json，最后并成 out/results.json；探针租户由各 spec 的 finally 清理。

param(
  [Parameter(Mandatory = $true)][string]$RunId,
  [string]$ApiBase = 'http://127.0.0.1:8080',
  [string]$UiBase = 'http://localhost:5190',
  [string]$AdminPassword = 'admin123',
  [string]$DbPassword = 'root',
  # W-09 独立测试库：先用 prepare-test-db.ps1 造 geocms_e2e，再把后端指到副本、这里传 -DbSchema geocms_e2e
  [string]$DbSchema = 'geocms',
  [switch]$IncludeRealDomain,
  # W-07 两条新补屏（候选预览 / AI 补封面）；补封面会真调一次出图，夜间默认不跑
  [switch]$IncludeW07New
)

$ErrorActionPreference = 'Stop'
$env:E2E_API_BASE = $ApiBase
$env:E2E_UI_BASE = $UiBase
$env:E2E_RUN_ID = $RunId
$env:E2E_ADMIN_PASSWORD = $AdminPassword
$env:DB_PASSWORD = $DbPassword
$env:E2E_DB_SCHEMA = $DbSchema
$env:E2E_EVIDENCE_DIR = "systemtest/out/$RunId"
New-Item -ItemType Directory -Path $env:E2E_EVIDENCE_DIR -Force | Out-Null

$node = 'node'
$cli = 'node_modules/@playwright/test/cli.js'
$out = @()

function Invoke-Spec([string]$spec, [string]$project, [string]$resultsFile) {
  Write-Host "=== $spec ($project) ==="
  # json reporter 的输出文件由这个环境变量指定（CLI 没有 --output 参数）；
  # list reporter 仍打到控制台并 tee 成日志，方便当场看是哪一步卡住
  $env:PLAYWRIGHT_JSON_OUTPUT_NAME = "systemtest/out/$resultsFile"
  & $node $cli test --config=systemtest/playwright.config.ts --project=$project --reporter=list --reporter=json "systemtest/specs/$spec" 2>&1 |
    Tee-Object -FilePath "systemtest/out/$resultsFile.log"
  Remove-Item Env:PLAYWRIGHT_JSON_OUTPUT_NAME -ErrorAction SilentlyContinue
  if ($LASTEXITCODE -ne 0) { Write-Host "!! $spec 未通过（继续跑后面的，最后看聚合结果）" }
}

# 六条主journey：J-02/J-05R/J-05b/J-15 是 API 旅程；J-13/J-16 是浏览器旅程
Invoke-Spec 'journey-j02-content-loop.spec.ts' 'api' "results-$RunId-j02.json"
Invoke-Spec 'journey-j05-resume.spec.ts' 'api' "results-$RunId-j05r.json"
Invoke-Spec 'journey-j05b-geo-loop.spec.ts' 'api' "results-$RunId-j05b.json"
Invoke-Spec 'screen-j13-screens.spec.ts' 'browser' "results-$RunId-j13.json"
Invoke-Spec 'journey-j15-three-tier-permissions.spec.ts' 'api' "results-$RunId-j15.json"
Invoke-Spec 'screen-j16-knowledge-qa.spec.ts' 'browser' "results-$RunId-j16.json"
Invoke-Spec 'screen-j07-w07-screens.spec.ts' 'browser' "results-$RunId-j07.json"
Invoke-Spec 'screen-w09c-ops-pages.spec.ts' 'browser' "results-$RunId-w09c.json"
if ($IncludeW07New) {
  Invoke-Spec 'screen-w07-candidate-preview.spec.ts' 'browser' "results-$RunId-w07a.json"
  Invoke-Spec 'screen-w07-cover-backfill.spec.ts' 'browser' "results-$RunId-w07c.json"
}
if ($IncludeRealDomain) {
  Invoke-Spec 'screen-j06-real-domain.spec.ts' 'browser' "results-$RunId-j06.json"
}

# 汇总：只把真的产出了 json 的那几份并进来（失败的 spec 也要在报告里留下它的 unexpected）
$files = Get-ChildItem 'systemtest/out' -Filter "results-$RunId-*.json" | ForEach-Object { $_.FullName }
if ($files.Count -gt 0) {
  & $node 'systemtest/scripts/merge-results.mjs' @files
}
