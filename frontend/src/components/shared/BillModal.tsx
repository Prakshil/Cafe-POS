import { useEffect } from 'react';
import { formatCurrency, formatDate, formatTime } from '../../lib/formatters';
import type { Order } from '../../types';
import { X, Printer, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Button } from '../ui/Button';

interface BillModalProps {
  order: Order | null;
  onClose: () => void;
  onPrint?: () => void;
}

export default function BillModal({ order, onClose, onPrint }: BillModalProps) {
  useEffect(() => {
    if (!order) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  if (!order) return null;

  const formatReceiptCurrency = (amt: number) => formatCurrency(amt).replace('₹', 'Rs. ');

  const handlePrint = () => {
    window.print();
    if (onPrint) onPrint();
  };

  const handleDownload = () => {
    const doc = new jsPDF({ format: [80, 250], unit: 'mm' });

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Indus Cafe', 40, 10, { align: 'center' });

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text('Receipt', 40, 15, { align: 'center' });

    doc.setFontSize(8);
    doc.text(`Order #${order.orderNumber}`, 40, 22, { align: 'center' });
    doc.text(`${formatDate(order.createdAt)} ${formatTime(order.createdAt)}`, 40, 26, { align: 'center' });
    doc.text(`Staff: ${order.waiter?.name || 'Admin'} | Table: ${order.table?.number || 'Takeaway'}`, 40, 30, { align: 'center' });

    const bodyData = order.items.map(item => [
      item.quantity.toString(),
      item.name,
      formatReceiptCurrency(item.subtotal)
    ]);

    autoTable(doc, {
      startY: 35,
      head: [['Qty', 'Item', 'Total']],
      body: bodyData,
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: 1 },
      headStyles: { fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 10 }, 2: { cellWidth: 20, halign: 'right' } }
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable;
    const finalY = (lastAutoTable?.finalY ?? 35) + 5;

    doc.text('Subtotal:', 14, finalY);
    doc.text(formatReceiptCurrency(subtotal), 66, finalY, { align: 'right' });

    doc.text('Taxes:', 14, finalY + 4);
    doc.text(formatReceiptCurrency(taxAmount), 66, finalY + 4, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.text('Total:', 14, finalY + 10);
    doc.text(formatReceiptCurrency(total), 66, finalY + 10, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.text('Thank you for visiting!', 40, finalY + 20, { align: 'center' });

    doc.save(`bill-${order.orderNumber}.pdf`);
  };

  const subtotal = order.items.reduce((s, i) => s + i.subtotal, 0);
  const taxAmount = order.items.reduce((s, i) => s + (i.taxAmount || 0), 0);
  const total = subtotal + taxAmount;

  return (
    <AnimatePresence>
      <div key="bill-modal" className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 bg-black/70 backdrop-blur-sm print:hidden"
          onClick={onClose}
          aria-hidden="true"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 16 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Bill for order ${order.orderNumber}`}
          className="relative w-full max-w-sm max-h-[90vh] overflow-y-auto bg-surface-1 border border-edge rounded-2xl shadow-modal print:w-full print:max-w-none print:shadow-none print:bg-transparent print:border-0"
        >
          <div className="sticky top-0 z-10 px-5 py-4 flex items-center justify-between border-b border-edge bg-surface-1 print:hidden">
            <h3 className="text-base font-semibold text-ink-primary">Order bill</h3>
            <button
              onClick={onClose}
              aria-label="Close bill"
              className="grid place-items-center w-9 h-9 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-3 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Printable receipt — intentionally a white paper surface */}
          <div className="p-6 bg-white text-black print:p-0 print:m-0" id="print-bill-section">
            <div className="text-center mb-6">
              <h2 className="text-xl font-bold uppercase tracking-widest mb-1">Indus Cafe</h2>
              <p className="text-sm text-gray-600 mb-1">Receipt</p>
              <div className="text-xs text-gray-600">
                <p>Order #{order.orderNumber}</p>
                <p>{formatDate(order.createdAt)} {formatTime(order.createdAt)}</p>
                <p>Staff: {order.waiter?.name || 'Admin'} | Table: {order.table?.number || 'Takeaway'}</p>
              </div>
            </div>

            <div className="border-t border-b border-dashed border-gray-300 py-3 mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-gray-600 font-medium">
                    <td className="w-8 pb-2">Qty</td>
                    <td className="pb-2">Item</td>
                    <td className="text-right pb-2">Total</td>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} className="align-top">
                      <td className="py-1">{item.quantity}</td>
                      <td className="py-1 pr-2">
                        <div>{item.name}</div>
                        {Array.isArray(item.variants) && item.variants.map((v, i) => (
                          <div key={i} className="text-xs text-gray-600">+ {v.label}</div>
                        ))}
                        {Array.isArray(item.toppings) && item.toppings.map((t, i) => (
                          <div key={i} className="text-xs text-gray-600">+ {t.name}</div>
                        ))}
                      </td>
                      <td className="text-right py-1">{formatReceiptCurrency(item.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1 mb-6 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>{formatReceiptCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Taxes</span>
                <span>{formatReceiptCurrency(taxAmount)}</span>
              </div>
              <div className="flex justify-between font-bold text-base mt-2 pt-2 border-t border-dashed border-gray-300">
                <span>Total</span>
                <span>{formatReceiptCurrency(total)}</span>
              </div>
            </div>

            <div className="text-center text-xs text-gray-600 mt-6">
              <p>Thank you for visiting!</p>
              <p className="mt-1">Powered by Indus POS</p>
            </div>
          </div>

          <div className="sticky bottom-0 p-4 border-t border-edge bg-surface-1 flex justify-end gap-2 print:hidden">
            <Button variant="ghost" onClick={onClose} className="border border-edge">
              Close
            </Button>
            <Button variant="outline" onClick={handleDownload} icon={<Download className="w-4 h-4" />}>
              PDF
            </Button>
            <Button onClick={handlePrint} icon={<Printer className="w-4 h-4" />}>
              Print bill
            </Button>
          </div>
        </motion.div>
      </div>

      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #print-bill-section, #print-bill-section * {
            visibility: visible;
          }
          #print-bill-section {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 20px;
          }
          @page {
            margin: 0;
          }
        }
      `}</style>
    </AnimatePresence>
  );
}
