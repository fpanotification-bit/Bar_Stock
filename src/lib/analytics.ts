import {
  DateRangeFilter,
  OpeningStockRecord,
  ProductItem,
  SaleRecord,
  StockCountRecord,
  StoreFilterId,
  TRANSACTION_TYPES,
  TransactionType,
  UnpaidBillRecord,
} from '../types/sales';

export const DEFAULT_PRODUCT_CATEGORIES = ['อาหารและเครื่องดื่ม'];

export const STORE_2_3_EXTRA_CATEGORIES = ['ETC.', 'ดอกกัญชา'];

export function isStore2Or3(store: StoreFilterId): boolean {
  return store === 'store2' || store === 'store3';
}

export function getCategoriesForStore(
  store: StoreFilterId,
  extraCategories: string[] = []
): string[] {
  const hiddenSet = new Set(STORE_2_3_EXTRA_CATEGORIES.map((c) => c.toLowerCase()));
  if (store === 'store1') {
    const combined = [...DEFAULT_PRODUCT_CATEGORIES, ...extraCategories];
    return Array.from(
      new Set(
        combined.filter((c) => c.trim() && !hiddenSet.has(c.trim().toLowerCase()))
      )
    );
  }
  return Array.from(
    new Set([
      ...DEFAULT_PRODUCT_CATEGORIES,
      ...STORE_2_3_EXTRA_CATEGORIES,
      ...extraCategories.filter((c) => c.trim()),
    ])
  );
}

export function compareNamesAZ(a: string, b: string): number {
  return String(a || '').localeCompare(String(b || ''), 'th', {
    numeric: true,
    sensitivity: 'base',
  });
}

export function isOutboundSaleType(saleType: string): boolean {
  return (
    saleType === 'ขายออก-ปกติ' ||
    saleType === 'ขายออก-โปรโมชั่น' ||
    saleType.startsWith('ขายออก')
  );
}

export function isStockAdditionType(saleType: string): boolean {
  return (
    saleType === 'รับเข้า' ||
    saleType === 'คืนสินค้า' ||
    saleType === 'โยกสินค้าเข้า'
  );
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat('th-TH').format(num);
}

export function formatDateDisplay(isoLike: string): string {
  const dk = getDateKey(isoLike);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dk)
    ? new Date(`${dk}T00:00:00`)
    : new Date(isoLike);
  if (Number.isNaN(parsed.getTime())) return isoLike;
  return new Intl.DateTimeFormat('th-TH', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  }).format(parsed);
}

export function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('th-TH', {
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function cleanProductName(raw: string): string {
  return raw.replace(/^[\s,]+|[\s,]+$/g, '').trim();
}

export function getDateKey(isoLike: string): string {
  const trimmed = String(isoLike || '').trim();
  if (
    /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ||
    /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(:\d{2})?$/.test(trimmed)
  ) {
    return trimmed.slice(0, 10);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed.slice(0, 10);
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(isoLike: string): string {
  return getDateKey(isoLike).slice(0, 7);
}

export function getAvailableMonths(
  records: SaleRecord[],
  openingStocks: OpeningStockRecord[] = []
): string[] {
  const months = new Set<string>();
  const now = new Date();
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  months.add(currentMonth);

  for (const r of records) {
    const mk = getMonthKey(r.date);
    if (/^\d{4}-\d{2}$/.test(mk)) {
      months.add(mk);
    }
  }
  for (const op of openingStocks) {
    const mk = getMonthKey(op.effectiveDate);
    if (/^\d{4}-\d{2}$/.test(mk)) {
      months.add(mk);
    }
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export function filterRecordsByDateRange(
  records: SaleRecord[],
  range: DateRangeFilter
): SaleRecord[] {
  if (range === 'all') return records;

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatLocalKey = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const todayKey = formatLocalKey(now);
  const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  const sevenDaysKey = formatLocalKey(sevenDaysAgo);
  const monthPrefix = todayKey.slice(0, 7);

  return records.filter((rec) => {
    const dk = getDateKey(rec.date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) return true;

    if (range === 'today') {
      return dk === todayKey;
    }
    if (range === '7d') {
      return dk >= sevenDaysKey && dk <= todayKey;
    }
    if (range === 'month') {
      return dk.startsWith(`${monthPrefix}-`);
    }
    return true;
  });
}

export interface SalesSummaryKPI {
  grossSalesRevenue: number; // ขายออก-ปกติ + ขายออก-โปรโมชั่น
  normalSalesRevenue: number; // ขายออก-ปกติ
  promoSalesRevenue: number; // ขายออก-โปรโมชั่น
  normalSoldQty: number;
  promoSoldQty: number;
  stockInAmount: number; // รับเข้า
  stockInQty: number;
  returnAmount: number; // คืนสินค้า
  returnQty: number;
  unpaidBillQty: number; // บิลค้างจ่าย (ชิ้น)
  unpaidBillAmount: number; // บิลค้างจ่าย (บาท)
  transferInQty: number; // โยกสินค้าเข้า (ไม่นับเป็นยอดขาย)
  transferOutQty: number; // โยกสินค้าออก (ไม่นับเป็นยอดขาย)
  writeOffQty: number; // โล๊ะสินค้า (ไม่นับเป็นยอดขาย)
  withdrawQty: number; // เบิกออก (ไม่นับเป็นยอดขาย)
  soldQuantity: number;
  totalTransactions: number;
  topCategory: string | null;
  topCategoryByQty: string | null;
  topCategoryQty: number;
  topCategoryQtyShare: number;
}

export interface CategoryTrendItem {
  category: string;
  revenue: number;
  quantity: number;
  orderCount: number;
  revenueShare: number;
  quantityShare: number;
  avgPrice: number;
  normalRevenue: number;
  promoRevenue: number;
  momentum: 'rising' | 'steady' | 'cooling';
}

export interface SaleTypeBreakdownItem {
  saleType: string;
  revenue: number;
  quantity: number;
  orderCount: number;
  sharePercent: number;
  avgOrderValue: number;
}

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  revenue: number;
  quantity: number;
  orderCount: number;
}

export interface BestSellerProductItem {
  productName: string;
  category: string;
  normalQty: number;
  normalRevenue: number;
  promoQty: number;
  promoRevenue: number;
  totalQty: number;
  totalRevenue: number;
  orderCount: number;
  shareByQty: number;
  shareByRevenue: number;
}

export interface MonthlyProductSummaryItem {
  productName: string;
  category: string;
  carryOverQty: number; // ยอดยกมาจากเดือนที่แล้ว
  stockInQty: number;
  stockInAmount: number;
  transferInQty: number; // โยกสินค้าเข้า
  availableQty: number; // ยอดยกมา + รับเข้า + โยกเข้า
  normalSaleQty: number;
  normalSaleAmount: number;
  promoSaleQty: number;
  promoSaleAmount: number;
  unpaidBillQty: number; // บิลค้างจ่าย
  unpaidBillAmount: number;
  transferOutQty: number; // โยกสินค้าออก
  writeOffQty: number; // โล๊ะสินค้า
  withdrawQty: number; // เบิกออก
  returnQty: number;
  returnAmount: number;
  netStockQty: number; // คงเหลือสิ้นเดือน
  unitPrice: number; // ราคาต่อหน่วย
  inventoryValue: number; // มูลค่าสินค้าคงคลัง = คงเหลือสิ้นเดือน * ราคาต่อหน่วย
  netSalesAmount: number; // ยอดขายสุทธิ (ขายปกติ + ขายโปร - คืนสินค้า)
  transactionCount: number;
}

export interface MonthlyDailyRow {
  day: number;
  dateKey: string;
  label: string;
  openingQty: number; // ยอดยกมา
  stockInQty: number;
  stockInAmount: number;
  transferInQty: number;
  normalSaleQty: number;
  normalSaleAmount: number;
  promoSaleQty: number;
  promoSaleAmount: number;
  unpaidBillQty: number;
  transferOutQty: number;
  writeOffQty: number;
  withdrawQty: number;
  returnQty: number;
  returnAmount: number;
  closingQty: number; // คงเหลือสิ้นวัน
  totalSalesAmount: number;
  txCount: number;
}

export interface InventoryAsOfDateItem {
  productName: string;
  category: string;
  openingQty: number;
  stockInQty: number;
  transferInQty: number;
  soldQty: number;
  unpaidBillQty: number;
  transferOutQty: number;
  writeOffQty: number;
  withdrawQty: number;
  returnQty: number;
  systemQty: number; // คงคลังตั้งต้น ณ วันนั้นๆ
}

export type DailyMatrixTransactionOption =
  | 'รับเข้า'
  | 'ขายออก-ปกติ'
  | 'ขายออก-โปรโมชั่น'
  | 'ขายออกรวม'
  | 'เบิกออก'
  | 'คืนสินค้า'
  | 'โยกสินค้าเข้า'
  | 'โยกสินค้าออก'
  | 'โล๊ะสินค้า'
  | 'หลังนับสต็อกรายวัน';

export interface MonthlyDailyMatrixRow {
  productName: string;
  category: string;
  carryOverQty: number;
  dayValues: number[]; // length === daysInMonth (index 0 = day 1)
  dayHasEntry?: boolean[]; // used for daily stock count snapshot (to distinguish 0 vs not counted)
  dayTooltip?: (string | null)[]; // optional hover info per day
  rowTotal: number;
  hasRowTotal?: boolean;
}

export interface MonthlyDailyProductMatrix {
  days: number[];
  rows: MonthlyDailyMatrixRow[];
  dayColumnTotals: number[];
  dayColumnHasEntry?: boolean[];
  carryOverTotal: number;
  grandTotal: number;
}

export function computeSalesSummary(records: SaleRecord[]): SalesSummaryKPI {
  let normalSalesRevenue = 0;
  let promoSalesRevenue = 0;
  let normalSoldQty = 0;
  let promoSoldQty = 0;
  let stockInAmount = 0;
  let stockInQty = 0;
  let returnAmount = 0;
  let returnQty = 0;
  let unpaidBillQty = 0;
  let unpaidBillAmount = 0;
  let transferInQty = 0;
  let transferOutQty = 0;
  let writeOffQty = 0;
  let withdrawQty = 0;
  let soldQuantity = 0;
  const catRev = new Map<string, number>();
  const catQty = new Map<string, number>();

  for (const r of records) {
    if (r.saleType === 'รับเข้า') {
      stockInAmount += r.totalAmount;
      stockInQty += r.quantity;
    } else if (r.saleType === 'คืนสินค้า') {
      returnAmount += r.totalAmount;
      returnQty += r.quantity;
    } else if (r.saleType === 'บิลค้างจ่าย') {
      unpaidBillQty += r.quantity;
      unpaidBillAmount += r.totalAmount;
    } else if (r.saleType === 'โยกสินค้าเข้า') {
      transferInQty += r.quantity;
    } else if (r.saleType === 'โยกสินค้าออก') {
      transferOutQty += r.quantity;
    } else if (r.saleType === 'โล๊ะสินค้า') {
      writeOffQty += r.quantity;
    } else if (r.saleType === 'เบิกออก') {
      withdrawQty += r.quantity;
    } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
      promoSalesRevenue += r.totalAmount;
      promoSoldQty += r.quantity;
      soldQuantity += r.quantity;
      catRev.set(r.productCategory, (catRev.get(r.productCategory) || 0) + r.totalAmount);
      catQty.set(r.productCategory, (catQty.get(r.productCategory) || 0) + r.quantity);
    } else if (isOutboundSaleType(r.saleType)) {
      normalSalesRevenue += r.totalAmount;
      normalSoldQty += r.quantity;
      soldQuantity += r.quantity;
      catRev.set(r.productCategory, (catRev.get(r.productCategory) || 0) + r.totalAmount);
      catQty.set(r.productCategory, (catQty.get(r.productCategory) || 0) + r.quantity);
    }
  }

  let topCategory: string | null = null;
  let maxCatRev = -1;
  for (const [cat, rev] of catRev.entries()) {
    if (rev > maxCatRev) {
      maxCatRev = rev;
      topCategory = cat;
    }
  }

  let topCategoryByQty: string | null = null;
  let topCategoryQty = 0;
  for (const [cat, qty] of catQty.entries()) {
    if (qty > topCategoryQty) {
      topCategoryQty = qty;
      topCategoryByQty = cat;
    }
  }

  const topCategoryQtyShare =
    soldQuantity > 0 ? (topCategoryQty / soldQuantity) * 100 : 0;

  return {
    grossSalesRevenue: normalSalesRevenue + promoSalesRevenue,
    normalSalesRevenue,
    promoSalesRevenue,
    normalSoldQty,
    promoSoldQty,
    stockInAmount,
    stockInQty,
    returnAmount,
    returnQty,
    unpaidBillQty,
    unpaidBillAmount,
    transferInQty,
    transferOutQty,
    writeOffQty,
    withdrawQty,
    soldQuantity,
    totalTransactions: records.length,
    topCategory,
    topCategoryByQty,
    topCategoryQty,
    topCategoryQtyShare,
  };
}

export function computeCategoryTrends(records: SaleRecord[]): CategoryTrendItem[] {
  const outbound = records.filter((r) => isOutboundSaleType(r.saleType));
  const totalRevenue = outbound.reduce((s, r) => s + r.totalAmount, 0);
  const totalQuantity = outbound.reduce((s, r) => s + r.quantity, 0);

  const timestamps = outbound
    .map((r) => new Date(r.date).getTime())
    .filter((t) => !Number.isNaN(t));
  const minTime = timestamps.length > 0 ? Math.min(...timestamps) : 0;
  const maxTime = timestamps.length > 0 ? Math.max(...timestamps) : 0;
  const midTime = (minTime + maxTime) / 2;
  const hasTimeSpread = maxTime - minTime > 1000 * 60 * 60;

  const map = new Map<
    string,
    {
      revenue: number;
      quantity: number;
      orderCount: number;
      normalRevenue: number;
      promoRevenue: number;
      earlyQty: number;
      recentQty: number;
    }
  >();

  for (const r of outbound) {
    const existing = map.get(r.productCategory) || {
      revenue: 0,
      quantity: 0,
      orderCount: 0,
      normalRevenue: 0,
      promoRevenue: 0,
      earlyQty: 0,
      recentQty: 0,
    };
    existing.revenue += r.totalAmount;
    existing.quantity += r.quantity;
    existing.orderCount += 1;

    if (r.saleType === 'ขายออก-โปรโมชั่น') {
      existing.promoRevenue += r.totalAmount;
    } else {
      existing.normalRevenue += r.totalAmount;
    }

    const t = new Date(r.date).getTime();
    if (!Number.isNaN(t) && hasTimeSpread) {
      if (t >= midTime) existing.recentQty += r.quantity;
      else existing.earlyQty += r.quantity;
    }

    map.set(r.productCategory, existing);
  }

  const result: CategoryTrendItem[] = [];
  for (const [category, stats] of map.entries()) {
    let momentum: 'rising' | 'steady' | 'cooling' = 'steady';
    if (hasTimeSpread) {
      if (stats.earlyQty === 0 && stats.recentQty > 0) {
        momentum = 'rising';
      } else if (stats.earlyQty > 0) {
        const diffPct = ((stats.recentQty - stats.earlyQty) / stats.earlyQty) * 100;
        if (diffPct >= 10) momentum = 'rising';
        else if (diffPct <= -10) momentum = 'cooling';
      }
    }

    result.push({
      category,
      revenue: stats.revenue,
      quantity: stats.quantity,
      orderCount: stats.orderCount,
      revenueShare: totalRevenue > 0 ? (stats.revenue / totalRevenue) * 100 : 0,
      quantityShare: totalQuantity > 0 ? (stats.quantity / totalQuantity) * 100 : 0,
      avgPrice: stats.quantity > 0 ? stats.revenue / stats.quantity : 0,
      normalRevenue: stats.normalRevenue,
      promoRevenue: stats.promoRevenue,
      momentum,
    });
  }

  return result.sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue);
}

export function computeSaleTypeBreakdown(
  records: SaleRecord[],
  visibleTypes: TransactionType[] = TRANSACTION_TYPES
): SaleTypeBreakdownItem[] {
  const totalQuantity = records.reduce((s, r) => s + r.quantity, 0);
  const totalOrders = records.length;
  const map = new Map<
    string,
    { revenue: number; quantity: number; orderCount: number }
  >();

  for (const type of visibleTypes) {
    map.set(type, { revenue: 0, quantity: 0, orderCount: 0 });
  }

  for (const r of records) {
    const existing = map.get(r.saleType) || {
      revenue: 0,
      quantity: 0,
      orderCount: 0,
    };
    existing.revenue += r.totalAmount;
    existing.quantity += r.quantity;
    existing.orderCount += 1;
    map.set(r.saleType, existing);
  }

  const list: SaleTypeBreakdownItem[] = [];
  for (const [saleType, stats] of map.entries()) {
    if (
      stats.orderCount === 0 &&
      !visibleTypes.includes(saleType as TransactionType)
    ) {
      continue;
    }
    const sharePercent =
      totalQuantity > 0
        ? (stats.quantity / totalQuantity) * 100
        : totalOrders > 0
          ? (stats.orderCount / totalOrders) * 100
          : 0;

    list.push({
      saleType,
      revenue: stats.revenue,
      quantity: stats.quantity,
      orderCount: stats.orderCount,
      sharePercent,
      avgOrderValue: stats.orderCount > 0 ? stats.revenue / stats.orderCount : 0,
    });
  }

  return list;
}

export function computeDailyTrends(records: SaleRecord[]): DailyTrendPoint[] {
  const outbound = records.filter((r) => isOutboundSaleType(r.saleType));
  const map = new Map<
    string,
    { revenue: number; quantity: number; orderCount: number }
  >();

  for (const r of outbound) {
    const key = getDateKey(r.date);
    const existing = map.get(key) || { revenue: 0, quantity: 0, orderCount: 0 };
    existing.revenue += r.totalAmount;
    existing.quantity += r.quantity;
    existing.orderCount += 1;
    map.set(key, existing);
  }

  const sortedKeys = Array.from(map.keys()).sort();
  return sortedKeys.map((key) => {
    const stats = map.get(key)!;
    const d = new Date(`${key}T00:00:00`);
    const label = Number.isNaN(d.getTime())
      ? key
      : new Intl.DateTimeFormat('th-TH', {
          day: 'numeric',
          month: 'short',
        }).format(d);

    return {
      dateKey: key,
      label,
      revenue: stats.revenue,
      quantity: stats.quantity,
      orderCount: stats.orderCount,
    };
  });
}

function getRecordProductName(r: SaleRecord): string {
  return cleanProductName(r.productName) || `(ไม่ระบุชื่อ - ${r.productCategory})`;
}

export function getOutboundSaleDates(records: SaleRecord[]): string[] {
  const dates = new Set<string>();
  for (const r of records) {
    if (!isOutboundSaleType(r.saleType)) continue;
    const dk = getDateKey(r.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) {
      dates.add(dk);
    }
  }
  return Array.from(dates).sort((a, b) => b.localeCompare(a));
}

export function getOutboundSaleMonths(records: SaleRecord[]): string[] {
  const months = new Set<string>();
  for (const r of records) {
    if (!isOutboundSaleType(r.saleType)) continue;
    const dk = getDateKey(r.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) {
      months.add(dk.slice(0, 7));
    }
  }
  return Array.from(months).sort((a, b) => b.localeCompare(a));
}

export function computeBestSellingProducts(
  records: SaleRecord[],
  targetDate?: string,
  sortBy: 'quantity' | 'revenue' = 'quantity'
): BestSellerProductItem[] {
  const outbound = records.filter((r) => {
    if (!isOutboundSaleType(r.saleType)) return false;
    if (targetDate && targetDate !== 'all') {
      const dk = getDateKey(r.date);
      if (/^\d{4}-\d{2}$/.test(targetDate)) {
        return dk.startsWith(`${targetDate}-`);
      }
      return dk === targetDate;
    }
    return true;
  });

  const map = new Map<
    string,
    {
      productName: string;
      category: string;
      normalQty: number;
      normalRevenue: number;
      promoQty: number;
      promoRevenue: number;
      orderCount: number;
    }
  >();

  let grandTotalQty = 0;
  let grandTotalRev = 0;

  for (const r of outbound) {
    const prodName = getRecordProductName(r);
    const key = prodName.toLowerCase();
    const existing = map.get(key) || {
      productName: prodName,
      category: r.productCategory || 'ไม่ระบุประเภท',
      normalQty: 0,
      normalRevenue: 0,
      promoQty: 0,
      promoRevenue: 0,
      orderCount: 0,
    };

    if (r.saleType === 'ขายออก-โปรโมชั่น') {
      existing.promoQty += r.quantity;
      existing.promoRevenue += r.totalAmount;
    } else {
      existing.normalQty += r.quantity;
      existing.normalRevenue += r.totalAmount;
    }
    existing.orderCount += 1;

    grandTotalQty += r.quantity;
    grandTotalRev += r.totalAmount;

    map.set(key, existing);
  }

  const items: BestSellerProductItem[] = Array.from(map.values()).map((it) => {
    const totalQty = it.normalQty + it.promoQty;
    const totalRevenue = it.normalRevenue + it.promoRevenue;
    return {
      productName: it.productName,
      category: it.category,
      normalQty: it.normalQty,
      normalRevenue: it.normalRevenue,
      promoQty: it.promoQty,
      promoRevenue: it.promoRevenue,
      totalQty,
      totalRevenue,
      orderCount: it.orderCount,
      shareByQty: grandTotalQty > 0 ? (totalQty / grandTotalQty) * 100 : 0,
      shareByRevenue: grandTotalRev > 0 ? (totalRevenue / grandTotalRev) * 100 : 0,
    };
  });

  return items.sort((a, b) => {
    if (sortBy === 'revenue') {
      return (
        b.totalRevenue - a.totalRevenue ||
        b.totalQty - a.totalQty ||
        compareNamesAZ(a.productName, b.productName)
      );
    }
    return (
      b.totalQty - a.totalQty ||
      b.totalRevenue - a.totalRevenue ||
      compareNamesAZ(a.productName, b.productName)
    );
  });
}

export function computeMonthlyProductSummaryWithCarryOver(
  allRecords: SaleRecord[],
  products: ProductItem[],
  yearMonth: string,
  openingStocks: OpeningStockRecord[] = []
): MonthlyProductSummaryItem[] {
  const map = new Map<string, MonthlyProductSummaryItem>();

  const ensureEntry = (name: string, category: string) => {
    const cleanedName = cleanProductName(name);
    const cleanedCat = category.trim() || 'ไม่ระบุประเภท';
    const key = cleanedName.toLowerCase();
    let item = map.get(key);
    if (!item) {
      item = {
        productName: cleanedName,
        category: cleanedCat,
        carryOverQty: 0,
        stockInQty: 0,
        stockInAmount: 0,
        transferInQty: 0,
        availableQty: 0,
        normalSaleQty: 0,
        normalSaleAmount: 0,
        promoSaleQty: 0,
        promoSaleAmount: 0,
        unpaidBillQty: 0,
        unpaidBillAmount: 0,
        transferOutQty: 0,
        writeOffQty: 0,
        withdrawQty: 0,
        returnQty: 0,
        returnAmount: 0,
        netStockQty: 0,
        unitPrice: 0,
        inventoryValue: 0,
        netSalesAmount: 0,
        transactionCount: 0,
      };
      map.set(key, item);
    }
    return item;
  };

  for (const p of products) {
    const cleaned = cleanProductName(p.name);
    if (cleaned) {
      const item = ensureEntry(cleaned, p.category);
      if (p.unitPrice > 0) {
        item.unitPrice = p.unitPrice;
      }
    }
  }

  for (const op of openingStocks) {
    const mk = getMonthKey(op.effectiveDate);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;
    if (mk <= yearMonth) {
      const item = ensureEntry(op.productName, op.category);
      item.carryOverQty += op.quantity;
    }
  }

  for (const r of allRecords) {
    const mk = getMonthKey(r.date);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;

    const prodName = getRecordProductName(r);
    const item = ensureEntry(prodName, r.productCategory);
    if (item.unitPrice <= 0 && r.unitPrice > 0) {
      item.unitPrice = r.unitPrice;
    }

    if (mk < yearMonth) {
      // Strictly previous months -> contributes to ยอดยกมา (Carry-over)
      if (isStockAdditionType(r.saleType)) {
        item.carryOverQty += r.quantity;
      } else {
        item.carryOverQty -= r.quantity;
      }
    } else if (mk === yearMonth) {
      item.transactionCount += 1;
      if (r.saleType === 'รับเข้า') {
        item.stockInQty += r.quantity;
        item.stockInAmount += r.totalAmount;
      } else if (r.saleType === 'คืนสินค้า') {
        item.returnQty += r.quantity;
        item.returnAmount += r.totalAmount;
      } else if (r.saleType === 'บิลค้างจ่าย') {
        item.unpaidBillQty += r.quantity;
        item.unpaidBillAmount += r.totalAmount;
      } else if (r.saleType === 'โยกสินค้าเข้า') {
        item.transferInQty += r.quantity;
      } else if (r.saleType === 'โยกสินค้าออก') {
        item.transferOutQty += r.quantity;
      } else if (r.saleType === 'โล๊ะสินค้า') {
        item.writeOffQty += r.quantity;
      } else if (r.saleType === 'เบิกออก') {
        item.withdrawQty += r.quantity;
      } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
        item.promoSaleQty += r.quantity;
        item.promoSaleAmount += r.totalAmount;
      } else if (isOutboundSaleType(r.saleType)) {
        item.normalSaleQty += r.quantity;
        item.normalSaleAmount += r.totalAmount;
      }
    }
  }

  for (const item of map.values()) {
    item.availableQty = item.carryOverQty + item.stockInQty + item.transferInQty;
    item.netStockQty =
      item.carryOverQty +
      item.stockInQty +
      item.transferInQty -
      item.normalSaleQty -
      item.promoSaleQty -
      item.unpaidBillQty -
      item.transferOutQty -
      item.writeOffQty -
      item.withdrawQty +
      item.returnQty;
    item.netSalesAmount =
      item.normalSaleAmount + item.promoSaleAmount - item.returnAmount;
    item.inventoryValue = item.netStockQty * item.unitPrice;
  }

  return Array.from(map.values()).filter(
    (it) =>
      it.carryOverQty !== 0 ||
      it.transactionCount > 0 ||
      products.some(
        (p) => cleanProductName(p.name).toLowerCase() === it.productName.toLowerCase()
      )
  );
}

export function computeMonthlyDailyReport(
  allRecords: SaleRecord[],
  yearMonth: string,
  filterProductName = 'all',
  openingStocks: OpeningStockRecord[] = []
): {
  carryOverQty: number;
  dailyRows: MonthlyDailyRow[];
} {
  const [y, m] = yearMonth.split('-').map(Number);
  const daysInMonth = y && m ? new Date(y, m, 0).getDate() : 30;
  const normalizedFilter = cleanProductName(filterProductName).toLowerCase();

  let carryOverQty = 0;

  for (const op of openingStocks) {
    const opName = cleanProductName(op.productName);
    if (
      filterProductName !== 'all' &&
      opName.toLowerCase() !== normalizedFilter
    ) {
      continue;
    }
    const mk = getMonthKey(op.effectiveDate);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;
    if (mk <= yearMonth) {
      carryOverQty += op.quantity;
    }
  }

  const dayBuckets = new Map<
    string,
    {
      stockInQty: number;
      stockInAmount: number;
      transferInQty: number;
      normalSaleQty: number;
      normalSaleAmount: number;
      promoSaleQty: number;
      promoSaleAmount: number;
      unpaidBillQty: number;
      transferOutQty: number;
      writeOffQty: number;
      withdrawQty: number;
      returnQty: number;
      returnAmount: number;
      txCount: number;
    }
  >();

  for (const r of allRecords) {
    const prodName = getRecordProductName(r);
    if (
      filterProductName !== 'all' &&
      prodName.toLowerCase() !== normalizedFilter
    ) {
      continue;
    }

    const mk = getMonthKey(r.date);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;

    if (mk < yearMonth) {
      if (isStockAdditionType(r.saleType)) {
        carryOverQty += r.quantity;
      } else {
        carryOverQty -= r.quantity;
      }
    } else if (mk === yearMonth) {
      const dk = getDateKey(r.date);
      const b = dayBuckets.get(dk) || {
        stockInQty: 0,
        stockInAmount: 0,
        transferInQty: 0,
        normalSaleQty: 0,
        normalSaleAmount: 0,
        promoSaleQty: 0,
        promoSaleAmount: 0,
        unpaidBillQty: 0,
        transferOutQty: 0,
        writeOffQty: 0,
        withdrawQty: 0,
        returnQty: 0,
        returnAmount: 0,
        txCount: 0,
      };
      b.txCount += 1;
      if (r.saleType === 'รับเข้า') {
        b.stockInQty += r.quantity;
        b.stockInAmount += r.totalAmount;
      } else if (r.saleType === 'คืนสินค้า') {
        b.returnQty += r.quantity;
        b.returnAmount += r.totalAmount;
      } else if (r.saleType === 'บิลค้างจ่าย') {
        b.unpaidBillQty += r.quantity;
      } else if (r.saleType === 'โยกสินค้าเข้า') {
        b.transferInQty += r.quantity;
      } else if (r.saleType === 'โยกสินค้าออก') {
        b.transferOutQty += r.quantity;
      } else if (r.saleType === 'โล๊ะสินค้า') {
        b.writeOffQty += r.quantity;
      } else if (r.saleType === 'เบิกออก') {
        b.withdrawQty += r.quantity;
      } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
        b.promoSaleQty += r.quantity;
        b.promoSaleAmount += r.totalAmount;
      } else if (isOutboundSaleType(r.saleType)) {
        b.normalSaleQty += r.quantity;
        b.normalSaleAmount += r.totalAmount;
      }
      dayBuckets.set(dk, b);
    }
  }

  const dailyRows: MonthlyDailyRow[] = [];
  let runningQty = carryOverQty;

  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, '0');
    const dateKey = `${yearMonth}-${dayStr}`;
    const dObj = new Date(y, m - 1, day);
    const label = new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
    }).format(dObj);

    const b = dayBuckets.get(dateKey) || {
      stockInQty: 0,
      stockInAmount: 0,
      transferInQty: 0,
      normalSaleQty: 0,
      normalSaleAmount: 0,
      promoSaleQty: 0,
      promoSaleAmount: 0,
      unpaidBillQty: 0,
      transferOutQty: 0,
      writeOffQty: 0,
      withdrawQty: 0,
      returnQty: 0,
      returnAmount: 0,
      txCount: 0,
    };

    const openingQty = runningQty;
    const closingQty =
      openingQty +
      b.stockInQty +
      b.transferInQty -
      b.normalSaleQty -
      b.promoSaleQty -
      b.unpaidBillQty -
      b.transferOutQty -
      b.writeOffQty -
      b.withdrawQty +
      b.returnQty;
    runningQty = closingQty;

    dailyRows.push({
      day,
      dateKey,
      label,
      openingQty,
      stockInQty: b.stockInQty,
      stockInAmount: b.stockInAmount,
      transferInQty: b.transferInQty,
      normalSaleQty: b.normalSaleQty,
      normalSaleAmount: b.normalSaleAmount,
      promoSaleQty: b.promoSaleQty,
      promoSaleAmount: b.promoSaleAmount,
      unpaidBillQty: b.unpaidBillQty,
      transferOutQty: b.transferOutQty,
      writeOffQty: b.writeOffQty,
      withdrawQty: b.withdrawQty,
      returnQty: b.returnQty,
      returnAmount: b.returnAmount,
      closingQty,
      totalSalesAmount: b.normalSaleAmount + b.promoSaleAmount,
      txCount: b.txCount,
    });
  }

  return { carryOverQty, dailyRows };
}

export function computeMonthlyDailyProductMatrix(
  allRecords: SaleRecord[],
  products: ProductItem[],
  yearMonth: string,
  metricType: DailyMatrixTransactionOption,
  openingStocks: OpeningStockRecord[] = [],
  stockCounts: StockCountRecord[] = []
): MonthlyDailyProductMatrix {
  const [y, m] = yearMonth.split('-').map(Number);
  const daysInMonth = y && m ? new Date(y, m, 0).getDate() : 30;
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  interface ProductBucket {
    productName: string;
    category: string;
    carryOverQty: number;
    hasActivity: boolean;
    inByDay: number[];
    transferInByDay: number[];
    normalByDay: number[];
    promoByDay: number[];
    unpaidByDay: number[];
    transferOutByDay: number[];
    writeOffByDay: number[];
    withdrawByDay: number[];
    returnByDay: number[];
    stockCountByDay: (StockCountRecord | null)[];
  }

  const map = new Map<string, ProductBucket>();

  const ensureBucket = (name: string, category: string) => {
    const cleanedName = cleanProductName(name);
    const cleanedCat = category.trim() || 'ไม่ระบุประเภท';
    const key = cleanedName.toLowerCase();
    let b = map.get(key);
    if (!b) {
      b = {
        productName: cleanedName,
        category: cleanedCat,
        carryOverQty: 0,
        hasActivity: false,
        inByDay: new Array(daysInMonth).fill(0),
        transferInByDay: new Array(daysInMonth).fill(0),
        normalByDay: new Array(daysInMonth).fill(0),
        promoByDay: new Array(daysInMonth).fill(0),
        unpaidByDay: new Array(daysInMonth).fill(0),
        transferOutByDay: new Array(daysInMonth).fill(0),
        writeOffByDay: new Array(daysInMonth).fill(0),
        withdrawByDay: new Array(daysInMonth).fill(0),
        returnByDay: new Array(daysInMonth).fill(0),
        stockCountByDay: new Array(daysInMonth).fill(null),
      };
      map.set(key, b);
    }
    return b;
  };

  for (const p of products) {
    const cleaned = cleanProductName(p.name);
    if (cleaned) {
      const b = ensureBucket(cleaned, p.category);
      b.hasActivity = true;
    }
  }

  for (const op of openingStocks) {
    const mk = getMonthKey(op.effectiveDate);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;
    if (mk <= yearMonth) {
      const b = ensureBucket(op.productName, op.category);
      b.carryOverQty += op.quantity;
      b.hasActivity = true;
    }
  }

  for (const sc of stockCounts) {
    const mk = getMonthKey(sc.countDate);
    if (mk !== yearMonth) continue;
    const dk = getDateKey(sc.countDate);
    const dayNum = Number(dk.slice(8, 10));
    if (dayNum >= 1 && dayNum <= daysInMonth) {
      const b = ensureBucket(sc.productName, sc.category);
      b.hasActivity = true;
      // Keep the latest entry if multiple counts were saved for the same product on the same day
      b.stockCountByDay[dayNum - 1] = sc;
    }
  }

  for (const r of allRecords) {
    const mk = getMonthKey(r.date);
    if (!/^\d{4}-\d{2}$/.test(mk)) continue;

    const prodName = getRecordProductName(r);
    const b = ensureBucket(prodName, r.productCategory);

    if (mk < yearMonth) {
      b.hasActivity = true;
      if (isStockAdditionType(r.saleType)) {
        b.carryOverQty += r.quantity;
      } else {
        b.carryOverQty -= r.quantity;
      }
    } else if (mk === yearMonth) {
      b.hasActivity = true;
      const dk = getDateKey(r.date);
      const dayNum = Number(dk.slice(8, 10));
      if (dayNum >= 1 && dayNum <= daysInMonth) {
        const idx = dayNum - 1;
        if (r.saleType === 'รับเข้า') {
          b.inByDay[idx] += r.quantity;
        } else if (r.saleType === 'คืนสินค้า') {
          b.returnByDay[idx] += r.quantity;
        } else if (r.saleType === 'บิลค้างจ่าย') {
          b.unpaidByDay[idx] += r.quantity;
        } else if (r.saleType === 'โยกสินค้าเข้า') {
          b.transferInByDay[idx] += r.quantity;
        } else if (r.saleType === 'โยกสินค้าออก') {
          b.transferOutByDay[idx] += r.quantity;
        } else if (r.saleType === 'โล๊ะสินค้า') {
          b.writeOffByDay[idx] += r.quantity;
        } else if (r.saleType === 'เบิกออก') {
          b.withdrawByDay[idx] += r.quantity;
        } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
          b.promoByDay[idx] += r.quantity;
        } else if (isOutboundSaleType(r.saleType)) {
          b.normalByDay[idx] += r.quantity;
        }
      }
    }
  }

  const buckets = Array.from(map.values()).filter((b) => b.hasActivity);

  const dayColumnTotals = new Array(daysInMonth).fill(0);
  const dayColumnHasEntry = new Array(daysInMonth).fill(false);
  let carryOverTotal = 0;
  let grandTotal = 0;

  const rows: MonthlyDailyMatrixRow[] = buckets.map((b) => {
    carryOverTotal += b.carryOverQty;
    const dayValues = new Array(daysInMonth).fill(0);
    const dayHasEntry = new Array(daysInMonth).fill(true);
    const dayTooltip: (string | null)[] = new Array(daysInMonth).fill(null);
    let rowTotal = 0;
    let hasRowTotal = true;

    if (metricType === 'หลังนับสต็อกรายวัน') {
      hasRowTotal = false;
      for (let i = 0; i < daysInMonth; i++) {
        const sc = b.stockCountByDay[i];
        if (sc) {
          dayValues[i] = sc.variance;
          dayHasEntry[i] = true;
          dayColumnTotals[i] += sc.variance;
          dayColumnHasEntry[i] = true;
          const diffStr = sc.variance > 0 ? `+${sc.variance}` : `${sc.variance}`;
          dayTooltip[i] = `ผลต่าง ${diffStr} (ตั้งต้น ${formatNumber(
            sc.systemQty
          )} · นับจริง ${formatNumber(sc.actualQty)})${
            sc.note ? ` (${sc.note})` : ''
          }`;
          rowTotal += sc.variance;
          hasRowTotal = true;
        } else {
          dayValues[i] = 0;
          dayHasEntry[i] = false;
        }
      }
      if (hasRowTotal) {
        grandTotal += rowTotal;
      }
    } else {
      for (let i = 0; i < daysInMonth; i++) {
        let val = 0;
        if (metricType === 'รับเข้า') val = b.inByDay[i];
        else if (metricType === 'ขายออก-ปกติ') val = b.normalByDay[i];
        else if (metricType === 'ขายออก-โปรโมชั่น') val = b.promoByDay[i];
        else if (metricType === 'ขายออกรวม') {
          val = b.normalByDay[i] + b.promoByDay[i];
        } else if (metricType === 'คืนสินค้า') val = b.returnByDay[i];
        else if (metricType === 'เบิกออก') val = b.withdrawByDay[i];
        else if (metricType === 'โยกสินค้าเข้า') val = b.transferInByDay[i];
        else if (metricType === 'โยกสินค้าออก') val = b.transferOutByDay[i];
        else if (metricType === 'โล๊ะสินค้า') val = b.writeOffByDay[i];

        dayValues[i] = val;
        dayColumnTotals[i] += val;
        if (val !== 0) dayColumnHasEntry[i] = true;
        rowTotal += val;
      }

      // Requirement: ยอดยกมาแสดงเฉพาะรายงานรับเข้า และนำไปรวมยอดรวมทั้งเดือนด้วย
      if (metricType === 'รับเข้า') {
        rowTotal += b.carryOverQty;
      }
      grandTotal += rowTotal;
    }

    return {
      productName: b.productName,
      category: b.category,
      carryOverQty: b.carryOverQty,
      dayValues,
      dayHasEntry,
      dayTooltip,
      rowTotal,
      hasRowTotal,
    };
  });

  return {
    days,
    rows,
    dayColumnTotals,
    dayColumnHasEntry,
    carryOverTotal,
    grandTotal,
  };
}

export function computeInventoryAsOfDate(
  records: SaleRecord[],
  products: ProductItem[],
  targetDate: string,
  openingStocks: OpeningStockRecord[] = [],
  unpaidBills: UnpaidBillRecord[] = []
): InventoryAsOfDateItem[] {
  const map = new Map<string, InventoryAsOfDateItem>();

  const ensureEntry = (name: string, category: string) => {
    const cleanedName = cleanProductName(name);
    const cleanedCat = category.trim() || 'ไม่ระบุประเภท';
    const key = cleanedName.toLowerCase();
    let item = map.get(key);
    if (!item) {
      item = {
        productName: cleanedName,
        category: cleanedCat,
        openingQty: 0,
        stockInQty: 0,
        transferInQty: 0,
        soldQty: 0,
        unpaidBillQty: 0,
        transferOutQty: 0,
        writeOffQty: 0,
        withdrawQty: 0,
        returnQty: 0,
        systemQty: 0,
      };
      map.set(key, item);
    }
    return item;
  };

  const recalc = (item: InventoryAsOfDateItem) => {
    item.systemQty =
      item.openingQty +
      item.stockInQty +
      item.transferInQty -
      item.soldQty -
      item.unpaidBillQty -
      item.transferOutQty -
      item.writeOffQty -
      item.withdrawQty +
      item.returnQty;
  };

  for (const p of products) {
    const cleaned = cleanProductName(p.name);
    if (cleaned) {
      ensureEntry(cleaned, p.category);
    }
  }

  for (const op of openingStocks) {
    const dk = getDateKey(op.effectiveDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && dk > targetDate) continue;
    const item = ensureEntry(op.productName, op.category);
    item.openingQty += op.quantity;
    recalc(item);
  }

  for (const r of records) {
    const dk = getDateKey(r.date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && dk > targetDate) continue;

    const prodName = getRecordProductName(r);
    const item = ensureEntry(prodName, r.productCategory);

    if (r.saleType === 'รับเข้า') {
      item.stockInQty += r.quantity;
    } else if (r.saleType === 'คืนสินค้า') {
      item.returnQty += r.quantity;
    } else if (r.saleType === 'บิลค้างจ่าย') {
      item.unpaidBillQty += r.quantity;
    } else if (r.saleType === 'โยกสินค้าเข้า') {
      item.transferInQty += r.quantity;
    } else if (r.saleType === 'โยกสินค้าออก') {
      item.transferOutQty += r.quantity;
    } else if (r.saleType === 'โล๊ะสินค้า') {
      item.writeOffQty += r.quantity;
    } else if (r.saleType === 'เบิกออก') {
      item.withdrawQty += r.quantity;
    } else if (isOutboundSaleType(r.saleType)) {
      item.soldQty += r.quantity;
    }
    recalc(item);
  }

  for (const ub of unpaidBills) {
    if (ub.status !== 'ค้างจ่าย') continue;
    const dk = getDateKey(ub.billDate);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk) && dk > targetDate) continue;
    const prodName = cleanProductName(ub.productName);
    if (!prodName) continue;
    const item = ensureEntry(prodName, ub.category || 'ไม่ระบุประเภท');
    item.unpaidBillQty += ub.quantity;
    recalc(item);
  }

  return Array.from(map.values());
}

function escapeCsv(val: string | number): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(csvText: string, filename: string) {
  const blob = new Blob(['\uFEFF' + csvText], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportSalesToCsv(
  records: SaleRecord[],
  filename = 'transactions.csv'
) {
  const headers = [
    'รหัสรายการ',
    'วันที่',
    'ประเภทการขาย',
    'ชื่อสินค้า',
    'ประเภทสินค้า',
    'จำนวน',
    'ราคาต่อหน่วย',
    'ยอดรวม',
    'ร้านค้า',
    'หมายเหตุ',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      getDateKey(r.date),
      r.saleType,
      r.productName,
      r.productCategory,
      r.quantity,
      r.unitPrice,
      r.totalAmount,
      r.storeName,
      r.note || '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv([headers.join(','), ...rows].join('\n'), filename);
}

export function exportMonthlyProductSummaryToCsv(
  items: MonthlyProductSummaryItem[],
  monthLabel: string,
  visibleColumns?: string[]
) {
  const columnDefs: {
    key: string;
    header: string;
    getValue: (it: MonthlyProductSummaryItem) => string | number;
  }[] = [
    { key: 'category', header: 'ประเภทสินค้า', getValue: (it) => it.category },
    {
      key: 'carryOverQty',
      header: 'ยอดยกมา (ชิ้น)',
      getValue: (it) => it.carryOverQty,
    },
    {
      key: 'stockInQty',
      header: 'รับเข้า (ชิ้น)',
      getValue: (it) => it.stockInQty,
    },
    {
      key: 'transferInQty',
      header: 'โยกเข้า (ชิ้น)',
      getValue: (it) => it.transferInQty,
    },
    {
      key: 'availableQty',
      header: 'รวมพร้อมขาย (ชิ้น)',
      getValue: (it) => it.availableQty,
    },
    {
      key: 'normalSaleQty',
      header: 'ขายออก-ปกติ (ชิ้น)',
      getValue: (it) => it.normalSaleQty,
    },
    {
      key: 'promoSaleQty',
      header: 'ขายออก-โปรโมชั่น (ชิ้น)',
      getValue: (it) => it.promoSaleQty,
    },
    {
      key: 'withdrawQty',
      header: 'เบิกออก (ชิ้น)',
      getValue: (it) => it.withdrawQty,
    },
    {
      key: 'transferOutQty',
      header: 'โยกออก (ชิ้น)',
      getValue: (it) => it.transferOutQty,
    },
    {
      key: 'writeOffQty',
      header: 'โล๊ะสินค้า (ชิ้น)',
      getValue: (it) => it.writeOffQty,
    },
    {
      key: 'returnQty',
      header: 'คืนสินค้า (ชิ้น)',
      getValue: (it) => it.returnQty,
    },
    {
      key: 'netStockQty',
      header: 'คงเหลือสิ้นเดือน (ชิ้น)',
      getValue: (it) => it.netStockQty,
    },
    {
      key: 'unitPrice',
      header: 'ราคาต่อหน่วย (บาท)',
      getValue: (it) => it.unitPrice,
    },
    {
      key: 'inventoryValue',
      header: 'มูลค่าสินค้าคงคลัง (บาท)',
      getValue: (it) => it.inventoryValue,
    },
  ];

  const activeDefs = visibleColumns
    ? columnDefs.filter((c) => visibleColumns.includes(c.key))
    : columnDefs.filter(
        (c) =>
          c.key !== 'transferInQty' &&
          c.key !== 'transferOutQty' &&
          c.key !== 'writeOffQty'
      );

  const headers = [
    'ชื่อสินค้า',
    ...activeDefs.map((c) => c.header),
    ...(visibleColumns ? [] : ['จำนวน Transaction']),
  ];

  const rows = items.map((it) =>
    [
      it.productName,
      ...activeDefs.map((c) => c.getValue(it)),
      ...(visibleColumns ? [] : [it.transactionCount]),
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv(
    [headers.join(','), ...rows].join('\n'),
    `monthly-product-report-${monthLabel}.csv`
  );
}

export function exportMonthlyDailyReportToCsv(
  rowsData: MonthlyDailyRow[],
  monthLabel: string
) {
  const headers = [
    'วันที่',
    'ยอดยกมา (ชิ้น)',
    'รับเข้า (ชิ้น)',
    'ขายออก-ปกติ (ชิ้น)',
    'ขายออก-โปรโมชั่น (ชิ้น)',
    'เบิกออก (ชิ้น)',
    'คืนสินค้า (ชิ้น)',
    'คงเหลือสิ้นวัน (ชิ้น)',
    'ยอดขายรวม (บาท)',
    'จำนวน Transaction',
  ];

  const rows = rowsData.map((r) =>
    [
      r.dateKey,
      r.openingQty,
      r.stockInQty,
      r.normalSaleQty,
      r.promoSaleQty,
      r.withdrawQty,
      r.returnQty,
      r.closingQty,
      r.totalSalesAmount,
      r.txCount,
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv(
    [headers.join(','), ...rows].join('\n'),
    `monthly-daily-report-${monthLabel}.csv`
  );
}

export function exportStockCountsToCsv(
  records: StockCountRecord[],
  filename = 'stock-counts.csv'
) {
  const headers = [
    'รหัสตรวจนับ',
    'วันที่ตรวจนับ',
    'ชื่อสินค้า',
    'ประเภทสินค้า',
    'คงคลังตั้งต้น',
    'นับได้จริง',
    'ผลต่าง',
    'หมายเหตุ',
    'ร้านค้า',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      r.countDate,
      r.productName,
      r.category,
      r.systemQty,
      r.actualQty,
      r.variance,
      r.note,
      r.storeName,
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv([headers.join(','), ...rows].join('\n'), filename);
}

export function exportMonthlyDailyMatrixToCsv(
  matrix: MonthlyDailyProductMatrix,
  monthLabel: string,
  metricLabel: DailyMatrixTransactionOption
) {
  const includeCarryOver = metricLabel === 'รับเข้า';
  const includeCarryOverInTotal = metricLabel === 'รับเข้า';
  const isStockSnapshot = metricLabel === 'หลังนับสต็อกรายวัน';
  const totalColHeader = isStockSnapshot
    ? 'รวมผลต่างในเดือน'
    : includeCarryOverInTotal
      ? 'รวมทั้งเดือน (รวมยกมา)'
      : 'รวมทั้งเดือน';
  const displayName = isStockSnapshot
    ? 'การบันทึก รายการ หลัง นับ stock ของทุกวัน'
    : metricLabel;

  const headers = [
    'ชื่อสินค้า',
    'ประเภทสินค้า',
    ...(includeCarryOver ? ['ยอดยกมา'] : []),
    ...matrix.days.map((d) => `วันที่ ${d}`),
    totalColHeader,
  ];

  const rows = matrix.rows.map((r) => {
    const dayCells = r.dayValues.map((v, i) =>
      isStockSnapshot && r.dayHasEntry && !r.dayHasEntry[i] ? '' : v
    );
    const totalCell =
      isStockSnapshot && r.hasRowTotal === false ? '' : r.rowTotal;

    return [
      r.productName,
      r.category,
      ...(includeCarryOver ? [r.carryOverQty] : []),
      ...dayCells,
      totalCell,
    ]
      .map(escapeCsv)
      .join(',');
  });

  downloadCsv(
    [headers.join(','), ...rows].join('\n'),
    `daily-matrix-${monthLabel}-${displayName}.csv`
  );
}

export function exportOpeningStocksToCsv(
  records: OpeningStockRecord[],
  filename = 'opening-stocks.csv'
) {
  const headers = [
    'รหัสยอดยกมา',
    'วันที่ตั้งต้น',
    'ชื่อสินค้า',
    'ประเภทสินค้า',
    'จำนวนยอดยกมา',
    'หมายเหตุ',
    'ร้านค้า',
  ];

  const rows = records.map((r) =>
    [
      r.id,
      r.effectiveDate,
      r.productName,
      r.category,
      r.quantity,
      r.note,
      r.storeName,
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv([headers.join(','), ...rows].join('\n'), filename);
}

export function exportUnpaidBillsToCsv(
  bills: UnpaidBillRecord[],
  filename = 'unpaid-bills.csv'
) {
  const headers = [
    'รหัสบิล',
    'วันที่บิล',
    'ชื่อลูกค้า',
    'รายการสินค้า',
    'ประเภทสินค้า',
    'จำนวน (ชิ้น)',
    'สถานะ',
    'วันที่รับชำระ',
    'หมายเหตุ',
    'ร้านค้า',
  ];

  const rows = bills.map((b) =>
    [
      b.id,
      b.billDate,
      b.customerName,
      b.productName,
      b.category,
      b.quantity,
      b.status,
      b.paidDate || '',
      b.note,
      b.storeName,
    ]
      .map(escapeCsv)
      .join(',')
  );

  downloadCsv([headers.join(','), ...rows].join('\n'), filename);
}
