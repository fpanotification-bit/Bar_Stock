import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  Calendar,
  Download,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  cleanProductName,
  DEFAULT_PRODUCT_CATEGORIES,
  exportOpeningStocksToCsv,
  formatNumber,
  getCategoriesForStore,
} from '../lib/analytics';
import {
  OpeningStockRecord,
  ProductItem,
  StoreNames,
  StoreSlotId,
} from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface OpeningStockPanelProps {
  products: ProductItem[];
  openingStocks: OpeningStockRecord[];
  existingCategories: string[];
  hasConnectedSheet: boolean;
  isLoading: boolean;
  isBusy: boolean;
  activeWriteStoreId: StoreSlotId;
  storeNames: StoreNames;
  isViewingAllStores?: boolean;
  onSelectWriteStore: (slotId: StoreSlotId) => void;
  onSaveOpeningStocksBatch: (items: OpeningStockRecord[]) => Promise<void>;
  onUpdateOpeningStock: (record: OpeningStockRecord) => void;
  onDeleteOpeningStock: (record: OpeningStockRecord) => void;
  onGoToSheets: () => void;
}

interface CustomOpeningDraft {
  draftKey: string;
  productName: string;
  category: string;
  quantity: string;
  note: string;
}

function getFirstDayOfCurrentMonth(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}

function generateOpeningId(idx: number): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = `${String(now.getFullYear()).slice(-2)}${pad(
    now.getMonth() + 1
  )}${pad(now.getDate())}`;
  const rand = Math.floor(100 + Math.random() * 900);
  return `OP-${d}-${rand}-${idx + 1}`;
}

export const OpeningStockPanel: React.FC<OpeningStockPanelProps> = ({
  products,
  openingStocks,
  existingCategories,
  hasConnectedSheet,
  isLoading,
  isBusy,
  activeWriteStoreId,
  storeNames,
  isViewingAllStores = false,
  onSelectWriteStore,
  onSaveOpeningStocksBatch,
  onUpdateOpeningStock,
  onDeleteOpeningStock,
  onGoToSheets,
}) => {
  const [effectiveDate, setEffectiveDate] = useState<string>(
    getFirstDayOfCurrentMonth()
  );
  const [search, setSearch] = useState('');
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [customRows, setCustomRows] = useState<CustomOpeningDraft[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  const [historySearch, setHistorySearch] = useState('');
  const [editingItem, setEditingItem] = useState<OpeningStockRecord | null>(
    null
  );
  const [editDate, setEditDate] = useState('');
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editStoreName, setEditStoreName] = useState('');

  const activeWriteStoreName = storeNames[activeWriteStoreId];

  const sortedProducts = useMemo(() => {
    const map = new Map<string, ProductItem>();
    for (const p of products) {
      const cleaned = cleanProductName(p.name);
      if (!cleaned) continue;
      if (!map.has(cleaned.toLowerCase())) {
        map.set(cleaned.toLowerCase(), { ...p, name: cleaned });
      }
    }
    return Array.from(map.values());
  }, [products]);

  const masterCategoryLookup = useMemo(() => {
    const map = new Map<string, string>();
    const activeLower = activeWriteStoreName.trim().toLowerCase();
    for (const p of products) {
      if (p.storeName.trim().toLowerCase() === activeLower) {
        const cleaned = cleanProductName(p.name).toLowerCase();
        if (cleaned && !map.has(cleaned)) map.set(cleaned, p.category);
      }
    }
    for (const p of sortedProducts) {
      const cleaned = cleanProductName(p.name).toLowerCase();
      if (cleaned && !map.has(cleaned)) map.set(cleaned, p.category);
    }
    return map;
  }, [products, sortedProducts, activeWriteStoreName]);

  const mergedCategories = useMemo(
    () =>
      getCategoriesForStore(activeWriteStoreId, [
        ...products.map((p) => p.category),
        ...existingCategories,
      ]),
    [activeWriteStoreId, products, existingCategories]
  );

  const existingOpeningMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const op of openingStocks) {
      const key = cleanProductName(op.productName).toLowerCase();
      map.set(key, (map.get(key) || 0) + op.quantity);
    }
    return map;
  }, [openingStocks]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedProducts;
    return sortedProducts.filter((p) =>
      `${p.name} ${p.category}`.toLowerCase().includes(q)
    );
  }, [sortedProducts, search]);

  const filteredSavedHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return openingStocks
      .filter((op) => {
        if (!q) return true;
        return `${op.productName} ${op.category} ${op.effectiveDate} ${op.note} ${op.storeName}`
          .toLowerCase()
          .includes(q);
      })
      .sort(
        (a, b) =>
          b.effectiveDate.localeCompare(a.effectiveDate) ||
          (b.rowIndex ?? 0) - (a.rowIndex ?? 0)
      );
  }, [openingStocks, historySearch]);

  const pendingStats = useMemo(() => {
    let count = 0;
    let totalQty = 0;

    for (const p of sortedProducts) {
      const key = `${p.name}__${p.category}`;
      const raw = qtyInputs[key];
      if (raw !== undefined && raw.trim() !== '') {
        const num = Number(raw);
        if (Number.isFinite(num) && num !== 0) {
          count += 1;
          totalQty += num;
        }
      }
    }

    for (const cr of customRows) {
      if (cr.productName.trim() && cr.quantity.trim() !== '') {
        const num = Number(cr.quantity);
        if (Number.isFinite(num) && num !== 0) {
          count += 1;
          totalQty += num;
        }
      }
    }

    return { count, totalQty };
  }, [sortedProducts, qtyInputs, customRows]);

  const handleAddCustomRow = () => {
    setCustomRows((prev) => [
      ...prev,
      {
        draftKey: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        productName: '',
        category: mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0],
        quantity: '',
        note: '',
      },
    ]);
  };

  const handleSaveBatch = async () => {
    setLocalError(null);
    const items: OpeningStockRecord[] = [];
    let idx = 0;

    for (const p of sortedProducts) {
      const key = `${p.name}__${p.category}`;
      const raw = qtyInputs[key];
      if (raw === undefined || raw.trim() === '') continue;

      const qty = Number(raw);
      if (!Number.isFinite(qty) || qty < 0) {
        setLocalError(`จำนวนยอดยกมาของ "${p.name}" ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป`);
        return;
      }
      if (qty === 0) continue;

      items.push({
        id: generateOpeningId(idx++),
        effectiveDate,
        productName: p.name,
        category: p.category,
        quantity: qty,
        note: (noteInputs[key] || '').trim() || 'ยอดยกมาตั้งต้นเข้าระบบ',
        storeName: activeWriteStoreName,
      });
    }

    for (const cr of customRows) {
      if (!cr.productName.trim() && !cr.quantity.trim()) continue;
      if (!cr.productName.trim()) {
        setLocalError('กรุณาระบุชื่อสินค้าในแถวเพิ่มเติม');
        return;
      }
      const qty = Number(cr.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        setLocalError(`กรุณาระบุจำนวนยอดยกมาของ "${cr.productName}" ให้มากกว่า 0`);
        return;
      }
      const matchedMasterCat = masterCategoryLookup.get(
        cleanProductName(cr.productName).toLowerCase()
      );
      items.push({
        id: generateOpeningId(idx++),
        effectiveDate,
        productName: cr.productName.trim(),
        category:
          (matchedMasterCat || cr.category).trim() ||
          DEFAULT_PRODUCT_CATEGORIES[0],
        quantity: qty,
        note: cr.note.trim() || 'ยอดยกมาตั้งต้นเข้าระบบ',
        storeName: activeWriteStoreName,
      });
    }

    if (items.length === 0) {
      setLocalError('กรุณากรอกจำนวนยอดยกมาอย่างน้อย 1 รายการก่อนบันทึก');
      return;
    }

    await onSaveOpeningStocksBatch(items);
    setQtyInputs({});
    setNoteInputs({});
    setCustomRows([]);
  };

  const openEditModal = (rec: OpeningStockRecord) => {
    setEditingItem(rec);
    setEditDate(rec.effectiveDate);
    setEditName(rec.productName);
    setEditCategory(rec.category);
    setEditQty(String(rec.quantity));
    setEditNote(rec.note);
    setEditStoreName(rec.storeName || activeWriteStoreName);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const qty = Number(editQty);
    if (!editName.trim() || !Number.isFinite(qty) || qty < 0) return;

    const updated: OpeningStockRecord = {
      ...editingItem,
      effectiveDate: editDate || editingItem.effectiveDate,
      productName: editName.trim(),
      category: editCategory.trim() || 'ไม่ระบุประเภท',
      quantity: qty,
      note: editNote.trim(),
      storeName: editStoreName || activeWriteStoreName,
    };
    setEditingItem(null);
    onUpdateOpeningStock(updated);
  };

  if (!hasConnectedSheet) {
    return (
      <section className="paper-card p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]">
          <ArchiveRestore className="h-6 w-6" />
        </div>
        <h2 className="mt-3 font-display text-lg font-bold text-[#4D241E]">
          กรุณาเชื่อมต่อ Google Sheet ก่อนเพิ่มตารางยอดยกมาตั้งต้น
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#756353]">
          ข้อมูลยอดยกมาตอนนำสินค้าเข้าระบบจะถูกบันทึกแยกไว้ในแท็บ &quot;ยอดยกมา&quot; บน Google Sheets และนำไปรวมในรายงานประจำเดือนและการตรวจนับสต็อกให้อัตโนมัติ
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
      {/* Batch Opening Balance Input Table */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-col gap-3 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <h2 className="text-base font-bold text-[#FCF8F0]">
                ตารางเพิ่มสินค้ายอดยกมาตั้งต้น (ตอนนำเข้าระบบ)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              กรอกจำนวนคงเหลือยกมาของแต่ละสินค้า ณ วันเริ่มต้นใช้งาน เพื่อนำไปเป็นยอดตั้งต้นในรายงานประจำเดือน
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="rounded-full bg-[#FCF8F0]/15 px-3 py-1.5 text-xs font-semibold text-[#FCF8F0]">
              ร้านค้า: {activeWriteStoreName}
            </span>

            <label className="flex items-center gap-2 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-4 py-1.5 text-xs">
              <Calendar className="h-4 w-4 text-[#8E3B3E]" />
              <span className="font-semibold text-[#5B4539]">วันที่ตั้งต้นยอดยกมา:</span>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="font-mono-nums bg-transparent font-bold text-[#4D241E] focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-col gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อสินค้า..."
                className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleAddCustomRow}
              className="tactile-btn-cream inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มสินค้าที่ไม่อยู่ในตาราง
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-xs text-[#756353]">
              กรอกแล้ว{' '}
              <span className="font-mono-nums font-bold text-[#3C5131]">
                {formatNumber(pendingStats.count)}
              </span>{' '}
              รายการ · รวม{' '}
              <span className="font-mono-nums font-bold text-[#4D241E]">
                {formatNumber(pendingStats.totalQty)}
              </span>{' '}
              ชิ้น
            </div>

            <button
              type="button"
              onClick={handleSaveBatch}
              disabled={isBusy || pendingStats.count === 0}
              className="tactile-btn-blue inline-flex min-h-[40px] whitespace-nowrap items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {isBusy ? 'กำลังบันทึก...' : 'บันทึกยอดยกมาเข้าระบบ'}
              </span>
            </button>
          </div>
        </div>

        {localError && (
          <div className="mx-6 mt-4 rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-4 py-2.5 text-xs font-medium text-[#8E3B3E]">
            {localError}
          </div>
        )}

        {/* Custom rows for items not yet in catalog */}
        {customRows.length > 0 && (
          <div className="border-b border-[#DDD0B8] bg-[#FBF0EE] px-6 py-4">
            <div className="mb-2.5 text-xs font-bold text-[#8E3B3E]">
              รายการสินค้าเพิ่มเติม (พิมพ์ชื่อและจำนวนยอดยกมาได้ทันที)
            </div>
            <div className="space-y-2">
              {customRows.map((cr) => (
                <div
                  key={cr.draftKey}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-[#DFB4B3] bg-[#FCF8F0] p-3 sm:grid-cols-12"
                >
                  <input
                    type="text"
                    value={cr.productName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      const matchedCat = masterCategoryLookup.get(
                        cleanProductName(nextName).toLowerCase()
                      );
                      setCustomRows((prev) =>
                        prev.map((row) =>
                          row.draftKey === cr.draftKey
                            ? {
                                ...row,
                                productName: nextName,
                                ...(matchedCat ? { category: matchedCat } : {}),
                              }
                            : row
                        )
                      );
                    }}
                    placeholder="ชื่อสินค้า..."
                    className="h-9 rounded-lg border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] focus:border-[#859573] focus:outline-none sm:col-span-4"
                  />
                  {(() => {
                    const matchedCat = masterCategoryLookup.get(
                      cleanProductName(cr.productName).toLowerCase()
                    );
                    return (
                      <input
                        type="text"
                        list={matchedCat ? undefined : 'opening-cat-list'}
                        readOnly={Boolean(matchedCat)}
                        value={matchedCat || cr.category}
                        onChange={(e) => {
                          if (matchedCat) return;
                          setCustomRows((prev) =>
                            prev.map((row) =>
                              row.draftKey === cr.draftKey
                                ? { ...row, category: e.target.value }
                                : row
                            )
                          );
                        }}
                        placeholder="ประเภทสินค้า..."
                        title={
                          matchedCat
                            ? `ผูกประเภทตามตารางสินค้า Master (${matchedCat})`
                            : undefined
                        }
                        className={`h-9 rounded-lg border px-3 text-xs focus:outline-none sm:col-span-3 ${
                          matchedCat
                            ? 'cursor-not-allowed border-[#B5C6A2] bg-[#E9EFE2] font-semibold text-[#3C5131]'
                            : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#3F2822] focus:border-[#859573]'
                        }`}
                      />
                    );
                  })()}
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={cr.quantity}
                    onChange={(e) =>
                      setCustomRows((prev) =>
                        prev.map((row) =>
                          row.draftKey === cr.draftKey
                            ? { ...row, quantity: e.target.value }
                            : row
                        )
                      )
                    }
                    placeholder="จำนวนยอดยกมา"
                    className="font-mono-nums h-9 rounded-lg border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-right text-xs font-semibold text-[#4D241E] focus:border-[#859573] focus:outline-none sm:col-span-2"
                  />
                  <div className="flex items-center gap-2 sm:col-span-3">
                    <input
                      type="text"
                      value={cr.note}
                      onChange={(e) =>
                        setCustomRows((prev) =>
                          prev.map((row) =>
                            row.draftKey === cr.draftKey
                              ? { ...row, note: e.target.value }
                              : row
                          )
                        )
                      }
                      placeholder="หมายเหตุ (ถ้ามี)"
                      className="h-9 w-full rounded-lg border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] focus:border-[#859573] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCustomRows((prev) =>
                          prev.filter((row) => row.draftKey !== cr.draftKey)
                        )
                      }
                      className="rounded-lg p-1.5 text-[#938271] hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                      aria-label="ลบแถว"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <datalist id="opening-cat-list">
              {mergedCategories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        )}

        {isLoading ? (
          <div className="space-y-2.5 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-[#EFE5D6]" />
            ))}
          </div>
        ) : filteredCatalog.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#756353]">
            {sortedProducts.length === 0
              ? 'ยังไม่มีสินค้าในตารางสินค้า คุณสามารถกดปุ่ม "เพิ่มสินค้าที่ไม่อยู่ในตาราง" ด้านบนเพื่อกรอกยอดยกมาได้ทันที'
              : 'ไม่พบสินค้าที่ตรงกับคำค้นหา'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-6 pr-3 font-semibold">ชื่อสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                  <th className="px-3 py-3 text-right font-semibold">
                    ยอดยกมาที่บันทึกไว้แล้ว
                  </th>
                  <th className="px-3 py-3 text-right font-semibold">
                    เพิ่มจำนวนยอดยกมา
                  </th>
                  <th className="py-3 pl-3 pr-6 font-semibold">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filteredCatalog.map((prod) => {
                  const key = `${prod.name}__${prod.category}`;
                  const savedSum =
                    existingOpeningMap.get(prod.name.toLowerCase()) || 0;

                  return (
                    <tr
                      key={`${prod.id}-${prod.rowIndex}`}
                      className="hover:bg-[#F6EFE1]"
                    >
                      <td className="py-2.5 pl-6 pr-3 font-semibold text-[#4D241E]">
                        {prod.name}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#756353]">
                        {prod.category}
                      </td>
                      <td className="font-mono-nums px-3 py-2.5 text-right text-xs font-semibold text-[#8E3B3E]">
                        {savedSum > 0 ? `${formatNumber(savedSum)} ชิ้น` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={qtyInputs[key] ?? ''}
                          onChange={(e) =>
                            setQtyInputs((prev) => ({
                              ...prev,
                              [key]: e.target.value,
                            }))
                          }
                          placeholder="ระบุจำนวน..."
                          className="font-mono-nums h-9 w-32 rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-right text-xs font-semibold text-[#4D241E] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                        />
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
                          placeholder="หมายเหตุ (เช่น ยกยอดเดือนก่อน)"
                          className="h-9 w-full min-w-[160px] rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Saved Opening Stock Records Log */}
      <section className="paper-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <h3 className="font-display text-base font-bold text-[#4D241E]">
                รายการยอดยกมาที่บันทึกไว้ในแท็บ &quot;ยอดยกมา&quot;
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#756353]">
              ทั้งหมด {formatNumber(filteredSavedHistory.length)} รายการ (รวมอยู่ในยอดยกมารายงานประจำเดือนและสต็อกคงคลังอัตโนมัติ)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="ค้นหาชื่อสินค้า, วันที่..."
                className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
              />
            </div>

            {filteredSavedHistory.length > 0 && (
              <button
                type="button"
                onClick={() => exportOpeningStocksToCsv(filteredSavedHistory)}
                className="tactile-btn-blue inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                ส่งออกยอดยกมา (CSV)
              </button>
            )}
          </div>
        </div>

        {filteredSavedHistory.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-[#756353]">
            ยังไม่มีข้อมูลยอดยกมาที่บันทึกไว้ในระบบ
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-6 pr-3 font-semibold">วันที่ตั้งต้น</th>
                  <th className="px-3 py-3 font-semibold">ร้านค้า</th>
                  <th className="px-3 py-3 font-semibold">ชื่อสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                  <th className="px-3 py-3 text-right font-semibold">
                    จำนวนยอดยกมา
                  </th>
                  <th className="px-3 py-3 font-semibold">หมายเหตุ</th>
                  <th className="py-3 pl-3 pr-6 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filteredSavedHistory.map((rec) => (
                  <tr
                    key={`${rec.id}-${rec.rowIndex}`}
                    className="hover:bg-[#F6EFE1]"
                  >
                    <td className="font-mono-nums py-2.5 pl-6 pr-3 text-xs text-[#756353]">
                      {rec.effectiveDate}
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
                    <td className="font-mono-nums px-3 py-2.5 text-right font-bold text-[#8E3B3E]">
                      {formatNumber(rec.quantity)} ชิ้น
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-xs text-[#756353]">
                      {rec.note || '—'}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(rec)}
                          className="rounded-lg p-1.5 text-[#756353] transition-colors hover:bg-[#E9EFE2] hover:text-[#3C5131]"
                          title="แก้ไขยอดยกมา"
                          aria-label={`แก้ไขยอดยกมา ${rec.productName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOpeningStock(rec)}
                          className="rounded-lg p-1.5 text-[#938271] transition-colors hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                          title="ลบยอดยกมา"
                          aria-label={`ลบยอดยกมา ${rec.productName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Opening Stock Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2E1E19]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-opening-title"
        >
          <div className="paper-card relative w-full max-w-lg overflow-hidden">
            <div className="sage-card-header flex items-center justify-between px-6 py-4">
              <div className="flex items-center gap-2">
                <TinyRoseMark className="h-4 w-4 shrink-0" />
                <h3
                  id="edit-opening-title"
                  className="text-base font-bold text-[#FCF8F0]"
                >
                  แก้ไขยอดยกมา ({editingItem.productName})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1.5 text-[#EBF2E4] hover:bg-[#FCF8F0]/15 hover:text-[#FCF8F0]"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#5B4539]">
                    วันที่ตั้งต้น
                  </label>
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="font-mono-nums mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 py-2 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5B4539]">
                    จำนวนยอดยกมา
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="font-mono-nums mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 py-2 text-right text-sm font-bold text-[#4D241E] focus:border-[#859573] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5B4539]">
                  ชื่อสินค้า
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 py-2 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5B4539]">
                  ประเภทสินค้า
                </label>
                <input
                  type="text"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 py-2 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5B4539]">
                  หมายเหตุ
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 py-2 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#EAE0CC] pt-4">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="tactile-btn-cream min-h-[40px] whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="tactile-btn-blue min-h-[40px] whitespace-nowrap rounded-full px-5 py-2 text-sm font-semibold"
                >
                  ตรวจสอบและอัปเดต
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
