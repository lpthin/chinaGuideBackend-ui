# W-09 独立测试库：把 dev 库快照成 geocms_e2e，E2E 跑在副本上，探针租户与故障注入不碰开发库。
#
# 前置：MySQL 客户端可用；源库（默认 geocms）已迁移到当前版本。
# 用法（PowerShell，在 chinaGuideBackend-ui 目录）：
#   powershell -File systemtest/scripts/prepare-test-db.ps1
#   powershell -File systemtest/scripts/prepare-test-db.ps1 -Source geocms -Target geocms_e2e
#
# 跑 E2E 时后端要指向副本（示例）：
#   set SPRING_DATASOURCE_URL=jdbc:mysql://127.0.0.1:3306/geocms_e2e?useUnicode=true&characterEncoding=utf8&serverTimezone=Asia/Shanghai&useSSL=false
#   然后 nightly.ps1 -DbSchema geocms_e2e
#
# 安全闸：目标名必须以 geocms_e2e 开头，且绝不能等于源库；只允许本机回环地址。

param(
  [string]$Source = 'geocms',
  [string]$Target = 'geocms_e2e',
  [string]$DbHost = '127.0.0.1',
  [string]$DbUser = 'root',
  [string]$DbPassword = 'root',
  [string]$MysqlBin = 'D:\tools\mysql-8.4.0-winx64\bin'
)

$ErrorActionPreference = 'Stop'

if ($Target -eq $Source -or -not $Target.StartsWith('geocms_e2e')) {
  throw "拒绝执行：目标库「$Target」必须以 geocms_e2e 开头，且不能等于源库「$Source」。"
}
if ($DbHost -notin @('127.0.0.1', 'localhost')) {
  throw "拒绝执行：只允许对本机回环地址做快照，当前 DbHost=$DbHost。"
}
$mysql = Join-Path $MysqlBin 'mysql.exe'
$dump = Join-Path $MysqlBin 'mysqldump.exe'
if (-not (Test-Path $mysql) -or -not (Test-Path $dump)) {
  throw "在 $MysqlBin 找不到 mysql.exe / mysqldump.exe，请用 -MysqlBin 指到 MySQL 客户端目录。"
}

Write-Host "== 快照 $Source -> $Target =="
# 参数用数组传：PowerShell 会把未加引号的 --host=$var 当成赋值表达式，解析阶段就报错
$mysqlArgs = @("--host=$DbHost", "--user=$DbUser", "--password=$DbPassword")
& $mysql @mysqlArgs -e "DROP DATABASE IF EXISTS ``$Target``; CREATE DATABASE ``$Target`` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
if ($LASTEXITCODE -ne 0) { throw "建库 $Target 失败（exit=$LASTEXITCODE）" }

# --no-tablespaces：MySQL 8.4 普通账号没有 PROCESS 权限时也能导出；--routines/--triggers 保留函数与触发器
# --insert-ignore：dev 库有历史重复行（例如同一站同一 slug 的旧文章），源库能带着重复活，
# 但导入到带唯一键的新库会在第 714 行撞 uk_site_article_slug；快照是给测试用的，
# 重复行跳过即可，不为了导入去改源库数据。
$dumpArgs = @("--host=$DbHost", "--user=$DbUser", "--password=$DbPassword",
  '--single-transaction', '--routines', '--triggers', '--no-tablespaces', '--set-gtid-purged=OFF', '--insert-ignore')
& $dump @dumpArgs $Source | & $mysql @mysqlArgs $Target
if ($LASTEXITCODE -ne 0) { throw "导入 $Target 失败（exit=$LASTEXITCODE）" }

$sql = @'
SELECT CONCAT('tenants=', (SELECT COUNT(*) FROM tenant), ' sites=', (SELECT COUNT(*) FROM site), ' flyway=', (SELECT MAX(version) FROM flyway_schema_history));
'@
$counts = & $mysql @mysqlArgs -D $Target -N -e $sql
Write-Host "== 完成：$Target $counts =="
Write-Host "后端启动时设 SPRING_DATASOURCE_URL 指向 $Target，E2E 再加 -DbSchema $Target。"
