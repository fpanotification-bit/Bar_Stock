import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCheck,
  ClipboardCheck,
  Download,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { TinyRoseMark } from './BotanicalFlourish';
import {
  computeInventoryAsOfDate,
  exportStockCountsToCsv,
  formatNumber,
} from '../lib/analytics';
import {
  OpeningStockRecord,
  ProductItem,
  SaleRecord,
  StockCountRecord,
  StoreNames,
  StoreSlotId,
  UnpaidBillRecord,
} from '../types/sales';

interface StockCountPanelProps {
  records: SaleRecord[];
  products: ProductItem[];
  openingStocks: OpeningStockRecord[];
  stockCounts: StockCountRecord[];
  unpaidBills?: UnpaidBillRecord[];
  hasConnectedSheet: boolean;
  isLoading: boolean;
  isBusy: boolean;
  activeWriteStoreId: StoreSlotId;
  storeNames: StoreNames;
  isViewingAllStores?: boolean;
  onSelectWriteStore: (slotId: StoreSlotId) => void;
  onSaveStockCounts: (items: StockCountRecord[]) => Promise<void>;
  onDeleteStockCount: (record: StockCountRecord) => void;
  onGoToSheets: () => void;
}

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function generateStockCountId(idx: number): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = `${String(now.getFullYear()).slice(-2)}${pad(
    now.getMonth() + 1
  )}${pad(now.getDate())}`;
  const rand = Math.floor(100 + Math.random() * 900);
  return `SC-${d}-${rand}-${idx + 1}`;
}

export const StockCountPanel: React.FC<StockCountPanelProps> = ({
  records,
  products,
  openingStocks,
  stockCounts,
  unpaidBills = [],
  hasConnectedSheet,
  isLoading,
  isBusy,
  activeWriteStoreId,
  storeNames,
  onSaveStockCounts,
  onDeleteStockCount,
  onGoToSheets,
}) => {
  const [countDate, setCountDate] = useState<string>(getTodayDateString());
  const [search, setSearch] = useState('');
  const [entryVarianceFilter, setEntryVarianceFilter] = useState<'all' | 'diff_only'>('all');
  const [actualInputs, setActualInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [historyDateFilter, setHistoryDateFilter] = useState<string>('all');
  const [historyVarianceFilter, setHistoryVarianceFilter] = useState<
    'all' | 'diff_only' | 'shortage' | 'excess' | 'matched'
  >('all');
  const [localError, setLocalError] = useState<string | null>(null);

  const activeWriteStoreName = storeNames[activeWriteStoreId];

  const allInventoryItems = useMemo(
    () =>
      computeInventoryAsOfDate(
        records,
        products,
        countDate,
        openingStocks,
        unpaidBills
      ),
    [records, products, countDate, openingStocks, unpaidBills]
  );

  // Hide items with zero starting quantity from daily stock count
  const inventoryItems = useMemo(
    () => allInventoryItems.filter((it) => it.systemQty !== 0),
    [allInventoryItems]
  );

  // Reset typed counts when changing countDate so user enters fresh counts for that day
  useEffect(() => {
    setActualInputs({});
    setNoteInputs({});
    setLocalError(null);
  }, [countDate]);

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventoryItems.filter((it) => {
      if (q && !`${it.productName} ${it.category}`.toLowerCase().includes(q)) {
        return false;
      }
      if (entryVarianceFilter === 'diff_only') {
        const key = `${it.productName}__${it.category}`;
        const raw = actualInputs[key] ?? '';
        if (raw.trim() === '') return false;
        const actual = Number(raw);
        if (!Number.isFinite(actual)) return false;
        return actual - it.systemQty !== 0;
      }
      return true;
    });
  }, [inventoryItems, search, entryVarianceFilter, actualInputs]);

  const historyDates = useMemo(() => {
    const dates = new Set(stockCounts.map((s) => s.countDate).filter(Boolean));
    return Array.from(dates).sort((a, b) => b.localeCompare(a));
  }, [stockCounts]);

  const filteredHistory = useMemo(() => {
    return stockCounts
      .filter((s) => {
        if (historyDateFilter !== 'all' && s.countDate !== historyDateFilter) {
          return false;
        }
        if (historyVarianceFilter === 'diff_only') return s.variance !== 0;
        if (historyVarianceFilter === 'shortage') return s.variance < 0;
        if (historyVarianceFilter === 'excess') return s.variance > 0;
        if (historyVarianceFilter === 'matched') return s.variance === 0;
        return true;
      })
      .sort((a, b) => b.countDate.localeCompare(a.countDate));
  }, [stockCounts, historyDateFilter, historyVarianceFilter]);

  const tableTotals = useMemo(() => {
    let totalSystem = 0;
    let totalActual = 0;
    let hasAnyActual = false;

    for (const item of filteredInventory) {
      totalSystem += item.systemQty;
      const key = `${item.productName}__${item.category}`;
      const raw = actualInputs[key];
      if (raw !== undefined && raw.trim() !== '') {
        const actual = Number(raw);
        if (Number.isFinite(actual)) {
          totalActual += actual;
          hasAnyActual = true;
        }
      }
    }

    return {
      totalSystem,
      totalActual,
      hasAnyActual,
    };
  }, [filteredInventory, actualInputs]);

  const countedSummary = useMemo(() => {
    let filledCount = 0;
    let totalVariance = 0;
    let matchedCount = 0;
    let diffCount = 0;

    for (const item of inventoryItems) {
      const key = `${item.productName}__${item.category}`;
      const raw = actualInputs[key];
      if (raw !== undefined && raw.trim() !== '') {
        const actual = Number(raw);
        if (Number.isFinite(actual)) {
          filledCount += 1;
          const diff = actual - item.systemQty;
          totalVariance += diff;
          if (diff === 0) matchedCount += 1;
          else diffCount += 1;
        }
      }
    }

    return { filledCount, totalVariance, matchedCount, diffCount };
  }, [inventoryItems, actualInputs]);

  const handleFillMatchSystem = () => {
    const next: Record<string, string> = {};
    for (const item of filteredInventory) {
      const key = `${item.productName}__${item.category}`;
      next[key] = String(item.systemQty);
    }
    setActualInputs((prev) => ({ ...prev, ...next }));
    setLocalError(null);
  };

  const handleSave = async () => {
    setLocalError(null);
    const toSave: StockCountRecord[] = [];

    inventoryItems.forEach((item, idx) => {
      const key = `${item.productName}__${item.category}`;
      const raw = actualInputs[key];
      if (raw === undefined || raw.trim() === '') return;

      const actualQty = Number(raw);
      if (!Number.isFinite(actualQty) || actualQty < 0) return;

      toSave.push({
        id: generateStockCountId(idx),
        countDate,
        productName: item.productName,
        category: item.category,
        systemQty: item.systemQty,
        actualQty,
        variance: actualQty - item.systemQty,
        note: (noteInputs[key] || '').trim(),
        storeName: activeWriteStoreName,
      });
    });

    if (toSave.length === 0) {
      setLocalError(
        'กรุณาคีย์ "จำนวนที่ตรวจนับจริง" อย่างน้อย 1 รายการก่อนกดบันทึกผลต่าง'
      );
      return;
    }

    await onSaveStockCounts(toSave);
    setActualInputs({});
    setNoteInputs({});
  };

  if (!hasConnectedSheet) {
    return (
      <section className="paper-card p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D9C074] bg-[#F7ECC8] text-[#7A5616]">
          <ClipboardCheck className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-3 text-lg font-bold text-[#4D241E]">
          กรุณาเชื่อมต่อ Google Sheet ก่อนทำการตรวจนับสินค้า
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#756353]">
          ผลการตรวจนับสต็อกรายวันและผลต่างจะถูกบันทึกลงในแท็บ "ตรวจนับสต็อก" บน Google Sheets ของคุณ
        </p>
        <button
          type="button"
          onClick={onGoToSheets}
          className="tactile-btn-blue mt-4 min-h-[40px] whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold"
        >
          ไปหน้าเชื่อมต่อ Google Sheets
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stock Count Entry Section */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-col gap-4 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                DAILY STOCK COUNT
              </span>
            </div>
            <h2 className="font-display mt-0.5 text-lg font-bold text-[#FCF8F0]">
              ตรวจนับสินค้าและบันทึกผลต่างรายวัน
            </h2>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              ใช้ยอดคงคลังสุทธิในระบบ ณ วันที่ต้องการตรวจนับ (หักยอดบิลค้างจ่ายแล้ว และซ่อนรายการที่เป็น 0) เป็นจำนวนตั้งต้น แล้วคีย์จำนวนนับจริงเพื่อบันทึกผลต่าง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full border border-[#EBF2E4]/35 bg-[#6B7D5B] px-3 py-1.5 text-xs font-bold text-[#FCF8F0]">
              ร้านค้า: {activeWriteStoreName}
            </span>

            <label className="flex items-center gap-2 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-4 py-2 text-xs">
              <Calendar className="h-4 w-4 text-[#8E3B3E]" />
              <span className="font-semibold text-[#5B4539]">วันที่ตรวจนับ:</span>
              <input
                type="date"
                value={countDate}
                onChange={(e) => setCountDate(e.target.value)}
                className="font-mono-nums bg-transparent font-bold text-[#4D241E] focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Toolbar & Live Variance Summary */}
        <div className="flex flex-col gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อสินค้า..."
                className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
              />
            </div>

            <select
              value={entryVarianceFilter}
              onChange={(e) =>
                setEntryVarianceFilter(e.target.value as 'all' | 'diff_only')
              }
              aria-label="กรองรายการตรวจนับตามผลต่าง"
              className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-semibold text-[#4D241E] focus:border-[#859573] focus:outline-none"
            >
              <option value="all">แสดงสินค้าทั้งหมด</option>
              <option value="diff_only">เฉพาะยอดที่มีผลต่าง (≠ 0)</option>
            </select>

            {filteredInventory.length > 0 && (
              <button
                type="button"
                onClick={handleFillMatchSystem}
                className="tactile-btn-cream inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold"
              >
                <CheckCheck className="h-3.5 w-3.5 text-[#3C5131]" />
                เติมจำนวนนับจริงเท่ากับตั้งต้นทั้งหมด
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs text-[#756353]">
              คีย์แล้ว{' '}
              <span className="font-mono-nums font-bold text-[#4D241E]">
                {formatNumber(countedSummary.filledCount)}
              </span>{' '}
              รายการ · มีผลต่าง{' '}
              <span className="font-mono-nums font-bold text-[#A2313B]">
                {formatNumber(countedSummary.diffCount)}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={isBusy || countedSummary.filledCount === 0}
              className="tactile-btn-pink inline-flex min-h-[40px] whitespace-nowrap items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {isBusy
                  ? 'กำลังบันทึก...'
                  : `บันทึกผลต่าง ณ วันที่ ${countDate}`}
              </span>
            </button>
          </div>
        </div>

        {localError && (
          <div className="mx-6 mt-4 rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-4 py-2.5 text-xs font-medium text-[#8E3B3E]">
            {localError}
          </div>
        )}

        {isLoading ? (
          <div className="space-y-2.5 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-[#EFE5D6]" />
            ))}
          </div>
        ) : filteredInventory.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[#756353]">
            {entryVarianceFilter === 'diff_only'
              ? 'ยังไม่พบรายการที่มีผลต่าง (หรือยังไม่ได้คีย์จำนวนตรวจนับจริง)'
              : allInventoryItems.length > 0
                ? 'ไม่มีรายการสินค้าที่มียอดตั้งต้นคงเหลือ (ซ่อนรายการที่เป็น 0 แล้ว)'
                : 'ยังไม่มีรายการสินค้าสำหรับตรวจนับ กรุณาสร้างสินค้าในเมนู "ตารางสินค้า" หรือบันทึกรายการรับเข้า/ขายออกก่อน'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-6 pr-3 font-semibold">ชื่อสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                  <th className="px-3 py-3 text-right font-semibold">
                    จำนวนตั้งต้น (ยอดรวมสุทธิ ณ วันที่ {countDate})
                  </th>
                  <th className="px-3 py-3 text-right font-semibold">
                    จำนวนตรวจนับจริง
                  </th>
                  <th className="px-3 py-3 text-right font-semibold">ผลต่าง</th>
                  <th className="py-3 pl-3 pr-6 font-semibold">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filteredInventory.map((item) => {
                  const key = `${item.productName}__${item.category}`;
                  const rawActual = actualInputs[key] ?? '';
                  const hasInput = rawActual.trim() !== '';
                  const actualNum = hasInput ? Number(rawActual) : null;
                  const variance =
                    actualNum !== null && Number.isFinite(actualNum)
                      ? actualNum - item.systemQty
                      : null;

                  return (
                    <tr key={key} className="hover:bg-[#F6EFE1]">
                      <td className="py-2.5 pl-6 pr-3 font-semibold text-[#4D241E]">
                        {item.productName}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#756353]">
                        {item.category}
                      </td>
                      <td className="font-mono-nums px-3 py-2.5 text-right">
                        <div className="font-bold text-[#4D241E]">
                          {formatNumber(item.systemQty)}
                        </div>
                        {(item.openingQty > 0 ||
                          item.stockInQty > 0 ||
                          item.transferInQty > 0 ||
                          item.soldQty > 0 ||
                          item.withdrawQty > 0 ||
                          item.unpaidBillQty > 0 ||
                          item.transferOutQty > 0 ||
                          item.writeOffQty > 0 ||
                          item.returnQty > 0) && (
                          <div className="text-[11px] text-[#938271]">
                            {item.openingQty > 0
                              ? `ยกมา ${formatNumber(item.openingQty)} · `
                              : ''}
                            เข้า {formatNumber(item.stockInQty)} · ขาย{' '}
                            {formatNumber(item.soldQty)}
                            {item.withdrawQty > 0
                              ? ` · เบิกออก ${formatNumber(item.withdrawQty)}`
                              : ''}
                            {item.unpaidBillQty > 0
                              ? ` · หักบิลค้าง ${formatNumber(item.unpaidBillQty)}`
                              : ''}
                            {item.transferInQty > 0
                              ? ` · โยกเข้า ${formatNumber(item.transferInQty)}`
                              : ''}
                            {item.transferOutQty > 0
                              ? ` · โยกออก ${formatNumber(item.transferOutQty)}`
                              : ''}
                            {item.writeOffQty > 0
                              ? ` · โล๊ะ ${formatNumber(item.writeOffQty)}`
                              : ''}
                            {item.returnQty > 0
                              ? ` · คืน ${formatNumber(item.returnQty)}`
                              : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={rawActual}
                          onChange={(e) =>
                            setActualInputs((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder="คีย์จำนวน..."
                          className="font-mono-nums h-9 w-28 rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 text-right text-xs font-semibold text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                        />
                      </td>
                      <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-bold">
                        {variance === null ? (
                          <span className="text-[#B8AA95]">—</span>
                        ) : variance === 0 ? (
                          <span className="text-[#3C5131]">0 (ตรงกัน)</span>
                        ) : variance > 0 ? (
                          <span className="text-[#4F6374]">
                            +{formatNumber(variance)} (เกิน)
                          </span>
                        ) : (
                          <span className="text-[#A2313B]">
                            {formatNumber(variance)} (ขาด)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-6">
                        <input
                          type="text"
                          value={noteInputs[key] ?? ''}
                          onChange={(e) =>
                            setNoteInputs((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder="หมายเหตุ (ถ้ามี)"
                          className="h-9 w-full min-w-[140px] rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#DDD0B8] bg-[#F6EFE1] text-xs font-bold text-[#4D241E]">
                  <td className="py-3 pl-6 pr-3" colSpan={2}>
                    ยอดรวมสุดท้าย ณ วันที่ {countDate} ({formatNumber(filteredInventory.length)} รายการ)
                  </td>
                  <td className="font-mono-nums px-3 py-3 text-right text-[#8E3B3E]">
                    {formatNumber(tableTotals.totalSystem)}
                  </td>
                  <td className="font-mono-nums px-3 py-3 text-right text-[#4D241E]">
                    {tableTotals.hasAnyActual
                      ? formatNumber(tableTotals.totalActual)
                      : '—'}
                  </td>
                  <td className="font-mono-nums px-3 py-3 text-right">
                    {countedSummary.filledCount === 0 ? (
                      <span className="text-[#938271]">—</span>
                    ) : countedSummary.totalVariance === 0 ? (
                      <span className="text-[#3C5131]">0</span>
                    ) : countedSummary.totalVariance > 0 ? (
                      <span className="text-[#4F6374]">
                        +{formatNumber(countedSummary.totalVariance)}
                      </span>
                    ) : (
                      <span className="text-[#A2313B]">
                        {formatNumber(countedSummary.totalVariance)}
                      </span>
                    )}
                  </td>
                  <td className="py-3 pl-3 pr-6" />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Daily Stock Count History Log */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                AUDIT HISTORY
              </span>
            </div>
            <h3 className="font-display mt-0.5 text-base font-bold text-[#FCF8F0]">
              บันทึกผลการตรวจนับสต็อกรายวัน
            </h3>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              ประวัติการตรวจนับและผลต่างที่บันทึกลงในแท็บ "ตรวจนับสต็อก" บน Google Sheets ({formatNumber(filteredHistory.length)} รายการ)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={historyDateFilter}
              onChange={(e) => setHistoryDateFilter(e.target.value)}
              aria-label="กรองตามวันที่ตรวจนับ"
              className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#4D241E] focus:border-[#859573] focus:outline-none"
            >
              <option value="all">ทุกวันที่ตรวจนับ</option>
              {historyDates.map((d) => (
                <option key={d} value={d}>
                  วันที่ {d}
                </option>
              ))}
            </select>

            <select
              value={historyVarianceFilter}
              onChange={(e) =>
                setHistoryVarianceFilter(
                  e.target.value as
                    | 'all'
                    | 'diff_only'
                    | 'shortage'
                    | 'excess'
                    | 'matched'
                )
              }
              aria-label="กรองตามผลต่าง"
              className="h-9 rounded-full border border-[#C9D3BD] bg-[#E9EFE2] px-3.5 text-xs font-semibold text-[#3C5131] focus:outline-none"
            >
              <option value="all">ผลต่าง: ทั้งหมด</option>
              <option value="diff_only">เฉพาะยอดที่มีผลต่าง (≠ 0)</option>
              <option value="shortage">เฉพาะขาด (-)</option>
              <option value="excess">เฉพาะเกิน (+)</option>
              <option value="matched">เฉพาะตรงกัน (0)</option>
            </select>

            {filteredHistory.length > 0 && (
              <button
                type="button"
                onClick={() => exportStockCountsToCsv(filteredHistory)}
                className="tactile-btn-cream inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                ส่งออกผลตรวจนับ (CSV)
              </button>
            )}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[#756353]">
            {stockCounts.length > 0
              ? 'ไม่พบรายการบันทึกที่ตรงกับเงื่อนไขวันที่หรือผลต่างที่เลือก'
              : 'ยังไม่มีประวัติการบันทึกผลตรวจนับสต็อกรายวัน'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-6 pr-3 font-semibold">วันที่ตรวจนับ</th>
                  <th className="px-3 py-3 font-semibold">ร้านค้า</th>
                  <th className="px-3 py-3 font-semibold">ชื่อสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                  <th className="px-3 py-3 text-right font-semibold">คงคลังตั้งต้น</th>
                  <th className="px-3 py-3 text-right font-semibold">นับได้จริง</th>
                  <th className="px-3 py-3 text-right font-semibold">ผลต่าง</th>
                  <th className="px-3 py-3 font-semibold">หมายเหตุ</th>
                  <th className="py-3 pl-3 pr-6 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filteredHistory.map((rec) => (
                  <tr
                    key={`${rec.id}-${rec.rowIndex}`}
                    className="hover:bg-[#F6EFE1]"
                  >
                    <td className="font-mono-nums py-2.5 pl-6 pr-3 text-xs text-[#756353]">
                      {rec.countDate}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-block whitespace-nowrap rounded-full border border-[#DDD0B8] bg-[#F6EFE1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4539]">
                        {rec.storeName}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#4D241E]">
                      {rec.productName}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-[#756353]">
                      {rec.category}
                    </td>
                    <td className="font-mono-nums px-3 py-2.5 text-right text-[#5B4539]">
                      {formatNumber(rec.systemQty)}
                    </td>
                    <td className="font-mono-nums px-3 py-2.5 text-right font-bold text-[#4D241E]">
                      {formatNumber(rec.actualQty)}
                    </td>
                    <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-bold">
                      {rec.variance === 0 ? (
                        <span className="text-[#3C5131]">0</span>
                      ) : rec.variance > 0 ? (
                        <span className="text-[#4F6374]">
                          +{formatNumber(rec.variance)}
                        </span>
                      ) : (
                        <span className="text-[#A2313B]">
                          {formatNumber(rec.variance)}
                        </span>
                      )}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 text-xs text-[#756353]">
                      {rec.note || '—'}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteStockCount(rec)}
                        className="rounded-lg p-1.5 text-[#938271] transition-colors hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                        title="ลบรายการตรวจนับ"
                        aria-label={`ลบรายการตรวจนับ ${rec.productName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
