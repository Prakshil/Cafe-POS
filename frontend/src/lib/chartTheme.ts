/**
 * Shared recharts styling so every chart in the app matches the
 * semantic token palette (WCAG AA on dark surfaces).
 */
export const chart = {
  grid: '#2A3037',
  axis: '#98A1AC',
  tooltipBg: '#1A1E23',
  tooltipBorder: '#2A3037',
  text: '#F3F5F7',
  brand: '#E9A23B',
  success: '#3DDC97',
} as const;

/** Recharts `tick` prop — muted, 12px, no heavy weights. */
export const axisTick = {
  fill: chart.axis,
  fontSize: 12,
  fontFamily: 'Inter, system-ui, sans-serif',
} as const;

/** Recharts `contentStyle` prop for `<Tooltip>`. */
export const tooltipStyle = {
  backgroundColor: chart.tooltipBg,
  border: `1px solid ${chart.tooltipBorder}`,
  borderRadius: '10px',
  fontSize: '13px',
  fontFamily: 'Inter, system-ui, sans-serif',
  color: chart.text,
  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  padding: '10px 12px',
} as const;
