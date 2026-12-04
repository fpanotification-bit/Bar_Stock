import React, { useMemo, useState } from 'react';
import {
  ArchiveRestore,
  Check,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PRODUCT_CATEGORIES,
  formatCurrency,
  formatNumber,
  getCategoriesForStore,
  STORE_2_3_EXTRA_CATEGORIES,
} from '../lib/analytics';
import {
  ProductItem,
  StoreFilterId,
  StoreNames,
  StoreSlotId,
} from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface ProductsManagerProps {
  products: ProductItem[];
  existingCategories: string[];
  hasConnectedSheet: boolean;
  isLoading: boolean;
  isBusy: boolean;
  selectedStore?: StoreFilterId;
  activeWriteStoreId: StoreSlotId;
  storeNames: StoreNames;
  isViewingAllStores?: boolean;
  onSelectWriteStore: (slotId: StoreSlotId) => void;
  onCreateProduct: (product: ProductItem) => Promise<void>;
  onUpdateProduct: (product: ProductItem) => void;
  onBatchUpdateMinStocks: (
    updates: { product: ProductItem; minStockQty: number | undefined }[]
  ) => Promise<void>;
  onDeleteProduct: (product: ProductItem) => void;
  onQuickSellProduct: (product: ProductItem) => void;
  onGoToSheets: () => void;
  onGoToOpeningStock?: () => void;
}

function getProductKey(item: ProductItem): string {
  return `${item.id}-${item.rowIndex ?? ''}`;
}

function parseDraftMinStock(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return Math.floor(parsed);
}

export const ProductsManager: React.FC<ProductsManagerProps> = ({
  products,
  existingCategories,
  hasConnectedSheet,
  isLoading,
  isBusy,
  selectedStore,
  activeWriteStoreId,
  storeNames,
  onCreateProduct,
  onUpdateProduct,
  onBatchUpdateMinStocks,
  onDeleteProduct,
  onQuickSellProduct,
  onGoToSheets,
  onGoToOpeningStock,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [draftMinStocks, setDraftMinStocks] = useState<Record<string, string>>(
    {}
  );

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(DEFAULT_PRODUCT_CATEGORIES[0]);
  const [unitPrice, setUnitPrice] = useState('');
  const [minStockQtyInput, setMinStockQtyInput] = useState('');
  const [productStoreName, setProductStoreName] = useState(
    storeNames[activeWriteStoreId]
  );
  const [formError, setFormError] = useState<string | null>(null);

  const effectiveViewStore: StoreFilterId = selectedStore ?? activeWriteStoreId;

  const editorStoreSlot: StoreSlotId = useMemo(() => {
    if (editingProduct) {
      const target = productStoreName.trim().toLowerCase();
      const matched = (['store1', 'store2', 'store3'] as StoreSlotId[]).find(
        (id) => storeNames[id].trim().toLowerCase() === target
      );
      return matched || activeWriteStoreId;
    }
    return activeWriteStoreId;
  }, [editingProduct, productStoreName, storeNames, activeWriteStoreId]);

  const mergedCategories = useMemo(
    () =>
      getCategoriesForStore(editorStoreSlot, [
        ...products.map((p) => p.category),
        ...existingCategories,
      ]),
    [editorStoreSlot, products, existingCategories]
  );

  const productCategories = useMemo(() => {
    const hiddenSet = new Set(
      STORE_2_3_EXTRA_CATEGORIES.map((c) => c.toLowerCase())
    );
    return Array.from(new Set(products.map((p) => p.category))).filter(
      (c) =>
        effectiveViewStore !== 'store1' || !hiddenSet.has(c.trim().toLowerCase())
    );
  }, [products, effectiveViewStore]);

  const effectiveCategoryFilter =
    categoryFilter === 'all' || productCategories.includes(categoryFilter)
      ? categoryFilter
      : 'all';

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (
        effectiveCategoryFilter !== 'all' &&
        p.category !== effectiveCategoryFilter
      )
        return false;
      if (q) {
        const hay = `${p.name} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search, effectiveCategoryFilter]);

  const dirtyMinStockEntries = useMemo(() => {
    const list: { product: ProductItem; minStockQty: number | undefined }[] = [];
    for (const item of products) {
      const key = getProductKey(item);
      if (!(key in draftMinStocks)) continue;
      const nextVal = parseDraftMinStock(draftMinStocks[key]);
      if (nextVal !== item.minStockQty) {
        list.push({ product: item, minStockQty: nextVal });
      }
    }
    return list;
  }, [products, draftMinStocks]);

  const handleMinStockDraftChange = (item: ProductItem, value: string) => {
    const key = getProductKey(item);
    setDraftMinStocks((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSaveSingleMinStock = async (item: ProductItem) => {
    const key = getProductKey(item);
    if (!(key in draftMinStocks)) return;
    const nextVal = parseDraftMinStock(draftMinStocks[key]);
    if (nextVal === item.minStockQty) return;
    await onBatchUpdateMinStocks([{ product: item, minStockQty: nextVal }]);
    setDraftMinStocks((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSaveAllDirtyMinStocks = async () => {
    if (dirtyMinStockEntries.length === 0) return;
    await onBatchUpdateMinStocks(dirtyMinStockEntries);
    setDraftMinStocks({});
  };

  const openNewForm = () => {
    setEditingProduct(null);
    setName('');
    setCategory(mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0]);
    setUnitPrice('');
    setMinStockQtyInput('');
    setProductStoreName(storeNames[activeWriteStoreId]);
    setFormError(null);
    setIsEditorOpen(true);
  };

  const openEditForm = (item: ProductItem) => {
    setEditingProduct(item);
    setName(item.name);
    setCategory(item.category);
    setUnitPrice(String(item.unitPrice));
    setMinStockQtyInput(
      item.minStockQty !== undefined ? String(item.minStockQty) : ''
    );
    setProductStoreName(item.storeName || storeNames[activeWriteStoreId]);
    setFormError(null);
    setIsEditorOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('กรุณาระบุชื่อสินค้า');
      return;
    }
    if (!category.trim()) {
      setFormError('กรุณาระบุประเภทสินค้า');
      return;
    }
    const priceNum = Number(unitPrice);
    if (!unitPrice.trim() || !Number.isFinite(priceNum) || priceNum < 0) {
      setFormError('กรุณาระบุราคาสินค้าที่ถูกต้อง');
      return;
    }
    const trimmedMin = minStockQtyInput.trim();
    let parsedMinStock: number | undefined = undefined;
    if (trimmedMin !== '') {
      const num = Number(trimmedMin);
      if (!Number.isFinite(num) || num < 0) {
        setFormError('กรุณาระบุจำนวนสินค้าต่ำสุด (ROP) ที่ถูกต้อง (0 ขึ้นไป)');
        return;
      }
      parsedMinStock = Math.floor(num);
    }

    const item: ProductItem = {
      id: editingProduct?.id || `PD-${Date.now()}`,
      rowIndex: editingProduct?.rowIndex,
      name: name.trim(),
      category: category.trim(),
      unitPrice: priceNum,
      storeName: editingProduct
        ? productStoreName
        : storeNames[activeWriteStoreId],
      minStockQty: parsedMinStock,
    };

    if (editingProduct) {
      setIsEditorOpen(false);
      onUpdateProduct(item);
    } else {
      await onCreateProduct(item);
      setIsEditorOpen(false);
    }
  };

  if (!hasConnectedSheet) {
    return (
      <section className="paper-card p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]">
          <Package className="h-6 w-6" />
        </div>
        <h2 className="mt-3 font-display text-lg font-bold text-[#4D241E]">
          กรุณาเชื่อมต่อ Google Sheet ก่อนจัดการตารางสินค้า
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#756353]">
          ตารางรายการสินค้า (ชื่อสินค้า, ประเภทสินค้า, ราคา, จำนวนต่ำสุด ROP) จะถูกจัดเก็บในแท็บ &quot;สินค้า&quot; ภายในสเปรดชีตเดียวกัน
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
      <section className="paper-card overflow-hidden">
        {/* Toolbar */}
        <div className="sage-card-header flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <h2 className="text-base font-bold text-[#FCF8F0]">
                ตารางรายการสินค้า
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              เรียงตามลำดับในตารางสินค้า (Master) · กำหนดชื่อสินค้า ประเภท ราคา และจำนวนต่ำสุด (ROP)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onGoToOpeningStock && (
              <button
                type="button"
                onClick={onGoToOpeningStock}
                className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#FCF8F0]/40 bg-[#FCF8F0]/15 px-4 py-1.5 text-xs font-semibold text-[#FCF8F0] transition-colors hover:bg-[#FCF8F0]/25"
              >
                <ArchiveRestore className="h-3.5 w-3.5" />
                ตารางยอดยกมาตั้งต้น
              </button>
            )}
            <button
              type="button"
              onClick={openNewForm}
              disabled={isBusy}
              className="inline-flex min-h-[38px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border border-[#FCF8F0] bg-[#FCF8F0] px-5 py-1.5 text-xs font-bold text-[#4D241E] transition-colors hover:bg-[#F6EFE1] disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              สร้างสินค้าใหม่
            </button>
          </div>
        </div>

        {/* Filters */}
        {products.length > 0 && (
          <div className="flex flex-wrap items-center gap-2.5 border-b border-[#DDD0B8] bg-[#F6EFE1] px-5 py-3.5">
            <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อสินค้า หรือ ประเภทสินค้า..."
                className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
              />
            </div>

            <select
              value={effectiveCategoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="กรองตามประเภทสินค้า"
              className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs font-medium text-[#3F2822] focus:border-[#859573] focus:outline-none"
            >
              <option value="all">ประเภทสินค้าทั้งหมด</option>
              {productCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {dirtyMinStockEntries.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleSaveAllDirtyMinStocks}
                  className="tactile-btn-yellow inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  บันทึกจำนวนต่ำสุด ROP ({formatNumber(dirtyMinStockEntries.length)})
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setDraftMinStocks({})}
                  className="h-9 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs font-medium text-[#756353] hover:text-[#4D241E]"
                >
                  ยกเลิก
                </button>
              </div>
            )}

            <span className="ml-auto font-mono-nums rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 py-0.5 text-xs font-semibold text-[#4D241E]">
              {formatNumber(filtered.length)} รายการ
            </span>
          </div>
        )}

        {/* Loading / Empty / Table */}
        {isLoading ? (
          <div className="space-y-2.5 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-[#EFE5D6]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-sm font-bold text-[#4D241E]">
              {products.length === 0
                ? 'ยังไม่มีสินค้าในตารางสินค้า'
                : 'ไม่พบสินค้าที่ตรงกับคำค้นหา'}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#756353]">
              {products.length === 0
                ? 'เพิ่มรายการสินค้า (ชื่อสินค้า, ประเภทสินค้า, ราคา, จำนวนต่ำสุด ROP) เก็บไว้ในแท็บ "สินค้า" บน Google Sheets'
                : 'ลองล้างคำค้นหาหรือเลือกดูประเภทสินค้าทั้งหมด'}
            </p>
            {products.length === 0 && (
              <button
                type="button"
                onClick={openNewForm}
                className="tactile-btn-blue mt-4 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                สร้างสินค้าชิ้นแรก
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-5 pr-3 font-semibold">ชื่อสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ประเภทสินค้า</th>
                  <th className="px-3 py-3 font-semibold">ร้านค้า</th>
                  <th className="px-3 py-3 text-right font-semibold">ราคา</th>
                  <th className="px-3 py-3 text-right font-semibold">
                    จำนวนต่ำสุด (ROP)
                  </th>
                  <th className="py-3 pl-3 pr-5 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filtered.map((item) => {
                  const key = getProductKey(item);
                  const currentInputVal =
                    key in draftMinStocks
                      ? draftMinStocks[key]
                      : item.minStockQty !== undefined
                        ? String(item.minStockQty)
                        : '';
                  const parsedDraft = parseDraftMinStock(currentInputVal);
                  const isRowDirty =
                    key in draftMinStocks && parsedDraft !== item.minStockQty;

                  return (
                    <tr
                      key={key}
                      className="transition-colors hover:bg-[#F6EFE1]"
                    >
                      <td className="py-2.5 pl-5 pr-3 font-semibold text-[#4D241E]">
                        {item.name}
                      </td>
                      <td className="px-3 py-2.5 text-[#756353]">{item.category}</td>
                      <td className="px-3 py-2.5">
                        <span className="inline-block whitespace-nowrap rounded-full border border-[#DDD0B8] bg-[#F6EFE1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4539]">
                          {item.storeName}
                        </span>
                      </td>
                      <td className="font-mono-nums px-3 py-2.5 text-right font-bold text-[#4D241E]">
                        ฿{formatCurrency(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={currentInputVal}
                            disabled={isBusy}
                            onChange={(e) =>
                              handleMinStockDraftChange(item, e.target.value)
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && isRowDirty) {
                                e.preventDefault();
                                void handleSaveSingleMinStock(item);
                              }
                            }}
                            placeholder="เกณฑ์รวม"
                            aria-label={`จำนวนต่ำสุด ROP ของ ${item.name}`}
                            className={`font-mono-nums h-8 w-20 rounded-lg border px-2 text-right text-xs font-semibold focus:outline-none ${
                              isRowDirty
                                ? 'border-[#DE8A89] bg-[#FBF0EE] text-[#8E3B3E]'
                                : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#4D241E] placeholder:font-sans placeholder:font-normal placeholder:text-[#938271] focus:border-[#859573]'
                            }`}
                          />
                          <span className="text-[11px] text-[#756353]">ชิ้น</span>
                          {isRowDirty && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSaveSingleMinStock(item)}
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E9EFE2] text-[#3C5131] hover:bg-[#D5E2C9] disabled:opacity-60"
                              title="บันทึกจำนวนต่ำสุดรายการนี้"
                              aria-label={`บันทึกจำนวนต่ำสุดของ ${item.name}`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onQuickSellProduct(item)}
                            className="tactile-btn-blue inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold"
                          >
                            <ShoppingBag className="h-3 w-3" />
                            ลง Transaction
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(item)}
                            className="rounded-lg p-1.5 text-[#756353] transition-colors hover:bg-[#E9EFE2] hover:text-[#3C5131]"
                            title="แก้ไขสินค้า"
                            aria-label={`แก้ไขสินค้า ${item.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(item)}
                            className="rounded-lg p-1.5 text-[#938271] transition-colors hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                            title="ลบสินค้า"
                            aria-label={`ลบสินค้า ${item.name}`}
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

      {/* Product Editor Modal */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2E1E19]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
        >
          <div className="paper-card relative w-full max-w-lg overflow-hidden">
            <div className="sage-card-header flex items-center justify-between px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <TinyRoseMark className="h-4 w-4 shrink-0" />
                  <h3
                    id="product-modal-title"
                    className="text-base font-bold text-[#FCF8F0]"
                  >
                    {editingProduct ? 'แก้ไขรายการสินค้า' : 'สร้างรายการสินค้าใหม่'}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-[#EBF2E4]">
                  บันทึก ชื่อสินค้า, ประเภทสินค้า, ราคา และ จำนวนต่ำสุด (ROP) ลงในแท็บ &quot;สินค้า&quot;
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="rounded-lg p-1.5 text-[#EBF2E4] hover:bg-[#FCF8F0]/15 hover:text-[#FCF8F0]"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {formError && (
                <div className="rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-3.5 py-2 text-xs font-medium text-[#8E3B3E]">
                  {formError}
                </div>
              )}

              <div>
                <label
                  htmlFor="prod-name"
                  className="block text-xs font-semibold text-[#5B4539]"
                >
                  ชื่อสินค้า <span className="text-[#A2313B]">*</span>
                </label>
                <input
                  id="prod-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น น้ำดื่ม, ชาเขียวมัทฉะเย็น"
                  className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="prod-category"
                  className="block text-xs font-semibold text-[#5B4539]"
                >
                  ประเภทสินค้า <span className="text-[#A2313B]">*</span>
                </label>
                <input
                  id="prod-category"
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="เลือกหรือพิมพ์ประเภทสินค้า"
                  className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {mergedCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                        category === cat
                          ? 'border-[#859573] bg-[#E9EFE2] text-[#3C5131]'
                          : 'border-[#DDD0B8] bg-[#F6EFE1] text-[#756353] hover:text-[#4D241E]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="prod-price"
                    className="block text-xs font-semibold text-[#5B4539]"
                  >
                    ราคา (บาท) <span className="text-[#A2313B]">*</span>
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min="0"
                    step="any"
                    value={unitPrice}
                    onChange={(e) => setUnitPrice(e.target.value)}
                    placeholder="0.00"
                    className="font-mono-nums mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="prod-min-stock"
                    className="block text-xs font-semibold text-[#5B4539]"
                  >
                    จำนวนต่ำสุดแจ้งเตือน ROP (ชิ้น)
                  </label>
                  <input
                    id="prod-min-stock"
                    type="number"
                    min="0"
                    step="1"
                    value={minStockQtyInput}
                    onChange={(e) => setMinStockQtyInput(e.target.value)}
                    placeholder="เช่น 200 (เว้นว่าง=ใช้เกณฑ์รวม)"
                    className="font-mono-nums mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] placeholder:font-sans placeholder:text-xs placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#EAE0CC] pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="tactile-btn-cream min-h-[40px] whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="tactile-btn-blue min-h-[40px] whitespace-nowrap rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {isBusy
                    ? 'กำลังบันทึก...'
                    : editingProduct
                      ? 'ตรวจสอบและอัปเดต'
                      : 'บันทึกสินค้า'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
