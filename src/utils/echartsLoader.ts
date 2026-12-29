/**
 * echarts 按需懒加载：echarts 体积超过 1MB，只在真正要画图的页面按需拉取，
 * 不进入工作台等首屏页面的首包。
 */
export type EChartsModule = typeof import('echarts')

let pending: Promise<EChartsModule> | null = null

export function loadECharts(): Promise<EChartsModule> {
  if (!pending) {
    pending = import('echarts')
  }
  return pending
}
