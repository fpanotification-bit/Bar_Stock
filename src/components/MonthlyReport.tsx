import React, { useMemo, useState } from 'react';
import { ArchiveRestore, Calendar, Download, Search } from 'lucide-react';
import { TinyRoseMark } from './BotanicalFlourish';
import {
  computeMonthlyDailyProductMatrix,
  computeMonthlyDailyReport,
  computeMonthlyProductSummaryWithCarryOver,
  computeSalesSummary,
  DailyMatrixTransactionOption,
  exportMonthlyDailyMatrixToCsv,
  exportMonthlyProductSummaryToCsv,
  exportSalesToCsv,
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  formatNumber,
  getAvailableMonths,
  getDateKey,
  getMonthKey,
} from '../lib/analytics';
import {
  BASE_TRANSACTION_TYPES,
  EXTENDED_TRANSACTION_TYPES,
  OpeningStockRecord,
  ProductItem,
  SaleRecord,
  StockCountRecord,
  StoreFilterId,
} from '../types/sales';

interface MonthlyReportProps {
  records: SaleRecord[];
  products: ProductItem[];
  openingStocks: OpeningStockRecord[];
  stockCounts?: StockCountRecord[];
  isLoading: boolean;
  selectedStore?: StoreFilterId;
  activeStoreLabel?: string;
  onGoToOpeningStock?: () => void;
}

type ReportSubView = 'daily_calendar' | 'product_carryover' | 'transactions';

type ProductSummaryColumnKey =
  | 'category'
  | 'carryOverQty'
  | 'stockInQty'
  | 'transferInQty'
  | 'availableQty'
  | 'normalSaleQty'
  | 'promoSaleQty'
  | 'withdrawQty'
  | 'transferOutQty'
  | 'writeOffQty'
  | 'returnQty'
  | 'netStockQty'
  | 'unitPrice'
  | 'inventoryValue';

const PREF_MONTHLY_PRODUCT_COLS_KEY = 'sales_ledger_monthly_product_cols_v2';

const ALL_PRODUCT_SUMMARY_COLUMNS: {
  key: ProductSummaryColumnKey;
  label: string;
  extendedOnly?: boolean;
}[] = [
  { key: 'category', label: 'ประเภทสินค้า' },
  { key: 'carryOverQty', label: 'ยอดยกมา (เดือนก่อน)' },
  { key: 'stockInQty', label: 'รับเข้า' },
  { key: 'transferInQty', label: 'โยกเข้า', extendedOnly: true },
  { key: 'availableQty', label: 'รวมพร้อมขาย' },
  { key: 'normalSaleQty', label: 'ขายออก-ปกติ' },
  { key: 'promoSaleQty', label: 'ขายออก-โปรฯ' },
  { key: 'withdrawQty', label: 'เบิกออก' },
  { key: 'transferOutQty', label: 'โยกออก', extendedOnly: true },
  { key: 'writeOffQty', label: 'โล๊ะสินค้า', extendedOnly: true },
  { key: 'returnQty', label: 'คืนสินค้า' },
  { key: 'netStockQty', label: 'คงเหลือสิ้นเดือน' },
  { key: 'unitPrice', label: 'ราคาต่อหน่วย' },
  { key: 'inventoryValue', label: 'มูลค่าสินค้าคงคลัง' },
];

const ALL_PRODUCT_COL_KEYS = ALL_PRODUCT_SUMMARY_COLUMNS.map((c) => c.key);

function loadInitialVisibleProductCols(): ProductSummaryColumnKey[] {
  try {
    const raw = localStorage.getItem(PREF_MONTHLY_PRODUCT_COLS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((k): k is ProductSummaryColumnKey =>
          ALL_PRODUCT_COL_KEYS.includes(k as ProductSummaryColumnKey)
        );
      }
    }
  } catch {
    // ignore
  }
  return ALL_PRODUCT_COL_KEYS;
}

const ALL_MATRIX_TRANSACTION_OPTIONS: {
  value: DailyMatrixTransactionOption;
  label: string;
  extendedOnly?: boolean;
}[] = [
  { value: 'ขายออก-ปกติ', label: 'ขายออก-ปกติ' },
  { value: 'ขายออก-โปรโมชั่น', label: 'ขายออก-โปรโมชั่น' },
  { value: 'ขายออกรวม', label: 'ขายออกรวม (ปกติ + โปรโมชั่น)' },
  { value: 'รับเข้า', label: 'รับเข้า' },
  { value: 'เบิกออก', label: 'เบิกออก' },
  { value: 'คืนสินค้า', label: 'คืนสินค้า' },
  { value: 'โยกสินค้าเข้า', label: 'โยกสินค้าเข้า', extendedOnly: true },
  { value: 'โยกสินค้าออก', label: 'โยกสินค้าออก', extendedOnly: true },
  { value: 'โล๊ะสินค้า', label: 'โล๊ะสินค้า', extendedOnly: true },
  {
    value: 'หลังนับสต็อกรายวัน',
    label: 'การบันทึก รายการ หลัง นับ stock ของทุกวัน',
  },
];

export const MonthlyReport: React.FC<MonthlyReportProps> = ({
  records,
  products,
  openingStocks,
  stockCounts = [],
  isLoading,
  selectedStore = 'all',
  activeStoreLabel,
  onGoToOpeningStock,
}) => {
  const showExtendedTypes = selectedStore !== 'store1';

  const matrixOptions = useMemo(
    () =>
      ALL_MATRIX_TRANSACTION_OPTIONS.filter(
        (opt) => showExtendedTypes || !opt.extendedOnly
      ),
    [showExtendedTypes]
  );

  const visibleTxTypes = showExtendedTypes
    ? EXTENDED_TRANSACTION_TYPES
    : BASE_TRANSACTION_TYPES;

  const availableMonths = useMemo(
    () => getAvailableMonths(records, openingStocks),
    [records, openingStocks]
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(
    availableMonths[0] || new Date().toISOString().slice(0, 7)
  );
  const [subView, setSubView] = useState<ReportSubView>('daily_calendar');
  const [matrixMetric, setMatrixMetric] =
    useState<DailyMatrixTransactionOption>('ขายออก-ปกติ');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [visibleProductCols, setVisibleProductCols] = useState<
    ProductSummaryColumnKey[]
  >(loadInitialVisibleProductCols);

  const productColumnOptions = useMemo(
    () =>
      ALL_PRODUCT_SUMMARY_COLUMNS.filter(
        (col) => showExtendedTypes || !col.extendedOnly
      ),
    [showExtendedTypes]
  );

  const visibleProductColSet = useMemo(
    () => new Set<ProductSummaryColumnKey>(visibleProductCols),
    [visibleProductCols]
  );

  const updateVisibleProductCols = (next: ProductSummaryColumnKey[]) => {
    setVisibleProductCols(next);
    try {
      localStorage.setItem(PREF_MONTHLY_PRODUCT_COLS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const toggleProductCol = (key: ProductSummaryColumnKey) => {
    if (visibleProductColSet.has(key)) {
      updateVisibleProductCols(visibleProductCols.filter((k) => k !== key));
    } else {
      updateVisibleProductCols([...visibleProductCols, key]);
    }
  };

  const selectAllProductCols = () => {
    updateVisibleProductCols(ALL_PRODUCT_COL_KEYS);
  };

  const clearAllProductCols = () => {
    updateVisibleProductCols([]);
  };

  const effectiveMatrixMetric: DailyMatrixTransactionOption =
    matrixOptions.some((o) => o.value === matrixMetric)
      ? matrixMetric
      : 'ขายออก-ปกติ';

  const effectiveTxTypeFilter =
    txTypeFilter === 'all' ||
    visibleTxTypes.includes(txTypeFilter as (typeof visibleTxTypes)[number])
      ? txTypeFilter
      : 'all';

  const activeMonth = availableMonths.includes(selectedMonth)
    ? selectedMonth
    : availableMonths[0];

  const monthlyRecords = useMemo(() => {
    return records
      .filter((r) => getMonthKey(r.date) === activeMonth)
      .sort(
        (a, b) =>
          getDateKey(b.date).localeCompare(getDateKey(a.date)) ||
          (b.rowIndex ?? 0) - (a.rowIndex ?? 0)
      );
  }, [records, activeMonth]);

  const monthlySummary = useMemo(
    () => computeSalesSummary(monthlyRecords),
    [monthlyRecords]
  );

  const dailyReport = useMemo(
    () =>
      computeMonthlyDailyReport(records, activeMonth, 'all', openingStocks),
    [records, activeMonth, openingStocks]
  );

  const dailyMatrix = useMemo(
    () =>
      computeMonthlyDailyProductMatrix(
        records,
        products,
        activeMonth,
        effectiveMatrixMetric,
        openingStocks,
        stockCounts
      ),
    [
      records,
      products,
      activeMonth,
      effectiveMatrixMetric,
      openingStocks,
      stockCounts,
    ]
  );

  const filteredMatrix = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) return dailyMatrix;

    const rows = dailyMatrix.rows.filter((r) =>
      `${r.productName} ${r.category}`.toLowerCase().includes(q)
    );
    const dayColumnTotals = new Array(dailyMatrix.days.length).fill(0);
    const dayColumnHasEntry = new Array(dailyMatrix.days.length).fill(false);
    let carryOverTotal = 0;
    let grandTotal = 0;

    for (const r of rows) {
      carryOverTotal += r.carryOverQty;
      if (r.hasRowTotal !== false) {
        grandTotal += r.rowTotal;
      }
      for (let i = 0; i < dailyMatrix.days.length; i++) {
        dayColumnTotals[i] += r.dayValues[i] || 0;
        if (r.dayHasEntry?.[i]) {
          dayColumnHasEntry[i] = true;
        }
      }
    }

    return {
      days: dailyMatrix.days,
      rows,
      dayColumnTotals,
      dayColumnHasEntry,
      carryOverTotal,
      grandTotal,
    };
  }, [dailyMatrix, matrixSearch]);

  const productMatrix = useMemo(
    () =>
      computeMonthlyProductSummaryWithCarryOver(
        records,
        products,
        activeMonth,
        openingStocks
      ),
    [records, products, activeMonth, openingStocks]
  );

  const productMatrixTotals = useMemo(
    () =>
      productMatrix.reduce(
        (acc, item) => ({
          carryOverQty: acc.carryOverQty + item.carryOverQty,
          stockInQty: acc.stockInQty + item.stockInQty,
          transferInQty: acc.transferInQty + item.transferInQty,
          availableQty: acc.availableQty + item.availableQty,
          normalSaleQty: acc.normalSaleQty + item.normalSaleQty,
          promoSaleQty: acc.promoSaleQty + item.promoSaleQty,
          withdrawQty: acc.withdrawQty + item.withdrawQty,
          transferOutQty: acc.transferOutQty + item.transferOutQty,
          writeOffQty: acc.writeOffQty + item.writeOffQty,
          returnQty: acc.returnQty + item.returnQty,
          netStockQty: acc.netStockQty + item.netStockQty,
          inventoryValue: acc.inventoryValue + item.inventoryValue,
        }),
        {
          carryOverQty: 0,
          stockInQty: 0,
          transferInQty: 0,
          availableQty: 0,
          normalSaleQty: 0,
          promoSaleQty: 0,
          withdrawQty: 0,
          transferOutQty: 0,
          writeOffQty: 0,
          returnQty: 0,
          netStockQty: 0,
          inventoryValue: 0,
        }
      ),
    [productMatrix]
  );

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthlyRecords.filter((r) => {
      if (effectiveTxTypeFilter !== 'all' && r.saleType !== effectiveTxTypeFilter)
        return false;
      if (q) {
        const hay = `${r.id} ${r.productName} ${r.productCategory} ${r.saleType} ${r.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [monthlyRecords, effectiveTxTypeFilter, search]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="paper-card h-32 animate-pulse" />
        <div className="paper-card h-80 animate-pulse" />
      </div>
    );
  }

  const netSales = monthlySummary.grossSalesRevenue - monthlySummary.returnAmount;
  const activeMetricLabel =
    matrixOptions.find((o) => o.value === effectiveMatrixMetric)?.label ||
    effectiveMatrixMetric;
  const showCarryOverCol = effectiveMatrixMetric === 'รับเข้า';
  const includeCarryOverInTotal = effectiveMatrixMetric === 'รับเข้า';
  const isStockSnapshot = effectiveMatrixMetric === 'หลังนับสต็อกรายวัน';

  return (
    <div className="space-y-6">
      {/* Month Selection & Summary Header */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                MONTHLY SUMMARY
              </span>
            </div>
            <h2 className="font-display mt-0.5 text-lg font-bold text-[#FCF8F0]">
              รายงานประจำเดือน ({formatMonthLabel(activeMonth)})
              {activeStoreLabel ? ` · ${activeStoreLabel}` : ''}
            </h2>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              แสดงยอดตั้งต้นจากยอดยกมาและคงคลังเดือนที่แล้ว ตารางรายวันแยกตามสินค้า (วันที่ 1–สิ้นเดือน) และทุก Transaction
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onGoToOpeningStock && (
              <button
                type="button"
                onClick={onGoToOpeningStock}
                className="tactile-btn-cream inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold"
              >
                <ArchiveRestore className="h-3.5 w-3.5 text-[#3C5131]" />
                เพิ่ม/แก้ไข ยอดยกมา
              </button>
            )}

            <div className="flex items-center gap-2 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-4 py-2">
              <Calendar className="h-4 w-4 text-[#8E3B3E]" />
              <select
                value={activeMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="เลือกเดือน"
                className="bg-transparent text-xs font-bold text-[#4D241E] focus:outline-none"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {formatMonthLabel(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="p-6">
          {/* Monthly KPI Grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] p-3">
              <div className="text-xs font-medium text-[#756353]">ยอดยกมาตั้งต้น</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#8E3B3E]">
                {formatNumber(dailyReport.carryOverQty)} ชิ้น
              </div>
              <div className="text-[11px] text-[#938271]">ยอดตั้งต้นวันที่ 1</div>
            </div>

            <div className="rounded-xl border border-[#B5C6A2] bg-[#E9EFE2] p-3">
              <div className="text-xs font-medium text-[#3C5131]">รับเข้าในเดือน</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#3C5131]">
                +{formatNumber(monthlySummary.stockInQty)} ชิ้น
              </div>
              <div className="font-mono-nums text-[11px] text-[#586D4A]">
                ฿{formatCurrency(monthlySummary.stockInAmount)}
              </div>
            </div>

            <div className="rounded-xl border border-[#DFB4B3] bg-[#FBF0EE] p-3">
              <div className="text-xs font-medium text-[#8E3B3E]">ขายออก-ปกติ / โปรฯ</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#A2313B]">
                ฿{formatCurrency(monthlySummary.grossSalesRevenue)}
              </div>
              <div className="font-mono-nums text-[11px] text-[#8E5D5E]">
                ปกติ ฿{formatCurrency(monthlySummary.normalSalesRevenue)} · โปรฯ ฿
                {formatCurrency(monthlySummary.promoSalesRevenue)}
              </div>
            </div>

            <div className="rounded-xl border border-[#B8C6CD] bg-[#EEF3F5] p-3">
              <div className="text-xs font-medium text-[#4F6374]">เบิกออก</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#4F6374]">
                -{formatNumber(monthlySummary.withdrawQty)} ชิ้น
              </div>
              <div className="text-[11px] text-[#6A7C8B]">เบิกใช้ / หักสต็อก</div>
            </div>

            <div className="rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] p-3">
              <div className="text-xs font-medium text-[#8E3B3E]">คืนสินค้า</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#8E3B3E]">
                {formatNumber(monthlySummary.returnQty)} ชิ้น
              </div>
              <div className="font-mono-nums text-[11px] text-[#9B5E5F]">
                ฿{formatCurrency(monthlySummary.returnAmount)}
              </div>
            </div>

            <div className="rounded-xl border border-[#D9C074] bg-[#F7ECC8] p-3">
              <div className="text-xs font-medium text-[#7A5616]">ยอดขายสุทธิประจำเดือน</div>
              <div className="font-mono-nums mt-1 text-lg font-bold text-[#4D241E]">
                ฿{formatCurrency(netSales)}
              </div>
              <div className="font-mono-nums text-[11px] text-[#7A5616]">
                {formatNumber(monthlyRecords.length)} Transaction
              </div>
            </div>
          </div>

          {/* Sub-view Segmented Control */}
          <div className="mt-5 flex items-center gap-1.5 overflow-x-auto rounded-full border border-[#DDD0B8] bg-[#F6EFE1] p-1">
            {(
              [
                ['daily_calendar', 'ตารางรายวัน (สินค้า x วันที่ 1–สิ้นเดือน)'],
                ['product_carryover', 'รายงานรับเข้า & สรุปรายสินค้า (ยอดยกมา)'],
                ['transactions', 'ทุก Transaction ประจำเดือน'],
              ] as [ReportSubView, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubView(key)}
                className={`whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                  subView === key
                    ? 'bg-[#6B7D5B] text-[#FCF8F0] shadow-xs'
                    : 'text-[#756353] hover:text-[#4D241E]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* View A: Cross-Tab Matrix (Rows = Products A-Z, Columns = Day 1..Last Day, Dropdown = Transaction Type) */}
      {subView === 'daily_calendar' && (
        <section className="paper-card overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] p-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-[#4D241E]">
                ตารางรายวัน ({formatMonthLabel(activeMonth)}) — {activeMetricLabel}
              </h3>
              <p className="mt-0.5 text-xs text-[#756353]">
                แถวแสดงรายการสินค้าเรียงตามตารางสินค้า (Master) · คอลัมน์แสดงตั้งแต่วันที่ 1 ถึงวันที่ {filteredMatrix.days.length} · เลือกประเภท Transaction จาก Dropdown ด้านขวา
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[180px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#859573]" />
                <input
                  type="text"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder="กรองชื่อสินค้า..."
                  className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-8 pr-3 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 rounded-full border border-[#C9D3BD] bg-[#E9EFE2] px-3.5 py-1.5">
                <span className="text-xs font-semibold text-[#3C5131]">
                  ประเภท Transaction:
                </span>
                <select
                  value={effectiveMatrixMetric}
                  onChange={(e) =>
                    setMatrixMetric(e.target.value as DailyMatrixTransactionOption)
                  }
                  aria-label="เลือกประเภท Transaction ในตารางรายวัน"
                  className="bg-transparent text-xs font-bold text-[#4D241E] focus:outline-none"
                >
                  {matrixOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {filteredMatrix.rows.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportMonthlyDailyMatrixToCsv(
                      filteredMatrix,
                      activeMonth,
                      effectiveMatrixMetric
                    )
                  }
                  className="tactile-btn-blue inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  ส่งออกตารางรายวัน (CSV)
                </button>
              )}
            </div>
          </div>

          {filteredMatrix.rows.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#756353]">
              ไม่มีรายการสินค้าในเดือน {formatMonthLabel(activeMonth)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] font-semibold text-[#5B4539]">
                    <th className="sticky left-0 z-20 min-w-[180px] border-r border-[#DDD0B8] bg-[#F6EFE1] py-3 pl-5 pr-3 font-bold">
                      ชื่อสินค้า
                    </th>
                    <th className="min-w-[130px] px-3 py-3 font-semibold">
                      ประเภทสินค้า
                    </th>
                    {showCarryOverCol && (
                      <th className="min-w-[85px] bg-[#F7E2E0] px-3 py-3 text-right font-bold text-[#8E3B3E]">
                        ยอดยกมา
                      </th>
                    )}
                    {filteredMatrix.days.map((day) => (
                      <th
                        key={day}
                        className="font-mono-nums min-w-[46px] border-l border-[#EAE0CC] px-2 py-3 text-right font-semibold"
                      >
                        {day}
                      </th>
                    ))}
                    <th className="sticky right-0 z-20 min-w-[105px] border-l border-[#DDD0B8] bg-[#F7E2E0] py-3 pl-3 pr-5 text-right font-bold text-[#8E3B3E]">
                      {isStockSnapshot
                        ? 'รวมผลต่างในเดือน'
                        : includeCarryOverInTotal
                          ? 'รวมทั้งเดือน (รวมยกมา)'
                          : 'รวมทั้งเดือน'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0CC]">
                  {filteredMatrix.rows.map((row) => (
                    <tr
                      key={`${row.productName}-${row.category}`}
                      className="group bg-[#FCF8F0] hover:bg-[#F6EFE1]"
                    >
                      <td className="sticky left-0 z-10 border-r border-[#DDD0B8] bg-[#FCF8F0] py-2.5 pl-5 pr-3 font-semibold text-[#4D241E] group-hover:bg-[#F6EFE1]">
                        {row.productName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#756353]">
                        {row.category}
                      </td>
                      {showCarryOverCol && (
                        <td className="font-mono-nums bg-[#FBF0EE] px-3 py-2.5 text-right font-semibold text-[#8E3B3E]">
                          {formatNumber(row.carryOverQty)}
                        </td>
                      )}
                      {row.dayValues.map((val, idx) => {
                        const isPositive = val > 0;
                        const isNegative = val < 0;
                        const hasEntry = isStockSnapshot
                          ? Boolean(row.dayHasEntry?.[idx])
                          : val !== 0;
                        const cellTooltip = row.dayTooltip?.[idx] || undefined;
                        return (
                          <td
                            key={idx}
                            title={cellTooltip}
                            className={`font-mono-nums border-l border-[#EAE0CC] px-2 py-2.5 text-right ${
                              isStockSnapshot
                                ? hasEntry
                                  ? isNegative
                                    ? 'font-bold text-[#A2313B]'
                                    : isPositive
                                      ? 'font-bold text-[#3C5131]'
                                      : 'font-semibold text-[#5B4539]'
                                  : 'text-[#C6B8A3]'
                                : isPositive
                                  ? effectiveMatrixMetric === 'รับเข้า'
                                    ? 'font-bold text-[#3C5131]'
                                    : effectiveMatrixMetric === 'เบิกออก'
                                      ? 'font-bold text-[#4F6374]'
                                      : effectiveMatrixMetric === 'คืนสินค้า'
                                        ? 'font-bold text-[#8E3B3E]'
                                        : effectiveMatrixMetric === 'โยกสินค้าเข้า'
                                          ? 'font-bold text-[#3C5131]'
                                          : effectiveMatrixMetric === 'โยกสินค้าออก'
                                            ? 'font-bold text-[#4F6374]'
                                            : effectiveMatrixMetric === 'โล๊ะสินค้า'
                                              ? 'font-bold text-[#7A5616]'
                                              : effectiveMatrixMetric === 'ขายออก-โปรโมชั่น'
                                                ? 'font-bold text-[#8F6518]'
                                                : 'font-bold text-[#A2313B]'
                                  : 'text-[#C6B8A3]'
                            }`}
                          >
                            {hasEntry
                              ? isStockSnapshot && isPositive
                                ? `+${formatNumber(val)}`
                                : formatNumber(val)
                              : '·'}
                          </td>
                        );
                      })}
                      <td
                        className={`font-mono-nums sticky right-0 z-10 border-l border-[#DDD0B8] bg-[#FBF0EE] py-2.5 pl-3 pr-5 text-right font-bold group-hover:bg-[#F7E2E0] ${
                          isStockSnapshot && row.hasRowTotal !== false
                            ? row.rowTotal < 0
                              ? 'text-[#A2313B]'
                              : row.rowTotal > 0
                                ? 'text-[#3C5131]'
                                : 'text-[#5B4539]'
                            : 'text-[#4D241E]'
                        }`}
                      >
                        {row.hasRowTotal === false
                          ? '—'
                          : isStockSnapshot && row.rowTotal > 0
                            ? `+${formatNumber(row.rowTotal)}`
                            : formatNumber(row.rowTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#DDD0B8] bg-[#F6EFE1] font-bold text-[#4D241E]">
                    <td
                      colSpan={2}
                      className="sticky left-0 z-20 border-r border-[#DDD0B8] bg-[#F6EFE1] py-3 pl-5 pr-3"
                    >
                      รวมทั้งหมด ({formatNumber(filteredMatrix.rows.length)} รายการ)
                    </td>
                    {showCarryOverCol && (
                      <td className="font-mono-nums bg-[#F7E2E0] px-3 py-3 text-right text-[#8E3B3E]">
                        {formatNumber(filteredMatrix.carryOverTotal)}
                      </td>
                    )}
                    {filteredMatrix.dayColumnTotals.map((colSum, idx) => {
                      const colHasEntry = isStockSnapshot
                        ? Boolean(filteredMatrix.dayColumnHasEntry?.[idx])
                        : true;
                      return (
                        <td
                          key={idx}
                          className={`font-mono-nums border-l border-[#DDD0B8] px-2 py-3 text-right ${
                            isStockSnapshot && colHasEntry
                              ? colSum < 0
                                ? 'text-[#A2313B]'
                                : colSum > 0
                                  ? 'text-[#3C5131]'
                                  : 'text-[#5B4539]'
                              : 'text-[#4D241E]'
                          }`}
                        >
                          {isStockSnapshot
                            ? colHasEntry
                              ? colSum > 0
                                ? `+${formatNumber(colSum)}`
                                : formatNumber(colSum)
                              : '·'
                            : colSum !== 0
                              ? formatNumber(colSum)
                              : '0'}
                        </td>
                      );
                    })}
                    <td
                      className={`font-mono-nums sticky right-0 z-20 border-l border-[#DDD0B8] bg-[#F7E2E0] py-3 pl-3 pr-5 text-right ${
                        isStockSnapshot
                          ? filteredMatrix.grandTotal < 0
                            ? 'text-[#A2313B]'
                            : filteredMatrix.grandTotal > 0
                              ? 'text-[#3C5131]'
                              : 'text-[#8E3B3E]'
                          : 'text-[#8E3B3E]'
                      }`}
                    >
                      {isStockSnapshot && filteredMatrix.grandTotal > 0
                        ? `+${formatNumber(filteredMatrix.grandTotal)}`
                        : formatNumber(filteredMatrix.grandTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* View B: Stock-In & Product Summary (with Column Visibility Selector) */}
      {subView === 'product_carryover' && (
        <section className="paper-card overflow-hidden">
          <div className="space-y-4 border-b border-[#DDD0B8] bg-[#F6EFE1] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#4D241E]">
                  รายงานรับเข้าและสรุปรายสินค้า ({formatMonthLabel(activeMonth)})
                </h3>
                <p className="mt-0.5 text-xs text-[#756353]">
                  เรียงตามรายการสินค้า (Master) พร้อมคอลัมน์{' '}
                  <span className="font-bold text-[#8E3B3E]">ยอดยกมา</span>{' '}
                  และเลือกคอลัมน์ที่ต้องการแสดงได้
                </p>
              </div>
              {productMatrix.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    exportMonthlyProductSummaryToCsv(
                      productMatrix,
                      activeMonth,
                      productColumnOptions
                        .filter((c) => visibleProductColSet.has(c.key))
                        .map((c) => c.key)
                    )
                  }
                  className="tactile-btn-blue inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  ส่งออกสรุปสินค้า (CSV)
                </button>
              )}
            </div>

            {/* Column Visibility Tick Bar */}
            <div className="rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0] px-4 py-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#4D241E]">
                  เลือกคอลัมน์ที่แสดง (
                  {
                    productColumnOptions.filter((c) =>
                      visibleProductColSet.has(c.key)
                    ).length
                  }
                  /{productColumnOptions.length} คอลัมน์)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllProductCols}
                    className="rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4539] hover:bg-[#EFE5D6]"
                  >
                    แสดงทั้งหมด
                  </button>
                  <button
                    type="button"
                    onClick={clearAllProductCols}
                    className="rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 py-0.5 text-[11px] font-semibold text-[#756353] hover:bg-[#EFE5D6]"
                  >
                    ซ่อนทั้งหมด
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {productColumnOptions.map((col) => {
                  const checked = visibleProductColSet.has(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[#859573] bg-[#E9EFE2] text-[#3C5131]'
                          : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#756353] hover:bg-[#F6EFE1]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProductCol(col.key)}
                        className="h-3.5 w-3.5 rounded border-[#CBBBA0] accent-[#6B7D5B]"
                      />
                      <span>{col.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {productMatrix.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#756353]">
              ไม่มีข้อมูลสินค้าในเดือน {formatMonthLabel(activeMonth)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                    <th className="py-3 pl-5 pr-3 font-semibold">ชื่อสินค้า</th>
                    {visibleProductColSet.has('category') && (
                      <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                    )}
                    {visibleProductColSet.has('carryOverQty') && (
                      <th className="bg-[#F7E2E0] px-3 py-3 text-right font-bold text-[#8E3B3E]">
                        ยอดยกมา (เดือนก่อน)
                      </th>
                    )}
                    {visibleProductColSet.has('stockInQty') && (
                      <th className="px-3 py-3 text-right font-semibold">รับเข้า</th>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('transferInQty') && (
                      <th className="px-3 py-3 text-right font-semibold text-[#3C5131]">
                        โยกเข้า
                      </th>
                    )}
                    {visibleProductColSet.has('availableQty') && (
                      <th className="px-3 py-3 text-right font-semibold">รวมพร้อมขาย</th>
                    )}
                    {visibleProductColSet.has('normalSaleQty') && (
                      <th className="px-3 py-3 text-right font-semibold">ขายออก-ปกติ</th>
                    )}
                    {visibleProductColSet.has('promoSaleQty') && (
                      <th className="px-3 py-3 text-right font-semibold">ขายออก-โปรฯ</th>
                    )}
                    {visibleProductColSet.has('withdrawQty') && (
                      <th className="px-3 py-3 text-right font-semibold text-[#4F6374]">
                        เบิกออก
                      </th>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('transferOutQty') && (
                      <th className="px-3 py-3 text-right font-semibold text-[#4F6374]">
                        โยกออก
                      </th>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('writeOffQty') && (
                      <th className="px-3 py-3 text-right font-semibold text-[#7A5616]">
                        โล๊ะสินค้า
                      </th>
                    )}
                    {visibleProductColSet.has('returnQty') && (
                      <th className="px-3 py-3 text-right font-semibold">คืนสินค้า</th>
                    )}
                    {visibleProductColSet.has('netStockQty') && (
                      <th className="px-3 py-3 text-right font-semibold">คงเหลือสิ้นเดือน</th>
                    )}
                    {visibleProductColSet.has('unitPrice') && (
                      <th className="px-3 py-3 text-right font-semibold">ราคาต่อหน่วย</th>
                    )}
                    {visibleProductColSet.has('inventoryValue') && (
                      <th className="py-3 pl-3 pr-5 text-right font-bold text-[#4D241E]">
                        มูลค่าสินค้าคงคลัง
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0CC]">
                  {productMatrix.map((item) => (
                    <tr
                      key={`${item.productName}-${item.category}`}
                      className="hover:bg-[#F6EFE1]"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-semibold text-[#4D241E]">
                        {item.productName}
                      </td>
                      {visibleProductColSet.has('category') && (
                        <td className="px-3 py-2.5 text-xs text-[#756353]">
                          {item.category}
                        </td>
                      )}
                      {visibleProductColSet.has('carryOverQty') && (
                        <td className="font-mono-nums bg-[#FBF0EE] px-3 py-2.5 text-right text-xs font-bold text-[#8E3B3E]">
                          {formatNumber(item.carryOverQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('stockInQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#3C5131]">
                          +{formatNumber(item.stockInQty)} ชิ้น
                        </td>
                      )}
                      {showExtendedTypes && visibleProductColSet.has('transferInQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#3C5131]">
                          {item.transferInQty > 0
                            ? `+${formatNumber(item.transferInQty)} ชิ้น`
                            : '—'}
                        </td>
                      )}
                      {visibleProductColSet.has('availableQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#5B4539]">
                          {formatNumber(item.availableQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('normalSaleQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#A2313B]">
                          {formatNumber(item.normalSaleQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('promoSaleQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#8F6518]">
                          {formatNumber(item.promoSaleQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('withdrawQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#4F6374]">
                          {item.withdrawQty > 0
                            ? `-${formatNumber(item.withdrawQty)} ชิ้น`
                            : '0 ชิ้น'}
                        </td>
                      )}
                      {showExtendedTypes && visibleProductColSet.has('transferOutQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#4F6374]">
                          {item.transferOutQty > 0
                            ? `-${formatNumber(item.transferOutQty)} ชิ้น`
                            : '—'}
                        </td>
                      )}
                      {showExtendedTypes && visibleProductColSet.has('writeOffQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#7A5616]">
                          {item.writeOffQty > 0
                            ? `-${formatNumber(item.writeOffQty)} ชิ้น`
                            : '—'}
                        </td>
                      )}
                      {visibleProductColSet.has('returnQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#8E3B3E]">
                          {formatNumber(item.returnQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('netStockQty') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-bold text-[#4D241E]">
                          {formatNumber(item.netStockQty)} ชิ้น
                        </td>
                      )}
                      {visibleProductColSet.has('unitPrice') && (
                        <td className="font-mono-nums px-3 py-2.5 text-right text-xs text-[#5B4539]">
                          ฿{formatCurrency(item.unitPrice)}
                        </td>
                      )}
                      {visibleProductColSet.has('inventoryValue') && (
                        <td className="font-mono-nums py-2.5 pl-3 pr-5 text-right font-bold text-[#4D241E]">
                          ฿{formatCurrency(item.inventoryValue)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#DDD0B8] bg-[#F6EFE1] text-xs font-bold text-[#4D241E]">
                    <td className="py-3 pl-5 pr-3">
                      รวมทั้งหมด ({formatNumber(productMatrix.length)} รายการ)
                    </td>
                    {visibleProductColSet.has('category') && (
                      <td className="px-3 py-3" />
                    )}
                    {visibleProductColSet.has('carryOverQty') && (
                      <td className="font-mono-nums bg-[#F7E2E0] px-3 py-3 text-right text-[#8E3B3E]">
                        {formatNumber(productMatrixTotals.carryOverQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('stockInQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#3C5131]">
                        +{formatNumber(productMatrixTotals.stockInQty)} ชิ้น
                      </td>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('transferInQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#3C5131]">
                        +{formatNumber(productMatrixTotals.transferInQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('availableQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#5B4539]">
                        {formatNumber(productMatrixTotals.availableQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('normalSaleQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#A2313B]">
                        {formatNumber(productMatrixTotals.normalSaleQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('promoSaleQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#8F6518]">
                        {formatNumber(productMatrixTotals.promoSaleQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('withdrawQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#4F6374]">
                        -{formatNumber(productMatrixTotals.withdrawQty)} ชิ้น
                      </td>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('transferOutQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#4F6374]">
                        -{formatNumber(productMatrixTotals.transferOutQty)} ชิ้น
                      </td>
                    )}
                    {showExtendedTypes && visibleProductColSet.has('writeOffQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#7A5616]">
                        -{formatNumber(productMatrixTotals.writeOffQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('returnQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#8E3B3E]">
                        {formatNumber(productMatrixTotals.returnQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('netStockQty') && (
                      <td className="font-mono-nums px-3 py-3 text-right text-[#4D241E]">
                        {formatNumber(productMatrixTotals.netStockQty)} ชิ้น
                      </td>
                    )}
                    {visibleProductColSet.has('unitPrice') && (
                      <td className="px-3 py-3 text-right text-[#938271]">—</td>
                    )}
                    {visibleProductColSet.has('inventoryValue') && (
                      <td className="font-mono-nums py-3 pl-3 pr-5 text-right text-[#8E3B3E]">
                        ฿{formatCurrency(productMatrixTotals.inventoryValue)}
                      </td>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>
      )}

      {/* View C: All Transactions in the Selected Month */}
      {subView === 'transactions' && (
        <section className="paper-card overflow-hidden">
          <div className="space-y-3 border-b border-[#DDD0B8] bg-[#F6EFE1] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-[#4D241E]">
                  รายการทุก Transaction ประจำเดือน ({formatMonthLabel(activeMonth)})
                </h3>
                <p className="mt-0.5 text-xs text-[#756353]">
                  แสดง {formatNumber(filteredTransactions.length)} จากทั้งหมด{' '}
                  {formatNumber(monthlyRecords.length)} Transaction ในเดือนนี้
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[200px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ค้นหาชื่อสินค้า, รหัส..."
                    className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                  />
                </div>
                {filteredTransactions.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      exportSalesToCsv(
                        filteredTransactions,
                        `transactions-${activeMonth}.csv`
                      )
                    }
                    className="tactile-btn-blue inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ส่งออก Transaction (CSV)
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-1">
              {(['all', ...visibleTxTypes] as string[]).map((type) => {
                const label = type === 'all' ? 'ทั้งหมด' : type;
                const active = effectiveTxTypeFilter === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTxTypeFilter(type)}
                    className={`whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#6B7D5B] text-[#FCF8F0] shadow-xs'
                        : 'text-[#756353] hover:text-[#4D241E]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="px-6 py-12 text-center text-xs text-[#756353]">
              ไม่พบ Transaction ในเดือน {formatMonthLabel(activeMonth)}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                    <th className="py-3 pl-5 pr-3 font-semibold">รหัส / วันที่</th>
                    <th className="px-3 py-3 font-semibold">ร้านค้า</th>
                    <th className="px-3 py-3 font-semibold">ประเภทการขาย</th>
                    <th className="px-3 py-3 font-semibold">ชื่อสินค้า</th>
                    <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                    <th className="px-3 py-3 text-right font-semibold">จำนวน</th>
                    <th className="px-3 py-3 text-right font-semibold">ราคา/หน่วย</th>
                    <th className="py-3 pl-3 pr-5 text-right font-semibold">ยอดรวม</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAE0CC]">
                  {filteredTransactions.map((rec) => {
                    const typeColor =
                      rec.saleType === 'รับเข้า'
                        ? 'text-[#3C5131]'
                        : rec.saleType === 'เบิกออก'
                          ? 'text-[#4F6374]'
                          : rec.saleType === 'คืนสินค้า'
                            ? 'text-[#8E3B3E]'
                            : rec.saleType === 'โยกสินค้าเข้า'
                              ? 'text-[#3C5131]'
                              : rec.saleType === 'โยกสินค้าออก'
                                ? 'text-[#4F6374]'
                                : rec.saleType === 'โล๊ะสินค้า'
                                  ? 'text-[#7A5616]'
                                  : rec.saleType === 'ขายออก-โปรโมชั่น'
                                    ? 'text-[#8F6518]'
                                    : 'text-[#A2313B]';

                    return (
                      <tr
                        key={`${rec.id}-${rec.rowIndex}`}
                        className="hover:bg-[#F6EFE1]"
                      >
                        <td className="py-2.5 pl-5 pr-3">
                          <div className="font-mono-nums text-xs font-semibold text-[#4D241E]">
                            {rec.id}
                          </div>
                          <div className="font-mono-nums text-[11px] text-[#938271]">
                            {formatDateDisplay(rec.date)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-block whitespace-nowrap rounded-full border border-[#DDD0B8] bg-[#F6EFE1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4539]">
                            {rec.storeName}
                          </span>
                        </td>
                        <td className={`whitespace-nowrap px-3 py-2.5 text-xs font-bold ${typeColor}`}>
                          {rec.saleType}
                        </td>
                        <td className="max-w-[240px] px-3 py-2.5">
                          <div className="truncate font-semibold text-[#4D241E]">
                            {rec.productName || '—'}
                          </div>
                          {rec.note && (
                            <div className="truncate text-[11px] text-[#756353]">
                              {rec.note}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-[#756353]">
                          {rec.productCategory}
                        </td>
                        <td className="font-mono-nums px-3 py-2.5 text-right text-[#4D241E]">
                          {formatNumber(rec.quantity)}
                        </td>
                        <td className="font-mono-nums px-3 py-2.5 text-right text-[#756353]">
                          ฿{formatCurrency(rec.unitPrice)}
                        </td>
                        <td className="font-mono-nums py-2.5 pl-3 pr-5 text-right font-bold text-[#4D241E]">
                          ฿{formatCurrency(rec.totalAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
