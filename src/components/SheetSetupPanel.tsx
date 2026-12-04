import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Pencil,
  PlusCircle,
  RefreshCw,
  Store,
  TableProperties,
  Unlink,
} from 'lucide-react';
import { TinyRoseMark } from './BotanicalFlourish';
import {
  isSystemNonSalesTab,
  SALES_DEFAULT_SHEET_TITLE,
  SALES_SHEET_HEADERS,
} from '../lib/googleSheetsApi';
import {
  DEFAULT_BOUND_SHEET_TAB,
  DEFAULT_BOUND_SPREADSHEET_ID,
} from '../config/defaultSheet';
import {
  SpreadsheetMetadata,
  StoreFilterId,
  StoreNames,
  StoreSlotId,
} from '../types/sales';

interface StoreStatItem {
  slotId: StoreSlotId;
  txCount: number;
  productCount: number;
  soldQty: number;
}

interface SheetSetupPanelProps {
  connectedMetadata: SpreadsheetMetadata | null;
  selectedSheetTitle: string | null;
  hasHeaders: boolean;
  needsStoreColumnUpgrade: boolean;
  recordCount: number;
  productCount?: number;
  openingStockCount?: number;
  stockCountCount?: number;
  unpaidBillCount?: number;
  isBusy: boolean;
  selectedStore: StoreFilterId;
  storeNames: StoreNames;
  storeStats: Record<StoreSlotId, StoreStatItem>;
  onSelectStore: (filterId: StoreFilterId) => void;
  onRenameStore: (slotId: StoreSlotId, newName: string) => void;
  onCreateNewSheet: (customTitle: string) => Promise<void>;
  onLookupSpreadsheet: (urlOrId: string) => Promise<SpreadsheetMetadata | null>;
  onSelectSheetTab: (
    metadata: SpreadsheetMetadata,
    sheetTitle: string
  ) => Promise<void>;
  onInitializeHeaders: () => void;
  onUpgradeStoreHeaders: () => void;
  onDisconnectSheet: () => void;
  onRefreshData: () => Promise<void>;
  onConnectDefaultSheet?: () => Promise<void>;
}

const STORE_SLOTS: {
  id: StoreSlotId;
  badgeText: string;
  activeBorder: string;
  activeBg: string;
  badgeClass: string;
}[] = [
  {
    id: 'store1',
    badgeText: 'ร้านหลัก',
    activeBorder: 'border-[#859573]',
    activeBg: 'bg-[#E9EFE2]',
    badgeClass: 'bg-[#6B7D5B] text-[#FCF8F0]',
  },
];

export const SheetSetupPanel: React.FC<SheetSetupPanelProps> = ({
  connectedMetadata,
  selectedSheetTitle,
  hasHeaders,
  needsStoreColumnUpgrade,
  recordCount,
  productCount = 0,
  openingStockCount = 0,
  stockCountCount = 0,
  unpaidBillCount = 0,
  isBusy,
  selectedStore,
  storeNames,
  storeStats,
  onSelectStore,
  onRenameStore,
  onCreateNewSheet,
  onLookupSpreadsheet,
  onSelectSheetTab,
  onInitializeHeaders,
  onUpgradeStoreHeaders,
  onDisconnectSheet,
  onRefreshData,
  onConnectDefaultSheet,
}) => {
  const [newSheetTitle, setNewSheetTitle] = useState(
    'สมุดบัญชีขาย (Sales Ledger)'
  );
  const [urlInput, setUrlInput] = useState('');
  const [pendingMetadata, setPendingMetadata] =
    useState<SpreadsheetMetadata | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'id' | 'link' | null>(null);

  const [editingSlot, setEditingSlot] = useState<StoreSlotId | null>(null);
  const [draftStoreName, setDraftStoreName] = useState('');

  const salesTabs = useMemo(
    () =>
      connectedMetadata
        ? connectedMetadata.sheets.filter((t) => !isSystemNonSalesTab(t.title))
        : [],
    [connectedMetadata]
  );

  const systemTabs = useMemo(
    () =>
      connectedMetadata
        ? connectedMetadata.sheets.filter((t) => isSystemNonSalesTab(t.title))
        : [],
    [connectedMetadata]
  );

  const pendingSalesTabs = useMemo(
    () =>
      pendingMetadata
        ? pendingMetadata.sheets.filter((t) => !isSystemNonSalesTab(t.title))
        : [],
    [pendingMetadata]
  );

  const shareableBoundUrl = useMemo(() => {
    if (!connectedMetadata || !selectedSheetTitle) return '';
    if (typeof window === 'undefined') return '';
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set('sheetId', connectedMetadata.spreadsheetId);
    if (salesTabs.length > 1) {
      url.searchParams.set('tab', selectedSheetTitle);
    }
    return url.toString();
  }, [connectedMetadata, selectedSheetTitle, salesTabs.length]);

  const handleCopyText = async (text: string, type: 'id' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    await onCreateNewSheet(
      newSheetTitle.trim() || 'สมุดบัญชีขาย (Sales Ledger)'
    );
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!urlInput.trim()) {
      setLocalError('กรุณาวางลิงก์ Google Sheets หรือ Spreadsheet ID');
      return;
    }
    const meta = await onLookupSpreadsheet(urlInput.trim());
    if (meta) {
      const selectable = meta.sheets.filter((t) => !isSystemNonSalesTab(t.title));
      if (selectable.length === 1) {
        await onSelectSheetTab(meta, selectable[0].title);
        setPendingMetadata(null);
        setUrlInput('');
      } else {
        setPendingMetadata(meta);
      }
    }
  };

  const startRename = (slotId: StoreSlotId) => {
    setEditingSlot(slotId);
    setDraftStoreName(storeNames[slotId]);
  };

  const saveRename = (slotId: StoreSlotId) => {
    const trimmed = draftStoreName.trim();
    if (trimmed) {
      onRenameStore(slotId, trimmed);
    }
    setEditingSlot(null);
  };

  return (
    <div className="space-y-6">
      {/* Reconnect to App-Bound Default Sheet if disconnected or using another file */}
      {DEFAULT_BOUND_SPREADSHEET_ID &&
        (!connectedMetadata ||
          connectedMetadata.spreadsheetId !== DEFAULT_BOUND_SPREADSHEET_ID) &&
        onConnectDefaultSheet && (
          <section className="paper-card border-[#B5C6A2] bg-[#E9EFE2] p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="mb-1.5 inline-block rounded-sm px-2.5 py-0.5 text-[10px] font-semibold washi-tape-mint">
                  DEFAULT BOUND SHEET
                </div>
                <h2 className="font-display text-sm font-bold text-[#3C5131]">
                  Google Sheet หลักที่ผูกกับแอปนี้ไว้แล้ว
                </h2>
                <p className="mt-1 text-xs text-[#425B35]">
                  Sheet ID:{' '}
                  <code className="rounded bg-[#FCF8F0] px-2 py-0.5 font-mono font-semibold text-[#3C5131]">
                    {DEFAULT_BOUND_SPREADSHEET_ID}
                  </code>
                  {DEFAULT_BOUND_SHEET_TAB
                    ? ` · แท็บหลัก: ${DEFAULT_BOUND_SHEET_TAB}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={onConnectDefaultSheet}
                className="tactile-btn-blue min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                เชื่อมต่อ Sheet หลักของแอป
              </button>
            </div>
          </section>
        )}

      {/* Connected Shared Google Sheet Summary */}
      {connectedMetadata && selectedSheetTitle && (
        <section className="paper-card overflow-hidden">
          <div className="sage-card-header flex flex-wrap items-center justify-between gap-2 px-6 py-3.5">
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <span className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#EBF2E4]">
                CONNECTED GOOGLE SHEET (จดจำไฟล์นี้แล้ว)
              </span>
            </div>
            {DEFAULT_BOUND_SPREADSHEET_ID &&
              connectedMetadata.spreadsheetId === DEFAULT_BOUND_SPREADSHEET_ID && (
                <span className="inline-block rounded-full border border-[#EBF2E4]/35 bg-[#6B7D5B] px-2.5 py-0.5 text-[11px] font-semibold text-[#FCF8F0]">
                  ผูกค่าเริ่มต้นกับแอปนี้แล้ว (เปิดใช้งานอัตโนมัติทุกเครื่อง)
                </span>
              )}
          </div>

          <div className="p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-[#4D241E]">
                    {connectedMetadata.title}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#756353]">
                    <span>ร้านค้า: {storeNames.store1}</span>
                    <span aria-hidden="true">·</span>
                    <span>แท็บรายการขายหลัก: {selectedSheetTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-nums">
                      รวมทั้งหมด {recordCount} รายการ
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {hasHeaders ? 'พบหัวตารางมาตรฐาน' : 'ยังไม่พบหัวตาราง'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-[#756353]">
                    <span>Sheet ID:</span>
                    <code className="rounded bg-[#EFE5D6] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#4D241E]">
                      {connectedMetadata.spreadsheetId}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(connectedMetadata.spreadsheetId, 'id')
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-[#DDD0B8] bg-[#F6EFE1] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4539] hover:bg-[#EFE5D6]"
                    >
                      {copiedType === 'id' ? (
                        <>
                          <Check className="h-3 w-3 text-[#3C5131]" />
                          คัดลอก ID แล้ว
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          คัดลอก Sheet ID
                        </>
                      )}
                    </button>
                    {shareableBoundUrl && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(shareableBoundUrl, 'link')}
                        className="inline-flex items-center gap-1 rounded-full border border-[#DFB4B3] bg-[#FBF0EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#8E3B3E] hover:bg-[#F7E2E0]"
                      >
                        {copiedType === 'link' ? (
                          <>
                            <Check className="h-3 w-3 text-[#3C5131]" />
                            คัดลอกลิงก์สำหรับลูกค้าแล้ว
                          </>
                        ) : (
                          <>
                            <Link2 className="h-3 w-3" />
                            คัดลอกลิงก์เปิดแอปที่ผูก Sheet นี้ (ส่งให้ลูกค้า)
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onRefreshData}
                  disabled={isBusy}
                  className="tactile-btn-blue inline-flex min-h-[40px] whitespace-nowrap items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
                  />
                  รีเฟรชข้อมูล
                </button>
                <a
                  href={connectedMetadata.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tactile-btn-cream inline-flex min-h-[40px] whitespace-nowrap items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
                >
                  เปิดใน Google Sheets
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onDisconnectSheet}
                  disabled={isBusy}
                  className="inline-flex min-h-[40px] whitespace-nowrap items-center gap-1.5 rounded-full border border-[#DFB4B3] bg-[#F7E2E0] px-4 py-2 text-xs font-semibold text-[#8E3B3E] hover:bg-[#F2D1CE] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Unlink className="h-3.5 w-3.5" />
                  เปลี่ยน/ยกเลิกไฟล์
                </button>
              </div>
            </div>

            <div className="mt-5 space-y-3 border-t border-[#DDD0B8] pt-4">
              {salesTabs.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-[#5B4539]">
                    แท็บรายการขายหลักในไฟล์นี้ (Sales Ledger Tab)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {salesTabs.map((tab) => {
                      const active = tab.title === selectedSheetTitle;
                      return (
                        <button
                          key={tab.sheetId}
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onSelectSheetTab(connectedMetadata, tab.title)
                          }
                          className={`min-h-[36px] whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-60 ${
                            active
                              ? 'tactile-btn-pink'
                              : 'border border-[#DDD0B8] bg-[#F6EFE1] text-[#756353] hover:bg-[#EFE5D6]'
                          }`}
                        >
                          {tab.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] px-3.5 py-3 text-[11px] text-[#5B4539]">
                <div className="font-semibold text-[#4D241E]">
                  แท็บข้อมูลทั้งหมดในไฟล์นี้ที่ซิงค์พร้อมกัน (รวมในลิงก์ส่งลูกค้าอัตโนมัติ):
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <span className="rounded-full border border-[#DFB4B3] bg-[#FBF0EE] px-2.5 py-1 font-semibold text-[#8E3B3E]">
                    {selectedSheetTitle} ({recordCount} รายการ)
                  </span>
                  {[
                    { title: 'สินค้า', count: productCount },
                    { title: 'ยอดยกมา', count: openingStockCount },
                    { title: 'ตรวจนับสต็อก', count: stockCountCount },
                    { title: 'บิลค้างจ่าย', count: unpaidBillCount },
                  ].map((sys) => {
                    const exists = systemTabs.some(
                      (t) =>
                        t.title.trim().toLowerCase() ===
                        sys.title.trim().toLowerCase()
                    );
                    return (
                      <span
                        key={sys.title}
                        className={`rounded-full border px-2.5 py-1 font-medium ${
                          exists
                            ? 'border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]'
                            : 'border-[#DDD0B8] bg-[#FCF8F0] text-[#756353]'
                        }`}
                      >
                        {sys.title}
                        {exists ? ` (${sys.count} รายการ)` : ' (สร้างอัตโนมัติเมื่อบันทึก)'}
                      </span>
                    );
                  })}
                </div>
                {recordCount === 0 &&
                  productCount === 0 &&
                  openingStockCount === 0 &&
                  stockCountCount === 0 &&
                  unpaidBillCount === 0 && (
                    <div className="mt-2.5 rounded-lg border border-[#D9C074] bg-[#F7ECC8] px-3 py-2 text-[11px] text-[#7A5616]">
                      เชื่อมต่อไฟล์สำเร็จแล้ว แต่ในแท็บ{' '}
                      <span className="font-semibold">{selectedSheetTitle}</span>,{' '}
                      <span className="font-semibold">สินค้า</span> และ{' '}
                      <span className="font-semibold">ยอดยกมา</span>{' '}
                      ของไฟล์นี้ยังไม่มีแถวข้อมูล (มีเฉพาะหัวตารางในแถวที่ 1)
                      คุณสามารถเริ่มเพิ่มสินค้า/ยอดยกมา/บันทึกขายจากในแอปได้ทันที
                      หรือกด &quot;เปิดใน Google Sheets&quot; เพื่อตรวจสอบข้อมูลในไฟล์
                    </div>
                  )}
              </div>
            </div>

            {!hasHeaders ? (
              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#D9C074] bg-[#F7ECC8] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-[#7A5616]">
                  <span className="font-bold">ยังไม่มีหัวตารางในแถวที่ 1:</span>{' '}
                  เพิ่มหัวตารางมาตรฐานพร้อมคอลัมน์ "ร้านค้า (Store)" ({SALES_SHEET_HEADERS.join(', ')}) ลงในแถวที่ 1
                </div>
                <button
                  type="button"
                  onClick={onInitializeHeaders}
                  disabled={isBusy}
                  className="tactile-btn-yellow min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                >
                  เขียนหัวตารางในแถวที่ 1
                </button>
              </div>
            ) : (
              needsStoreColumnUpgrade && (
                <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#C9D3BD] bg-[#E9EFE2] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-[#3C5131]">
                    <span className="font-bold">
                      อัปเดตหัวตารางเพิ่มคอลัมน์ "ร้านค้า (Store)":
                    </span>{' '}
                    ไฟล์เดิมของคุณยังไม่มีหัวคอลัมน์ "ร้านค้า (Store)" ในบางแท็บ กดปุ่มเพื่อเพิ่มหัวคอลัมน์ให้ครบทุกตาราง (รายการขาย, สินค้า, ยอดยกมา, ตรวจนับสต็อก)
                  </div>
                  <button
                    type="button"
                    onClick={onUpgradeStoreHeaders}
                    disabled={isBusy}
                    className="tactile-btn-blue min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    เพิ่มคอลัมน์ "ร้านค้า (Store)"
                  </button>
                </div>
              )
            )}
          </div>
        </section>
      )}

      {/* Store Name Manager */}
      <section className="paper-card p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-[10px] font-semibold washi-tape-pink">
              <TinyRoseMark className="h-3.5 w-3.5 shrink-0" />
              STORE PROFILE
            </div>
            <h2 className="font-display text-base font-bold text-[#4D241E]">
              ชื่อร้านค้า (บันทึกลงคอลัมน์ &quot;ร้านค้า (Store)&quot;)
            </h2>
            <p className="mt-0.5 text-xs text-[#756353]">
              แก้ไขชื่อร้านได้ตามต้องการ
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:max-w-md">
          {STORE_SLOTS.map((slot) => {
            const storeName = storeNames[slot.id];
            const stats = storeStats[slot.id];
            const isActive = selectedStore === slot.id;

            return (
              <div
                key={slot.id}
                onClick={() => onSelectStore(slot.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectStore(slot.id);
                  }
                }}
                className={`cursor-pointer rounded-2xl border-[1.5px] p-4 transition-all ${
                  isActive
                    ? `${slot.activeBorder} ${slot.activeBg} shadow-xs`
                    : 'border-[#DDD0B8] bg-[#FCF8F0] hover:border-[#B5C6A2]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${slot.badgeClass}`}
                  >
                    <Store className="h-3 w-3" />
                    {slot.badgeText}
                  </span>

                  <div className="flex items-center gap-1">
                    {isActive && (
                      <span className="rounded-full bg-[#4D241E] px-2 py-0.5 text-[10px] font-semibold text-[#FCF8F0]">
                        กำลังดู
                      </span>
                    )}
                    {editingSlot !== slot.id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startRename(slot.id);
                        }}
                        className="rounded-lg p-1 text-[#756353] hover:bg-[#FCF8F0] hover:text-[#4D241E]"
                        title="แก้ไขชื่อร้าน"
                        aria-label={`แก้ไขชื่อ ${storeName}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {editingSlot === slot.id ? (
                  <div
                    className="mt-2.5 flex items-center gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="text"
                      value={draftStoreName}
                      onChange={(e) => setDraftStoreName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveRename(slot.id);
                        if (e.key === 'Escape') setEditingSlot(null);
                      }}
                      className="h-8 w-full rounded-lg border border-[#859573] bg-[#FCF8F0] px-2.5 text-xs font-bold text-[#3F2822] focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => saveRename(slot.id)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6B7D5B] text-[#FCF8F0] hover:bg-[#5D6F4E]"
                      title="บันทึกชื่อร้าน"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 truncate text-sm font-bold text-[#4D241E]">
                    {storeName}
                  </div>
                )}

                <div className="font-mono-nums mt-2 flex flex-wrap items-center gap-x-2 border-t border-[#DDD0B8] pt-2 text-[11px] text-[#756353]">
                  <span>{stats.txCount} รายการ</span>
                  <span>·</span>
                  <span>{stats.productCount} สินค้า</span>
                  <span>·</span>
                  <span className="font-bold text-[#8E3B3E]">
                    ขาย {stats.soldQty} ชิ้น
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Create or Link Single Google Sheet */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="paper-card p-6">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-[11px] font-semibold washi-tape-pink">
            <TinyRoseMark className="h-3.5 w-3.5 shrink-0" />
            NEW SHARED NOTEBOOK
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] text-[#8E3B3E]">
              <PlusCircle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#4D241E]">
                สร้าง Google Sheet ใหม่
              </h3>
              <p className="text-xs text-[#756353]">
                สร้างสเปรดชีตพร้อมแท็บรายการขาย สินค้า ยอดยกมา ตรวจนับสต็อก และบิลค้างจ่าย
              </p>
            </div>
          </div>

          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="new-sheet-title"
                className="block text-xs font-semibold text-[#5B4539]"
              >
                ชื่อไฟล์ Google Sheet
              </label>
              <input
                id="new-sheet-title"
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] focus:border-[#859573] focus:outline-none"
              />
            </div>

            <div className="rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] p-3 text-xs text-[#756353]">
              <div className="font-semibold text-[#4D241E]">
                คอลัมน์ที่จะสร้างอัตโนมัติ:
              </div>
              <div className="mt-1 leading-relaxed">
                {SALES_SHEET_HEADERS.join(' · ')}
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="tactile-btn-pink min-h-[42px] w-full whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? 'กำลังสร้างสเปรดชีต...' : 'สร้างสเปรดชีตใหม่'}
            </button>
          </form>
        </section>

        <section className="paper-card p-6">
          <div className="mb-3 inline-flex items-center gap-1.5 rounded-sm px-2.5 py-0.5 text-[11px] font-semibold washi-tape-blue">
            <TinyRoseMark className="h-3.5 w-3.5 shrink-0" />
            LINK EXISTING SHEET
          </div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#B5C6A2] bg-[#E9EFE2] text-[#3C5131]">
              <Link2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#4D241E]">
                ผูกกับ Google Sheet ด้วย Sheet ID หรือลิงก์
              </h3>
              <p className="text-xs text-[#756353]">
                ใส่ Spreadsheet ID หรือวางลิงก์ URL เพื่อผูกและจดจำไว้ในเครื่องนี้ทันที
              </p>
            </div>
          </div>

          <form onSubmit={handleLookup} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="existing-sheet-url"
                className="block text-xs font-semibold text-[#5B4539]"
              >
                Spreadsheet ID หรือลิงก์ Google Sheets
              </label>
              <input
                id="existing-sheet-url"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="เช่น 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms หรือวาง URL..."
                className="mt-1.5 w-full rounded-xl border border-[#DDD0B8] bg-[#FCF8F0] px-3.5 py-2.5 text-sm text-[#3F2822] placeholder:text-[#A59583] focus:border-[#859573] focus:outline-none"
              />
            </div>

            {localError && (
              <div className="rounded-xl border border-[#DFB4B3] bg-[#F7E2E0] px-3 py-2 text-xs text-[#8E3B3E]">
                {localError}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="tactile-btn-blue min-h-[42px] w-full whitespace-nowrap rounded-full px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? 'กำลังตรวจสอบและจดจำไฟล์...' : 'ผูกและจดจำ Google Sheet นี้'}
            </button>
          </form>

          {pendingMetadata && (
            <div className="mt-4 rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] p-4">
              <div className="flex items-center gap-2 text-xs font-bold text-[#4D241E]">
                <TableProperties className="h-4 w-4 text-[#6B7D5B]" />
                <span>พบไฟล์: {pendingMetadata.title}</span>
              </div>
              <p className="mt-1 text-xs text-[#756353]">
                กรุณาเลือกแท็บรายการขายหลักที่ต้องการใช้งาน:
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {pendingSalesTabs.length > 0 ? (
                  pendingSalesTabs.map((tab) => (
                    <button
                      key={tab.sheetId}
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        await onSelectSheetTab(pendingMetadata, tab.title);
                        setPendingMetadata(null);
                        setUrlInput('');
                      }}
                      className="tactile-btn-pink min-h-[36px] whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    >
                      เลือกแท็บ &quot;{tab.title}&quot;
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await onSelectSheetTab(
                        pendingMetadata,
                        SALES_DEFAULT_SHEET_TITLE
                      );
                      setPendingMetadata(null);
                      setUrlInput('');
                    }}
                    className="tactile-btn-pink min-h-[36px] whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold"
                  >
                    สร้างและใช้แท็บ &quot;{SALES_DEFAULT_SHEET_TITLE}&quot; อัตโนมัติ
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
