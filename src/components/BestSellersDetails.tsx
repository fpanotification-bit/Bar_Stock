import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import {
  computeBestSellingProducts,
  formatCurrency,
  formatNumber,
  getOutboundSaleDates,
  getOutboundSaleMonths,
  STORE_2_3_EXTRA_CATEGORIES,
} from '../lib/analytics';
import { SaleRecord, StoreFilterId } from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface BestSellersDetailsProps {
  records: SaleRecord[];
  filteredRecords: SaleRecord[];
  selectedStore?: StoreFilterId;
  isLoading: boolean;
}

type FilterPeriodMode = 'daily' | 'monthly' | 'range';
type ChartMetricMode = 'quantity' | 'revenue';

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getCurrentMonthString(): string {
  return getTodayDateString().slice(0, 7);
}

function formatThaiDayLabel(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

function formatThaiMonthLabel(monthStr: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return monthStr;
  const d = new Date(`${monthStr}-01T00:00:00`);
  if (Number.isNaN(d.getTime())) return monthStr;
  return new Intl.DateTimeFormat('th-TH', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function addDaysToDateKey(dateStr: string, delta: number): string {
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setDate(d.getDate() + delta);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addMonthsToMonthKey(monthStr: string, delta: number): string {
  if (!/^\d{4}-\d{2}$/.test(monthStr)) return monthStr;
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  if (Number.isNaN(d.getTime())) return monthStr;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export const BestSellersDetails: React.FC<BestSellersDetailsProps> = ({
  records,
  filteredRecords,
  selectedStore = 'all',
  isLoading,
}) => {
  const activeSaleDates = useMemo(
    () => getOutboundSaleDates(records),
    [records]
  );

  const activeSaleMonths = useMemo(
    () => getOutboundSaleMonths(records),
    [records]
  );

  const [viewMode, setViewMode] = useState<FilterPeriodMode>('daily');
  const [metricMode, setMetricMode] = useState<ChartMetricMode>('quantity');

  const [selectedDate, setSelectedDate] = useState<string>(
    activeSaleDates[0] || getTodayDateString()
  );
  const [hasUserPickedDate, setHasUserPickedDate] = useState(false);

  const [selectedMonth, setSelectedMonth] = useState<string>(
    activeSaleMonths[0] || getCurrentMonthString()
  );
  const [hasUserPickedMonth, setHasUserPickedMonth] = useState(false);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  // Auto-sync to latest sales date/month until user explicitly changes filter
  useEffect(() => {
    if (!hasUserPickedDate && activeSaleDates.length > 0) {
      setSelectedDate(activeSaleDates[0]);
    }
  }, [activeSaleDates, hasUserPickedDate]);

  useEffect(() => {
    if (!hasUserPickedMonth && activeSaleMonths.length > 0) {
      setSelectedMonth(activeSaleMonths[0]);
    }
  }, [activeSaleMonths, hasUserPickedMonth]);

  const baseBestSellers = useMemo(() => {
    if (viewMode === 'daily') {
      return computeBestSellingProducts(records, selectedDate, metricMode);
    }
    if (viewMode === 'monthly') {
      return computeBestSellingProducts(records, selectedMonth, metricMode);
    }
    return computeBestSellingProducts(filteredRecords, 'all', metricMode);
  }, [viewMode, records, filteredRecords, selectedDate, selectedMonth, metricMode]);

  const categories = useMemo(() => {
    const hiddenSet = new Set(
      STORE_2_3_EXTRA_CATEGORIES.map((c) => c.toLowerCase())
    );
    return Array.from(new Set(baseBestSellers.map((b) => b.category))).filter(
      (c) =>
        selectedStore !== 'store1' || !hiddenSet.has(c.trim().toLowerCase())
    );
  }, [baseBestSellers, selectedStore]);

  const effectiveCategoryFilter =
    categoryFilter === 'all' || categories.includes(categoryFilter)
      ? categoryFilter
      : 'all';

  const displayedItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = baseBestSellers.filter((item) => {
      if (
        effectiveCategoryFilter !== 'all' &&
        item.category !== effectiveCategoryFilter
      ) {
        return false;
      }
      if (
        q &&
        !`${item.productName} ${item.category}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    // Ensure strict descending order (มาก -> น้อย)
    return [...filtered].sort((a, b) => {
      if (metricMode === 'revenue') {
        return b.totalRevenue - a.totalRevenue || b.totalQty - a.totalQty;
      }
      return b.totalQty - a.totalQty || b.totalRevenue - a.totalRevenue;
    });
  }, [baseBestSellers, effectiveCategoryFilter, search, metricMode]);

  const maxMetricValue = useMemo(() => {
    if (displayedItems.length === 0) return 1;
    const vals = displayedItems.map((it) =>
      metricMode === 'revenue' ? it.totalRevenue : it.totalQty
    );
    return Math.max(...vals, 1);
  }, [displayedItems, metricMode]);

  const totals = useMemo(() => {
    return displayedItems.reduce(
      (acc, it) => ({
        normalQty: acc.normalQty + it.normalQty,
        promoQty: acc.promoQty + it.promoQty,
        normalRevenue: acc.normalRevenue + it.normalRevenue,
        promoRevenue: acc.promoRevenue + it.promoRevenue,
        totalQty: acc.totalQty + it.totalQty,
        totalRevenue: acc.totalRevenue + it.totalRevenue,
        orderCount: acc.orderCount + it.orderCount,
      }),
      {
        normalQty: 0,
        promoQty: 0,
        normalRevenue: 0,
        promoRevenue: 0,
        totalQty: 0,
        totalRevenue: 0,
        orderCount: 0,
      }
    );
  }, [displayedItems]);

  const periodSubtitle = useMemo(() => {
    if (viewMode === 'daily') {
      return `ยอดขายประจำวันที่ ${formatThaiDayLabel(selectedDate)} · เรียงจากมากไปน้อย · ${formatNumber(displayedItems.length)} สินค้า`;
    }
    if (viewMode === 'monthly') {
      return `ยอดขายประจำเดือน${formatThaiMonthLabel(selectedMonth)} · เรียงจากมากไปน้อย · ${formatNumber(displayedItems.length)} สินค้า`;
    }
    return `ยอดขายรวมตามช่วงเวลาที่เลือก · เรียงจากมากไปน้อย · ${formatNumber(displayedItems.length)} สินค้า`;
  }, [viewMode, selectedDate, selectedMonth, displayedItems.length]);

  if (isLoading) {
    return <div className="paper-card h-64 animate-pulse" />;
  }

  return (
    <section className="paper-card overflow-hidden">
      <div className="sage-card-header flex flex-col gap-3 px-6 py-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <TinyRoseMark className="h-4 w-4 shrink-0" />
            <h2 className="text-base font-bold text-[#FCF8F0]">
              กราฟอันดับยอดขายสินค้า (เรียงจากมากไปน้อย)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#EBF2E4]">{periodSubtitle}</p>
        </div>

        {/* Day / Month / Range Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-full bg-[#FCF8F0]/15 p-1">
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                viewMode === 'daily'
                  ? 'bg-[#FCF8F0] text-[#4D241E]'
                  : 'text-[#EBF2E4] hover:text-[#FCF8F0]'
              }`}
            >
              รายวัน
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                viewMode === 'monthly'
                  ? 'bg-[#FCF8F0] text-[#4D241E]'
                  : 'text-[#EBF2E4] hover:text-[#FCF8F0]'
              }`}
            >
              รายเดือน
            </button>
            <button
              type="button"
              onClick={() => setViewMode('range')}
              className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                viewMode === 'range'
                  ? 'bg-[#FCF8F0] text-[#4D241E]'
                  : 'text-[#EBF2E4] hover:text-[#FCF8F0]'
              }`}
            >
              รวมช่วงเวลา
            </button>
          </div>

          {viewMode === 'daily' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setHasUserPickedDate(true);
                    setSelectedDate((prev) => addDaysToDateKey(prev, -1));
                  }}
                  className="rounded-full p-1.5 text-[#5B4539] hover:bg-[#F6EFE1] hover:text-[#4D241E]"
                  title="วันก่อนหน้า"
                  aria-label="วันก่อนหน้า"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <label className="flex items-center gap-1.5 px-2 text-xs">
                  <Calendar className="h-3.5 w-3.5 text-[#8E3B3E]" />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      setHasUserPickedDate(true);
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                    aria-label="เลือกวันที่ดูกราฟยอดขาย"
                    className="font-mono-nums bg-transparent font-bold text-[#4D241E] focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setHasUserPickedDate(true);
                    setSelectedDate((prev) => addDaysToDateKey(prev, 1));
                  }}
                  className="rounded-full p-1.5 text-[#5B4539] hover:bg-[#F6EFE1] hover:text-[#4D241E]"
                  title="วันถัดไป"
                  aria-label="วันถัดไป"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {activeSaleDates.length > 0 && (
                <select
                  value={
                    activeSaleDates.includes(selectedDate) ? selectedDate : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) {
                      setHasUserPickedDate(true);
                      setSelectedDate(e.target.value);
                    }
                  }}
                  aria-label="เลือกวันที่มียอดขาย"
                  className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs font-semibold text-[#4D241E] focus:border-[#859573] focus:outline-none"
                >
                  <option value="" disabled>
                    วันที่มียอดขาย...
                  </option>
                  {activeSaleDates.map((d) => (
                    <option key={d} value={d}>
                      {formatThaiDayLabel(d)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {viewMode === 'monthly' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setHasUserPickedMonth(true);
                    setSelectedMonth((prev) => addMonthsToMonthKey(prev, -1));
                  }}
                  className="rounded-full p-1.5 text-[#5B4539] hover:bg-[#E9EFE2] hover:text-[#3C5131]"
                  title="เดือนก่อนหน้า"
                  aria-label="เดือนก่อนหน้า"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>

                <label className="flex items-center gap-1.5 px-2 text-xs">
                  <Calendar className="h-3.5 w-3.5 text-[#425B35]" />
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => {
                      setHasUserPickedMonth(true);
                      if (e.target.value) setSelectedMonth(e.target.value);
                    }}
                    aria-label="เลือกเดือนดูกราฟยอดขาย"
                    className="font-mono-nums bg-transparent font-bold text-[#4D241E] focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setHasUserPickedMonth(true);
                    setSelectedMonth((prev) => addMonthsToMonthKey(prev, 1));
                  }}
                  className="rounded-full p-1.5 text-[#5B4539] hover:bg-[#E9EFE2] hover:text-[#3C5131]"
                  title="เดือนถัดไป"
                  aria-label="เดือนถัดไป"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {activeSaleMonths.length > 0 && (
                <select
                  value={
                    activeSaleMonths.includes(selectedMonth)
                      ? selectedMonth
                      : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) {
                      setHasUserPickedMonth(true);
                      setSelectedMonth(e.target.value);
                    }
                  }}
                  aria-label="เลือกเดือนที่มียอดขาย"
                  className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs font-semibold text-[#4D241E] focus:border-[#859573] focus:outline-none"
                >
                  <option value="" disabled>
                    เดือนที่มียอดขาย...
                  </option>
                  {activeSaleMonths.map((m) => (
                    <option key={m} value={m}>
                      {formatThaiMonthLabel(m)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Search, Category, Metric & Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-6 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#859573]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อสินค้า..."
              className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-8 pr-3 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
            />
          </div>

          <select
            value={effectiveCategoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="กรองตามประเภทสินค้า"
            className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#3F2822] focus:border-[#859573] focus:outline-none"
          >
            <option value="all">ทุกประเภทสินค้า</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-0.5">
            <button
              type="button"
              onClick={() => setMetricMode('quantity')}
              className={`whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                metricMode === 'quantity'
                  ? 'bg-[#F7E2E0] text-[#8E3B3E]'
                  : 'text-[#756353] hover:text-[#4D241E]'
              }`}
            >
              จำนวน (ชิ้น)
            </button>
            <button
              type="button"
              onClick={() => setMetricMode('revenue')}
              className={`whitespace-nowrap shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                metricMode === 'revenue'
                  ? 'bg-[#F7ECC8] text-[#7A5616]'
                  : 'text-[#756353] hover:text-[#4D241E]'
              }`}
            >
              มูลค่า (บาท)
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <div className="flex items-center gap-3 text-[11px] text-[#756353]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#DE8A89]" />
              ขายออก-ปกติ
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#D8B45A]" />
              ขายออก-โปรโมชั่น
            </span>
          </div>
          <div className="font-mono-nums font-semibold text-[#4D241E]">
            {metricMode === 'revenue'
              ? `รวม ฿${formatCurrency(totals.totalRevenue)} · ${formatNumber(totals.totalQty)} ชิ้น`
              : `ยอดขายรวม ${formatNumber(totals.totalQty)} ชิ้น · ${formatNumber(totals.orderCount)} รายการ`}
          </div>
        </div>
      </div>

      {displayedItems.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#DDD0B8] bg-[#F6EFE1] text-[#859573]">
            <BarChart3 className="h-5 w-5" />
          </div>
          <p className="mt-3 text-xs font-semibold text-[#5B4539]">
            {viewMode === 'daily'
              ? `ไม่มีรายการขายออกในวันที่ ${formatThaiDayLabel(selectedDate)}`
              : viewMode === 'monthly'
                ? `ไม่มีรายการขายออกในเดือน${formatThaiMonthLabel(selectedMonth)}`
                : 'ไม่มีรายการขายออกในช่วงเวลาที่เลือก'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {viewMode === 'daily' && activeSaleDates.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHasUserPickedDate(true);
                  setSelectedDate(activeSaleDates[0]);
                }}
                className="tactile-btn-pink rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                ดูวันล่าสุดที่มียอดขาย ({formatThaiDayLabel(activeSaleDates[0])})
              </button>
            )}
            {viewMode === 'monthly' && activeSaleMonths.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setHasUserPickedMonth(true);
                  setSelectedMonth(activeSaleMonths[0]);
                }}
                className="tactile-btn-pink rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                ดูเดือนล่าสุดที่มียอดขาย (
                {formatThaiMonthLabel(activeSaleMonths[0])})
              </button>
            )}
            {(search.trim() !== '' || effectiveCategoryFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                }}
                className="tactile-btn-cream rounded-full px-4 py-1.5 text-xs font-semibold"
              >
                ล้างตัวกรองสินค้า
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="px-6 py-5">
          {/* Sorted Horizontal Bar Chart */}
          <div className="space-y-2.5" role="list" aria-label="กราฟยอดขายสินค้าเรียงจากมากไปน้อย">
            {displayedItems.map((item, idx) => {
              const rowKey = `${item.productName}-${item.category}`;
              const isHovered = hoveredKey === rowKey;
              const normalVal =
                metricMode === 'revenue' ? item.normalRevenue : item.normalQty;
              const promoVal =
                metricMode === 'revenue' ? item.promoRevenue : item.promoQty;
              const totalVal =
                metricMode === 'revenue' ? item.totalRevenue : item.totalQty;
              const totalShare =
                metricMode === 'revenue'
                  ? totals.totalRevenue > 0
                    ? (item.totalRevenue / totals.totalRevenue) * 100
                    : 0
                  : totals.totalQty > 0
                    ? (item.totalQty / totals.totalQty) * 100
                    : 0;

              const barPercent =
                maxMetricValue > 0 ? (totalVal / maxMetricValue) * 100 : 0;
              const normalPortion =
                totalVal > 0 ? (normalVal / totalVal) * 100 : 0;
              const promoPortion =
                totalVal > 0 ? (promoVal / totalVal) * 100 : 0;

              const rankStyle =
                idx === 0
                  ? 'bg-[#F7E2E0] text-[#8E3B3E]'
                  : idx === 1
                    ? 'bg-[#F7ECC8] text-[#7A5616]'
                    : idx === 2
                      ? 'bg-[#E9EFE2] text-[#3C5131]'
                      : 'bg-[#F6EFE1] text-[#756353]';

              return (
                <div
                  key={rowKey}
                  role="listitem"
                  onMouseEnter={() => setHoveredKey(rowKey)}
                  onMouseLeave={() => setHoveredKey(null)}
                  className={`grid grid-cols-1 items-center gap-2 rounded-xl border px-3.5 py-2.5 transition-colors md:grid-cols-12 md:gap-4 ${
                    isHovered
                      ? 'border-[#C99B9A] bg-[#FBF0EE]'
                      : 'border-[#EAE0CC] bg-[#FCF8F0]'
                  }`}
                >
                  {/* Rank & Product Name (4 cols) */}
                  <div className="flex min-w-0 items-center gap-2.5 md:col-span-4">
                    <span
                      className={`font-mono-nums inline-flex h-6 w-8 shrink-0 items-center justify-center rounded-md text-xs font-bold ${rankStyle}`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[#4D241E]">
                        {item.productName}
                      </div>
                      <div className="truncate text-[11px] text-[#756353]">
                        {item.category}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono-nums">
                          {formatNumber(item.orderCount)} รายการ
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Proportional Stacked Horizontal Bar (5 cols) */}
                  <div className="md:col-span-5">
                    <div className="relative h-6 w-full overflow-hidden rounded-full border border-[#DDD0B8] bg-[#EFE5D6]">
                      <div
                        className="flex h-full overflow-hidden rounded-full transition-all duration-200"
                        style={{
                          width: `${totalVal > 0 ? Math.max(2, barPercent) : 0}%`,
                        }}
                      >
                        {normalVal > 0 && (
                          <div
                            className="h-full bg-[#DE8A89]"
                            style={{ width: `${normalPortion}%` }}
                            title={`ขายออก-ปกติ: ${
                              metricMode === 'revenue'
                                ? `฿${formatCurrency(item.normalRevenue)}`
                                : `${formatNumber(item.normalQty)} ชิ้น`
                            }`}
                          />
                        )}
                        {promoVal > 0 && (
                          <div
                            className="h-full bg-[#D8B45A]"
                            style={{ width: `${promoPortion}%` }}
                            title={`ขายออก-โปรโมชั่น: ${
                              metricMode === 'revenue'
                                ? `฿${formatCurrency(item.promoRevenue)}`
                                : `${formatNumber(item.promoQty)} ชิ้น`
                            }`}
                          />
                        )}
                      </div>
                    </div>
                    <div className="font-mono-nums mt-1 flex flex-wrap items-center gap-x-3 text-[10px] text-[#756353]">
                      <span>
                        ปกติ:{' '}
                        <strong className="text-[#8E3B3E]">
                          {metricMode === 'revenue'
                            ? `฿${formatCurrency(item.normalRevenue)}`
                            : `${formatNumber(item.normalQty)} ชิ้น`}
                        </strong>
                      </span>
                      <span>
                        โปรฯ:{' '}
                        <strong className="text-[#8F6518]">
                          {metricMode === 'revenue'
                            ? `฿${formatCurrency(item.promoRevenue)}`
                            : `${formatNumber(item.promoQty)} ชิ้น`}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Value & Share Readout (3 cols) */}
                  <div className="flex items-baseline justify-between gap-2 md:col-span-3 md:justify-end">
                    <span className="font-mono-nums text-sm font-bold text-[#4D241E]">
                      {metricMode === 'revenue'
                        ? `฿${formatCurrency(item.totalRevenue)}`
                        : `${formatNumber(item.totalQty)} ชิ้น`}
                    </span>
                    <span className="font-mono-nums w-14 text-right text-xs font-semibold text-[#756353]">
                      {totalShare.toFixed(1)}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary Footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] px-4 py-3 text-xs font-bold text-[#4D241E]">
            <span>
              รวมทั้งหมด ({formatNumber(displayedItems.length)} สินค้า ·{' '}
              {formatNumber(totals.orderCount)} รายการ)
            </span>
            <div className="font-mono-nums flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-[#8E3B3E]">
                ปกติ:{' '}
                {metricMode === 'revenue'
                  ? `฿${formatCurrency(totals.normalRevenue)}`
                  : `${formatNumber(totals.normalQty)} ชิ้น`}
              </span>
              <span className="text-[#8F6518]">
                โปรโมชั่น:{' '}
                {metricMode === 'revenue'
                  ? `฿${formatCurrency(totals.promoRevenue)}`
                  : `${formatNumber(totals.promoQty)} ชิ้น`}
              </span>
              <span className="text-[#4D241E]">
                รวม:{' '}
                {metricMode === 'revenue'
                  ? `฿${formatCurrency(totals.totalRevenue)}`
                  : `${formatNumber(totals.totalQty)} ชิ้น`}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
