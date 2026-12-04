import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Minus,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { RoseSprigFlourish, TinyRoseMark } from './BotanicalFlourish';
import {
  cleanProductName,
  DEFAULT_PRODUCT_CATEGORIES,
  exportUnpaidBillsToCsv,
  formatNumber,
  getCategoriesForStore,
  getDateKey,
} from '../lib/analytics';
import {
  ProductItem,
  UnpaidBillRecord,
  UnpaidBillStatus,
} from '../types/sales';

interface UnpaidBillsPanelProps {
  bills: UnpaidBillRecord[];
  products: ProductItem[];
  existingCategories: string[];
  hasConnectedSheet: boolean;
  isLoading: boolean;
  isBusy: boolean;
  activeStoreName: string;
  onCreateBillsBatch: (bills: UnpaidBillRecord[]) => Promise<void>;
  onUpdateBill: (bill: UnpaidBillRecord) => void;
  onMarkPaid: (bill: UnpaidBillRecord) => void;
  onDeleteBill: (bill: UnpaidBillRecord) => void;
  onGoToSheets: () => void;
}

interface UnpaidLineDraft {
  draftKey: string;
  productName: string;
  category: string;
  quantity: string;
  note: string;
  rowSearchQuery: string;
  isSearchOpen: boolean;
}

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function makeDraftKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateBillId(indexOffset = 0, totalCount = 1): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const d = `${String(now.getFullYear()).slice(-2)}${pad(
    now.getMonth() + 1
  )}${pad(now.getDate())}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return totalCount > 1
    ? `UB-${d}-${rand}-${indexOffset + 1}`
    : `UB-${d}-${rand}`;
}

export const UnpaidBillsPanel: React.FC<UnpaidBillsPanelProps> = ({
  bills,
  products,
  existingCategories,
  hasConnectedSheet,
  isLoading,
  isBusy,
  activeStoreName,
  onCreateBillsBatch,
  onUpdateBill,
  onMarkPaid,
  onDeleteBill,
  onGoToSheets,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | UnpaidBillStatus>(
    'ค้างจ่าย'
  );
  const [search, setSearch] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<UnpaidBillRecord | null>(null);
  const [billDate, setBillDate] = useState(getTodayDateString());
  const [customerName, setCustomerName] = useState('');
  const [status, setStatus] = useState<UnpaidBillStatus>('ค้างจ่าย');
  const [paidDate, setPaidDate] = useState('');
  const [items, setItems] = useState<UnpaidLineDraft[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [topSearchFocused, setTopSearchFocused] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Preserve exact Master sheet order
  const masterProducts = useMemo(() => {
    const activeLower = activeStoreName.trim().toLowerCase();
    return products.filter(
      (p) => !p.storeName || p.storeName.trim().toLowerCase() === activeLower
    );
  }, [products, activeStoreName]);

  const masterLookup = useMemo(() => {
    const map = new Map<string, ProductItem>();
    for (const p of masterProducts) {
      const cleaned = cleanProductName(p.name).toLowerCase();
      if (cleaned && !map.has(cleaned)) map.set(cleaned, p);
    }
    return map;
  }, [masterProducts]);

  const mergedCategories = useMemo(
    () =>
      getCategoriesForStore('store1', [
        ...masterProducts.map((p) => p.category),
        ...existingCategories,
      ]),
    [masterProducts, existingCategories]
  );

  const filteredQuickProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return masterProducts.slice(0, 30);
    return masterProducts
      .filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [masterProducts, productSearch]);

  const stats = useMemo(() => {
    let unpaidCount = 0;
    let unpaidQty = 0;
    let paidCount = 0;
    let paidQty = 0;

    for (const b of bills) {
      if (b.status === 'ชำระแล้ว') {
        paidCount += 1;
        paidQty += b.quantity;
      } else {
        unpaidCount += 1;
        unpaidQty += b.quantity;
      }
    }

    return {
      unpaidCount,
      unpaidQty,
      paidCount,
      paidQty,
      totalCount: bills.length,
      totalQty: unpaidQty + paidQty,
    };
  }, [bills]);

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bills
      .filter((b) => {
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        if (q) {
          const hay = `${b.id} ${b.customerName} ${b.productName} ${b.category} ${b.note} ${b.billDate}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          getDateKey(b.billDate).localeCompare(getDateKey(a.billDate)) ||
          (b.rowIndex || 0) - (a.rowIndex || 0)
      );
  }, [bills, statusFilter, search]);

  const isEditMode = Boolean(editingBill);

  const openNewModal = () => {
    setEditingBill(null);
    setBillDate(getTodayDateString());
    setCustomerName('');
    setStatus('ค้างจ่าย');
    setPaidDate('');
    setProductSearch('');
    setTopSearchFocused(false);
    setItems([
      {
        draftKey: makeDraftKey(),
        productName: '',
        category: mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0],
        quantity: '1',
        note: '',
        rowSearchQuery: '',
        isSearchOpen: false,
      },
    ]);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (bill: UnpaidBillRecord) => {
    setEditingBill(bill);
    setBillDate(getDateKey(bill.billDate) || getTodayDateString());
    setCustomerName(bill.customerName);
    setStatus(bill.status);
    setPaidDate(bill.paidDate ? getDateKey(bill.paidDate) : '');
    setProductSearch('');
    setTopSearchFocused(false);
    setItems([
      {
        draftKey: makeDraftKey(),
        productName: bill.productName,
        category: bill.category || DEFAULT_PRODUCT_CATEGORIES[0],
        quantity: String(bill.quantity),
        note: bill.note,
        rowSearchQuery: '',
        isSearchOpen: false,
      },
    ]);
    setFormError(null);
    setIsModalOpen(true);
  };

  const updateItem = (
    draftKey: string,
    patch: Partial<Omit<UnpaidLineDraft, 'draftKey'>>
  ) => {
    setItems((prev) =>
      prev.map((it) => (it.draftKey === draftKey ? { ...it, ...patch } : it))
    );
  };

  const handleAddEmptyRow = () => {
    setItems((prev) => [
      {
        draftKey: makeDraftKey(),
        productName: '',
        category: mergedCategories[0] || DEFAULT_PRODUCT_CATEGORIES[0],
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
    setFormError(null);
    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) =>
          cleanProductName(it.productName).toLowerCase() ===
            cleanProductName(prod.name).toLowerCase() &&
          it.category.trim() === prod.category.trim()
      );
      if (existingIdx !== -1) {
        const target = prev[existingIdx];
        const updated: UnpaidLineDraft = {
          ...target,
          quantity: String((Number(target.quantity) || 0) + 1),
        };
        return [updated, ...prev.filter((_, idx) => idx !== existingIdx)];
      }

      if (prev.length === 1 && !prev[0].productName.trim()) {
        return [
          {
            ...prev[0],
            productName: prod.name,
            category: prod.category,
            quantity: '1',
            rowSearchQuery: '',
            isSearchOpen: false,
          },
        ];
      }

      return [
        {
          draftKey: makeDraftKey(),
          productName: prod.name,
          category: prod.category,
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
      productName: prod.name,
      category: prod.category,
      rowSearchQuery: '',
      isSearchOpen: false,
    });
  };

  const totalDraftQuantity = items.reduce(
    (sum, it) => sum + Math.max(0, Number(it.quantity) || 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!customerName.trim()) {
      setFormError('กรุณาระบุชื่อลูกค้า / ผู้ค้างจ่าย');
      return;
    }

    const builtBills: UnpaidBillRecord[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const rowNum = items.length - i;
      const qtyNum = Math.max(0, Number(it.quantity) || 0);

      if (!it.productName.trim() && !it.note.trim()) {
        setFormError(
          `รายการที่ ${rowNum}: กรุณาระบุชื่อสินค้าหรือรายละเอียดบิล`
        );
        return;
      }
      if (qtyNum <= 0) {
        setFormError(`รายการที่ ${rowNum}: กรุณาระบุจำนวนสินค้าให้มากกว่า 0`);
        return;
      }

      const cleanedKey = cleanProductName(it.productName).toLowerCase();
      const matchedMaster = cleanedKey
        ? masterLookup.get(cleanedKey)
        : undefined;
      const resolvedCategory = matchedMaster
        ? matchedMaster.category
        : it.category.trim() || DEFAULT_PRODUCT_CATEGORIES[0];

      builtBills.push({
        id: isEditMode
          ? editingBill!.id
          : generateBillId(i, items.length),
        rowIndex: editingBill?.rowIndex,
        billDate: getDateKey(billDate) || getTodayDateString(),
        customerName: customerName.trim(),
        productName: it.productName.trim(),
        category: resolvedCategory,
        quantity: qtyNum,
        amount: 0,
        status,
        paidDate:
          status === 'ชำระแล้ว'
            ? getDateKey(paidDate) || getTodayDateString()
            : '',
        note: it.note.trim(),
        storeName: editingBill?.storeName || activeStoreName,
      });
    }

    if (isEditMode) {
      setIsModalOpen(false);
      onUpdateBill(builtBills[0]);
    } else {
      await onCreateBillsBatch(builtBills);
      setIsModalOpen(false);
    }
  };

  if (!hasConnectedSheet) {
    return (
      <section className="paper-card p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#D9C074] bg-[#F7ECC8] text-[#7A5616]">
          <ReceiptText className="h-6 w-6" />
        </div>
        <h2 className="font-display mt-3 text-lg font-bold text-[#4D241E]">
          กรุณาเชื่อมต่อ Google Sheet ก่อนจัดการบิลค้างจ่าย
        </h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-[#756353]">
          ข้อมูลบิลค้างจ่าย (ชื่อลูกค้า, สินค้า, จำนวน, สถานะชำระ) จะถูกบันทึกแยกในแท็บ "บิลค้างจ่าย" บน Google Sheets โดยไม่ปะปนกับ Transaction ทั่วไป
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
      {/* Top Unpaid Bills KPI Summary */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="paper-card flex flex-col items-center p-5 text-center">
          <div className="mb-2 inline-block rounded-sm px-2.5 py-0.5 text-[10px] font-bold washi-tape-pink">
            UNPAID · ค้างชำระอยู่
          </div>
          <div className="font-mono-nums text-3xl font-bold text-[#A2313B]">
            {formatNumber(stats.unpaidQty)}{' '}
            <span className="text-sm font-medium text-[#756353]">ชิ้น</span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[#756353]">
            บิลค้างจ่ายคงค้างทั้งหมด · {formatNumber(stats.unpaidCount)} บิล
          </div>
          <RoseSprigFlourish className="mt-2 h-3.5 w-20" />
        </div>

        <div className="paper-card flex flex-col items-center p-5 text-center">
          <div className="mb-2 inline-block rounded-sm px-2.5 py-0.5 text-[10px] font-bold washi-tape-mint">
            SETTLED · รับชำระแล้ว
          </div>
          <div className="font-mono-nums text-3xl font-bold text-[#3C5131]">
            {formatNumber(stats.paidQty)}{' '}
            <span className="text-sm font-medium text-[#756353]">ชิ้น</span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[#756353]">
            บิลที่ปิดยอดรับชำระแล้ว · {formatNumber(stats.paidCount)} บิล
          </div>
          <RoseSprigFlourish className="mt-2 h-3.5 w-20" />
        </div>

        <div className="paper-card flex flex-col items-center p-5 text-center">
          <div className="mb-2 inline-block rounded-sm px-2.5 py-0.5 text-[10px] font-bold washi-tape-lavender">
            ALL BILLS · รวมทั้งหมด
          </div>
          <div className="font-mono-nums text-3xl font-bold text-[#4D241E]">
            {formatNumber(stats.totalCount)}{' '}
            <span className="text-sm font-medium text-[#756353]">บิล</span>
          </div>
          <div className="mt-1 text-xs font-semibold text-[#756353]">
            บันทึกบิลค้างจ่ายทั้งหมด · รวม {formatNumber(stats.totalQty)} ชิ้น
          </div>
          <RoseSprigFlourish className="mt-2 h-3.5 w-20" />
        </div>
      </section>

      {/* Unpaid Bills Ledger Table */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-col gap-3 px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                CREDIT &amp; DEBT LEDGER
              </span>
            </div>
            <h2 className="font-display mt-0.5 text-lg font-bold text-[#FCF8F0]">
              บิลค้างจ่าย (แยกบันทึกต่างหากจาก Transaction)
            </h2>
            <p className="mt-0.5 text-xs text-[#EBF2E4]">
              บันทึกหนี้ค้างจ่ายลูกค้า รายการสินค้า จำนวน และติดตามสถานะรับชำระในแท็บ "บิลค้างจ่าย" ของ Google Sheets (ลงได้หลายรายการพร้อมกัน)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {filteredBills.length > 0 && (
              <button
                type="button"
                onClick={() => exportUnpaidBillsToCsv(filteredBills)}
                className="tactile-btn-cream inline-flex h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                ส่งออก CSV
              </button>
            )}
            <button
              type="button"
              onClick={openNewModal}
              disabled={isBusy}
              className="tactile-btn-pink inline-flex min-h-[40px] shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              เพิ่มบิลค้างจ่าย
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto rounded-full border border-[#DDD0B8] bg-[#FCF8F0] p-1">
            {(
              [
                ['ค้างจ่าย', 'ค้างจ่าย', stats.unpaidCount],
                ['ชำระแล้ว', 'ชำระแล้ว', stats.paidCount],
                ['all', 'ทั้งหมด', stats.totalCount],
              ] as ['all' | UnpaidBillStatus, string, number][]
            ).map(([key, label, count]) => {
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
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

          <div className="relative min-w-[220px] sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#859573]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อลูกค้า, สินค้า, รหัสบิล..."
              className="h-9 w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] pl-9 pr-3.5 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:outline-none"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2.5 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded-xl bg-[#EFE5D6]" />
            ))}
          </div>
        ) : filteredBills.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <h3 className="font-display text-base font-bold text-[#4D241E]">
              {bills.length === 0
                ? 'ยังไม่มีบิลค้างจ่ายในระบบ'
                : 'ไม่พบบิลค้างจ่ายในสถานะหรือคำค้นหาที่เลือก'}
            </h3>
            <p className="mx-auto mt-1 max-w-sm text-xs text-[#756353]">
              {bills.length === 0
                ? 'กดปุ่ม "เพิ่มบิลค้างจ่าย" เพื่อบันทึกรายการหนี้ค้างจ่ายของลูกค้า'
                : 'ลองสลับแท็บสถานะเป็น "ทั้งหมด" หรือล้างคำค้นหา'}
            </p>
            {bills.length === 0 && (
              <button
                type="button"
                onClick={openNewModal}
                className="tactile-btn-pink mt-4 inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                เพิ่มบิลค้างจ่ายแรก
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DDD0B8] bg-[#F6EFE1] text-xs font-semibold text-[#5B4539]">
                  <th className="py-3 pl-5 pr-3 font-semibold">รหัสบิล / วันที่</th>
                  <th className="px-3 py-3 font-semibold">ชื่อลูกค้า</th>
                  <th className="px-3 py-3 font-semibold">รายการสินค้า / หมายเหตุ</th>
                  <th className="px-3 py-3 font-semibold">ประเภท</th>
                  <th className="px-3 py-3 text-right font-semibold">จำนวน</th>
                  <th className="px-3 py-3 font-semibold">สถานะ</th>
                  <th className="py-3 pl-3 pr-5 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE0CC]">
                {filteredBills.map((bill) => {
                  const isPaid = bill.status === 'ชำระแล้ว';
                  return (
                    <tr
                      key={`${bill.id}-${bill.rowIndex}`}
                      className="transition-colors hover:bg-[#F6EFE1]"
                    >
                      <td className="py-2.5 pl-5 pr-3">
                        <div className="font-mono-nums text-xs font-semibold text-[#4D241E]">
                          {bill.id}
                        </div>
                        <div className="font-mono-nums text-[11px] text-[#938271]">
                          {bill.billDate}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-bold text-[#4D241E]">
                        {bill.customerName}
                      </td>
                      <td className="max-w-[240px] px-3 py-2.5">
                        <div className="truncate font-semibold text-[#5B4539]">
                          {bill.productName || '—'}
                        </div>
                        {bill.note && (
                          <div className="truncate text-[11px] text-[#756353]">
                            {bill.note}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#756353]">
                        {bill.category}
                      </td>
                      <td className="font-mono-nums px-3 py-2.5 text-right font-bold text-[#4D241E]">
                        {formatNumber(bill.quantity)} ชิ้น
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            isPaid
                              ? 'border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]'
                              : 'border-[#DFB4B3] bg-[#F7E2E0] text-[#8E3B3E]'
                          }`}
                        >
                          {bill.status}
                        </span>
                        {isPaid && bill.paidDate && (
                          <div className="font-mono-nums mt-0.5 text-[10px] text-[#756353]">
                            ชำระ {bill.paidDate}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {!isPaid && (
                            <button
                              type="button"
                              onClick={() => onMarkPaid(bill)}
                              disabled={isBusy}
                              className="tactile-btn-blue inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-50"
                              title="เปลี่ยนสถานะเป็นชำระแล้ว"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              รับชำระแล้ว
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(bill)}
                            className="rounded-lg p-1.5 text-[#756353] transition-colors hover:bg-[#EFE5D6] hover:text-[#4D241E]"
                            title="แก้ไขบิล"
                            aria-label={`แก้ไขบิล ${bill.id}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteBill(bill)}
                            className="rounded-lg p-1.5 text-[#938271] transition-colors hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                            title="ลบบิล"
                            aria-label={`ลบบิล ${bill.id}`}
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

      {/* Add Multi-Item / Edit Single Unpaid Bill Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-[#2E1E19]/45 p-3 backdrop-blur-[2px] sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unpaid-bill-modal-title"
        >
          <div className="paper-card max-h-[94vh] w-[96vw] max-w-5xl overflow-y-auto">
            <div className="sage-card-header flex items-center justify-between px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <TinyRoseMark className="h-4 w-4 shrink-0" />
                  <span className="text-[10px] font-bold tracking-[0.16em] uppercase text-[#EBF2E4]">
                    UNPAID BILL NOTE
                  </span>
                </div>
                <h3
                  id="unpaid-bill-modal-title"
                  className="font-display mt-0.5 text-lg font-bold text-[#FCF8F0]"
                >
                  {isEditMode
                    ? 'แก้ไขบิลค้างจ่าย'
                    : 'เพิ่มบิลค้างจ่าย (ลงรายการได้ทีละหลายรายการ)'}
                </h3>
                <p className="mt-0.5 text-xs text-[#EBF2E4]">
                  {isEditMode
                    ? `รหัสบิล ${editingBill?.id} · แถวที่ ${editingBill?.rowIndex} ในแท็บ "บิลค้างจ่าย"`
                    : `กรอกชื่อลูกค้า วันที่ แล้วค้นหาสินค้าเพิ่มทีละหลายรายการลงแท็บ "บิลค้างจ่าย" (${activeStoreName})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                disabled={isBusy}
                className="rounded-lg p-1.5 text-[#FCF8F0]/80 transition-colors hover:bg-white/15 hover:text-[#FCF8F0]"
                aria-label="ปิดหน้าต่าง"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6 sm:p-7">
              {formError && (
                <div className="rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-3.5 py-2.5 text-xs font-medium text-[#8E3B3E]">
                  {formError}
                </div>
              )}

              {/* Shared Customer, Date & Status Header */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#DDD0B8] bg-[#F6EFE1] p-4 lg:grid-cols-12">
                <div className="lg:col-span-4">
                  <label
                    htmlFor="ub-customer"
                    className="block text-xs font-bold text-[#4D241E]"
                  >
                    1. ชื่อลูกค้า / ผู้ค้างจ่าย{' '}
                    <span className="text-[#A2313B]">*</span>
                  </label>
                  <input
                    id="ub-customer"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="เช่น คุณสมชาย, โต๊ะ 4"
                    className="mt-2 h-[40px] w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-4 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-3">
                  <label
                    htmlFor="ub-date"
                    className="block text-xs font-bold text-[#4D241E]"
                  >
                    2. วันที่บิล <span className="text-[#A2313B]">*</span>
                  </label>
                  <input
                    id="ub-date"
                    type="date"
                    value={billDate.slice(0, 10)}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="font-mono-nums mt-2 h-[40px] w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 text-xs text-[#3F2822] focus:border-[#859573] focus:outline-none"
                  />
                </div>

                <div
                  className={
                    status === 'ชำระแล้ว' ? 'lg:col-span-3' : 'lg:col-span-5'
                  }
                >
                  <span className="block text-xs font-bold text-[#4D241E]">
                    3. สถานะบิล
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {(['ค้างจ่าย', 'ชำระแล้ว'] as UnpaidBillStatus[]).map(
                      (st) => {
                        const active = status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              setStatus(st);
                              if (st === 'ชำระแล้ว' && !paidDate) {
                                setPaidDate(getTodayDateString());
                              }
                            }}
                            className={`h-[40px] whitespace-nowrap rounded-full text-xs font-semibold transition-all ${
                              active
                                ? st === 'ชำระแล้ว'
                                  ? 'tactile-btn-blue'
                                  : 'tactile-btn-pink'
                                : 'border border-[#DDD0B8] bg-[#FCF8F0] text-[#756353]'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {status === 'ชำระแล้ว' && (
                  <div className="lg:col-span-2">
                    <label
                      htmlFor="ub-paid-date"
                      className="block text-xs font-bold text-[#4D241E]"
                    >
                      วันที่รับชำระ
                    </label>
                    <input
                      id="ub-paid-date"
                      type="date"
                      value={paidDate.slice(0, 10)}
                      onChange={(e) => setPaidDate(e.target.value)}
                      className="font-mono-nums mt-2 h-[40px] w-full rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] focus:border-[#859573] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {/* Searchable Product Quick-Add Bar (Create Mode) */}
              {!isEditMode && masterProducts.length > 0 && (
                <div className="relative rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0] p-4">
                  <div>
                    <div className="text-xs font-bold text-[#4D241E]">
                      ค้นหาและเพิ่มสินค้าจากตารางสินค้า ({activeStoreName} ·{' '}
                      {formatNumber(masterProducts.length)} รายการ · เรียงตามตารางสินค้า)
                    </div>
                    <div className="text-[11px] text-[#756353]">
                      พิมพ์ชื่อหรือประเภทสินค้าเพื่อค้นหา แล้วคลิกเพื่อเพิ่มลงในรายการบิลค้างจ่าย (คลิกซ้ำเพื่อบวก +1)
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

              {/* Multi-row Items Editor */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#4D241E]">
                    รายการสินค้าในบิลค้างจ่าย ({items.length} รายการ)
                  </div>
                  {!isEditMode && (
                    <button
                      type="button"
                      onClick={handleAddEmptyRow}
                      className="tactile-btn-blue inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มแถวรายการ
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const rowNumber = items.length - idx;
                    const rowQuery = (item.rowSearchQuery || item.productName)
                      .trim()
                      .toLowerCase();
                    const rowMatches = masterProducts
                      .filter(
                        (p) =>
                          !rowQuery ||
                          `${p.name} ${p.category}`
                            .toLowerCase()
                            .includes(rowQuery)
                      )
                      .slice(0, 20);
                    const cleanedKey = cleanProductName(
                      item.productName
                    ).toLowerCase();
                    const matchedMaster = cleanedKey
                      ? masterLookup.get(cleanedKey)
                      : undefined;

                    return (
                      <div
                        key={item.draftKey}
                        className="rounded-2xl border border-[#DDD0B8] bg-[#FCF8F0] p-4 shadow-xs"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE0CC] pb-2.5">
                          <span className="font-mono-nums rounded-full bg-[#F7ECC8] px-2.5 py-0.5 text-xs font-bold text-[#7A5616]">
                            #{rowNumber}
                          </span>

                          {!isEditMode && items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(item.draftKey)}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-[#938271] hover:bg-[#F7E2E0] hover:text-[#8E3B3E]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              ลบแถวนี้
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                          {/* Product Name with inline search */}
                          <div className="relative sm:col-span-4">
                            <label className="block text-[11px] font-semibold text-[#5B4539]">
                              ชื่อสินค้า / รายละเอียดบิล{' '}
                              <span className="text-[#A2313B]">*</span>
                            </label>
                            <input
                              type="text"
                              list={`ub-products-datalist-${activeStoreName}`}
                              value={item.productName}
                              onFocus={() =>
                                updateItem(item.draftKey, {
                                  isSearchOpen: true,
                                  rowSearchQuery: '',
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
                              onChange={(e) => {
                                const val = e.target.value;
                                const match = masterLookup.get(
                                  cleanProductName(val).toLowerCase()
                                );
                                updateItem(item.draftKey, {
                                  productName: val,
                                  rowSearchQuery: val,
                                  isSearchOpen: true,
                                  ...(match
                                    ? { category: match.category }
                                    : {}),
                                });
                              }}
                              placeholder="พิมพ์ค้นหาหรือเลือกจากสินค้า..."
                              className="mt-1 h-10 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                            />

                            {item.isSearchOpen && rowMatches.length > 0 && (
                              <div className="absolute left-0 right-0 top-[62px] z-30 max-h-48 overflow-y-auto rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] p-1 shadow-lg">
                                {rowMatches.map((prod) => (
                                  <button
                                    key={`${prod.id}-${prod.rowIndex}`}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleSelectProductForRow(
                                        item.draftKey,
                                        prod
                                      );
                                    }}
                                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#E9EFE2]"
                                  >
                                    <span className="truncate font-semibold text-[#4D241E]">
                                      {prod.name}
                                    </span>
                                    <span className="shrink-0 text-[10px] text-[#756353]">
                                      {prod.category}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Category (auto-bound to Master when matched) */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between gap-1.5">
                              <label className="block text-[11px] font-semibold text-[#5B4539]">
                                ประเภทสินค้า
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
                                  : 'ub-category-datalist'
                              }
                              readOnly={Boolean(matchedMaster)}
                              value={
                                matchedMaster
                                  ? matchedMaster.category
                                  : item.category
                              }
                              onChange={(e) => {
                                if (matchedMaster) return;
                                updateItem(item.draftKey, {
                                  category: e.target.value,
                                });
                              }}
                              placeholder="เลือกหรือพิมพ์ประเภท"
                              className={`mt-1 h-10 w-full rounded-xl border px-3 text-xs focus:outline-none ${
                                matchedMaster
                                  ? 'cursor-not-allowed border-[#B5C6A2] bg-[#E9EFE2] font-semibold text-[#3C5131]'
                                  : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#3F2822] focus:border-[#859573]'
                              }`}
                            />
                          </div>

                          {/* Quantity */}
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-[#5B4539]">
                              จำนวน (ชิ้น){' '}
                              <span className="text-[#A2313B]">*</span>
                            </label>
                            <div className="mt-1 flex items-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateItem(item.draftKey, {
                                    quantity: String(
                                      Math.max(
                                        1,
                                        (Number(item.quantity) || 1) - 1
                                      )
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
                              placeholder="เช่น นัดจ่ายสิ้นเดือน, เบอร์ติดต่อ"
                              className="mt-1 h-10 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3 text-xs text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <datalist id="ub-category-datalist">
                  {mergedCategories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
                <datalist id={`ub-products-datalist-${activeStoreName}`}>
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
                  สรุปรายการบิลค้างจ่ายที่จะบันทึกทั้งหมด
                </div>
                <div className="font-mono-nums text-sm font-bold text-[#4D241E]">
                  {formatNumber(items.length)} รายการ ·{' '}
                  {formatNumber(totalDraftQuantity)} ชิ้น
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-[#DDD0B8] pt-4">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isBusy}
                  className="tactile-btn-cream min-h-[40px] whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="tactile-btn-pink min-h-[40px] whitespace-nowrap rounded-full px-6 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {isBusy
                    ? 'กำลังบันทึก...'
                    : isEditMode
                      ? 'ตรวจสอบและอัปเดต'
                      : items.length > 1
                        ? `บันทึกบิลค้างจ่ายทั้งหมด ${items.length} รายการ`
                        : 'บันทึกบิลค้างจ่าย'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
