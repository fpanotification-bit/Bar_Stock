export type TransactionType =
  | 'รับเข้า'
  | 'ขายออก-ปกติ'
  | 'ขายออก-โปรโมชั่น'
  | 'เบิกออก'
  | 'คืนสินค้า'
  | 'โยกสินค้าเข้า'
  | 'โยกสินค้าออก'
  | 'โล๊ะสินค้า';

export const BASE_TRANSACTION_TYPES: TransactionType[] = [
  'รับเข้า',
  'ขายออก-ปกติ',
  'ขายออก-โปรโมชั่น',
  'เบิกออก',
  'คืนสินค้า',
];

export const EXTENDED_TRANSACTION_TYPES: TransactionType[] = [
  'รับเข้า',
  'ขายออก-ปกติ',
  'ขายออก-โปรโมชั่น',
  'เบิกออก',
  'คืนสินค้า',
  'โยกสินค้าเข้า',
  'โยกสินค้าออก',
  'โล๊ะสินค้า',
];

export const TRANSACTION_TYPES: TransactionType[] = EXTENDED_TRANSACTION_TYPES;

export type StoreSlotId = 'store1' | 'store2' | 'store3';
export type StoreFilterId = StoreSlotId | 'all';

export type StoreNames = Record<StoreSlotId, string>;

export interface SaleRecord {
  id: string;
  rowIndex?: number; // 1-based row index in Google Sheet
  date: string; // YYYY-MM-DDTHH:mm
  productCategory: string; // ประเภทสินค้า
  productName: string; // ชื่อสินค้า
  quantity: number; // จำนวน
  unitPrice: number; // ราคาต่อหน่วย
  totalAmount: number; // ยอดรวม
  saleType: string; // รับเข้า | ขายออก-ปกติ | ขายออก-โปรโมชั่น | เบิกออก | คืนสินค้า | โยกสินค้าเข้า | โยกสินค้าออก | โล๊ะสินค้า
  storeName: string; // ร้านค้า (Store)
  note?: string; // หมายเหตุ (เช่น โอนมาจาก/ไปยังร้านใด)
}

export type UnpaidBillStatus = 'ค้างจ่าย' | 'ชำระแล้ว';

export interface UnpaidBillRecord {
  id: string;
  rowIndex?: number;
  billDate: string; // YYYY-MM-DD
  customerName: string; // ชื่อลูกค้า / ผู้ค้างจ่าย
  productName: string; // รายการสินค้า / รายละเอียดบิล
  category: string; // ประเภทสินค้า
  quantity: number; // จำนวน (ชิ้น)
  amount: number; // ยอดเงินค้างจ่าย (บาท)
  status: UnpaidBillStatus; // ค้างจ่าย | ชำระแล้ว
  paidDate?: string; // วันที่รับชำระ (YYYY-MM-DD)
  note: string; // หมายเหตุ
  storeName: string; // ร้านค้า (Store)
}

export interface ProductItem {
  id: string; // internal lookup key
  rowIndex?: number; // 1-based row index in Google Sheet
  name: string; // ชื่อสินค้า
  category: string; // ประเภทสินค้า
  unitPrice: number; // ราคา
  storeName: string; // ร้านค้า (Store)
  minStockQty?: number; // จำนวนสินค้าต่ำสุด (ROP)
}

export interface OpeningStockRecord {
  id: string;
  rowIndex?: number;
  effectiveDate: string; // YYYY-MM-DD
  productName: string;
  category: string;
  quantity: number; // จำนวนยอดยกมาตั้งต้น
  note: string;
  storeName: string; // ร้านค้า (Store)
}

export interface StockCountRecord {
  id: string;
  rowIndex?: number;
  countDate: string; // YYYY-MM-DD
  productName: string;
  category: string;
  systemQty: number; // คงคลังตั้งต้น ณ วันนั้นๆ
  actualQty: number; // จำนวนที่ตรวจนับจริง
  variance: number; // ผลต่าง (actualQty - systemQty)
  note: string;
  storeName: string; // ร้านค้า (Store)
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount?: number;
  protectedRangeIds?: number[];
  hasStrictProtection?: boolean;
  hasWarningProtection?: boolean;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  locale?: string;
  sheets: SheetTabInfo[];
}

export type DateRangeFilter = 'today' | '7d' | 'month' | 'all';

export type WorkspaceView =
  | 'overview'
  | 'ledger'
  | 'unpaid'
  | 'products'
  | 'opening'
  | 'monthly'
  | 'stockcount'
  | 'sheets';

export interface ConfirmationState {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  variant: 'danger' | 'primary';
  onConfirm: () => Promise<void> | void;
}
