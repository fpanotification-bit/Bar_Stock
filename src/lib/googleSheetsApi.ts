import {
  OpeningStockRecord,
  ProductItem,
  SaleRecord,
  SpreadsheetMetadata,
  StockCountRecord,
  UnpaidBillRecord,
  UnpaidBillStatus,
} from '../types/sales';

export const STORE_COLUMN_HEADER = 'ร้านค้า (Store)';
export const PRODUCT_MIN_STOCK_HEADER = 'จำนวนต่ำสุด (ROP)';

export const SALES_SHEET_HEADERS = [
  'รหัสรายการ',
  'วันที่/เวลา',
  'ประเภทสินค้า',
  'รายละเอียดสินค้า',
  'จำนวน',
  'ราคาต่อหน่วย',
  'ยอดรวม',
  'ประเภทการขาย',
  STORE_COLUMN_HEADER,
  'หมายเหตุ',
];

export const PRODUCTS_SHEET_TITLE = 'สินค้า';
export const PRODUCTS_SHEET_HEADERS = [
  'ชื่อสินค้า',
  'ประเภทสินค้า',
  'ราคา',
  STORE_COLUMN_HEADER,
  PRODUCT_MIN_STOCK_HEADER,
];

export const STOCK_COUNT_SHEET_TITLE = 'ตรวจนับสต็อก';
export const STOCK_COUNT_SHEET_HEADERS = [
  'รหัสตรวจนับ',
  'วันที่ตรวจนับ',
  'ชื่อสินค้า',
  'ประเภทสินค้า',
  'คงคลังตั้งต้น',
  'นับได้จริง',
  'ผลต่าง',
  'หมายเหตุ',
  STORE_COLUMN_HEADER,
];

export const OPENING_STOCK_SHEET_TITLE = 'ยอดยกมา';
export const OPENING_STOCK_SHEET_HEADERS = [
  'รหัสยอดยกมา',
  'วันที่ตั้งต้น',
  'ชื่อสินค้า',
  'ประเภทสินค้า',
  'จำนวนยอดยกมา',
  'หมายเหตุ',
  STORE_COLUMN_HEADER,
];

export const SALES_DEFAULT_SHEET_TITLE = 'รายการขาย';

export const UNPAID_BILLS_SHEET_TITLE = 'บิลค้างจ่าย';
export const UNPAID_BILLS_SHEET_HEADERS = [
  'รหัสบิล',
  'วันที่บิล',
  'ชื่อลูกค้า',
  'รายการสินค้า',
  'ประเภทสินค้า',
  'จำนวน',
  'ยอดเงิน',
  'สถานะ',
  'วันที่รับชำระ',
  'หมายเหตุ',
  STORE_COLUMN_HEADER,
];

export const SYSTEM_NON_SALES_TABS = [
  PRODUCTS_SHEET_TITLE,
  STOCK_COUNT_SHEET_TITLE,
  OPENING_STOCK_SHEET_TITLE,
  UNPAID_BILLS_SHEET_TITLE,
];

const SYSTEM_NON_SALES_TAB_SET = new Set(
  SYSTEM_NON_SALES_TABS.map((t) => t.trim().toLowerCase())
);

export function isSystemNonSalesTab(title?: string | null): boolean {
  if (!title) return false;
  return SYSTEM_NON_SALES_TAB_SET.has(title.trim().toLowerCase());
}

export function resolveSafeSalesTabTitle(
  sheets: { title: string }[],
  preferredTitle?: string | null
): string | null {
  if (
    preferredTitle &&
    !isSystemNonSalesTab(preferredTitle) &&
    sheets.some((s) => s.title === preferredTitle)
  ) {
    return preferredTitle;
  }
  const defaultTab = sheets.find((s) => s.title === SALES_DEFAULT_SHEET_TITLE);
  if (defaultTab) {
    return defaultTab.title;
  }
  const firstSalesTab = sheets.find((s) => !isSystemNonSalesTab(s.title));
  return firstSalesTab ? firstSalesTab.title : null;
}

export class AuthExpiredError extends Error {
  constructor(
    message = 'สิทธิ์การใช้งานหมดอายุ กรุณาเข้าสู่ระบบด้วย Google ใหม่อีกครั้ง'
  ) {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

async function handleSheetsResponse(res: Response) {
  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const apiMessage = data?.error?.message || `HTTP ${res.status}`;
    const isInsufficientScope =
      res.status === 403 &&
      (apiMessage.toLowerCase().includes('insufficient authentication scopes') ||
        apiMessage.toLowerCase().includes('insufficient_scope') ||
        JSON.stringify(data?.error || '').includes(
          'ACCESS_TOKEN_SCOPE_INSUFFICIENT'
        ));

    if (isInsufficientScope) {
      throw new AuthExpiredError(
        'บัญชีที่เข้าสู่ระบบยังไม่ได้อนุญาตสิทธิ์ Google Sheets กรุณากด "Sign in with Google" เพื่ออนุญาตสิทธิ์เข้าถึงสเปรดชีต'
      );
    }
    if (res.status === 403) {
      throw new Error(`ไม่มีสิทธิ์เข้าถึงสเปรดชีตนี้ (${apiMessage})`);
    }
    if (res.status === 404) {
      throw new Error(
        'ไม่พบสเปรดชีตหรือแท็บที่ระบุ กรุณาตรวจสอบลิงก์หรือรหัสสเปรดชีต'
      );
    }
    throw new Error(`เกิดข้อผิดพลาดจาก Google Sheets: ${apiMessage}`);
  }
  return data;
}

export function formatSheetRange(sheetTitle: string, a1Range: string): string {
  const escaped = sheetTitle.replace(/'/g, "''");
  return `'${escaped}'!${a1Range}`;
}

export function findTabByTitle<T extends { title: string }>(
  sheets: T[],
  targetTitle: string
): T | undefined {
  const exact = sheets.find((s) => s.title === targetTitle);
  if (exact) return exact;
  const normalized = targetTitle.trim().toLowerCase();
  return sheets.find((s) => s.title.trim().toLowerCase() === normalized);
}

function findHeaderColumnIndex(
  headerRow: string[],
  keywords: string[],
  fallbackIndex: number
): number {
  const normalizedHeaders = headerRow.map((cell) =>
    String(cell || '').trim().toLowerCase()
  );
  for (const kw of keywords) {
    const idx = normalizedHeaders.findIndex((h) => h.includes(kw));
    if (idx >= 0) return idx;
  }
  return fallbackIndex;
}

function rowHasStoreHeader(row: string[]): boolean {
  return row.some((cell) => {
    const val = String(cell || '').toLowerCase();
    return val.includes('ร้านค้า') || val.includes('store');
  });
}

export async function createSalesSpreadsheet(
  accessToken: string,
  title = 'บันทึกการขาย (Sales Ledger)'
): Promise<{ metadata: SpreadsheetMetadata; defaultSheetTitle: string }> {
  const defaultSheetTitle = SALES_DEFAULT_SHEET_TITLE;

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title,
        locale: 'th_TH',
      },
      sheets: [
        {
          properties: {
            sheetId: 0,
            title: defaultSheetTitle,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            sheetId: 1,
            title: PRODUCTS_SHEET_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            sheetId: 2,
            title: STOCK_COUNT_SHEET_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            sheetId: 3,
            title: OPENING_STOCK_SHEET_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
        {
          properties: {
            sheetId: 4,
            title: UNPAID_BILLS_SHEET_TITLE,
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  const created = await handleSheetsResponse(createRes);
  const spreadsheetId: string = created.spreadsheetId;

  await initializeSheetHeaders(accessToken, spreadsheetId, defaultSheetTitle);
  await initializeProductHeaders(
    accessToken,
    spreadsheetId,
    PRODUCTS_SHEET_TITLE
  );
  await initializeStockCountHeaders(
    accessToken,
    spreadsheetId,
    STOCK_COUNT_SHEET_TITLE
  );
  await initializeOpeningStockHeaders(
    accessToken,
    spreadsheetId,
    OPENING_STOCK_SHEET_TITLE
  );
  await initializeUnpaidBillsHeaders(
    accessToken,
    spreadsheetId,
    UNPAID_BILLS_SHEET_TITLE
  );

  const metadata: SpreadsheetMetadata = {
    spreadsheetId,
    title: created.properties?.title || title,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    locale: created.properties?.locale || 'th_TH',
    sheets: (created.sheets || []).map(
      (s: {
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: { rowCount?: number };
        };
      }) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || defaultSheetTitle,
        rowCount: s.properties?.gridProperties?.rowCount,
      })
    ),
  };

  return { metadata, defaultSheetTitle };
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,properties(title,locale),spreadsheetUrl,sheets(properties(sheetId,title,gridProperties),protectedRanges(protectedRangeId,warningOnly))`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'สเปรดชีตไม่มีชื่อ',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    locale: data.properties?.locale,
    sheets: (data.sheets || []).map(
      (s: {
        properties?: {
          sheetId?: number;
          title?: string;
          gridProperties?: { rowCount?: number };
        };
        protectedRanges?: {
          protectedRangeId?: number;
          warningOnly?: boolean;
        }[];
      }) => {
        const ranges = s.protectedRanges || [];
        const protectedRangeIds = ranges
          .map((pr) => pr.protectedRangeId)
          .filter((id): id is number => typeof id === 'number');
        const hasStrictProtection = ranges.some((pr) => pr.warningOnly === false);
        const hasWarningProtection = ranges.some((pr) => pr.warningOnly === true);
        return {
          sheetId: s.properties?.sheetId ?? 0,
          title: s.properties?.title || 'Sheet',
          rowCount: s.properties?.gridProperties?.rowCount,
          protectedRangeIds,
          hasStrictProtection,
          hasWarningProtection,
        };
      }
    ),
  };
}

export async function ensureSalesSheetExists(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  preferredTitle = SALES_DEFAULT_SHEET_TITLE
): Promise<{ metadata: SpreadsheetMetadata; salesSheetTitle: string }> {
  const safeExisting = resolveSafeSalesTabTitle(metadata.sheets, preferredTitle);
  if (safeExisting) {
    return { metadata, salesSheetTitle: safeExisting };
  }

  const targetTitle = SALES_DEFAULT_SHEET_TITLE;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: targetTitle,
                index: 0,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
  await initializeSheetHeaders(accessToken, metadata.spreadsheetId, targetTitle);
  const updatedMeta = await getSpreadsheetMetadata(
    accessToken,
    metadata.spreadsheetId
  );
  return { metadata: updatedMeta, salesSheetTitle: targetTitle };
}

export async function initializeSheetHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<void> {
  if (isSystemNonSalesTab(sheetTitle)) {
    throw new Error(
      `แท็บ "${sheetTitle}" เป็นแท็บระบบเฉพาะ ไม่สามารถใช้เป็นแท็บรายการขายได้`
    );
  }
  const range = formatSheetRange(sheetTitle, 'A1:J1');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [SALES_SHEET_HEADERS],
      }),
    }
  );

  await handleSheetsResponse(res);
}

function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[฿,\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeDateString(raw: unknown, locale?: string): string {
  const str = String(raw || '').trim();
  if (!str) {
    return new Date().toISOString().slice(0, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
    return str;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(str)) {
    return str.slice(0, 16);
  }
  if (/^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/.test(str)) {
    const match = str.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{1,2}):(\d{2})/);
    if (match) {
      return `${match[1]}T${match[2].padStart(2, '0')}:${match[3]}`;
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return `${str}T09:00`;
  }

  // Handle D/M/YYYY or M/D/YYYY based on spreadsheet locale (plus Thai Buddhist Era >= 2400)
  const slashMatch = str.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/
  );
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let day = first;
    let month = second;
    let year = Number(slashMatch[3]);
    const hour = slashMatch[4] ? Number(slashMatch[4]) : 9;
    const minute = slashMatch[5] ? Number(slashMatch[5]) : 0;

    if (year >= 2400) {
      year -= 543;
    }

    const isUsLocale = /^en[-_]us\b/i.test(String(locale || '').trim());
    if (isUsLocale) {
      if (first <= 12 && second <= 31) {
        month = first;
        day = second;
      }
    } else if (second > 12 && first <= 12) {
      day = second;
      month = first;
    }

    const pad = (n: number) => String(n).padStart(2, '0');
    return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const pad = (n: number) => String(n).padStart(2, '0');
    let year = parsed.getFullYear();
    if (year >= 2400) {
      year -= 543;
    }
    return `${year}-${pad(parsed.getMonth() + 1)}-${pad(
      parsed.getDate()
    )}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
  }
  return str;
}

export async function fetchSalesFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  locale?: string
): Promise<{
  records: SaleRecord[];
  hasHeaders: boolean;
  hasStoreHeader: boolean;
}> {
  if (isSystemNonSalesTab(sheetTitle)) {
    return { records: [], hasHeaders: false, hasStoreHeader: false };
  }

  const range = formatSheetRange(sheetTitle, 'A1:J5000');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  const rows: string[][] = data.values || [];

  if (rows.length === 0) {
    return { records: [], hasHeaders: false, hasStoreHeader: false };
  }

  const firstRow = rows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();

  // Guard against misreading an Opening Stock / Stock Count / Product / Unpaid Bills sheet as Sales
  const isNonSalesHeader =
    firstRowJoined.includes('รหัสยอดยกมา') ||
    firstRowJoined.includes('จำนวนยอดยกมา') ||
    firstRowJoined.includes('วันที่ตั้งต้น') ||
    firstRowJoined.includes('รหัสตรวจนับ') ||
    firstRowJoined.includes('วันที่ตรวจนับ') ||
    firstRowJoined.includes('รหัสบิล') ||
    (firstRowJoined.includes('ชื่อสินค้า') &&
      firstRowJoined.includes('ราคา') &&
      !firstRowJoined.includes('รหัสรายการ') &&
      !firstRowJoined.includes('ประเภทการขาย'));

  if (isNonSalesHeader) {
    return { records: [], hasHeaders: false, hasStoreHeader: false };
  }

  const hasHeaders =
    firstRowJoined.includes('ประเภทสินค้า') ||
    firstRowJoined.includes('รหัส') ||
    firstRowJoined.includes('วันที่') ||
    firstRowJoined.includes('รายละเอียดสินค้า') ||
    firstRowJoined.includes('ประเภทการขาย') ||
    firstRowJoined.includes('category') ||
    firstRowJoined.includes('date') ||
    firstRowJoined.includes('price');

  const idIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['รหัสรายการ', 'รหัส', 'id'], 0)
    : 0;
  const dateIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['วันที่', 'date'], 1)
    : 1;
  const catIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['ประเภทสินค้า', 'หมวด', 'category'], 2)
    : 2;
  const nameIdx = hasHeaders
    ? findHeaderColumnIndex(
        firstRow,
        ['รายละเอียดสินค้า', 'ชื่อสินค้า', 'สินค้า', 'product', 'item'],
        3
      )
    : 3;
  const qtyIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['จำนวน', 'qty', 'quantity'], 4)
    : 4;
  const priceIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['ราคาต่อหน่วย', 'ราคา', 'price'], 5)
    : 5;
  const totalIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['ยอดรวม', 'รวม', 'total', 'amount'], 6)
    : 6;
  const typeIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['ประเภทการขาย', 'ช่องทาง', 'type'], 7)
    : 7;
  const storeIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['ร้านค้า', 'store'], 8)
    : 8;
  const noteIdx = hasHeaders
    ? findHeaderColumnIndex(firstRow, ['หมายเหตุ', 'note'], 9)
    : 9;

  const hasStoreHeader = hasHeaders && rowHasStoreHeader(firstRow);
  const startIndex = hasHeaders ? 1 : 0;
  const records: SaleRecord[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const id = String(row[idIdx] || `ROW-${i + 1}`).trim();
    const idUpper = id.toUpperCase();
    if (
      idUpper.startsWith('OP-') ||
      idUpper.startsWith('SC-') ||
      idUpper.startsWith('UB-')
    ) {
      continue;
    }

    const date = normalizeDateString(row[dateIdx], locale);
    const productCategory = String(row[catIdx] || 'ไม่ระบุประเภท').trim();
    const productName = String(row[nameIdx] || '').trim();
    const quantity = Math.max(0, parseNumber(row[qtyIdx]));
    const unitPrice = Math.max(0, parseNumber(row[priceIdx]));
    const rawTotal = parseNumber(row[totalIdx]);
    const totalAmount = rawTotal > 0 ? rawTotal : quantity * unitPrice;
    const saleType = String(row[typeIdx] || 'ขายออก-ปกติ').trim();
    const storeName = String(row[storeIdx] || '').trim();
    const note = String(row[noteIdx] || '').trim();

    records.push({
      id,
      rowIndex: i + 1,
      date,
      productCategory,
      productName,
      quantity,
      unitPrice,
      totalAmount,
      saleType,
      storeName,
      note,
    });
  }

  return { records, hasHeaders, hasStoreHeader };
}

function toSheetRow(record: SaleRecord): (string | number)[] {
  const formattedDate = record.date.replace('T', ' ');
  return [
    record.id,
    formattedDate,
    record.productCategory,
    record.productName,
    record.quantity,
    record.unitPrice,
    record.totalAmount,
    record.saleType,
    record.storeName,
    record.note || '',
  ];
}

export async function appendSaleToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  record: SaleRecord
): Promise<void> {
  if (isSystemNonSalesTab(sheetTitle)) {
    throw new Error(
      `ไม่สามารถบันทึกรายการขายลงในแท็บ "${sheetTitle}" ได้ กรุณาใช้แท็บรายการขาย`
    );
  }
  const range = formatSheetRange(sheetTitle, 'A:J');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [toSheetRow(record)],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function updateSaleInSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  rowIndex: number,
  record: SaleRecord
): Promise<void> {
  if (isSystemNonSalesTab(sheetTitle)) {
    throw new Error(
      `ไม่สามารถแก้ไขรายการขายในแท็บ "${sheetTitle}" ได้ กรุณาใช้แท็บรายการขาย`
    );
  }
  const range = formatSheetRange(sheetTitle, `A${rowIndex}:J${rowIndex}`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [toSheetRow(record)],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function appendSalesBatchToSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  records: SaleRecord[]
): Promise<void> {
  if (records.length === 0) return;
  if (isSystemNonSalesTab(sheetTitle)) {
    throw new Error(
      `ไม่สามารถบันทึกรายการขายลงในแท็บ "${sheetTitle}" ได้ กรุณาใช้แท็บรายการขาย`
    );
  }
  const range = formatSheetRange(sheetTitle, 'A:J');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: records.map(toSheetRow),
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function deleteSaleFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex: rowIndex - 1,
                endIndex: rowIndex,
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
}

// --- Product Catalog Sheets API ---

export async function initializeProductHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle = PRODUCTS_SHEET_TITLE
): Promise<void> {
  const range = formatSheetRange(sheetTitle, 'A1:E1');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [PRODUCTS_SHEET_HEADERS],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function ensureProductsSheetExists(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const existing = findTabByTitle(metadata.sheets, PRODUCTS_SHEET_TITLE);
  if (existing) {
    return metadata;
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: PRODUCTS_SHEET_TITLE,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
  await initializeProductHeaders(
    accessToken,
    metadata.spreadsheetId,
    PRODUCTS_SHEET_TITLE
  );

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

function colIndexToLetter(colIdx: number): string {
  let n = colIdx;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result || 'A';
}

export async function fetchProductsFromSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<{
  products: ProductItem[];
  sheetExists: boolean;
  hasStoreHeader: boolean;
  isLegacyIdFormat: boolean;
  hasMinStockHeader: boolean;
  minStockColIndex: number;
}> {
  const tab = findTabByTitle(metadata.sheets, PRODUCTS_SHEET_TITLE);
  if (!tab) {
    return {
      products: [],
      sheetExists: false,
      hasStoreHeader: true,
      isLegacyIdFormat: false,
      hasMinStockHeader: true,
      minStockColIndex: 4,
    };
  }

  const range = formatSheetRange(tab.title, 'A1:G2000');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  const rows: string[][] = data.values || [];
  if (rows.length === 0) {
    return {
      products: [],
      sheetExists: true,
      hasStoreHeader: false,
      isLegacyIdFormat: false,
      hasMinStockHeader: false,
      minStockColIndex: 4,
    };
  }

  const firstRow = rows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('ชื่อสินค้า') ||
    firstRowJoined.includes('รหัสสินค้า') ||
    firstRowJoined.includes('ประเภทสินค้า') ||
    firstRowJoined.includes('รายการสินค้า') ||
    firstRowJoined.includes('product');
  const isLegacyIdFormat = String(firstRow[0] || '').includes('รหัส');
  const hasStoreHeader = hasHeader && rowHasStoreHeader(firstRow);

  const defaultNameIdx = isLegacyIdFormat ? 1 : 0;
  const defaultCatIdx = isLegacyIdFormat ? 2 : 1;
  const defaultPriceIdx = isLegacyIdFormat ? 3 : 2;
  const defaultStoreIdx = isLegacyIdFormat ? 4 : 3;
  const fallbackMinStockIdx = isLegacyIdFormat ? 5 : 4;

  const idIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['รหัสสินค้า', 'รหัส', 'sku', 'id'], 0)
    : 0;
  const nameIdx = hasHeader
    ? findHeaderColumnIndex(
        firstRow,
        ['ชื่อสินค้า', 'รายละเอียดสินค้า', 'รายการสินค้า', 'product', 'name'],
        defaultNameIdx
      )
    : defaultNameIdx;
  const catIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['ประเภทสินค้า', 'หมวด', 'category'], defaultCatIdx)
    : defaultCatIdx;
  const priceIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['ราคา', 'price'], defaultPriceIdx)
    : defaultPriceIdx;
  const storeIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['ร้านค้า', 'store'], defaultStoreIdx)
    : defaultStoreIdx;
  const minStockIdx = hasHeader
    ? findHeaderColumnIndex(
        firstRow,
        ['จำนวนต่ำสุด', 'ขั้นต่ำ', 'ต่ำสุด', 'จุดสั่งซื้อ', 'rop', 'min'],
        -1
      )
    : -1;
  const hasMinStockHeader = minStockIdx >= 0;
  const minStockColIndex = hasMinStockHeader ? minStockIdx : fallbackMinStockIdx;

  const startIndex = hasHeader ? 1 : 0;
  const products: ProductItem[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const id = isLegacyIdFormat
      ? String(row[idIdx] || `PD-${i + 1}`).trim()
      : `PD-${i + 1}`;
    const name = String(row[nameIdx] || '').trim();
    const category = String(row[catIdx] || 'ไม่ระบุประเภท').trim();
    const unitPrice = Math.max(0, parseNumber(row[priceIdx]));
    const storeName = String(row[storeIdx] || '').trim();
    let minStockQty: number | undefined;
    if (minStockIdx >= 0) {
      const rawMin = String(row[minStockIdx] ?? '').trim();
      if (rawMin !== '') {
        const parsedMin = parseNumber(rawMin);
        if (Number.isFinite(parsedMin) && parsedMin >= 0) {
          minStockQty = Math.floor(parsedMin);
        }
      }
    }
    if (!name) continue;
    products.push({
      id,
      rowIndex: i + 1,
      name,
      category,
      unitPrice,
      storeName,
      minStockQty,
    });
  }

  return {
    products,
    sheetExists: true,
    hasStoreHeader,
    isLegacyIdFormat,
    hasMinStockHeader,
    minStockColIndex,
  };
}

function toProductRow(product: ProductItem): (string | number)[] {
  return [
    product.name,
    product.category,
    product.unitPrice,
    product.storeName,
    product.minStockQty !== undefined ? product.minStockQty : '',
  ];
}

export async function appendProductToSheet(
  accessToken: string,
  spreadsheetId: string,
  product: ProductItem,
  isLegacyIdFormat = false
): Promise<void> {
  const range = isLegacyIdFormat
    ? formatSheetRange(PRODUCTS_SHEET_TITLE, 'A:F')
    : formatSheetRange(PRODUCTS_SHEET_TITLE, 'A:E');
  const values = isLegacyIdFormat
    ? [
        [
          product.id,
          product.name,
          product.category,
          product.unitPrice,
          product.storeName,
          product.minStockQty !== undefined ? product.minStockQty : '',
        ],
      ]
    : [toProductRow(product)];

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function appendProductsBatchToSheet(
  accessToken: string,
  spreadsheetId: string,
  products: ProductItem[],
  isLegacyIdFormat = false
): Promise<void> {
  if (products.length === 0) return;
  const range = isLegacyIdFormat
    ? formatSheetRange(PRODUCTS_SHEET_TITLE, 'A:F')
    : formatSheetRange(PRODUCTS_SHEET_TITLE, 'A:E');
  const values = products.map((product) =>
    isLegacyIdFormat
      ? [
          product.id,
          product.name,
          product.category,
          product.unitPrice,
          product.storeName,
          product.minStockQty !== undefined ? product.minStockQty : '',
        ]
      : toProductRow(product)
  );

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function updateProductInSheet(
  accessToken: string,
  spreadsheetId: string,
  rowIndex: number,
  product: ProductItem,
  isLegacyIdFormat = false
): Promise<void> {
  const range = isLegacyIdFormat
    ? formatSheetRange(PRODUCTS_SHEET_TITLE, `A${rowIndex}:F${rowIndex}`)
    : formatSheetRange(PRODUCTS_SHEET_TITLE, `A${rowIndex}:E${rowIndex}`);
  const values = isLegacyIdFormat
    ? [
        [
          product.id,
          product.name,
          product.category,
          product.unitPrice,
          product.storeName,
          product.minStockQty !== undefined ? product.minStockQty : '',
        ],
      ]
    : [toProductRow(product)];

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function updateProductsMinStockBatchInSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  updates: { product: ProductItem; minStockQty: number | undefined }[],
  minStockColIndex = 4,
  ensureHeader = false
): Promise<void> {
  if (updates.length === 0) return;
  const tabTitle =
    findTabByTitle(metadata.sheets, PRODUCTS_SHEET_TITLE)?.title ||
    PRODUCTS_SHEET_TITLE;
  const colLetter = colIndexToLetter(minStockColIndex);

  const data: { range: string; values: (string | number)[][] }[] = [];
  if (ensureHeader) {
    data.push({
      range: formatSheetRange(tabTitle, `${colLetter}1:${colLetter}1`),
      values: [[PRODUCT_MIN_STOCK_HEADER]],
    });
  }

  for (const entry of updates) {
    if (!entry.product.rowIndex) continue;
    data.push({
      range: formatSheetRange(
        tabTitle,
        `${colLetter}${entry.product.rowIndex}:${colLetter}${entry.product.rowIndex}`
      ),
      values: [[entry.minStockQty !== undefined ? entry.minStockQty : '']],
    });
  }

  if (data.length === 0) return;

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function deleteProductFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  return deleteSaleFromSheet(accessToken, spreadsheetId, sheetId, rowIndex);
}

// --- Stock Count Sheets API ---

export async function initializeStockCountHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle = STOCK_COUNT_SHEET_TITLE
): Promise<void> {
  const range = formatSheetRange(sheetTitle, 'A1:I1');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [STOCK_COUNT_SHEET_HEADERS],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function ensureStockCountSheetExists(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const existing = findTabByTitle(metadata.sheets, STOCK_COUNT_SHEET_TITLE);
  if (existing) {
    return metadata;
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: STOCK_COUNT_SHEET_TITLE,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
  await initializeStockCountHeaders(
    accessToken,
    metadata.spreadsheetId,
    STOCK_COUNT_SHEET_TITLE
  );

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

export async function fetchStockCountsFromSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<{
  stockCounts: StockCountRecord[];
  sheetExists: boolean;
  hasStoreHeader: boolean;
}> {
  const tab = findTabByTitle(metadata.sheets, STOCK_COUNT_SHEET_TITLE);
  if (!tab) {
    return { stockCounts: [], sheetExists: false, hasStoreHeader: true };
  }

  const range = formatSheetRange(tab.title, 'A1:I5000');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  const rows: string[][] = data.values || [];
  if (rows.length === 0) {
    return { stockCounts: [], sheetExists: true, hasStoreHeader: false };
  }

  const firstRow = rows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('รหัสตรวจนับ') ||
    firstRowJoined.includes('วันที่ตรวจนับ') ||
    firstRowJoined.includes('คงคลังตั้งต้น');
  const hasStoreHeader = hasHeader && rowHasStoreHeader(firstRow);

  const startIndex = hasHeader ? 1 : 0;
  const stockCounts: StockCountRecord[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const id = String(row[0] || `SC-${i + 1}`).trim();
    const rawCountDate = String(row[1] || '').trim();
    const countDate = rawCountDate
      ? normalizeDateString(rawCountDate, metadata.locale).slice(0, 10)
      : '';
    const productName = String(row[2] || '').trim();
    const category = String(row[3] || '').trim();
    const systemQty = parseNumber(row[4]);
    const actualQty = parseNumber(row[5]);
    const variance =
      row[6] !== undefined && String(row[6]).trim() !== ''
        ? parseNumber(row[6])
        : actualQty - systemQty;
    const note = String(row[7] || '').trim();
    const storeName = String(row[8] || '').trim();

    if (!productName && !category) continue;

    stockCounts.push({
      id,
      rowIndex: i + 1,
      countDate,
      productName,
      category,
      systemQty,
      actualQty,
      variance,
      note,
      storeName,
    });
  }

  return { stockCounts, sheetExists: true, hasStoreHeader };
}

function toStockCountRow(rec: StockCountRecord): (string | number)[] {
  return [
    rec.id,
    rec.countDate,
    rec.productName,
    rec.category,
    rec.systemQty,
    rec.actualQty,
    rec.variance,
    rec.note,
    rec.storeName,
  ];
}

export async function appendStockCountsBatchToSheet(
  accessToken: string,
  spreadsheetId: string,
  records: StockCountRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const range = formatSheetRange(STOCK_COUNT_SHEET_TITLE, 'A:I');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: records.map(toStockCountRow),
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function deleteStockCountFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  return deleteSaleFromSheet(accessToken, spreadsheetId, sheetId, rowIndex);
}

// --- Opening Stock (ยอดยกมาตั้งต้น) Sheets API ---

export async function initializeOpeningStockHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle = OPENING_STOCK_SHEET_TITLE
): Promise<void> {
  const range = formatSheetRange(sheetTitle, 'A1:G1');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [OPENING_STOCK_SHEET_HEADERS],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function ensureOpeningStockSheetExists(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const existing = findTabByTitle(metadata.sheets, OPENING_STOCK_SHEET_TITLE);
  if (existing) {
    return metadata;
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: OPENING_STOCK_SHEET_TITLE,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
  await initializeOpeningStockHeaders(
    accessToken,
    metadata.spreadsheetId,
    OPENING_STOCK_SHEET_TITLE
  );

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

export async function fetchOpeningStocksFromSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<{
  openingStocks: OpeningStockRecord[];
  sheetExists: boolean;
  hasStoreHeader: boolean;
}> {
  const tab = findTabByTitle(metadata.sheets, OPENING_STOCK_SHEET_TITLE);
  if (!tab) {
    return { openingStocks: [], sheetExists: false, hasStoreHeader: true };
  }

  const range = formatSheetRange(tab.title, 'A1:G5000');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  const rows: string[][] = data.values || [];
  if (rows.length === 0) {
    return { openingStocks: [], sheetExists: true, hasStoreHeader: false };
  }

  const firstRow = rows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('รหัสยอดยกมา') ||
    firstRowJoined.includes('วันที่ตั้งต้น') ||
    firstRowJoined.includes('จำนวนยอดยกมา') ||
    firstRowJoined.includes('ชื่อสินค้า') ||
    firstRowJoined.includes('ยอดยกมา');
  const hasStoreHeader = hasHeader && rowHasStoreHeader(firstRow);

  const idIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['รหัสยอดยกมา', 'รหัส', 'id'], 0)
    : 0;
  const dateIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['วันที่ตั้งต้น', 'วันที่', 'date'], 1)
    : 1;
  const nameIdx = hasHeader
    ? findHeaderColumnIndex(
        firstRow,
        ['ชื่อสินค้า', 'รายละเอียดสินค้า', 'รายการสินค้า', 'สินค้า', 'product'],
        2
      )
    : 2;
  const catIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['ประเภทสินค้า', 'หมวด', 'category'], 3)
    : 3;
  const qtyIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['จำนวนยอดยกมา', 'จำนวน', 'qty'], 4)
    : 4;
  const noteIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['หมายเหตุ', 'note'], 5)
    : 5;
  const storeIdx = hasHeader
    ? findHeaderColumnIndex(firstRow, ['ร้านค้า', 'store'], 6)
    : 6;

  const startIndex = hasHeader ? 1 : 0;
  const openingStocks: OpeningStockRecord[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const id = String(row[idIdx] || `OP-${i + 1}`).trim();
    const effectiveDate = normalizeDateString(
      row[dateIdx],
      metadata.locale
    ).slice(0, 10);
    const productName = String(row[nameIdx] || '').trim();
    const category = String(row[catIdx] || 'ไม่ระบุประเภท').trim();
    const quantity = parseNumber(row[qtyIdx]);
    const note = String(row[noteIdx] || '').trim();
    const storeName = String(row[storeIdx] || '').trim();

    if (!productName) continue;

    openingStocks.push({
      id,
      rowIndex: i + 1,
      effectiveDate,
      productName,
      category,
      quantity,
      note,
      storeName,
    });
  }

  return { openingStocks, sheetExists: true, hasStoreHeader };
}

function toOpeningStockRow(rec: OpeningStockRecord): (string | number)[] {
  return [
    rec.id,
    rec.effectiveDate,
    rec.productName,
    rec.category,
    rec.quantity,
    rec.note,
    rec.storeName,
  ];
}

export async function appendOpeningStocksBatchToSheet(
  accessToken: string,
  spreadsheetId: string,
  records: OpeningStockRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const range = formatSheetRange(OPENING_STOCK_SHEET_TITLE, 'A:G');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: records.map(toOpeningStockRow),
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function updateOpeningStockInSheet(
  accessToken: string,
  spreadsheetId: string,
  rowIndex: number,
  record: OpeningStockRecord
): Promise<void> {
  const range = formatSheetRange(
    OPENING_STOCK_SHEET_TITLE,
    `A${rowIndex}:G${rowIndex}`
  );
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [toOpeningStockRow(record)],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function deleteOpeningStockFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  return deleteSaleFromSheet(accessToken, spreadsheetId, sheetId, rowIndex);
}

// --- Unpaid Bills (บิลค้างจ่าย) Sheets API ---

export async function initializeUnpaidBillsHeaders(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle = UNPAID_BILLS_SHEET_TITLE
): Promise<void> {
  const range = formatSheetRange(sheetTitle, 'A1:K1');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [UNPAID_BILLS_SHEET_HEADERS],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function ensureUnpaidBillsSheetExists(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const existing = findTabByTitle(metadata.sheets, UNPAID_BILLS_SHEET_TITLE);
  if (existing) {
    return metadata;
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            addSheet: {
              properties: {
                title: UNPAID_BILLS_SHEET_TITLE,
                gridProperties: {
                  frozenRowCount: 1,
                },
              },
            },
          },
        ],
      }),
    }
  );

  await handleSheetsResponse(res);
  await initializeUnpaidBillsHeaders(
    accessToken,
    metadata.spreadsheetId,
    UNPAID_BILLS_SHEET_TITLE
  );

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

export async function fetchUnpaidBillsFromSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<{
  unpaidBills: UnpaidBillRecord[];
  sheetExists: boolean;
  hasStoreHeader: boolean;
}> {
  const tab = findTabByTitle(metadata.sheets, UNPAID_BILLS_SHEET_TITLE);
  if (!tab) {
    return { unpaidBills: [], sheetExists: false, hasStoreHeader: true };
  }

  const range = formatSheetRange(tab.title, 'A1:K5000');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  const data = await handleSheetsResponse(res);
  const rows: string[][] = data.values || [];
  if (rows.length === 0) {
    return { unpaidBills: [], sheetExists: true, hasStoreHeader: false };
  }

  const firstRow = rows[0] || [];
  const firstRowJoined = firstRow.join(' ').toLowerCase();
  const hasHeader =
    firstRowJoined.includes('รหัสบิล') ||
    firstRowJoined.includes('ชื่อลูกค้า') ||
    firstRowJoined.includes('สถานะ');
  const hasStoreHeader = hasHeader && rowHasStoreHeader(firstRow);

  const startIndex = hasHeader ? 1 : 0;
  const unpaidBills: UnpaidBillRecord[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const id = String(row[0] || `UB-${i + 1}`).trim();
    const billDate = normalizeDateString(row[1], metadata.locale).slice(0, 10);
    const customerName = String(row[2] || '').trim();
    const productName = String(row[3] || '').trim();
    const category = String(row[4] || 'ไม่ระบุประเภท').trim();
    const quantity = Math.max(0, parseNumber(row[5]));
    const amount = Math.max(0, parseNumber(row[6]));
    const rawStatus = String(row[7] || 'ค้างจ่าย').trim();
    const status: UnpaidBillStatus =
      rawStatus === 'ชำระแล้ว' ? 'ชำระแล้ว' : 'ค้างจ่าย';
    const rawPaidDate = String(row[8] || '').trim();
    const paidDate = rawPaidDate
      ? normalizeDateString(rawPaidDate, metadata.locale).slice(0, 10)
      : '';
    const note = String(row[9] || '').trim();
    const storeName = String(row[10] || '').trim();

    if (!customerName && !productName && amount === 0) continue;

    unpaidBills.push({
      id,
      rowIndex: i + 1,
      billDate,
      customerName: customerName || 'ไม่ระบุชื่อลูกค้า',
      productName,
      category,
      quantity,
      amount,
      status,
      paidDate,
      note,
      storeName,
    });
  }

  return { unpaidBills, sheetExists: true, hasStoreHeader };
}

function toUnpaidBillRow(rec: UnpaidBillRecord): (string | number)[] {
  return [
    rec.id,
    rec.billDate,
    rec.customerName,
    rec.productName,
    rec.category,
    rec.quantity,
    rec.amount,
    rec.status,
    rec.paidDate || '',
    rec.note,
    rec.storeName,
  ];
}

export async function appendUnpaidBillToSheet(
  accessToken: string,
  spreadsheetId: string,
  record: UnpaidBillRecord
): Promise<void> {
  return appendUnpaidBillsBatchToSheet(accessToken, spreadsheetId, [record]);
}

export async function appendUnpaidBillsBatchToSheet(
  accessToken: string,
  spreadsheetId: string,
  records: UnpaidBillRecord[]
): Promise<void> {
  if (records.length === 0) return;
  const range = formatSheetRange(UNPAID_BILLS_SHEET_TITLE, 'A:K');
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      range
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: records.map(toUnpaidBillRow),
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function updateUnpaidBillInSheet(
  accessToken: string,
  spreadsheetId: string,
  rowIndex: number,
  record: UnpaidBillRecord
): Promise<void> {
  const range = formatSheetRange(
    UNPAID_BILLS_SHEET_TITLE,
    `A${rowIndex}:K${rowIndex}`
  );
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: [toUnpaidBillRow(record)],
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function deleteUnpaidBillFromSheet(
  accessToken: string,
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number
): Promise<void> {
  return deleteSaleFromSheet(accessToken, spreadsheetId, sheetId, rowIndex);
}

// --- Store Column Header Upgrade & Rename Helpers ---

export async function upgradeAllStoreColumnHeaders(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  salesTabTitle: string,
  isLegacyProductIdFormat = false
): Promise<void> {
  const data: { range: string; values: string[][] }[] = [
    {
      range: formatSheetRange(salesTabTitle, 'I1:J1'),
      values: [[STORE_COLUMN_HEADER, 'หมายเหตุ']],
    },
  ];

  const productsTab = findTabByTitle(metadata.sheets, PRODUCTS_SHEET_TITLE);
  if (productsTab) {
    data.push({
      range: isLegacyProductIdFormat
        ? formatSheetRange(productsTab.title, 'E1:E1')
        : formatSheetRange(productsTab.title, 'D1:D1'),
      values: [[STORE_COLUMN_HEADER]],
    });
  }

  const stockCountTab = findTabByTitle(metadata.sheets, STOCK_COUNT_SHEET_TITLE);
  if (stockCountTab) {
    data.push({
      range: formatSheetRange(stockCountTab.title, 'I1:I1'),
      values: [[STORE_COLUMN_HEADER]],
    });
  }

  const openingTab = findTabByTitle(metadata.sheets, OPENING_STOCK_SHEET_TITLE);
  if (openingTab) {
    data.push({
      range: formatSheetRange(openingTab.title, 'G1:G1'),
      values: [[STORE_COLUMN_HEADER]],
    });
  }

  const unpaidTab = findTabByTitle(metadata.sheets, UNPAID_BILLS_SHEET_TITLE);
  if (unpaidTab) {
    data.push({
      range: formatSheetRange(unpaidTab.title, 'K1:K1'),
      values: [[STORE_COLUMN_HEADER]],
    });
  }

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    }
  );

  await handleSheetsResponse(res);
}

export async function batchRenameStoreInSheet(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  salesTabTitle: string,
  oldStoreName: string,
  newStoreName: string,
  isLegacyProductIdFormat: boolean,
  records: SaleRecord[],
  products: ProductItem[],
  openingStocks: OpeningStockRecord[],
  stockCounts: StockCountRecord[],
  unpaidBills: UnpaidBillRecord[] = []
): Promise<number> {
  const normalizedOld = oldStoreName.trim().toLowerCase();
  const updates: { range: string; values: string[][] }[] = [];

  for (const r of records) {
    if (r.rowIndex && r.storeName.trim().toLowerCase() === normalizedOld) {
      updates.push({
        range: formatSheetRange(salesTabTitle, `I${r.rowIndex}:I${r.rowIndex}`),
        values: [[newStoreName]],
      });
    }
  }

  const productsTabTitle =
    findTabByTitle(metadata.sheets, PRODUCTS_SHEET_TITLE)?.title ||
    PRODUCTS_SHEET_TITLE;
  for (const p of products) {
    if (p.rowIndex && p.storeName.trim().toLowerCase() === normalizedOld) {
      const col = isLegacyProductIdFormat ? 'E' : 'D';
      updates.push({
        range: formatSheetRange(
          productsTabTitle,
          `${col}${p.rowIndex}:${col}${p.rowIndex}`
        ),
        values: [[newStoreName]],
      });
    }
  }

  const openingTabTitle =
    findTabByTitle(metadata.sheets, OPENING_STOCK_SHEET_TITLE)?.title ||
    OPENING_STOCK_SHEET_TITLE;
  for (const op of openingStocks) {
    if (op.rowIndex && op.storeName.trim().toLowerCase() === normalizedOld) {
      updates.push({
        range: formatSheetRange(openingTabTitle, `G${op.rowIndex}:G${op.rowIndex}`),
        values: [[newStoreName]],
      });
    }
  }

  const stockCountTabTitle =
    findTabByTitle(metadata.sheets, STOCK_COUNT_SHEET_TITLE)?.title ||
    STOCK_COUNT_SHEET_TITLE;
  for (const sc of stockCounts) {
    if (sc.rowIndex && sc.storeName.trim().toLowerCase() === normalizedOld) {
      updates.push({
        range: formatSheetRange(
          stockCountTabTitle,
          `I${sc.rowIndex}:I${sc.rowIndex}`
        ),
        values: [[newStoreName]],
      });
    }
  }

  const unpaidTabTitle =
    findTabByTitle(metadata.sheets, UNPAID_BILLS_SHEET_TITLE)?.title ||
    UNPAID_BILLS_SHEET_TITLE;
  for (const ub of unpaidBills) {
    if (ub.rowIndex && ub.storeName.trim().toLowerCase() === normalizedOld) {
      updates.push({
        range: formatSheetRange(unpaidTabTitle, `K${ub.rowIndex}:K${ub.rowIndex}`),
        values: [[newStoreName]],
      });
    }
  }

  if (updates.length === 0) return 0;

  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      metadata.spreadsheetId
    )}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates,
      }),
    }
  );

  await handleSheetsResponse(res);
  return updates.length;
}

// --- Google Sheets Native Sheet Protection Helpers ---

export async function protectAllTabsInSpreadsheet(
  accessToken: string,
  metadata: SpreadsheetMetadata,
  mode: 'warning' | 'strict',
  ownerEmail?: string | null
): Promise<SpreadsheetMetadata> {
  const requests: Record<string, unknown>[] = [];

  // Remove existing protected ranges first so switching warning <-> strict stays clean
  for (const sheet of metadata.sheets) {
    for (const prId of sheet.protectedRangeIds || []) {
      requests.push({
        deleteProtectedRange: {
          protectedRangeId: prId,
        },
      });
    }
  }

  for (const sheet of metadata.sheets) {
    if (mode === 'warning') {
      requests.push({
        addProtectedRange: {
          protectedRange: {
            range: {
              sheetId: sheet.sheetId,
            },
            description: `แจ้งเตือนก่อนแก้ไขบน Google Sheets (${sheet.title})`,
            warningOnly: true,
          },
        },
      });
    } else {
      requests.push({
        addProtectedRange: {
          protectedRange: {
            range: {
              sheetId: sheet.sheetId,
            },
            description: `ล็อกแผ่นงานห้ามผู้อื่นแก้ไขบน Google Sheets (${sheet.title})`,
            warningOnly: false,
            editors: {
              users: ownerEmail ? [ownerEmail] : [],
              domainUsersCanEdit: false,
            },
          },
        },
      });
    }
  }

  if (requests.length > 0) {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        metadata.spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );
    await handleSheetsResponse(res);
  }

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}

export async function unprotectAllTabsInSpreadsheet(
  accessToken: string,
  metadata: SpreadsheetMetadata
): Promise<SpreadsheetMetadata> {
  const requests: Record<string, unknown>[] = [];
  for (const sheet of metadata.sheets) {
    for (const prId of sheet.protectedRangeIds || []) {
      requests.push({
        deleteProtectedRange: {
          protectedRangeId: prId,
        },
      });
    }
  }

  if (requests.length > 0) {
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        metadata.spreadsheetId
      )}:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ requests }),
      }
    );
    await handleSheetsResponse(res);
  }

  return await getSpreadsheetMetadata(accessToken, metadata.spreadsheetId);
}
