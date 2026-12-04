import React, { useMemo, useState } from 'react';
import { Calendar, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import {
  exportSalesToCsv,
  formatCurrency,
  formatDateDisplay,
  formatNumber,
  getDateKey,
  STORE_2_3_EXTRA_CATEGORIES,
} from '../lib/analytics';
import {
  BASE_TRANSACTION_TYPES,
  EXTENDED_TRANSACTION_TYPES,
  SaleRecord,
  StoreFilterId,
} from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface SalesTableProps {
  records: SaleRecord[];
  isLoading: boolean;
  selectedStore?: StoreFilterId;
  onEdit: (record: SaleRecord) => void;
  onDelete: (record: SaleRecord) => void;
  onOpenNewSale: () => void;
}

export const SalesTable: React.FC<SalesTableProps> = ({
  records,
  isLoading,
  selectedStore = 'all',
  onEdit,
  onDelete,
  onOpenNewSale,
}) => {
  const [search, setSearch] = useState('');
  const [saleTypeTab, setSaleTypeTab] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'date_desc' | 'total_desc' | 'qty_desc'>(
    'date_desc'
  );

  const visibleTransactionTypes = useMemo(() => {
    const baseList: string[] =
      selectedStore === 'store1'
        ? [...BASE_TRANSACTION_TYPES]
        : [...EXTENDED_TRANSACTION_TYPES];
    const extras = Array.from(
      new Set(
        records
          .map((r) => r.saleType.trim())
          .filter((t) => t && !baseList.includes(t))
      )
    );
    return [...baseList, ...extras];
  }, [records, selectedStore]);

  const effectiveSaleTypeTab =
    saleTypeTab === 'all' || visibleTransactionTypes.includes(saleTypeTab)
      ? saleTypeTab
      : 'all';

  const categories = useMemo(() => {
    const hiddenSet = new Set(
      STORE_2_3_EXTRA_CATEGORIES.map((c) => c.toLowerCase())
    );
    return Array.from(new Set(records.map((r) => r.productCategory)))
      .filter(
        (c) =>
          selectedStore !== 'store1' || !hiddenSet.has(c.trim().toLowerCase())
      )
      .sort();
  }, [records, selectedStore]);

  const effectiveCategoryFilter =
    categoryFilter === 'all' || categories.includes(categoryFilter)
      ? categoryFilter
      : 'all';

  const dateFilteredRecords = useMemo(() => {
    if (!dateFilter) return records;
    return records.filter((r) => getDateKey(r.date) === dateFilter);
  }, [records, dateFilter]);

  const countsByType = useMemo(() => {
    const counts: Record<string, number> = { all: dateFilteredRecords.length };
    for (const t of visibleTransactionTypes) counts[t] = 0;
    for (const r of dateFilteredRecords) {
      counts[r.saleType] = (counts[r.saleType] || 0) + 1;
    }
    return counts;
  }, [dateFilteredRecords, visibleTransactionTypes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dateFilteredRecords
      .filter((r) => {
        if (
          effectiveSaleTypeTab !== 'all' &&
          r.saleType !== effectiveSaleTypeTab
        ) {
          return false;
        }
        if (
          effectiveCategoryFilter !== 'all' &&
          r.productCategory !== effectiveCategoryFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${r.productCategory} ${r.productName} ${r.saleType} ${r.storeName} ${r.note || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'total_desc') return b.totalAmount - a.totalAmount;
        if (sortBy === 'qty_desc') return b.quantity - a.quantity;
        return (
          getDateKey(b.date).localeCompare(getDateKey(a.date)) ||
          (b.rowIndex ?? 0) - (a.rowIndex ?? 0)
        );
      });
  }, [
    dateFilteredRecords,
    search,
    effectiveSaleTypeTab,
    effectiveCategoryFilter,
    sortBy,
  ]);

  if (isLoading) {
    return (
      <div className="paper-card p-6">
        <div className="h-10 w-full animate-pulse rounded-xl bg-[#EFE5D6]" />
        <div className="mt-4 space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-11 w-full animate-pulse rounded-xl bg-[#EFE5D6]"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="paper-card overflow-hidden">
      {/* Header & Transaction Type Tabs */}
      <div className="sage-card-header flex flex-col gap-3 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <TinyRoseMark className="h-4 w-4 shrink-0" />
            <h2 className="text-base font-bold text-[#FCF8F0]">
              รายการบันทึก Transaction แยกตามประเภท
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[#EBF2E4]">
            แสดง {formatNumber(filtered.length)} จากทั้งหมด{' '}
            {formatNumber(records.length)} รายการ
          </p>
        </div>

        {filtered.length > 0 && (
          <button
            type="button"
            onClick={() => exportSalesToCsv(filtered)}
            className="inline-flex h-9 whitespace-nowrap shrink-0 items-center gap-1.5 rounded-full border border-[#FCF8F0]/40 bg-[#FCF8F0] px-4 text-xs font-semibold text-[#4D241E] transition-colors hover:bg-[#F6EFE1]"
          >
            <Download className="h-3.5 w-3.5" />
            ส่งออก CSV
          </button>
        )}
      </div>

      <div className="space-y-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-5 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[190px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อสินค้า, ประเภท..."
              className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
            />
          </div>

          <div className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#5B4539] focus-within:border-[#859573]">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-[#859573]" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="เลือกวันที่"
              title="กรองตามวันที่"
              className="bg-transparent text-xs font-medium text-[#4D241E] focus:outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="rounded-full p-0.5 text-[#756353] hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                title="ล้างตัวกรองวันที่"
                aria-label="ล้างตัวกรองวันที่"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={effectiveSaleTypeTab}
            onChange={(e) => setSaleTypeTab(e.target.value)}
            aria-label="กรองตามประเภทการขาย"
            className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#3F2822] focus:border-[#859573] focus:outline-none"
          >
            <option value="all">ประเภทการขายทั้งหมด</option>
            {visibleTransactionTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={effectiveCategoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="กรองตามประเภทสินค้า"
            className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#3F2822] focus:border-[#859573] focus:outline-none"
          >
            <option value="all">ประเภทสินค้าทั้งหมด</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as 'date_desc' | 'total_desc' | 'qty_desc'
              )
            }
            aria-label="เรียงลำดับ"
            className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#3F2822] focus:border-[#859573] focus:outline-none"
          >
            <option value="date_desc">ล่าสุดก่อน</option>
            <option value="total_desc">มูลค่าสูงสุด</option>
            <option value="qty_desc">จำนวนมากสุด</option>
          </select>
        </div>

        {/* Interactive Transaction Type Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-1">
          {(
            [
              ['all', 'ทั้งหมด'],
              ...visibleTransactionTypes.map((t) => [t, t] as [string, string]),
            ] as [string, string][]
          ).map(([key, label]) => {
            const active = effectiveSaleTypeTab === key;
            const count = countsByType[key] || 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSaleTypeTab(key)}
                className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#6B7D5B] text-[#FCF8F0] shadow-xs'
                    : 'text-[#756353] hover:text-[#4D241E]'
                }`}
              >
                <span>{label}</span>
                <span className="font-mono-nums text-[11px] opacity-80">
                  {formatNumber(count)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table or Empty State */}
      {filtered.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <h3 className="text-sm font-bold text-[#4D241E]">
            {records.length === 0
              ? 'ยังไม่มี Transaction ในชีตนี้'
              : 'ไม่พบ Transaction ในประเภทหรือเงื่อนไขที่เลือก'}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-xs text-[#756353]">
            {records.length === 0
              ? 'เริ่มต้นบันทึก Transaction แรกของคุณ (รับเข้า, ขายออก-ปกติ, ขายออก-โปรโมชั่น, เบิกออก หรือ คืนสินค้า)'
              : 'ลองเปลี่ยนวันที่ ประเภทการขาย หรือล้างคำค้นหา'}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              onClick={onOpenNewSale}
              className="tactile-btn-pink mt-4 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold"
            >
              <Plus className="h-4 w-4" />
              บันทึก Transaction แรก
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                <th className="py-3 pl-5 pr-3 font-semibold">วันที่</th>
                <th className="px-3 py-3 font-semibold">ร้านค้า</th>
                <th className="px-3 py-3 font-semibold">ประเภทการขาย</th>
                <th className="px-3 py-3 font-semibold">ชื่อสินค้า</th>
                <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                <th className="px-3 py-3 text-right font-semibold">จำนวน</th>
                <th className="px-3 py-3 text-right font-semibold">ราคา/หน่วย</th>
                <th className="px-3 py-3 text-right font-semibold">ยอดรวม</th>
                <th className="py-3 pl-3 pr-5 text-right font-semibold">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE0CC]">
              {filtered.map((rec) => {
                const typeColor =
                  rec.saleType === 'รับเข้า'
                    ? 'text-[#3F5E45]'
                    : rec.saleType === 'เบิกออก'
                      ? 'text-[#4F6374]'
                      : rec.saleType === 'คืนสินค้า'
                        ? 'text-[#A2313B]'
                        : rec.saleType === 'โยกสินค้าเข้า'
                          ? 'text-[#3C5131]'
                          : rec.saleType === 'โยกสินค้าออก'
                            ? 'text-[#4F6374]'
                            : rec.saleType === 'โล๊ะสินค้า'
                              ? 'text-[#8F6518]'
                              : rec.saleType === 'ขายออก-โปรโมชั่น'
                                ? 'text-[#8F6518]'
                                : 'text-[#8E3B3E]';

                return (
                  <tr
                    key={`${rec.id}-${rec.rowIndex}`}
                    className="transition-colors hover:bg-[#F6EFE1]"
                  >
                    <td className="py-2.5 pl-5 pr-3">
                      <div className="font-mono-nums whitespace-nowrap text-xs font-medium text-[#3F2822]">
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
                    <td className="font-mono-nums px-3 py-2.5 text-right text-[#3F2822]">
                      {formatNumber(rec.quantity)}
                    </td>
                    <td className="font-mono-nums px-3 py-2.5 text-right text-[#756353]">
                      ฿{formatCurrency(rec.unitPrice)}
                    </td>
                    <td className="font-mono-nums px-3 py-2.5 text-right font-bold text-[#4D241E]">
                      ฿{formatCurrency(rec.totalAmount)}
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onEdit(rec)}
                          className="rounded-lg p-1.5 text-[#756353] transition-colors hover:bg-[#E9EFE2] hover:text-[#3C5131]"
                          title="แก้ไขรายการ"
                          aria-label={`แก้ไขรายการ ${rec.productName || rec.date}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(rec)}
                          className="rounded-lg p-1.5 text-[#938271] transition-colors hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                          title="ลบรายการ"
                          aria-label={`ลบรายการ ${rec.productName || rec.date}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
