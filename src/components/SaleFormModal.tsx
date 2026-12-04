import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { TinyRoseMark } from './BotanicalFlourish';
import {
  cleanProductName,
  DEFAULT_PRODUCT_CATEGORIES,
  formatNumber,
  getCategoriesForStore,
  getDateKey,
  isOutboundSaleType,
} from '../lib/analytics';
import {
  BASE_TRANSACTION_TYPES,
  EXTENDED_TRANSACTION_TYPES,
  ProductItem,
  SaleRecord,
  StoreNames,
  StoreSlotId,
  TransactionType,
} from '../types/sales';

type MainTxMode =
  | 'รับเข้า'
  | 'ขายออก'
  | 'เบิกออก'
  | 'คืนสินค้า'
  | 'โยกสินค้าเข้า'
  | 'โยกสินค้าออก'
  | 'โล๊ะสินค้า';

type OutboundSubMode = 'สินค้าปกติ' | 'สินค้าโปรโมชั่น';

interface SaleLineDraft {
  draftKey: string;
  saleType: TransactionType;
  productCategory: string;
  productName: string;
  quantity: string;
  note: string;
  rowSearchQuery: string;
  isSearchOpen: boolean;
}

interface SaleFormModalProps {
  isOpen: boolean;
  editingRecord: SaleRecord | null;
  initialProduct?: ProductItem | null;
  products: ProductItem[];
  existingCategories: string[];
  isSubmitting: boolean;
  activeWriteStoreId: StoreSlotId;
  storeNames: StoreNames;
  isViewingAllStores?: boolean;
  onSelectWriteStore: (slotId: StoreSlotId) => void;
  onClose: () => void;
  onSubmitBatch: (records: SaleRecord[]) => Promise<void> | void;
  onSubmitEdit: (record: SaleRecord) => Promise<void> | void;
}

const BASE_MAIN_MODES: MainTxMode[] = [
  'รับเข้า',
  'ขายออก',
  'เบิกออก',
  'คืนสินค้า',
];
const EXTENDED_MAIN_MODES: MainTxMode[] = [
  'รับเข้า',
  'ขายออก',
  'เบิกออก',
  'คืนสินค้า',
  'โยกสินค้าเข้า',
  'โยกสินค้าออก',
  'โล๊ะสินค้า',
];

function getTodayDateValue(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}`;
}

function generateTransactionId(indexOffset = 0): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${String(now.getFullYear()).slice(-2)}${pad(
    now.getMonth() + 1
  )}${pad(now.getDate())}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return indexOffset > 0
    ? `TX-${datePart}-${rand}-${indexOffset + 1}`
    : `TX-${datePart}-${rand}`;
}

function makeDraftKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function resolveTransactionType(
  main: MainTxMode,
  sub: OutboundSubMode
): TransactionType {
  if (main === 'รับเข้า') return 'รับเข้า';
  if (main === 'เบิกออก') return 'เบิกออก';
  if (main === 'คืนสินค้า') return 'คืนสินค้า';
  if (main === 'โยกสินค้าเข้า') return 'โยกสินค้าเข้า';
  if (main === 'โยกสินค้าออก') return 'โยกสินค้าออก';
  if (main === 'โล๊ะสินค้า') return 'โล๊ะสินค้า';
  return sub === 'สินค้าโปรโมชั่น' ? 'ขายออก-โปรโมชั่น' : 'ขายออก-ปกติ';
}

function parseTransactionMode(txType: string): {
  main: MainTxMode;
  sub: OutboundSubMode;
  normalized: TransactionType;
} {
  if (txType === 'รับเข้า') {
    return { main: 'รับเข้า', sub: 'สินค้าปกติ', normalized: 'รับเข้า' };
  }
  if (txType === 'เบิกออก') {
    return { main: 'เบิกออก', sub: 'สินค้าปกติ', normalized: 'เบิกออก' };
  }
  if (txType === 'คืนสินค้า') {
    return { main: 'คืนสินค้า', sub: 'สินค้าปกติ', normalized: 'คืนสินค้า' };
  }
  if (txType === 'โยกสินค้าเข้า') {
    return {
      main: 'โยกสินค้าเข้า',
      sub: 'สินค้าปกติ',
      normalized: 'โยกสินค้าเข้า',
    };
  }
  if (txType === 'โยกสินค้าออก') {
    return {
      main: 'โยกสินค้าออก',
      sub: 'สินค้าปกติ',
      normalized: 'โยกสินค้าออก',
    };
  }
  if (txType === 'โล๊ะสินค้า') {
    return {
      main: 'โล๊ะสินค้า',
      sub: 'สินค้าปกติ',
      normalized: 'โล๊ะสินค้า',
    };
  }
  if (txType === 'ขายออก-โปรโมชั่น') {
    return {
      main: 'ขายออก',
      sub: 'สินค้าโปรโมชั่น',
      normalized: 'ขายออก-โปรโมชั่น',
    };
  }
  return { main: 'ขายออก', sub: 'สินค้าปกติ', normalized: 'ขายออก-ปกติ' };
}

function getDefaultTransferTarget(sourceSlot: StoreSlotId): StoreSlotId {
  return sourceSlot === 'store2' ? 'store3' : 'store2';
}

export const SaleFormModal: React.FC<SaleFormModalProps> = ({
  isOpen,
  editingRecord,
  initialProduct,
  products,
  existingCategories,
  isSubmitting,
  activeWriteStoreId,
  storeNames,
  isViewingAllStores = false,
  onSelectWriteStore,
  onClose,
  onSubmitBatch,
  onSubmitEdit,
}) => {
  const [date, setDate] = useState<string>(getTodayDateValue());
  const [mainMode, setMainMode] = useState<MainTxMode>('ขายออก');
  const [subMode, setSubMode] = useState<OutboundSubMode>('สินค้าปกติ');
  const [transferTargetSlot, setTransferTargetSlot] = useState<StoreSlotId>(
    getDefaultTransferTarget(activeWriteStoreId)
  );
  const [items, setItems] = useState<SaleLineDraft[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [topSearchFocused, setTopSearchFocused] = useState(false);
  const [editStoreName, setEditStoreName] = useState<string>(
    storeNames[activeWriteStoreId]
  );
  const [error, setError] = useState<string | null>(null);

  const isEditMode = Boolean(editingRecord);

  // Determine which StoreSlotId is currently active in the modal
  const effectiveStoreSlot: StoreSlotId = useMemo(() => {
    if (isEditMode) {
      const target = editStoreName.trim().toLowerCase();
      const found = (['store1', 'store2', 'store3'] as StoreSlotId[]).find(
        (id) => storeNames[id].trim().toLowerCase() === target
      );
      return found || activeWriteStoreId;
    }
    return activeWriteStoreId;
  }, [isEditMode, editStoreName, storeNames, activeWriteStoreId]);

  const isStore1 = effectiveStoreSlot === 'store1';
  const activeWriteStoreName = storeNames[effectiveStoreSlot];

  const allowedMainModes = isStore1 ? BASE_MAIN_MODES : EXTENDED_MAIN_MODES;
  const allowedRowTypes = isStore1
    ? BASE_TRANSACTION_TYPES
    : EXTENDED_TRANSACTION_TYPES;

  const defaultTxType = resolveTransactionType(mainMode, subMode);

  const masterProducts = useMemo(() => {
    return products.filter(
      (p) =>
        !p.storeName ||
        p.storeName.trim().toLowerCase() ===
          activeWriteStoreName.trim().toLowerCase()
    );
  }, [products, activeWriteStoreName]);

  const masterProductLookup = useMemo(() => {
    const map = new Map<string, ProductItem>();
    for (const p of masterProducts) {
      const cleaned = cleanProductName(p.name).toLowerCase();
      if (cleaned && !map.has(cleaned)) map.set(cleaned, p);
    }
    return map;
  }, [masterProducts]);

  const productPriceLookup = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of masterProducts) {
      const cleaned = cleanProductName(p.name).toLowerCase();
      if (cleaned) map.set(cleaned, p.unitPrice);
    }
    for (const p of products) {
      const cleaned = cleanProductName(p.name).toLowerCase();
      if (cleaned && !map.has(cleaned)) map.set(cleaned, p.unitPrice);
    }
    return map;
  }, [masterProducts, products]);

  const mergedCategories = useMemo(
    () =>
      getCategoriesForStore(effectiveStoreSlot, [
        ...masterProducts.map((p) => p.category),
        ...existingCategories,
      ]),
    [effectiveStoreSlot, masterProducts, existingCategories]
  );

  const filteredQuickProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return masterProducts.slice(0, 30);
    return masterProducts
      .filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [masterProducts, productSearch]);

  // Keep transferTargetSlot valid, enforce Store 1 restrictions, and bind categories to Master
  useEffect(() => {
    if (!isOpen) return;
    if (isStore1) {
      if (
        mainMode === 'โยกสินค้าเข้า' ||
        mainMode === 'โยกสินค้าออก' ||
        mainMode === 'โล๊ะสินค้า'
      ) {
        setMainMode('ขายออก');
        setSubMode('สินค้าปกติ');
      }
      setItems((prev) =>
        prev.map((it) => {
          const isRestrictedType =
            it.saleType === 'โยกสินค้าเข้า' ||
            it.saleType === 'โยกสินค้าออก' ||
            it.saleType === 'โล๊ะสินค้า';
          const matchedMaster = masterProductLookup.get(
            cleanProductName(it.productName).toLowerCase()
          );
          const candidateCategory = matchedMaster
            ? matchedMaster.category
            : it.productCategory;
          const isRestrictedCat =
            candidateCategory === 'ETC.' || candidateCategory === 'ดอกกัญชา';
          return {
            ...it,
            saleType: isRestrictedType ? 'ขายออก-ปกติ' : it.saleType,
            productCategory: isRestrictedCat
              ? DEFAULT_PRODUCT_CATEGORIES[0]
              : candidateCategory,
          };
        })
      );
    } else {
      setTransferTargetSlot(getDefaultTransferTarget(effectiveStoreSlot));
      if (!isEditMode) {
        setItems((prev) =>
          prev.map((it) => {
            const matchedMaster = masterProductLookup.get(
              cleanProductName(it.productName).toLowerCase()
            );
            return matchedMaster
              ? { ...it, productCategory: matchedMaster.category }
              : it;
          })
        );
      }
    }
  }, [isOpen, isStore1, effectiveStoreSlot, isEditMode, masterProductLookup]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setProductSearch('');
    setTopSearchFocused(false);

    if (editingRecord) {
      const parsed = parseTransactionMode(editingRecord.saleType);
      setDate(getDateKey(editingRecord.date) || getTodayDateValue());
      setMainMode(parsed.main);
      setSubMode(parsed.sub);
      setEditStoreName(
        editingRecord.storeName || storeNames[activeWriteStoreId]
      );
      setItems([
        {
          draftKey: makeDraftKey(),
          saleType: parsed.normalized,
          productCategory: editingRecord.productCategory,
          productName: editingRecord.productName,
          quantity: String(editingRecord.quantity),
          note: editingRecord.note || '',
          rowSearchQuery: '',
          isSearchOpen: false,
        },
      ]);
    } else if (initialProduct) {
      setDate(getTodayDateValue());
      setMainMode('ขายออก');
      setSubMode('สินค้าปกติ');
      setEditStoreName(storeNames[activeWriteStoreId]);
      setTransferTargetSlot(getDefaultTransferTarget(activeWriteStoreId));
      setItems([
        {
          draftKey: makeDraftKey(),
          saleType: 'ขายออก-ปกติ',
          productCategory: initialProduct.category,
          productName: initialProduct.name,
          quantity: '1',
          note: '',
          rowSearchQuery: '',
          isSearchOpen: false,
        },
      ]);
    } else {
      setDate(getTodayDateValue());
      setMainMode('ขายออก');
      setSubMode('สินค้าปกติ');
      setEditStoreName(storeNames[activeWriteStoreId]);
      setTransferTargetSlot(getDefaultTransferTarget(activeWriteStoreId));
      setItems([
        {
          draftKey: makeDraftKey(),
          saleType: 'ขายออก-ปกติ',
          productCategory: mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0],
          productName: '',
          quantity: '1',
          note: '',
          rowSearchQuery: '',
          isSearchOpen: false,
        },
      ]);
    }
  }, [isOpen, editingRecord, initialProduct, activeWriteStoreId, storeNames]);

  if (!isOpen) return null;

  const hasTransferOutItem =
    !isStore1 &&
    !isEditMode &&
    (mainMode === 'โยกสินค้าออก' ||
      items.some((it) => it.saleType === 'โยกสินค้าออก'));

  const handleGlobalModeChange = (
    nextMain: MainTxMode,
    nextSub: OutboundSubMode
  ) => {
    setMainMode(nextMain);
    setSubMode(nextSub);
    const nextTx = resolveTransactionType(nextMain, nextSub);
    setItems((prev) => prev.map((it) => ({ ...it, saleType: nextTx })));
  };

  const updateItem = (
    draftKey: string,
    patch: Partial<Omit<SaleLineDraft, 'draftKey'>>
  ) => {
    setItems((prev) =>
      prev.map((it) => (it.draftKey === draftKey ? { ...it, ...patch } : it))
    );
  };

  const handleAddEmptyRow = () => {
    setItems((prev) => [
      {
        draftKey: makeDraftKey(),
        saleType: defaultTxType,
        productCategory: mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0],
        productName: '',
        quantity: '1',
        note: '',
        rowSearchQuery: '',
        isSearchOpen: false,
      },
      ...prev,
    ]);
  };

  const handleRemoveRow = (draftKey: string) => {
    setItems((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((it) => it.draftKey !== draftKey);
    });
  };

  const handleQuickAddProduct = (prod: ProductItem) => {
    setError(null);
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) =>
          it.productName.trim().toLowerCase() ===
            prod.name.trim().toLowerCase() &&
          it.productCategory.trim() === prod.category.trim() &&
          it.saleType === defaultTxType
      );
      if (existingIdx !== -1) {
        const target = prev[existingIdx];
        const updated: SaleLineDraft = {
          ...target,
          quantity: String((Number(target.quantity) || 0) + 1),
        };
        return [updated, ...prev.filter((_, idx) => idx !== existingIdx)];
      }

      if (prev.length === 1 && !prev[0].productName.trim()) {
        return [
          {
            ...prev[0],
            saleType: defaultTxType,
            productCategory: prod.category,
            productName: prod.name,
            quantity: '1',
            rowSearchQuery: '',
            isSearchOpen: false,
          },
        ];
      }

      return [
        {
          draftKey: makeDraftKey(),
          saleType: defaultTxType,
          productCategory: prod.category,
          productName: prod.name,
          quantity: '1',
          note: '',
          rowSearchQuery: '',
          isSearchOpen: false,
        },
        ...prev,
      ];
    });
    setProductSearch('');
    setTopSearchFocused(false);
  };

  const handleSelectProductForRow = (draftKey: string, prod: ProductItem) => {
    updateItem(draftKey, {
      productCategory: prod.category,
      productName: prod.name,
      rowSearchQuery: '',
      isSearchOpen: false,
    });
  };

  const totalQuantity = items.reduce(
    (sum, it) => sum + Math.max(0, Number(it.quantity) || 0),
    0
  );

  const transferOutCount = !isEditMode
    ? items.filter((it) => it.saleType === 'โยกสินค้าออก').length
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (
      hasTransferOutItem &&
      (transferTargetSlot === 'store1' ||
        transferTargetSlot === effectiveStoreSlot)
    ) {
      setError('กรุณาเลือกร้านปลายทางระหว่างร้านที่ 2 และร้านที่ 3 เท่านั้น');
      return;
    }

    const builtRecords: SaleRecord[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const rowNum = items.length - i;
      const qty = Math.max(0, Number(it.quantity) || 0);

      if (!it.productName.trim() && !it.productCategory.trim()) {
        setError(`รายการที่ ${rowNum}: กรุณาระบุชื่อสินค้าหรือประเภทสินค้า`);
        return;
      }
      if (it.saleType === 'โยกสินค้าออก' && !it.productName.trim()) {
        setError(
          `รายการที่ ${rowNum}: กรุณาระบุชื่อสินค้าที่ต้องการโยกย้ายไปร้านปลายทาง`
        );
        return;
      }
      const cleanedKey = cleanProductName(it.productName).toLowerCase();
      const matchedMaster = cleanedKey
        ? masterProductLookup.get(cleanedKey)
        : undefined;
      const resolvedCategory = (
        matchedMaster ? matchedMaster.category : it.productCategory
      ).trim();

      if (!resolvedCategory) {
        setError(`รายการที่ ${rowNum}: กรุณาระบุประเภทสินค้า`);
        return;
      }
      if (qty <= 0) {
        setError(`รายการที่ ${rowNum}: จำนวนต้องมากกว่า 0`);
        return;
      }

      const matchedPrice = matchedMaster?.unitPrice ?? productPriceLookup.get(cleanedKey);
      const unitPrice = isEditMode
        ? editingRecord!.unitPrice
        : matchedPrice ?? 0;

      const isNonSaleStockMove =
        it.saleType === 'เบิกออก' ||
        it.saleType === 'โยกสินค้าเข้า' ||
        it.saleType === 'โยกสินค้าออก' ||
        it.saleType === 'โล๊ะสินค้า';

      if (!isEditMode && it.saleType === 'โยกสินค้าออก') {
        const destStoreName = storeNames[transferTargetSlot];
        const baseId = generateTransactionId(items.length > 1 ? i : 0);
        const userNote = it.note.trim();

        // Row 1: Source Store (โยกสินค้าออก — deduct stock, not counted as sales)
        builtRecords.push({
          id: `${baseId}-OUT`,
          date: date.slice(0, 10) || getTodayDateValue(),
          productCategory: resolvedCategory,
          productName: it.productName.trim(),
          quantity: qty,
          unitPrice,
          totalAmount: 0,
          saleType: 'โยกสินค้าออก',
          storeName: activeWriteStoreName,
          note: userNote
            ? `โอนไปยัง ${destStoreName} (${userNote})`
            : `โอนไปยัง ${destStoreName}`,
        });

        // Row 2: Destination Store (โยกสินค้าเข้า — add stock, note source store)
        builtRecords.push({
          id: `${baseId}-IN`,
          date: date.slice(0, 10) || getTodayDateValue(),
          productCategory: resolvedCategory,
          productName: it.productName.trim(),
          quantity: qty,
          unitPrice,
          totalAmount: 0,
          saleType: 'โยกสินค้าเข้า',
          storeName: destStoreName,
          note: userNote
            ? `โอนมาจาก ${activeWriteStoreName} (${userNote})`
            : `โอนมาจาก ${activeWriteStoreName}`,
        });
      } else {
        const computedTotal = isNonSaleStockMove
          ? 0
          : isEditMode &&
              !isOutboundSaleType(it.saleType) &&
              it.saleType !== 'รับเข้า' &&
              it.saleType !== 'คืนสินค้า'
            ? 0
            : qty * unitPrice;

        builtRecords.push({
          id: isEditMode
            ? editingRecord!.id
            : generateTransactionId(items.length > 1 ? i : 0),
          rowIndex: editingRecord?.rowIndex,
          date: date.slice(0, 10) || getTodayDateValue(),
          productCategory: resolvedCategory,
          productName: it.productName.trim(),
          quantity: qty,
          unitPrice,
          totalAmount: computedTotal,
          saleType: it.saleType,
          storeName: isEditMode ? editStoreName : activeWriteStoreName,
          note: it.note.trim(),
        });
      }
    }

    if (isEditMode) {
      await onSubmitEdit(builtRecords[0]);
    } else {
      await onSubmitBatch(builtRecords);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#2E1E19]/45 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sale-form-title"
    >
      <div className="paper-card max-h-[94vh] w-[96vw] max-w-6xl overflow-y-auto">
        <div className="sage-card-header flex items-center justify-between px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                TRANSACTION NOTE
              </span>
            </div>
            <h2
              id="sale-form-title"
              className="font-display mt-0.5 text-lg font-bold text-[#FCF8F0]"
            >
              {isEditMode
                ? 'แก้ไข Transaction'
                : 'บันทึก Transaction (ลงรายการได้ทีละหลายรายการ)'}
            </h2>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              {isEditMode
                ? `รหัสรายการ ${editingRecord?.id} · แถวที่ ${editingRecord?.rowIndex} ใน Google Sheets`
                : isStore1
                  ? 'เลือกประเภท (รับเข้า / ขายออก-ปกติ / ขายออก-โปรโมชั่น / เบิกออก / คืนสินค้า) แล้วค้นหาสินค้าเพิ่มทีละหลายรายการ'
                  : 'เลือกประเภท (รับเข้า / ขายออก / เบิกออก / คืนสินค้า / โยกสินค้าเข้า / โยกสินค้าออก / โล๊ะสินค้า) แล้วค้นหาสินค้าเพิ่มทีละหลายรายการ'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-[#FCF8F0]/80 transition-colors hover:bg-white/15 hover:text-[#FCF8F0]"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6 sm:p-7">
          {error && (
            <div className="rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-3.5 py-2.5 text-xs font-medium text-[#8E3B3E]">
              {error}
            </div>
          )}

          {/* Transaction Type & Date Controls */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#DDD0B8] bg-[#F6EFE1] p-4 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="text-xs font-bold text-[#4D241E]">
                1. ประเภทการทำรายการ <span className="text-[#A2313B]">*</span>
              </div>
              <div
                className={`mt-2 grid gap-2 ${
                  allowedMainModes.length === 4
                    ? 'grid-cols-2 sm:grid-cols-4'
                    : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {allowedMainModes.map((mode) => {
                  const active = mainMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleGlobalModeChange(mode, subMode)}
                      className={`min-h-[40px] whitespace-nowrap rounded-full px-3 py-2 text-xs font-semibold transition-all ${
                        active
                          ? mode === 'เบิกออก' ||
                            mode === 'โยกสินค้าออก' ||
                            mode === 'โยกสินค้าเข้า'
                            ? 'tactile-btn-blue'
                            : mode === 'โล๊ะสินค้า'
                              ? 'tactile-btn-yellow'
                              : 'tactile-btn-pink'
                          : 'border border-[#DDD0B8] bg-[#FCF8F0] text-[#756353] hover:border-[#859573]'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-3">
              <div className="text-xs font-bold text-[#4D241E]">
                {mainMode === 'ขายออก'
                  ? '2. รูปแบบการขายออก'
                  : hasTransferOutItem
                    ? '2. โอนไปยังร้านปลายทาง'
                    : '2. รายละเอียดประเภท'}
              </div>
              {mainMode === 'ขายออก' ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(
                    ['สินค้าปกติ', 'สินค้าโปรโมชั่น'] as OutboundSubMode[]
                  ).map((sub) => {
                    const active = subMode === sub;
                    return (
                      <button
                        key={sub}
                        type="button"
                        onClick={() => handleGlobalModeChange('ขายออก', sub)}
                        className={`min-h-[40px] whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-semibold transition-all ${
                          active
                            ? sub === 'สินค้าโปรโมชั่น'
                              ? 'tactile-btn-yellow'
                              : 'tactile-btn-blue'
                            : 'border border-[#DDD0B8] bg-[#FCF8F0] text-[#756353] hover:border-[#859573]'
                        }`}
                      >
                        {sub}
                      </button>
                    );
                  })}
                </div>
              ) : hasTransferOutItem ? (
                <div className="mt-2">
                  <select
                    value={transferTargetSlot}
                    onChange={(e) =>
                      setTransferTargetSlot(e.target.value as StoreSlotId)
                    }
                    aria-label="โอนไปยังร้านปลายทาง"
                    className="h-[40px] w-full rounded-full border border-[#9AB5BA] bg-[#EAF1F2] px-3.5 text-xs font-bold text-[#3B5257] focus:border-[#6B7D5B] focus:outline-none"
                  >
                    {(['store2', 'store3'] as StoreSlotId[]).map((slotId) => {
                      const isSource = slotId === effectiveStoreSlot;
                      return (
                        <option key={slotId} value={slotId} disabled={isSource}>
                          {storeNames[slotId]}
                          {isSource ? ' (ร้านต้นทาง)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              ) : (
                <div className="mt-2 flex h-[40px] items-center rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs text-[#756353]">
                  ประเภทรายการ: {mainMode}
                </div>
              )}
            </div>

            <div className="lg:col-span-3">
              <label
                htmlFor="sale-date"
                className="block text-xs font-bold text-[#4D241E]"
              >
                วันที่
              </label>
              <input
                id="sale-date"
                type="date"
                value={date.slice(0, 10)}
                onChange={(e) => setDate(e.target.value)}
                className="font-mono-nums mt-2 h-[40px] w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] focus:border-[#859573] focus:outline-none"
              />
            </div>

            {/* Auto-Transfer Notice Strip when transfer-out is active */}
            {hasTransferOutItem && (
              <div className="flex flex-col gap-2.5 rounded-2xl border border-[#9AB5BA] bg-[#EAF1F2] px-4 py-3 text-xs text-[#3B5257] sm:flex-row sm:items-center sm:justify-between lg:col-span-12">
                <div className="flex items-start gap-2.5">
                  <ArrowRightLeft className="mt-0.5 h-4 w-4 shrink-0 text-[#4F6374]" />
                  <div>
                    <div className="font-bold">
                      ระบบโยกสินค้าระหว่างร้านอัตโนมัติ:{' '}
                      <span className="text-[#8E3B3E]">
                        {activeWriteStoreName}
                      </span>{' '}
                      →{' '}
                      <span className="text-[#3C5131]">
                        {storeNames[transferTargetSlot]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#4F6374]">
                      เมื่อกดบันทึก ระบบจะลง Google Sheet พร้อมกัน 2 แถว (หักสต็อกร้านต้นทางด้วย "โยกสินค้าออก" และเพิ่มสต็อกร้านปลายทางด้วย "โยกสินค้าเข้า" พร้อมสร้างสินค้าปลายทางให้อัตโนมัติหากยังไม่มี) และไม่นับเป็นยอดขาย
                    </div>
                  </div>
                </div>

                {mainMode === 'ขายออก' && (
                  <div className="shrink-0">
                    <select
                      value={transferTargetSlot}
                      onChange={(e) =>
                        setTransferTargetSlot(e.target.value as StoreSlotId)
                      }
                      aria-label="โอนไปยังร้านปลายทาง"
                      className="h-9 rounded-full border border-[#9AB5BA] bg-[#FCF8F0] px-3.5 text-xs font-bold text-[#3B5257] focus:outline-none"
                    >
                      {(['store2', 'store3'] as StoreSlotId[]).map((slotId) => {
                        const isSource = slotId === effectiveStoreSlot;
                        return (
                          <option
                            key={slotId}
                            value={slotId}
                            disabled={isSource}
                          >
                            ไปร้าน: {storeNames[slotId]}
                            {isSource ? ' (ร้านต้นทาง)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Searchable Product Quick-Add Bar */}
          {!isEditMode && masterProducts.length > 0 && (
            <div className="relative rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0] p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-bold text-[#4D241E]">
                    ค้นหาและเพิ่มสินค้าจากตารางสินค้า ({activeWriteStoreName} ·{' '}
                    {formatNumber(masterProducts.length)} รายการ · เรียงตามตารางสินค้า)
                  </div>
                  <div className="text-[11px] text-[#756353]">
                    พิมพ์ชื่อหรือประเภทสินค้าเพื่อค้นหา แล้วคลิกเพื่อเพิ่มลงในรายการ (คลิกซ้ำเพื่อบวก +1)
                  </div>
                </div>
              </div>

              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
                <input
                  type="text"
                  value={productSearch}
                  onFocus={() => setTopSearchFocused(true)}
                  onBlur={() =>
                    setTimeout(() => setTopSearchFocused(false), 180)
                  }
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setTopSearchFocused(true);
                  }}
                  placeholder="พิมพ์ค้นหาสินค้าจากตารางสินค้า..."
                  className="h-10 w-full rounded-full border border-[#DDD0B8] bg-[#F6EFE1] pl-10 pr-9 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:bg-[#FCF8F0] focus:outline-none"
                />
                {productSearch && (
                  <button
                    type="button"
                    onClick={() => setProductSearch('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#938271] hover:text-[#4D241E]"
                    aria-label="ล้างคำค้นหา"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}

                {(topSearchFocused || productSearch.trim().length > 0) && (
                  <div className="absolute left-0 right-0 top-11 z-30 max-h-60 overflow-y-auto rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0] p-1.5 shadow-lg">
                    {filteredQuickProducts.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-[#756353]">
                        ไม่พบสินค้า "{productSearch}"
                      </div>
                    ) : (
                      filteredQuickProducts.map((prod) => (
                        <button
                          key={`${prod.id}-${prod.rowIndex}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            handleQuickAddProduct(prod);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-xs transition-colors hover:bg-[#E9EFE2]"
                        >
                          <span className="font-semibold text-[#4D241E]">
                            {prod.name}
                          </span>
                          <span className="shrink-0 rounded-full bg-[#F6EFE1] px-2.5 py-0.5 text-[11px] text-[#756353]">
                            {prod.category}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Multi-Row Transaction Items */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#4D241E]">
                รายการสินค้าใน Transaction นี้ ({items.length} รายการ)
              </span>
              {!isEditMode && (
                <button
                  type="button"
                  onClick={handleAddEmptyRow}
                  className="tactile-btn-blue inline-flex items-center gap-1 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  เพิ่มแถวรายการ
                </button>
              )}
            </div>

            <div className="divide-y divide-[#EAE0CC] rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0]">
              {items.map((item, idx) => {
                const displayNumber = items.length - idx;
                const rowMatches = masterProducts
                  .filter((p) => {
                    const q = item.rowSearchQuery.trim().toLowerCase();
                    if (!q) return true;
                    return `${p.name} ${p.category}`.toLowerCase().includes(q);
                  })
                  .slice(0, 25);

                return (
                  <div key={item.draftKey} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-nums rounded-md bg-[#F7E2E0] px-2 py-0.5 text-xs font-bold text-[#8E3B3E]">
                          #{displayNumber}
                        </span>
                        <select
                          value={item.saleType}
                          onChange={(e) =>
                            updateItem(item.draftKey, {
                              saleType: e.target.value as TransactionType,
                            })
                          }
                          aria-label={`ประเภทรายการที่ ${displayNumber}`}
                          className="h-8 rounded-full border border-[#DDD0B8] bg-[#F6EFE1] px-3 text-xs font-semibold text-[#4D241E] focus:border-[#859573] focus:outline-none"
                        >
                          {allowedRowTypes.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {masterProducts.length > 0 && (
                          <div className="relative w-60 sm:w-72">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#859573]" />
                            <input
                              type="text"
                              value={item.rowSearchQuery}
                              onFocus={() =>
                                updateItem(item.draftKey, {
                                  isSearchOpen: true,
                                })
                              }
                              onBlur={() =>
                                setTimeout(
                                  () =>
                                    updateItem(item.draftKey, {
                                      isSearchOpen: false,
                                    }),
                                  180
                                )
                              }
                              onChange={(e) =>
                                updateItem(item.draftKey, {
                                  rowSearchQuery: e.target.value,
                                  isSearchOpen: true,
                                })
                              }
                              placeholder="ค้นหาเพื่อเลือกจากตารางสินค้า..."
                              aria-label={`ค้นหาสินค้าจากตารางสำหรับรายการที่ ${displayNumber}`}
                              className="h-8 w-full rounded-full border border-[#DDD0B8] bg-[#F6EFE1] pl-8 pr-3 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:bg-[#FCF8F0] focus:outline-none"
                            />
                            {item.isSearchOpen && (
                              <div className="absolute right-0 top-9 z-30 max-h-52 w-full overflow-y-auto rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] p-1 shadow-lg">
                                {rowMatches.length === 0 ? (
                                  <div className="px-2.5 py-3 text-center text-[11px] text-[#756353]">
                                    ไม่พบสินค้า
                                  </div>
                                ) : (
                                  rowMatches.map((p) => (
                                    <button
                                      key={`${p.id}-${p.rowIndex}`}
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleSelectProductForRow(
                                          item.draftKey,
                                          p
                                        );
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#E9EFE2]"
                                    >
                                      <span className="truncate font-semibold text-[#4D241E]">
                                        {p.name}
                                      </span>
                                      <span className="shrink-0 text-[10px] text-[#756353]">
                                        {p.category}
                                      </span>
                                    </button>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {!isEditMode && items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(item.draftKey)}
                            className="rounded-lg p-1 text-[#938271] hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                            title="ลบรายการนี้"
                            aria-label={`ลบรายการที่ ${displayNumber}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      {/* Product Name (bound to Master autocomplete & lookup) */}
                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-semibold text-[#5B4539]">
                          ชื่อสินค้า
                        </label>
                        <input
                          type="text"
                          list={`sale-master-products-${effectiveStoreSlot}`}
                          value={item.productName}
                          onChange={(e) => {
                            const nextName = e.target.value;
                            const cleanedKey = cleanProductName(nextName).toLowerCase();
                            const matchedMaster = cleanedKey
                              ? masterProductLookup.get(cleanedKey)
                              : undefined;
                            updateItem(item.draftKey, {
                              productName: nextName,
                              ...(matchedMaster
                                ? { productCategory: matchedMaster.category }
                                : {}),
                            });
                          }}
                          placeholder="พิมพ์ชื่อสินค้า (ผูกประเภทจาก Master อัตโนมัติ)"
                          className="mt-1 h-10 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                        />
                      </div>

                      {/* Category (automatically bound to Product Master when product matches) */}
                      <div className="sm:col-span-3">
                        {(() => {
                          const cleanedKey = cleanProductName(
                            item.productName
                          ).toLowerCase();
                          const matchedMaster = cleanedKey
                            ? masterProductLookup.get(cleanedKey)
                            : undefined;
                          return (
                            <>
                              <div className="flex items-center justify-between gap-1.5">
                                <label className="block text-[11px] font-semibold text-[#5B4539]">
                                  ประเภทสินค้า{' '}
                                  <span className="text-[#A2313B]">*</span>
                                </label>
                                {matchedMaster && (
                                  <span className="rounded-full bg-[#E9EFE2] px-2 py-0.5 text-[10px] font-bold text-[#3C5131]">
                                    ผูก Master
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                list={
                                  matchedMaster
                                    ? undefined
                                    : 'sale-category-datalist'
                                }
                                readOnly={Boolean(matchedMaster)}
                                value={
                                  matchedMaster
                                    ? matchedMaster.category
                                    : item.productCategory
                                }
                                onChange={(e) => {
                                  if (matchedMaster) return;
                                  updateItem(item.draftKey, {
                                    productCategory: e.target.value,
                                  });
                                }}
                                title={
                                  matchedMaster
                                    ? `ผูกประเภทตามตารางสินค้า Master (${matchedMaster.category})`
                                    : undefined
                                }
                                placeholder="เลือกหรือพิมพ์ประเภท"
                                className={`mt-1 h-10 w-full rounded-xl border px-3 text-xs focus:outline-none ${
                                  matchedMaster
                                    ? 'cursor-not-allowed border-[#B5C6A2] bg-[#E9EFE2] font-semibold text-[#3C5131]'
                                    : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#3F2822] focus:border-[#859573]'
                                }`}
                              />
                            </>
                          );
                        })()}
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-[#5B4539]">
                          จำนวน <span className="text-[#A2313B]">*</span>
                        </label>
                        <div className="mt-1 flex items-center">
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.draftKey, {
                                quantity: String(
                                  Math.max(1, (Number(item.quantity) || 1) - 1)
                                ),
                              })
                            }
                            className="flex h-10 w-8 shrink-0 items-center justify-center rounded-l-xl border border-r-0 border-[#DDD0B8] bg-[#F6EFE1] text-[#4D241E] hover:bg-[#E9EFE2]"
                            aria-label="ลดจำนวน"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={item.quantity}
                            onChange={(e) =>
                              updateItem(item.draftKey, {
                                quantity: e.target.value,
                              })
                            }
                            className="font-mono-nums h-10 w-full min-w-[44px] border border-[#DDD0B8] bg-[#FCF8F0] px-1.5 text-center text-xs font-semibold text-[#3F2822] focus:border-[#859573] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.draftKey, {
                                quantity: String(
                                  (Number(item.quantity) || 0) + 1
                                ),
                              })
                            }
                            className="flex h-10 w-8 shrink-0 items-center justify-center rounded-r-xl border border-l-0 border-[#DDD0B8] bg-[#F6EFE1] text-[#4D241E] hover:bg-[#E9EFE2]"
                            aria-label="เพิ่มจำนวน"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Note */}
                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-[#5B4539]">
                          หมายเหตุ (ถ้ามี)
                        </label>
                        <input
                          type="text"
                          value={item.note}
                          onChange={(e) =>
                            updateItem(item.draftKey, {
                              note: e.target.value,
                            })
                          }
                          placeholder={
                            item.saleType === 'โยกสินค้าออก'
                              ? `เช่น เติมสต็อก ${storeNames[transferTargetSlot]}`
                              : 'เช่น หมายเหตุเพิ่มเติม'
                          }
                          className="mt-1 h-10 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <datalist id="sale-category-datalist">
              {mergedCategories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
            <datalist id={`sale-master-products-${effectiveStoreSlot}`}>
              {masterProducts.map((p) => (
                <option
                  key={`${p.id}-${p.rowIndex}`}
                  value={p.name}
                  label={`${p.name} (${p.category})`}
                />
              ))}
            </datalist>
          </div>

          {/* Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D9C074] bg-[#F7ECC8] px-4 py-3">
            <div className="text-xs font-medium text-[#7A5616]">
              สรุปรายการที่จะบันทึกทั้งหมด
              {transferOutCount > 0 && (
                <span className="ml-2 font-bold text-[#4F6374]">
                  (รวมสร้างแถวโยกเข้าให้ {storeNames[transferTargetSlot]} +{transferOutCount} แถวอัตโนมัติ)
                </span>
              )}
            </div>
            <div className="font-mono-nums text-sm font-bold text-[#4D241E]">
              {formatNumber(items.length + transferOutCount)} แถว ·{' '}
              {formatNumber(totalQuantity)} ชิ้น
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-[#DDD0B8] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="tactile-btn-cream min-h-[40px] whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="tactile-btn-pink min-h-[40px] whitespace-nowrap rounded-full px-6 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {isSubmitting
                ? 'กำลังบันทึก...'
                : isEditMode
                  ? 'ตรวจสอบและอัปเดต'
                  : items.length + transferOutCount > 1
                    ? `บันทึก Transaction ทั้งหมด ${items.length + transferOutCount} แถว`
                    : 'บันทึก Transaction'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
