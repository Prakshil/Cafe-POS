import { useCallback, useEffect, useState, useMemo } from 'react';
import { Button } from '../../components/ui/Button';
import { PageLoader } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { useToastStore } from '../../store/useToastStore';
import { FileText, Calendar, Filter, FileSpreadsheet, TrendingUp, Receipt, Wallet } from 'lucide-react';
import api from '../../lib/api';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useBranchStore } from '../../store/useBranchStore';
import { formatCurrency } from '../../lib/formatters';
import { chart, axisTick, tooltipStyle } from '../../lib/chartTheme';

interface ReportOrder {
  id: string;
  createdAt: string;
  status: string;
  table?: { number: number } | null;
  payment?: { amount: number; method: string } | null;
}

interface ReportTopProduct {
  name: string;
  _sum: { quantity: number; subtotal: number };
}

interface ReportData {
  month: number;
  year: number;
  totalRevenue: number;
  totalOrders: number;
  orders: ReportOrder[];
  topProducts: ReportTopProduct[];
}

const statusVariant = (status: string): 'success' | 'danger' | 'warning' | 'neutral' => {
  if (status === 'PAID') return 'success';
  if (status === 'CANCELLED') return 'danger';
  if (status === 'PAYMENT_PENDING') return 'warning';
  return 'neutral';
};

export default function Reports() {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  const currentDate = new Date();
  const [selectedMonth, setSelectedMonth] = useState(currentDate.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(currentDate.getFullYear());
  const { availableBranches, selectedBranchId: globalBranchId } = useBranchStore();
  const [reportBranchId, setReportBranchId] = useState<string>('ALL');

  useEffect(() => {
    if (globalBranchId && reportBranchId === 'ALL' && availableBranches.length > 0) {
      setReportBranchId(globalBranchId);
    }
  }, [globalBranchId, availableBranches, reportBranchId]);

  const addToast = useToastStore((s) => s.addToast);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const branchQuery = reportBranchId !== 'ALL' ? `&branchId=${reportBranchId}` : '';
      const res = await api.get<ReportData>(`/reports/monthly?month=${selectedMonth}&year=${selectedYear}${branchQuery}`);
      setData(res.data);
    } catch {
      addToast('error', 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }, [reportBranchId, selectedMonth, selectedYear, addToast]);

  useEffect(() => { fetchReport(); }, [fetchReport]);

  const dailyRevenueData = useMemo(() => {
    if (!data) return [];
    const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
    const map = new Map<number, number>();
    data.orders.forEach(o => {
      const day = new Date(o.createdAt).getDate();
      const rev = o.payment?.amount || 0;
      map.set(day, (map.get(day) || 0) + rev);
    });
    return Array.from({ length: daysInMonth }, (_, i) => ({ date: i + 1, revenue: map.get(i + 1) || 0 }));
  }, [data, selectedYear, selectedMonth]);

  const topProductsChartData = useMemo(() => {
    if (!data) return [];
    return data.topProducts.map(p => ({ name: p.name, quantity: p._sum.quantity, revenue: p._sum.subtotal })).sort((a, b) => b.quantity - a.quantity);
  }, [data]);

  const exportCSV = () => {
    if (!data || !data.orders.length) return addToast('error', 'No data to export');
    const headers = ['Order ID,Date,Table,Status,Payment Method,Total\n'];
    const csvContent = data.orders.map(o => [o.id, new Date(o.createdAt).toLocaleString().replace(/,/g, ''), o.table?.number ? `T${o.table.number}` : 'Takeaway', o.status, o.payment?.method || 'N/A', (o.payment?.amount || 0).toFixed(2)].join(','));
    const blob = new Blob([headers + csvContent.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `Report_${selectedYear}_${selectedMonth}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const exportPDF = () => {
    if (!data || !data.orders.length) return addToast('error', 'No data to export');
    const doc = new jsPDF();
    doc.setFontSize(22); doc.text('Indus POS - Monthly Report', 14, 20);
    doc.setFontSize(11);
    doc.text(`Period: ${selectedMonth}/${selectedYear}`, 14, 30);
    doc.text(`Total Revenue: ₹${data.totalRevenue.toFixed(2)}`, 14, 36);
    doc.text(`Total Orders: ${data.totalOrders}`, 14, 42);
    const tableColumn = ['Order ID', 'Date', 'Table', 'Status', 'Total', 'Method'];
    const tableRows = data.orders.map(o => [o.id.slice(-6).toUpperCase(), new Date(o.createdAt).toLocaleDateString(), o.table?.number ? `T${o.table.number}` : 'Takeaway', o.status, `₹${(o.payment?.amount || 0).toFixed(2)}`, o.payment?.method || 'N/A']);
    autoTable(doc, {
      startY: 50,
      head: [tableColumn],
      body: tableRows,
      theme: 'grid',
      headStyles: { fillColor: [233, 162, 59], textColor: [26, 18, 6] },
    });
    doc.save(`Report_${selectedYear}_${selectedMonth}.pdf`);
  };

  const stats = data ? [
    { label: 'Total revenue', value: formatCurrency(data.totalRevenue), icon: Wallet, chip: 'bg-brand-pale text-brand', valueClass: 'text-brand' },
    { label: 'Total orders', value: String(data.totalOrders), icon: Receipt, chip: 'bg-info-pale text-info', valueClass: 'text-ink-primary' },
    { label: 'Avg order value', value: formatCurrency(data.totalOrders > 0 ? data.totalRevenue / data.totalOrders : 0), icon: TrendingUp, chip: 'bg-success-pale text-success', valueClass: 'text-ink-primary' },
  ] : [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-brand mb-1">Admin console</p>
          <h1 className="font-display text-2xl font-semibold text-ink-primary">Reports</h1>
          <p className="text-sm text-ink-muted mt-0.5">Analytics and financial exports.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 bg-surface-1 border border-edge rounded-lg px-3 py-1.5">
            <Calendar className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
            <label className="sr-only" htmlFor="report-month">Month</label>
            <select id="report-month" value={selectedMonth} onChange={e => setSelectedMonth(Number(e.target.value))} className="bg-transparent text-sm text-ink-primary focus:outline-none cursor-pointer">
              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                <option key={m} value={m}>{new Date(0, m - 1).toLocaleString('default', { month: 'short' })}</option>
              ))}
            </select>
            <span className="text-ink-disabled" aria-hidden="true">/</span>
            <label className="sr-only" htmlFor="report-year">Year</label>
            <select id="report-year" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="bg-transparent text-sm text-ink-primary focus:outline-none cursor-pointer">
              {[currentDate.getFullYear() - 1, currentDate.getFullYear(), currentDate.getFullYear() + 1].map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 bg-surface-1 border border-edge rounded-lg px-3 py-1.5">
            <Filter className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
            <label className="sr-only" htmlFor="report-branch">Branch</label>
            <select id="report-branch" value={reportBranchId} onChange={e => setReportBranchId(e.target.value)} className="bg-transparent text-sm text-ink-primary focus:outline-none cursor-pointer">
              <option value="ALL">All branches</option>
              {availableBranches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>

          <Button variant="outline" onClick={exportCSV} icon={<FileSpreadsheet className="w-4 h-4" />} size="sm">CSV</Button>
          <Button onClick={exportPDF} icon={<FileText className="w-4 h-4" />} size="sm">PDF</Button>
        </div>
      </div>

      {loading ? <PageLoader /> : data ? (
        <>
          {/* Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="bg-surface-1 border border-edge rounded-xl p-5 shadow-soft">
                  <div className={`w-10 h-10 rounded-lg grid place-items-center mb-4 ${stat.chip}`}>
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className={`text-2xl font-semibold tabular-nums tracking-tight ${stat.valueClass}`}>{stat.value}</p>
                  <p className="text-xs text-ink-muted mt-1">{stat.label}</p>
                </div>
              );
            })}
          </div>

          {/* Daily revenue */}
          <section className="bg-surface-1 border border-edge rounded-xl p-5 sm:p-6 shadow-soft">
            <h2 className="font-display text-base font-semibold text-ink-primary mb-5">Daily revenue</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyRevenueData} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 6" stroke={chart.grid} vertical={false} />
                  <XAxis dataKey="date" axisLine={false} tickLine={false} tick={axisTick} dy={6} />
                  <YAxis axisLine={false} tickLine={false} tick={axisTick} tickFormatter={(v) => `₹${v}`} dx={-4} width={56} />
                  <Tooltip
                    cursor={{ fill: 'rgba(233,162,59,0.08)' }}
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [formatCurrency(v), 'Revenue']}
                    labelFormatter={(label) => `Day ${label}/${selectedMonth}`}
                  />
                  <Bar dataKey="revenue" fill={chart.brand} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Top products */}
            <section className="bg-surface-1 border border-edge rounded-xl p-5 shadow-soft">
              <h2 className="font-display text-base font-semibold text-ink-primary mb-4">Top products</h2>
              <div className="space-y-3">
                {topProductsChartData.slice(0, 5).map((p, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-md bg-brand text-brand-fg grid place-items-center text-2xs font-semibold shrink-0">{i + 1}</span>
                    <span className="flex-1 text-sm text-ink-primary truncate">{p.name}</span>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-warning tabular-nums">{p.quantity}×</div>
                      <div className="text-xs text-ink-muted tabular-nums">{formatCurrency(p.revenue || 0)}</div>
                    </div>
                  </div>
                ))}
                {topProductsChartData.length === 0 && <p className="py-8 text-center text-sm text-ink-muted">No products sold this period.</p>}
              </div>
            </section>

            {/* Order history */}
            <section className="bg-surface-1 border border-edge rounded-xl overflow-hidden shadow-soft">
              <div className="px-5 py-4 border-b border-edge">
                <h2 className="font-display text-base font-semibold text-ink-primary">Order history</h2>
              </div>
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full min-w-[500px]">
                  <thead className="sticky top-0">
                    <tr className="bg-surface-2 border-b border-edge">
                      {['Order', 'Date', 'Table', 'Status', 'Total'].map(h => (
                        <th key={h} className="px-4 py-2.5 text-left text-xs font-medium text-ink-muted whitespace-nowrap">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-edge">
                    {data.orders.map((order) => (
                      <tr key={order.id} className="hover:bg-surface-2/60 transition-colors">
                        <td className="px-4 py-2.5 text-xs font-mono font-medium text-ink-primary">#{String(order.id).slice(-6).toUpperCase()}</td>
                        <td className="px-4 py-2.5 text-xs text-ink-muted whitespace-nowrap">{new Date(order.createdAt).toLocaleDateString()}</td>
                        <td className="px-4 py-2.5 text-xs text-ink-secondary">{order.table?.number ? `T${order.table.number}` : 'Take'}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant={statusVariant(order.status)} dot>{order.status}</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-xs font-semibold text-success tabular-nums">{formatCurrency(order.payment?.amount || 0)}</td>
                      </tr>
                    ))}
                    {data.orders.length === 0 && (
                      <tr><td colSpan={5} className="py-10 text-center text-sm text-ink-muted">No orders found for this period.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      ) : (
        <div className="py-20 text-center text-sm text-ink-muted">No report data available.</div>
      )}
    </div>
  );
}
