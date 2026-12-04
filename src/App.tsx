import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArchiveRestore,
  BarChart3,
  Calendar,
  CalendarRange,
  Check,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  LogOut,
  Menu,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Store,
  Table2,
  X,
} from 'lucide-react';
import { BestSellersDetails } from './components/BestSellersDetails';
import { RoseSprigFlourish, TinyRoseMark } from './components/BotanicalFlourish';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { MonthlyReport } from './components/MonthlyReport';
import { OpeningStockPanel } from './components/OpeningStockPanel';
import { ProductsManager } from './components/ProductsManager';
import { SaleFormModal } from './components/SaleFormModal';
import { SalesTable } from './components/SalesTable';
import { SheetSetupPanel } from './components/SheetSetupPanel';
import { StockCountPanel } from './components/StockCountPanel';
import { TrendsCharts } from './components/TrendsCharts';
import { UnpaidBillsPanel } from './components/UnpaidBillsPanel';
import {
  cleanProductName,
  computeBestSellingProducts,
  computeCategoryTrends,
  computeDailyTrends,
  computeInventoryAsOfDate,
  computeMonthlyProductSummaryWithCarryOver,
  computeSalesSummary,
  filterRecordsByDateRange,
  formatCurrency,
  formatDateDisplay,
  formatMonthLabel,
  formatNumber,
  getDateKey,
  getMonthKey,
  isOutboundSaleType,
} from './lib/analytics';
import {
  clearAccessToken,
  ensureValidAccessToken,
  getLastSignedInEmail,
  googleSignIn,
  initAuth,
  logout,
  subscribeTokenStatus,
} from './lib/googleAuth';
import {
  appendOpeningStocksBatchToSheet,
  appendProductToSheet,
  appendSalesBatchToSheet,
  appendStockCountsBatchToSheet,
  appendUnpaidBillsBatchToSheet,
  AuthExpiredError,
  batchRenameStoreInSheet,
  createSalesSpreadsheet,
  deleteOpeningStockFromSheet,
  deleteProductFromSheet,
  deleteSaleFromSheet,
  deleteStockCountFromSheet,
  deleteUnpaidBillFromSheet,
  ensureOpeningStockSheetExists,
  ensureProductsSheetExists,
  ensureSalesSheetExists,
  ensureStockCountSheetExists,
  ensureUnpaidBillsSheetExists,
  extractSpreadsheetId,
  fetchOpeningStocksFromSheet,
  fetchProductsFromSheet,
  fetchSalesFromSheet,
  fetchStockCountsFromSheet,
  fetchUnpaidBillsFromSheet,
  getSpreadsheetMetadata,
  initializeSheetHeaders,
  isSystemNonSalesTab,
  OPENING_STOCK_SHEET_TITLE,
  PRODUCTS_SHEET_TITLE,
  resolveSafeSalesTabTitle,
  STOCK_COUNT_SHEET_TITLE,
  UNPAID_BILLS_SHEET_TITLE,
  updateOpeningStockInSheet,
  updateProductInSheet,
  updateProductsMinStockBatchInSheet,
  updateSaleInSheet,
  updateUnpaidBillInSheet,
  upgradeAllStoreColumnHeaders,
} from './lib/googleSheetsApi';
import {
  DEFAULT_BOUND_SHEET_TAB,
  DEFAULT_BOUND_SPREADSHEET_ID,
} from './config/defaultSheet';
import {
  ConfirmationState,
  DateRangeFilter,
  OpeningStockRecord,
  ProductItem,
  SaleRecord,
  SpreadsheetMetadata,
  StockCountRecord,
  StoreFilterId,
  StoreNames,
  StoreSlotId,
  UnpaidBillRecord,
  WorkspaceView,
} from './types/sales';

const PREF_SHEET_ID_KEY = 'sales_ledger_sheet_id';
const PREF_SHEET_TAB_KEY = 'sales_ledger_sheet_tab';
const PREF_LEGACY_STORES_KEY = 'sales_ledger_stores_v1';
const PREF_STORE_NAMES_KEY = 'sales_ledger_store_names_v2';

const STORE_SLOT_IDS: StoreSlotId[] = ['store1'];

function loadInitialStoreNames(): StoreNames {
  const defaults: StoreNames = {
    store1: 'ร้านที่ 1',
    store2: 'ร้านที่ 2',
    store3: 'ร้านที่ 3',
  };
  try {
    const raw = localStorage.getItem(PREF_STORE_NAMES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoreNames>;
      return {
        store1: parsed.store1?.trim() || defaults.store1,
        store2: parsed.store2?.trim() || defaults.store2,
        store3: parsed.store3?.trim() || defaults.store3,
      };
    }

    const legacyRaw = localStorage.getItem(PREF_LEGACY_STORES_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<
        Record<StoreSlotId, { storeName?: string }>
      >;
      return {
        store1: parsed.store1?.storeName?.trim() || defaults.store1,
        store2: parsed.store2?.storeName?.trim() || defaults.store2,
        store3: parsed.store3?.storeName?.trim() || defaults.store3,
      };
    }
  } catch {
    // fallback to defaults
  }
  return defaults;
}

function loadInitialSavedSheetConfig(): {
  spreadsheetId: string | null;
  sheetTitle: string | null;
} {
  try {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const paramSheetRaw = params.get('sheetId') || params.get('sheet') || '';
      const paramId = paramSheetRaw ? extractSpreadsheetId(paramSheetRaw) : null;
      const paramTab = (params.get('tab') || '').trim() || null;
      if (paramId) {
        localStorage.setItem(PREF_SHEET_ID_KEY, paramId);
        if (paramTab) {
          localStorage.setItem(PREF_SHEET_TAB_KEY, paramTab);
        } else {
          localStorage.removeItem(PREF_SHEET_TAB_KEY);
        }
        return { spreadsheetId: paramId, sheetTitle: paramTab };
      }
    }

    const PREVIOUS_DEFAULT_SHEET_ID =
      '102D6qqFkpa7L1zbH38xzBqNQeJNp-v0jjT4IeIQEbUc';
    const id = localStorage.getItem(PREF_SHEET_ID_KEY);
    const tab = localStorage.getItem(PREF_SHEET_TAB_KEY);
    if (id) {
      if (
        id === PREVIOUS_DEFAULT_SHEET_ID &&
        DEFAULT_BOUND_SPREADSHEET_ID &&
        DEFAULT_BOUND_SPREADSHEET_ID !== PREVIOUS_DEFAULT_SHEET_ID
      ) {
        const nextDefaultId = extractSpreadsheetId(DEFAULT_BOUND_SPREADSHEET_ID);
        if (nextDefaultId) {
          localStorage.setItem(PREF_SHEET_ID_KEY, nextDefaultId);
          localStorage.removeItem(PREF_SHEET_TAB_KEY);
          return {
            spreadsheetId: nextDefaultId,
            sheetTitle: DEFAULT_BOUND_SHEET_TAB || null,
          };
        }
      }
      return { spreadsheetId: id, sheetTitle: tab };
    }

    const legacyRaw = localStorage.getItem(PREF_LEGACY_STORES_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<
        Record<
          StoreSlotId,
          { spreadsheetId?: string | null; sheetTitle?: string | null }
        >
      >;
      for (const slotId of STORE_SLOT_IDS) {
        const entry = parsed[slotId];
        if (entry?.spreadsheetId) {
          return {
            spreadsheetId: entry.spreadsheetId,
            sheetTitle: entry.sheetTitle || null,
          };
        }
      }
    }

    if (DEFAULT_BOUND_SPREADSHEET_ID) {
      const defaultId = extractSpreadsheetId(DEFAULT_BOUND_SPREADSHEET_ID);
      if (defaultId) {
        return {
          spreadsheetId: defaultId,
          sheetTitle: DEFAULT_BOUND_SHEET_TAB || null,
        };
      }
    }
  } catch {
    // ignore
  }
  return { spreadsheetId: null, sheetTitle: null };
}

const MASCOT_AVATAR_SRC =
  '/src/assets/images/kawaii_shop_mascot_1796214531071.jpg';

export default function App() {
  const [needsAuth, setNeedsAuth] = useState(true);
  const needsAuthRef = useRef(needsAuth);
  needsAuthRef.current = needsAuth;
  const [needsTokenReconnect, setNeedsTokenReconnect] = useState(false);
  const [isReconnectingToken, setIsReconnectingToken] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [globalSearchFocused, setGlobalSearchFocused] = useState(false);

  // Active Store State (Locked to Store 1 for single-store operation)
  const [storeNames, setStoreNames] = useState<StoreNames>(
    loadInitialStoreNames
  );
  const selectedStore: StoreFilterId = 'store1';
  const writeStoreSlot: StoreSlotId = 'store1';
  const [editingHeaderStore, setEditingHeaderStore] = useState(false);
  const [draftHeaderStoreName, setDraftHeaderStoreName] = useState('');

  // Shared Single Google Sheet State
  const [connectedMetadata, setConnectedMetadata] =
    useState<SpreadsheetMetadata | null>(null);
  const [selectedSheetTitle, setSelectedSheetTitle] = useState<string | null>(
    null
  );
  const [hasHeaders, setHasHeaders] = useState(true);
  const [needsStoreColumnUpgrade, setNeedsStoreColumnUpgrade] = useState(false);
  const [isLegacyProductIdFormat, setIsLegacyProductIdFormat] = useState(false);
  const [hasProductMinStockHeader, setHasProductMinStockHeader] =
    useState(true);
  const [productMinStockColIndex, setProductMinStockColIndex] = useState(4);

  const [rawRecords, setRawRecords] = useState<SaleRecord[]>([]);
  const [rawProducts, setRawProducts] = useState<ProductItem[]>([]);
  const [rawOpeningStocks, setRawOpeningStocks] = useState<
    OpeningStockRecord[]
  >([]);
  const [rawStockCounts, setRawStockCounts] = useState<StockCountRecord[]>([]);
  const [rawUnpaidBills, setRawUnpaidBills] = useState<UnpaidBillRecord[]>([]);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SaleRecord | null>(null);
  const [initialSellProduct, setInitialSellProduct] =
    useState<ProductItem | null>(null);

  const [confirmState, setConfirmState] = useState<ConfirmationState>({
    isOpen: false,
    title: '',
    description: '',
    confirmLabel: 'ยืนยัน',
    variant: 'primary',
    onConfirm: () => {},
  });

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof AuthExpiredError) {
      clearAccessToken();
      setNeedsTokenReconnect(true);
      setErrorMessage(
        'สิทธิ์เชื่อมต่อ Google Sheets หมดอายุชั่วคราว — กดปุ่ม "ต่ออายุสิทธิ์ Google Sheets" ด้านบนเพื่อซิงค์ต่อ (ข้อมูลที่พิมพ์ไว้ยังคงอยู่ครบ)'
      );
      return;
    }
    const msg =
      err instanceof Error
        ? err.message
        : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Google Sheets';
    setErrorMessage(msg);
  }, []);

  const persistStoreNames = useCallback((next: StoreNames) => {
    try {
      localStorage.setItem(PREF_STORE_NAMES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const loadSheetData = useCallback(
    async (
      token: string,
      metadata: SpreadsheetMetadata,
      sheetTitle: string
    ) => {
      setIsLoadingData(true);
      setErrorMessage(null);
      try {
        let effectiveMeta = metadata;
        let effectiveSalesTab = sheetTitle;
        if (isSystemNonSalesTab(effectiveSalesTab)) {
          const ensured = await ensureSalesSheetExists(token, effectiveMeta);
          effectiveMeta = ensured.metadata;
          effectiveSalesTab = ensured.salesSheetTitle;
        }

        const [
          salesResult,
          productsResult,
          openingResult,
          stockCountResult,
          unpaidBillsResult,
        ] = await Promise.all([
          fetchSalesFromSheet(
            token,
            effectiveMeta.spreadsheetId,
            effectiveSalesTab,
            effectiveMeta.locale
          ),
          fetchProductsFromSheet(token, effectiveMeta),
          fetchOpeningStocksFromSheet(token, effectiveMeta),
          fetchStockCountsFromSheet(token, effectiveMeta),
          fetchUnpaidBillsFromSheet(token, effectiveMeta),
        ]);

        setConnectedMetadata(effectiveMeta);
        setSelectedSheetTitle(effectiveSalesTab);
        setHasHeaders(salesResult.hasHeaders);
        setIsLegacyProductIdFormat(productsResult.isLegacyIdFormat);
        setHasProductMinStockHeader(productsResult.hasMinStockHeader);
        setProductMinStockColIndex(productsResult.minStockColIndex);

        const missingStoreHeader =
          (salesResult.hasHeaders && !salesResult.hasStoreHeader) ||
          (productsResult.sheetExists && !productsResult.hasStoreHeader) ||
          (openingResult.sheetExists && !openingResult.hasStoreHeader) ||
          (stockCountResult.sheetExists && !stockCountResult.hasStoreHeader) ||
          (unpaidBillsResult.sheetExists && !unpaidBillsResult.hasStoreHeader);
        setNeedsStoreColumnUpgrade(missingStoreHeader);

        setRawRecords(salesResult.records);
        setRawProducts(productsResult.products);
        setRawOpeningStocks(openingResult.openingStocks);
        setRawStockCounts(stockCountResult.stockCounts);
        setRawUnpaidBills(unpaidBillsResult.unpaidBills);

        const storeCountsMap = new Map<string, { label: string; count: number }>();
        for (const rawList of [
          salesResult.records,
          productsResult.products,
          openingResult.openingStocks,
          stockCountResult.stockCounts,
          unpaidBillsResult.unpaidBills,
        ]) {
          for (const item of rawList) {
            const trimmed = item.storeName.trim();
            if (!trimmed) continue;
            const key = trimmed.toLowerCase();
            const existing = storeCountsMap.get(key);
            if (existing) {
              existing.count += 1;
            } else {
              storeCountsMap.set(key, { label: trimmed, count: 1 });
            }
          }
        }

        if (storeCountsMap.size > 0) {
          setStoreNames((prev) => {
            const currentKey = prev.store1.trim().toLowerCase();
            if (storeCountsMap.has(currentKey)) return prev;
            let bestLabel = prev.store1;
            let bestCount = -1;
            for (const entry of storeCountsMap.values()) {
              if (entry.count > bestCount) {
                bestCount = entry.count;
                bestLabel = entry.label;
              }
            }
            if (bestLabel === prev.store1) return prev;
            const updated = { ...prev, store1: bestLabel };
            persistStoreNames(updated);
            return updated;
          });
        }

        try {
          localStorage.setItem(
            PREF_SHEET_ID_KEY,
            effectiveMeta.spreadsheetId
          );
          localStorage.setItem(PREF_SHEET_TAB_KEY, effectiveSalesTab);
        } catch {
          // ignore
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingData(false);
      }
    },
    [handleApiError, persistStoreNames]
  );

  const restoreSavedSheet = useCallback(
    async (token: string) => {
      const { spreadsheetId, sheetTitle } = loadInitialSavedSheetConfig();
      if (!spreadsheetId) return;

      setIsLoadingData(true);
      try {
        const meta = await getSpreadsheetMetadata(token, spreadsheetId);
        const safeTab = resolveSafeSalesTabTitle(meta.sheets, sheetTitle);
        if (safeTab) {
          await loadSheetData(token, meta, safeTab);
          if (sheetTitle && isSystemNonSalesTab(sheetTitle) && safeTab !== sheetTitle) {
            setNoticeMessage(
              `ย้ายแท็บรายการขายหลักจาก "${sheetTitle}" มาที่ "${safeTab}" อัตโนมัติ เพื่อไม่ให้ข้อมูลยอดยกมาปนกับรายการขาย`
            );
          }
        } else {
          const ensured = await ensureSalesSheetExists(token, meta);
          await loadSheetData(
            token,
            ensured.metadata,
            ensured.salesSheetTitle
          );
        }
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingData(false);
      }
    },
    [handleApiError, loadSheetData]
  );

  useEffect(() => {
    const unsubscribeAuth = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAvatarFailed(false);
        setNeedsAuth(false);
        if (token) {
          setNeedsTokenReconnect(false);
          void restoreSavedSheet(token);
        } else {
          setNeedsTokenReconnect(true);
        }
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
        setNeedsTokenReconnect(false);
      }
    );
    const unsubscribeToken = subscribeTokenStatus((hasValid) => {
      if (hasValid) {
        setNeedsTokenReconnect(false);
      } else if (!needsAuthRef.current) {
        setNeedsTokenReconnect(true);
      }
    });
    return () => {
      unsubscribeAuth();
      unsubscribeToken();
    };
  }, [restoreSavedSheet]);

  const handleLogin = async (forceAccountChooser = false) => {
    setIsLoggingIn(true);
    setErrorMessage(null);
    try {
      const result = await googleSignIn({ forceAccountChooser });
      if (result) {
        setUser(result.user);
        setAvatarFailed(false);
        setNeedsAuth(false);
        setNeedsTokenReconnect(false);
        await restoreSavedSheet(result.accessToken);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';
      setErrorMessage(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setNeedsAuth(true);
    setNeedsTokenReconnect(false);
    setConnectedMetadata(null);
    setSelectedSheetTitle(null);
    setRawRecords([]);
    setRawProducts([]);
    setRawOpeningStocks([]);
    setRawStockCounts([]);
    setRawUnpaidBills([]);
    setNoticeMessage(null);
    setErrorMessage(null);
  };

  const requireToken = useCallback(async (): Promise<string | null> => {
    try {
      const token = await ensureValidAccessToken(true);
      if (!token) {
        setNeedsTokenReconnect(true);
        setErrorMessage(
          'สิทธิ์เชื่อมต่อ Google Sheets หมดอายุ กรุณากดปุ่ม "ต่ออายุสิทธิ์ Google Sheets" ด้านบนเพื่อซิงค์ต่อ (ข้อมูลที่คีย์ไว้ยังไม่หาย)'
        );
        return null;
      }
      setNeedsTokenReconnect(false);
      return token;
    } catch (err) {
      setNeedsTokenReconnect(true);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'ไม่สามารถต่ออายุสิทธิ์ Google Sheets ได้ กรุณากดปุ่มด้านบนเพื่อลองใหม่'
      );
      return null;
    }
  }, []);

  const runWithFreshToken = useCallback(
    async <T,>(action: (token: string) => Promise<T>): Promise<T | null> => {
      const token = await requireToken();
      if (!token) return null;
      return await action(token);
    },
    [requireToken]
  );

  const handleReconnectToken = async () => {
    setIsReconnectingToken(true);
    setErrorMessage(null);
    try {
      const result = await googleSignIn({ forceAccountChooser: false });
      const token = result?.accessToken || null;
      if (token) {
        setUser(result?.user || user);
        setNeedsAuth(false);
        setNeedsTokenReconnect(false);
        if (!connectedMetadata) {
          await restoreSavedSheet(token);
        } else if (selectedSheetTitle) {
          await loadSheetData(token, connectedMetadata, selectedSheetTitle);
        }
        setNoticeMessage('ต่ออายุสิทธิ์เชื่อมต่อ Google Sheets เรียบร้อยแล้ว');
      } else {
        setErrorMessage(
          'ไม่สามารถเปิดหน้าต่างต่ออายุสิทธิ์ได้ กรุณาอนุญาต Pop-up หรือกดปุ่มอีกครั้ง'
        );
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsReconnectingToken(false);
    }
  };

  // Resolve legacy empty storeName to Store 1's current name
  const resolveStoreName = useCallback(
    (rawName: string) => rawName.trim() || storeNames.store1,
    [storeNames.store1]
  );

  const resolvedRecords = useMemo(
    () =>
      rawRecords.map((r) => ({
        ...r,
        storeName: resolveStoreName(r.storeName),
      })),
    [rawRecords, resolveStoreName]
  );

  const resolvedProducts = useMemo(
    () =>
      rawProducts.map((p) => ({
        ...p,
        storeName: resolveStoreName(p.storeName),
      })),
    [rawProducts, resolveStoreName]
  );

  const resolvedOpeningStocks = useMemo(
    () =>
      rawOpeningStocks.map((op) => ({
        ...op,
        storeName: resolveStoreName(op.storeName),
      })),
    [rawOpeningStocks, resolveStoreName]
  );

  const resolvedStockCounts = useMemo(
    () =>
      rawStockCounts.map((sc) => ({
        ...sc,
        storeName: resolveStoreName(sc.storeName),
      })),
    [rawStockCounts, resolveStoreName]
  );

  const resolvedUnpaidBills = useMemo(
    () =>
      rawUnpaidBills.map((ub) => ({
        ...ub,
        storeName: resolveStoreName(ub.storeName),
      })),
    [rawUnpaidBills, resolveStoreName]
  );

  const handleSelectStore = useCallback((_filterId: StoreFilterId) => {
    // Single active store mode (Store 1)
  }, []);

  const handleRenameStore = useCallback(
    (slotId: StoreSlotId, rawNewName: string) => {
      const newName = rawNewName.trim();
      if (!newName) return;
      const oldName = storeNames[slotId];
      if (oldName === newName) return;

      const applyLocalRename = () => {
        setStoreNames((prev) => {
          const updated = { ...prev, [slotId]: newName };
          persistStoreNames(updated);
          return updated;
        });
      };

      const oldLower = oldName.trim().toLowerCase();
      const matchingCount = connectedMetadata
        ? resolvedRecords.filter(
            (r) => r.storeName.trim().toLowerCase() === oldLower
          ).length +
          resolvedProducts.filter(
            (p) => p.storeName.trim().toLowerCase() === oldLower
          ).length +
          resolvedOpeningStocks.filter(
            (op) => op.storeName.trim().toLowerCase() === oldLower
          ).length +
          resolvedStockCounts.filter(
            (sc) => sc.storeName.trim().toLowerCase() === oldLower
          ).length +
          resolvedUnpaidBills.filter(
            (ub) => ub.storeName.trim().toLowerCase() === oldLower
          ).length
        : 0;

      if (!connectedMetadata || !selectedSheetTitle || matchingCount === 0) {
        applyLocalRename();
        setNoticeMessage(`เปลี่ยนชื่อร้านเป็น "${newName}" เรียบร้อยแล้ว`);
        return;
      }

      const targetMeta = connectedMetadata;
      const targetTab = selectedSheetTitle;

      setConfirmState({
        isOpen: true,
        title: `เปลี่ยนชื่อร้านค้าเป็น "${newName}"`,
        description: `พบข้อมูลเดิมใน Google Sheet จำนวน ${formatNumber(
          matchingCount
        )} รายการที่ใช้ชื่อ "${oldName}" คุณต้องการอัปเดตคอลัมน์ "ร้านค้า (Store)" ใน Google Sheet เป็น "${newName}" ด้วยหรือไม่?`,
        details: [
          `ไฟล์: ${targetMeta.title}`,
          `ชื่อเดิม: ${oldName} -> ชื่อใหม่: ${newName}`,
        ],
        confirmLabel: 'อัปเดตชื่อร้านใน Sheet ด้วย',
        variant: 'primary',
        onConfirm: async () => {
          const token = await requireToken();
          if (!token) return;
          setIsMutating(true);
          try {
            const updatedCells = await batchRenameStoreInSheet(
              token,
              targetMeta,
              targetTab,
              oldName,
              newName,
              isLegacyProductIdFormat,
              resolvedRecords,
              resolvedProducts,
              resolvedOpeningStocks,
              resolvedStockCounts,
              resolvedUnpaidBills
            );
            applyLocalRename();
            await loadSheetData(token, targetMeta, targetTab);
            setNoticeMessage(
              `เปลี่ยนชื่อร้านเป็น "${newName}" และอัปเดตใน Google Sheet ${formatNumber(
                updatedCells
              )} รายการแล้ว`
            );
          } catch (err) {
            handleApiError(err);
          } finally {
            setIsMutating(false);
          }
        },
      });
    },
    [
      connectedMetadata,
      handleApiError,
      isLegacyProductIdFormat,
      loadSheetData,
      persistStoreNames,
      resolvedOpeningStocks,
      resolvedProducts,
      resolvedRecords,
      resolvedStockCounts,
      resolvedUnpaidBills,
      selectedSheetTitle,
      storeNames,
    ]
  );

  const handleDisconnectSheet = useCallback(() => {
    if (!connectedMetadata) return;
    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการเปลี่ยน/ยกเลิกเชื่อมต่อ Google Sheet',
      description: `ระบบจะถอดการเชื่อมต่อไฟล์ "${connectedMetadata.title}" ออกจากแอปนี้ (ข้อมูลในไฟล์ Google Sheets ของคุณจะไม่ถูกลบ)`,
      confirmLabel: 'ยกเลิกการเชื่อมต่อ',
      variant: 'danger',
      onConfirm: () => {
        setConnectedMetadata(null);
        setSelectedSheetTitle(null);
        setRawRecords([]);
        setRawProducts([]);
        setRawOpeningStocks([]);
        setRawStockCounts([]);
        setRawUnpaidBills([]);
        try {
          localStorage.removeItem(PREF_SHEET_ID_KEY);
          localStorage.removeItem(PREF_SHEET_TAB_KEY);
        } catch {
          // ignore
        }
        setNoticeMessage('ยกเลิกการเชื่อมต่อ Google Sheet แล้ว');
      },
    });
  }, [connectedMetadata]);

  const handleCreateNewSheet = async (customTitle: string) => {
    const token = await requireToken();
    if (!token) return;

    setIsMutating(true);
    setErrorMessage(null);
    setNoticeMessage(null);
    try {
      const { metadata, defaultSheetTitle } = await createSalesSpreadsheet(
        token,
        customTitle
      );
      await loadSheetData(token, metadata, defaultSheetTitle);
      setNoticeMessage(`สร้างและผูกสเปรดชีต "${metadata.title}" เรียบร้อยแล้ว`);
      setActiveView('overview');
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleLookupSpreadsheet = async (
    urlOrId: string
  ): Promise<SpreadsheetMetadata | null> => {
    const token = await requireToken();
    if (!token) return null;

    const id = extractSpreadsheetId(urlOrId);
    if (!id) {
      setErrorMessage('รูปแบบลิงก์ Google Sheets หรือ Spreadsheet ID ไม่ถูกต้อง');
      return null;
    }

    setIsMutating(true);
    setErrorMessage(null);
    try {
      const meta = await getSpreadsheetMetadata(token, id);
      return meta;
    } catch (err) {
      handleApiError(err);
      return null;
    } finally {
      setIsMutating(false);
    }
  };

  const handleSelectSheetTab = async (
    metadata: SpreadsheetMetadata,
    sheetTitle: string
  ) => {
    const token = await requireToken();
    if (!token) return;
    setNoticeMessage(null);

    if (isSystemNonSalesTab(sheetTitle)) {
      const ensured = await ensureSalesSheetExists(token, metadata);
      await loadSheetData(token, ensured.metadata, ensured.salesSheetTitle);
      setNoticeMessage(
        `ผูกและจดจำไฟล์ "${ensured.metadata.title}" (แท็บ ${ensured.salesSheetTitle}) เรียบร้อยแล้ว`
      );
      return;
    }

    await loadSheetData(token, metadata, sheetTitle);
    setNoticeMessage(
      `ผูกและจดจำไฟล์ "${metadata.title}" (แท็บ ${sheetTitle}) เรียบร้อยแล้ว`
    );
  };

  const handleConnectDefaultBoundSheet = async () => {
    if (!DEFAULT_BOUND_SPREADSHEET_ID) return;
    setNoticeMessage(null);
    setErrorMessage(null);
    try {
      await runWithFreshToken(async (token) => {
        const defaultId = extractSpreadsheetId(DEFAULT_BOUND_SPREADSHEET_ID);
        if (!defaultId) return;
        const meta = await getSpreadsheetMetadata(token, defaultId);
        const safeTab = resolveSafeSalesTabTitle(
          meta.sheets,
          DEFAULT_BOUND_SHEET_TAB || null
        );
        if (safeTab) {
          await loadSheetData(token, meta, safeTab);
          setNoticeMessage(
            `เชื่อมต่อ Google Sheet หลักที่ผูกกับแอป ("${meta.title}" · แท็บ ${safeTab}) เรียบร้อยแล้ว`
          );
        } else {
          const ensured = await ensureSalesSheetExists(token, meta);
          await loadSheetData(
            token,
            ensured.metadata,
            ensured.salesSheetTitle
          );
          setNoticeMessage(
            `เชื่อมต่อ Google Sheet หลักที่ผูกกับแอป ("${ensured.metadata.title}") เรียบร้อยแล้ว`
          );
        }
      });
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleRefreshData = async () => {
    if (!connectedMetadata || !selectedSheetTitle) return;
    setNoticeMessage(null);
    try {
      await runWithFreshToken(async (token) => {
        await loadSheetData(token, connectedMetadata, selectedSheetTitle);
      });
    } catch (err) {
      handleApiError(err);
    }
  };

  const handleInitializeHeaders = () => {
    if (!connectedMetadata || !selectedSheetTitle) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการเขียนหัวตารางใน Google Sheets',
      description: `ระบบจะเขียนหัวตารางมาตรฐานลงในแถวที่ 1 (A1:J1) ของแท็บ "${targetTab}" ในไฟล์ "${targetMeta.title}"`,
      details: [
        'คอลัมน์: รหัสรายการ, วันที่/เวลา, ประเภทสินค้า, รายละเอียดสินค้า, จำนวน, ราคาต่อหน่วย, ยอดรวม, ประเภทการขาย, ร้านค้า (Store), หมายเหตุ',
        'หมายเหตุ: หากมีข้อมูลเดิมอยู่ในแถวที่ 1 ข้อมูลในแถวนั้นจะถูกแทนที่',
      ],
      confirmLabel: 'ยืนยันเขียนหัวตาราง',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setIsMutating(true);
        try {
          await initializeSheetHeaders(
            token,
            targetMeta.spreadsheetId,
            targetTab
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage('เพิ่มหัวตารางพร้อมคอลัมน์ "ร้านค้า (Store)" เรียบร้อยแล้ว');
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleUpgradeStoreHeaders = () => {
    if (!connectedMetadata || !selectedSheetTitle) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setConfirmState({
      isOpen: true,
      title: 'เพิ่มหัวคอลัมน์ "ร้านค้า (Store)" ใน Google Sheets',
      description: `ระบบจะเพิ่มหัวคอลัมน์ "ร้านค้า (Store)" ลงในแถวที่ 1 ของทุกแท็บที่มีอยู่ในไฟล์ "${targetMeta.title}" (ข้อมูลเดิมในทุกแถวจะไม่ถูกลบ)`,
      details: [
        `แท็บรายการขาย: ${targetTab} (คอลัมน์ I)`,
        'แท็บสินค้า, ยอดยกมา, ตรวจนับสต็อก (คอลัมน์ท้ายสุดของแต่ละตาราง)',
      ],
      confirmLabel: 'ยืนยันเพิ่มหัวคอลัมน์',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setIsMutating(true);
        try {
          await upgradeAllStoreColumnHeaders(
            token,
            targetMeta,
            targetTab,
            isLegacyProductIdFormat
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage('เพิ่มหัวคอลัมน์ "ร้านค้า (Store)" ครบทุกตารางแล้ว');
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  // Sales CRUD Handlers
  const handleSaveSalesBatch = async (batchRecords: SaleRecord[]) => {
    if (!connectedMetadata || !selectedSheetTitle) {
      setErrorMessage('กรุณาสร้างหรือเชื่อมต่อ Google Sheet ก่อนบันทึกการขาย');
      setIsFormOpen(false);
      setActiveView('sheets');
      return;
    }

    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsMutating(true);
    setErrorMessage(null);
    try {
      const saved = await runWithFreshToken(async (token) => {
        await appendSalesBatchToSheet(
          token,
          targetMeta.spreadsheetId,
          targetTab,
          batchRecords
        );
        await loadSheetData(token, targetMeta, targetTab);
        return true;
      });
      if (!saved) return;

      setIsFormOpen(false);
      setEditingRecord(null);
      setInitialSellProduct(null);

      const savedStore = batchRecords[0]?.storeName || storeNames[writeStoreSlot];
      setNoticeMessage(
        batchRecords.length > 1
          ? `บันทึก ${batchRecords.length} รายการ (ร้านค้า: ${savedStore}) ลง Google Sheets สำเร็จ`
          : `บันทึกรายการ ${batchRecords[0].id} (ร้านค้า: ${savedStore}) ลง Google Sheets สำเร็จ`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveSaleEdit = async (record: SaleRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !record.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsFormOpen(false);
    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการแก้ไขรายการใน Google Sheets',
      description: `ต้องการอัปเดตข้อมูลแถวที่ ${record.rowIndex} ในแท็บ "${targetTab}" ของไฟล์ "${targetMeta.title}" ใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${record.storeName}`,
        `รหัสรายการ: ${record.id}`,
        `ประเภทสินค้า: ${record.productCategory}${
          record.productName ? ` (${record.productName})` : ''
        }`,
        `จำนวน: ${formatNumber(record.quantity)} ชิ้น · ประเภทการขาย: ${record.saleType}`,
      ],
      confirmLabel: 'ยืนยันอัปเดตข้อมูล',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !record.rowIndex) return;
        setIsMutating(true);
        try {
          await updateSaleInSheet(
            token,
            targetMeta.spreadsheetId,
            targetTab,
            record.rowIndex,
            record
          );
          await loadSheetData(token, targetMeta, targetTab);
          setEditingRecord(null);
          setNoticeMessage(`อัปเดตรายการ ${record.id} ใน Google Sheets แล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleRequestDeleteSale = (record: SaleRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !record.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const sheetTab = targetMeta.sheets.find((s) => s.title === targetTab);
    if (!sheetTab) return;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการลบรายการออกจาก Google Sheets',
      description: `คุณกำลังจะลบรายการขายแถวที่ ${record.rowIndex} ออกจากไฟล์ "${targetMeta.title}" แท็บ "${targetTab}" อย่างถาวร`,
      details: [
        `ร้านค้า: ${record.storeName}`,
        `รหัสรายการ: ${record.id} · ${formatDateDisplay(record.date)}`,
        `ประเภทสินค้า: ${record.productCategory}${
          record.productName ? ` (${record.productName})` : ''
        }`,
        `จำนวน ${formatNumber(record.quantity)} ชิ้น · ช่องทาง ${record.saleType}`,
      ],
      confirmLabel: 'ยืนยันลบรายการ',
      variant: 'danger',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !record.rowIndex) return;
        setIsMutating(true);
        try {
          await deleteSaleFromSheet(
            token,
            targetMeta.spreadsheetId,
            sheetTab.sheetId,
            record.rowIndex
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(`ลบรายการ ${record.id} ออกจาก Google Sheets แล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  // Product Catalog Handlers
  const handleCreateProduct = async (product: ProductItem) => {
    if (!connectedMetadata || !selectedSheetTitle) return;
    const token = await requireToken();
    if (!token) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsMutating(true);
    setErrorMessage(null);
    try {
      const updatedMeta = await ensureProductsSheetExists(token, targetMeta);
      await appendProductToSheet(
        token,
        updatedMeta.spreadsheetId,
        product,
        isLegacyProductIdFormat
      );
      if (product.minStockQty !== undefined && !hasProductMinStockHeader) {
        await updateProductsMinStockBatchInSheet(
          token,
          updatedMeta,
          [{ product, minStockQty: product.minStockQty }],
          productMinStockColIndex,
          true
        );
      }
      await loadSheetData(token, updatedMeta, targetTab);
      setNoticeMessage(
        `เพิ่มสินค้า "${product.name}" (ร้านค้า: ${product.storeName}) ลงในคลังสินค้าแล้ว`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestUpdateProduct = (product: ProductItem) => {
    if (!connectedMetadata || !selectedSheetTitle || !product.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการแก้ไขสินค้าใน Google Sheets',
      description: `ต้องการอัปเดตข้อมูลสินค้าแถวที่ ${product.rowIndex} ในแท็บ "${PRODUCTS_SHEET_TITLE}" ใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${product.storeName}`,
        `รหัสสินค้า: ${product.id}`,
        `ชื่อสินค้า: ${product.name}`,
        `ประเภทสินค้า: ${product.category} · ราคา ฿${formatCurrency(
          product.unitPrice
        )}`,
        `จำนวนต่ำสุด (ROP): ${
          product.minStockQty !== undefined
            ? `${formatNumber(product.minStockQty)} ชิ้น`
            : 'ใช้เกณฑ์รวม'
        }`,
      ],
      confirmLabel: 'ยืนยันแก้ไขสินค้า',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !product.rowIndex) return;
        setIsMutating(true);
        try {
          await updateProductInSheet(
            token,
            targetMeta.spreadsheetId,
            product.rowIndex,
            product,
            isLegacyProductIdFormat
          );
          if (product.minStockQty !== undefined && !hasProductMinStockHeader) {
            await updateProductsMinStockBatchInSheet(
              token,
              targetMeta,
              [{ product, minStockQty: product.minStockQty }],
              productMinStockColIndex,
              true
            );
          }
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(`อัปเดตสินค้า "${product.name}" เรียบร้อยแล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleBatchUpdateProductMinStocks = async (
    updates: { product: ProductItem; minStockQty: number | undefined }[]
  ) => {
    if (!connectedMetadata || !selectedSheetTitle || updates.length === 0) {
      return;
    }
    const token = await requireToken();
    if (!token) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsMutating(true);
    setErrorMessage(null);
    try {
      await updateProductsMinStockBatchInSheet(
        token,
        targetMeta,
        updates,
        productMinStockColIndex,
        !hasProductMinStockHeader
      );
      await loadSheetData(token, targetMeta, targetTab);
      setNoticeMessage(
        `บันทึกจำนวนต่ำสุด (ROP) จำนวน ${updates.length} รายการลง Google Sheets เรียบร้อยแล้ว`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestDeleteProduct = (product: ProductItem) => {
    if (!connectedMetadata || !selectedSheetTitle || !product.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const prodTab = targetMeta.sheets.find(
      (s) => s.title === PRODUCTS_SHEET_TITLE
    );
    if (!prodTab) return;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการลบสินค้าออกจากคลัง',
      description: `ต้องการลบสินค้าแถวที่ ${product.rowIndex} ออกจากแท็บ "${PRODUCTS_SHEET_TITLE}" อย่างถาวรใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${product.storeName}`,
        `รหัสสินค้า: ${product.id} · ${product.name}`,
        `ประเภท: ${product.category} · ราคา ฿${formatCurrency(product.unitPrice)}`,
      ],
      confirmLabel: 'ยืนยันลบสินค้า',
      variant: 'danger',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !product.rowIndex) return;
        setIsMutating(true);
        try {
          await deleteProductFromSheet(
            token,
            targetMeta.spreadsheetId,
            prodTab.sheetId,
            product.rowIndex
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(`ลบสินค้า "${product.name}" ออกจากคลังแล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleQuickSellProduct = (product: ProductItem) => {
    setEditingRecord(null);
    setInitialSellProduct(product);
    setIsFormOpen(true);
  };

  // Opening Stock (ยอดยกมาตั้งต้น) Handlers
  const handleSaveOpeningStocksBatch = async (items: OpeningStockRecord[]) => {
    if (!connectedMetadata || !selectedSheetTitle || items.length === 0) return;
    const token = await requireToken();
    if (!token) return;
    const targetMeta = connectedMetadata;
    const safeSalesTab = resolveSafeSalesTabTitle(
      targetMeta.sheets,
      selectedSheetTitle
    );

    setIsMutating(true);
    setErrorMessage(null);
    try {
      let updatedMeta = await ensureOpeningStockSheetExists(token, targetMeta);
      let nextSalesTab = safeSalesTab;
      if (!nextSalesTab) {
        const ensuredSales = await ensureSalesSheetExists(token, updatedMeta);
        updatedMeta = ensuredSales.metadata;
        nextSalesTab = ensuredSales.salesSheetTitle;
      }
      await appendOpeningStocksBatchToSheet(
        token,
        updatedMeta.spreadsheetId,
        items
      );
      await loadSheetData(token, updatedMeta, nextSalesTab);
      setNoticeMessage(
        `บันทึกยอดยกมาตั้งต้นจำนวน ${items.length} รายการ (ร้านค้า: ${items[0].storeName}) ลงแท็บ "${OPENING_STOCK_SHEET_TITLE}" เรียบร้อยแล้ว`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestUpdateOpeningStock = (rec: OpeningStockRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !rec.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการแก้ไขยอดยกมาใน Google Sheets',
      description: `ต้องการอัปเดตข้อมูลยอดยกมาแถวที่ ${rec.rowIndex} ในแท็บ "${OPENING_STOCK_SHEET_TITLE}" ใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${rec.storeName}`,
        `วันที่ตั้งต้น: ${rec.effectiveDate} · รหัส ${rec.id}`,
        `สินค้า: ${rec.productName} (${rec.category})`,
        `จำนวนยอดยกมา: ${formatNumber(rec.quantity)} ชิ้น`,
      ],
      confirmLabel: 'ยืนยันแก้ไขยอดยกมา',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !rec.rowIndex) return;
        setIsMutating(true);
        try {
          await updateOpeningStockInSheet(
            token,
            targetMeta.spreadsheetId,
            rec.rowIndex,
            rec
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(
            `อัปเดตยอดยกมาของ "${rec.productName}" เรียบร้อยแล้ว`
          );
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleRequestDeleteOpeningStock = (rec: OpeningStockRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !rec.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const openingTab = targetMeta.sheets.find(
      (s) => s.title === OPENING_STOCK_SHEET_TITLE
    );
    if (!openingTab) return;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการลบรายการยอดยกมา',
      description: `ต้องการลบยอดยกมาแถวที่ ${rec.rowIndex} ออกจากแท็บ "${OPENING_STOCK_SHEET_TITLE}" อย่างถาวรใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${rec.storeName}`,
        `วันที่ตั้งต้น: ${rec.effectiveDate} · รหัส ${rec.id}`,
        `สินค้า: ${rec.productName} (${rec.category})`,
        `จำนวนยอดยกมา: ${formatNumber(rec.quantity)} ชิ้น`,
      ],
      confirmLabel: 'ยืนยันลบรายการ',
      variant: 'danger',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !rec.rowIndex) return;
        setIsMutating(true);
        try {
          await deleteOpeningStockFromSheet(
            token,
            targetMeta.spreadsheetId,
            openingTab.sheetId,
            rec.rowIndex
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(
            `ลบยอดยกมาของ "${rec.productName}" เรียบร้อยแล้ว`
          );
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  // Daily Stock Count Handlers
  const handleSaveStockCounts = async (items: StockCountRecord[]) => {
    if (!connectedMetadata || !selectedSheetTitle || items.length === 0) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsMutating(true);
    setErrorMessage(null);
    try {
      const saved = await runWithFreshToken(async (token) => {
        const updatedMeta = await ensureStockCountSheetExists(token, targetMeta);
        await appendStockCountsBatchToSheet(
          token,
          updatedMeta.spreadsheetId,
          items
        );
        await loadSheetData(token, updatedMeta, targetTab);
        return true;
      });
      if (!saved) return;
      setNoticeMessage(
        `บันทึกผลตรวจนับสินค้า ณ วันที่ ${items[0].countDate} (ร้านค้า: ${items[0].storeName}) จำนวน ${items.length} รายการ ลงแท็บ "${STOCK_COUNT_SHEET_TITLE}" แล้ว`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestDeleteStockCount = (rec: StockCountRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !rec.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const scTab = targetMeta.sheets.find(
      (s) => s.title === STOCK_COUNT_SHEET_TITLE
    );
    if (!scTab) return;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการลบบันทึกผลตรวจนับสินค้า',
      description: `ต้องการลบบันทึกการตรวจนับแถวที่ ${rec.rowIndex} ออกจากแท็บ "${STOCK_COUNT_SHEET_TITLE}" อย่างถาวรใช่หรือไม่?`,
      details: [
        `ร้านค้า: ${rec.storeName}`,
        `วันที่ตรวจนับ: ${rec.countDate} · รหัส ${rec.id}`,
        `สินค้า: ${rec.productName} (${rec.category})`,
        `ตั้งต้น ${formatNumber(rec.systemQty)} · นับจริง ${formatNumber(
          rec.actualQty
        )} · ผลต่าง ${rec.variance > 0 ? `+${rec.variance}` : rec.variance}`,
      ],
      confirmLabel: 'ยืนยันลบบันทึก',
      variant: 'danger',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !rec.rowIndex) return;
        setIsMutating(true);
        try {
          await deleteStockCountFromSheet(
            token,
            targetMeta.spreadsheetId,
            scTab.sheetId,
            rec.rowIndex
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(
            `ลบบันทึกผลตรวจนับของ "${rec.productName}" เรียบร้อยแล้ว`
          );
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  // Unpaid Bills (บิลค้างจ่าย) Handlers
  const handleCreateUnpaidBillsBatch = async (bills: UnpaidBillRecord[]) => {
    if (!connectedMetadata || !selectedSheetTitle || bills.length === 0) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setIsMutating(true);
    setErrorMessage(null);
    try {
      const saved = await runWithFreshToken(async (token) => {
        const updatedMeta = await ensureUnpaidBillsSheetExists(
          token,
          targetMeta
        );
        await appendUnpaidBillsBatchToSheet(
          token,
          updatedMeta.spreadsheetId,
          bills
        );
        await loadSheetData(token, updatedMeta, targetTab);
        return true;
      });
      if (!saved) return;
      setNoticeMessage(
        bills.length > 1
          ? `บันทึกบิลค้างจ่ายของ "${bills[0].customerName}" จำนวน ${bills.length} รายการ ลงแท็บ "${UNPAID_BILLS_SHEET_TITLE}" เรียบร้อยแล้ว`
          : `บันทึกบิลค้างจ่ายของ "${bills[0].customerName}" ลงแท็บ "${UNPAID_BILLS_SHEET_TITLE}" เรียบร้อยแล้ว`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestUpdateUnpaidBill = (bill: UnpaidBillRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !bill.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการแก้ไขบิลค้างจ่ายใน Google Sheets',
      description: `ต้องการอัปเดตข้อมูลบิลแถวที่ ${bill.rowIndex} ในแท็บ "${UNPAID_BILLS_SHEET_TITLE}" ใช่หรือไม่?`,
      details: [
        `รหัสบิล: ${bill.id} · ลูกค้า: ${bill.customerName}`,
        `รายการ: ${bill.productName || '—'} · จำนวน ${formatNumber(
          bill.quantity
        )} ชิ้น`,
        `สถานะ: ${bill.status}${
          bill.paidDate ? ` (ชำระวันที่ ${bill.paidDate})` : ''
        }`,
      ],
      confirmLabel: 'ยืนยันแก้ไขบิล',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !bill.rowIndex) return;
        setIsMutating(true);
        try {
          await updateUnpaidBillInSheet(
            token,
            targetMeta.spreadsheetId,
            bill.rowIndex,
            bill
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(`อัปเดตบิล ${bill.id} เรียบร้อยแล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleRequestMarkPaidUnpaidBill = (bill: UnpaidBillRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !bill.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}`;
    const updatedBill: UnpaidBillRecord = {
      ...bill,
      status: 'ชำระแล้ว',
      paidDate: todayStr,
    };

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันรับชำระบิลค้างจ่าย',
      description: `ต้องการเปลี่ยนสถานะบิล "${bill.id}" ของลูกค้า "${bill.customerName}" เป็น "ชำระแล้ว" ณ วันที่ ${todayStr} ใช่หรือไม่?`,
      details: [
        `รายการ: ${bill.productName || '—'} · จำนวน ${formatNumber(
          bill.quantity
        )} ชิ้น`,
      ],
      confirmLabel: 'ยืนยันรับชำระแล้ว',
      variant: 'primary',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !bill.rowIndex) return;
        setIsMutating(true);
        try {
          await updateUnpaidBillInSheet(
            token,
            targetMeta.spreadsheetId,
            bill.rowIndex,
            updatedBill
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(
            `รับชำระบิล ${bill.id} (${bill.customerName}) เรียบร้อยแล้ว`
          );
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  const handleRequestDeleteUnpaidBill = (bill: UnpaidBillRecord) => {
    if (!connectedMetadata || !selectedSheetTitle || !bill.rowIndex) return;
    const targetMeta = connectedMetadata;
    const targetTab = selectedSheetTitle;
    const unpaidTab = targetMeta.sheets.find(
      (s) => s.title === UNPAID_BILLS_SHEET_TITLE
    );
    if (!unpaidTab) return;

    setConfirmState({
      isOpen: true,
      title: 'ยืนยันการลบบิลค้างจ่าย',
      description: `ต้องการลบบิลแถวที่ ${bill.rowIndex} ออกจากแท็บ "${UNPAID_BILLS_SHEET_TITLE}" อย่างถาวรใช่หรือไม่?`,
      details: [
        `รหัสบิล: ${bill.id} · ลูกค้า: ${bill.customerName}`,
        `รายการ: ${bill.productName || '—'} · จำนวน ${formatNumber(
          bill.quantity
        )} ชิ้น`,
      ],
      confirmLabel: 'ยืนยันลบบิล',
      variant: 'danger',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !bill.rowIndex) return;
        setIsMutating(true);
        try {
          await deleteUnpaidBillFromSheet(
            token,
            targetMeta.spreadsheetId,
            unpaidTab.sheetId,
            bill.rowIndex
          );
          await loadSheetData(token, targetMeta, targetTab);
          setNoticeMessage(`ลบบิล ${bill.id} ออกจาก Google Sheets แล้ว`);
        } catch (err) {
          handleApiError(err);
        } finally {
          setIsMutating(false);
        }
      },
    });
  };

  // Single-store mode: display all rows loaded from the connected Google Sheet
  const records = resolvedRecords;
  const products = resolvedProducts;
  const openingStocks = resolvedOpeningStocks;
  const stockCounts = resolvedStockCounts;
  const unpaidBills = resolvedUnpaidBills;

  // Full-period inventory for Store 1 (used for Overview Low-Stock panel)
  const storeInventory = useMemo(
    () =>
      computeInventoryAsOfDate(records, products, '9999-12-31', openingStocks),
    [records, products, openingStocks]
  );

  const storefrontInventorySummary = useMemo(() => {
    const priceByName = new Map<string, number>();
    for (const p of products) {
      const key = cleanProductName(p.name).toLowerCase();
      if (key && p.unitPrice > 0 && !priceByName.has(key)) {
        priceByName.set(key, p.unitPrice);
      }
    }
    for (const r of records) {
      const key = cleanProductName(r.productName).toLowerCase();
      if (key && r.unitPrice > 0 && !priceByName.has(key)) {
        priceByName.set(key, r.unitPrice);
      }
    }

    let totalQty = 0;
    let totalValue = 0;
    for (const item of storeInventory) {
      totalQty += item.systemQty;
      const key = cleanProductName(item.productName).toLowerCase();
      const unitPrice = priceByName.get(key) || 0;
      totalValue += item.systemQty * unitPrice;
    }

    return {
      totalValue,
      totalQty,
      totalSku: products.length,
    };
  }, [products, records, storeInventory]);

  const todayKey = useMemo(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )}`;
  }, []);

  const todayDisplayLabel = useMemo(() => {
    const d = new Date(`${todayKey}T00:00:00`);
    if (Number.isNaN(d.getTime())) return todayKey;
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  }, [todayKey]);

  const currentMonthKey = useMemo(() => todayKey.slice(0, 7), [todayKey]);

  const topCardPeriodInfo = useMemo(() => {
    if (dateRange === 'today') {
      return {
        badgeText: `TODAY'S SUMMARY · ${todayDisplayLabel}`,
        subtitlePrefix: 'สรุปยอดจำนวนสินค้าวันนี้ของ',
        shortPill: 'วันนี้',
      };
    }
    if (dateRange === '7d') {
      return {
        badgeText: 'SUMMARY · 7 วันล่าสุด',
        subtitlePrefix: 'สรุปยอดจำนวนสินค้า 7 วันล่าสุดของ',
        shortPill: '7 วัน',
      };
    }
    if (dateRange === 'month') {
      return {
        badgeText: `SUMMARY · ${formatMonthLabel(currentMonthKey)}`,
        subtitlePrefix: 'สรุปยอดจำนวนสินค้าเดือนนี้ของ',
        shortPill: 'เดือนนี้',
      };
    }
    return {
      badgeText: 'SUMMARY · ทั้งหมด',
      subtitlePrefix: 'สรุปยอดจำนวนสินค้าทั้งหมดของ',
      shortPill: 'ทั้งหมด',
    };
  }, [dateRange, todayDisplayLabel, currentMonthKey]);

  // Period-aware separate piece-count metrics (ยกมา / บิลค้าง / รับเข้า / ขายออก / ขายออก-ปกติ / ขายออก-โปรโมชั่น / คงเหลือ / ยอดต่าง)
  // synced with dateRange ('all' separates ยอดยกมาตั้งต้น from all รับเข้า cleanly; 'month' / '7d' / 'today' show period carry-over + period movements)
  const topCardStats = useMemo(() => {
    const activeUnpaidBills = unpaidBills.filter(
      (b) => b.status === 'ค้างจ่าย'
    );
    const allActiveUnpaidQty =
      activeUnpaidBills.reduce((acc, b) => acc + b.quantity, 0) +
      computeSalesSummary(records).unpaidBillQty;

    let openingQty = 0;
    let remainingQty = 0;
    let stockInQty = 0;
    let normalSoldQty = 0;
    let promoSoldQty = 0;
    let soldQty = 0;
    let withdrawQty = 0;
    let unpaidQty = 0;
    let filteredCounts: StockCountRecord[] = [];

    if (dateRange === 'all') {
      openingQty = openingStocks.reduce((acc, op) => acc + op.quantity, 0);
      remainingQty = storeInventory.reduce(
        (acc, item) => acc + item.systemQty,
        0
      );

      let unpaidFromLegacy = 0;
      for (const r of records) {
        if (r.saleType === 'รับเข้า') {
          stockInQty += r.quantity;
        } else if (r.saleType === 'เบิกออก') {
          withdrawQty += r.quantity;
        } else if (r.saleType === 'บิลค้างจ่าย') {
          unpaidFromLegacy += r.quantity;
        } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
          promoSoldQty += r.quantity;
          soldQty += r.quantity;
        } else if (isOutboundSaleType(r.saleType)) {
          normalSoldQty += r.quantity;
          soldQty += r.quantity;
        }
      }

      unpaidQty =
        activeUnpaidBills.reduce((acc, b) => acc + b.quantity, 0) +
        unpaidFromLegacy;
      filteredCounts = stockCounts;
    } else if (dateRange === 'month') {
      const monthlyItems = computeMonthlyProductSummaryWithCarryOver(
        records,
        products,
        currentMonthKey,
        openingStocks
      );
      let unpaidFromLegacy = 0;
      for (const item of monthlyItems) {
        openingQty += item.carryOverQty;
        stockInQty += item.stockInQty;
        normalSoldQty += item.normalSaleQty;
        promoSoldQty += item.promoSaleQty;
        withdrawQty += item.withdrawQty;
        remainingQty += item.netStockQty;
        unpaidFromLegacy += item.unpaidBillQty;
      }
      soldQty = normalSoldQty + promoSoldQty;

      const unpaidFromBills = activeUnpaidBills
        .filter((b) => getMonthKey(b.billDate) === currentMonthKey)
        .reduce((acc, b) => acc + b.quantity, 0);
      unpaidQty = unpaidFromBills + unpaidFromLegacy;

      filteredCounts = stockCounts.filter(
        (sc) => getMonthKey(sc.countDate) === currentMonthKey
      );
    } else {
      let startKey = todayKey;
      if (dateRange === '7d') {
        const d = new Date(`${todayKey}T00:00:00`);
        d.setDate(d.getDate() - 6);
        const pad = (n: number) => String(n).padStart(2, '0');
        startKey = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(
          d.getDate()
        )}`;
      }

      const recordsBeforeStart = records.filter((r) => {
        const dk = getDateKey(r.date);
        return /^\d{4}-\d{2}-\d{2}$/.test(dk) && dk < startKey;
      });
      const invBeforeStart = computeInventoryAsOfDate(
        recordsBeforeStart,
        products,
        todayKey,
        openingStocks
      );
      const invAsOfToday = computeInventoryAsOfDate(
        records,
        products,
        todayKey,
        openingStocks
      );

      openingQty = invBeforeStart.reduce(
        (acc, item) => acc + item.systemQty,
        0
      );
      remainingQty = invAsOfToday.reduce(
        (acc, item) => acc + item.systemQty,
        0
      );

      let unpaidFromLegacy = 0;
      for (const r of records) {
        const dk = getDateKey(r.date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dk)) continue;
        if (dk < startKey || dk > todayKey) continue;
        if (r.saleType === 'รับเข้า') {
          stockInQty += r.quantity;
        } else if (r.saleType === 'เบิกออก') {
          withdrawQty += r.quantity;
        } else if (r.saleType === 'บิลค้างจ่าย') {
          unpaidFromLegacy += r.quantity;
        } else if (r.saleType === 'ขายออก-โปรโมชั่น') {
          promoSoldQty += r.quantity;
          soldQty += r.quantity;
        } else if (isOutboundSaleType(r.saleType)) {
          normalSoldQty += r.quantity;
          soldQty += r.quantity;
        }
      }

      const unpaidFromBills = activeUnpaidBills
        .filter((b) => {
          const dk = getDateKey(b.billDate);
          return /^\d{4}-\d{2}-\d{2}$/.test(dk) && dk >= startKey && dk <= todayKey;
        })
        .reduce((acc, b) => acc + b.quantity, 0);
      unpaidQty = unpaidFromBills + unpaidFromLegacy;

      filteredCounts = stockCounts.filter((sc) => {
        const dk = getDateKey(sc.countDate);
        return /^\d{4}-\d{2}-\d{2}$/.test(dk) && dk >= startKey && dk <= todayKey;
      });
    }

    const sortedCounts = [...filteredCounts].sort(
      (a, b) =>
        getDateKey(a.countDate).localeCompare(getDateKey(b.countDate)) ||
        (a.rowIndex ?? 0) - (b.rowIndex ?? 0)
    );
    const latestVarianceByProduct = new Map<string, number>();
    for (const sc of sortedCounts) {
      const key = cleanProductName(sc.productName).toLowerCase();
      if (key) {
        latestVarianceByProduct.set(key, sc.variance);
      }
    }
    let varianceQty = 0;
    for (const v of latestVarianceByProduct.values()) {
      varianceQty += v;
    }

    return {
      openingQty,
      unpaidQty,
      stockInQty,
      normalSoldQty,
      promoSoldQty,
      soldQty,
      withdrawQty,
      remainingQty,
      varianceQty,
      allActiveUnpaidBillCount: activeUnpaidBills.length,
      allActiveUnpaidQty,
    };
  }, [
    dateRange,
    records,
    products,
    openingStocks,
    unpaidBills,
    stockCounts,
    storeInventory,
    todayKey,
    currentMonthKey,
  ]);

  // Derived analytics (filtered by date range)
  const filteredByDate = useMemo(
    () => filterRecordsByDateRange(records, dateRange),
    [records, dateRange]
  );

  const summary = useMemo(
    () => computeSalesSummary(filteredByDate),
    [filteredByDate]
  );

  const storeStats = useMemo(
    () => ({
      store1: {
        slotId: 'store1' as StoreSlotId,
        txCount: records.length,
        productCount: products.length,
        soldQty: summary.soldQuantity,
      },
      store2: {
        slotId: 'store2' as StoreSlotId,
        txCount: 0,
        productCount: 0,
        soldQty: 0,
      },
      store3: {
        slotId: 'store3' as StoreSlotId,
        txCount: 0,
        productCount: 0,
        soldQty: 0,
      },
    }),
    [records.length, products.length, summary.soldQuantity]
  );

  const categoryTrends = useMemo(
    () => computeCategoryTrends(filteredByDate),
    [filteredByDate]
  );

  const dailyTrends = useMemo(
    () => computeDailyTrends(filteredByDate),
    [filteredByDate]
  );

  const bestSellerProducts = useMemo(
    () => computeBestSellingProducts(filteredByDate, 'all', 'quantity'),
    [filteredByDate]
  );

  const existingCategories = useMemo(
    () => Array.from(new Set(records.map((r) => r.productCategory))),
    [records]
  );

  const openNewSaleModal = () => {
    if (!connectedMetadata || !selectedSheetTitle) {
      setActiveView('sheets');
      setErrorMessage(
        'กรุณาสร้างหรือเชื่อมต่อ Google Sheet ก่อนบันทึก Transaction'
      );
      return;
    }
    setEditingRecord(null);
    setInitialSellProduct(null);
    setIsFormOpen(true);
  };

  const activeStoreLabel = storeNames.store1;

  const navItems: {
    id: WorkspaceView;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }[] = [
    {
      id: 'overview',
      label: 'ภาพรวมและเทรน',
      shortLabel: 'ภาพรวม',
      icon: BarChart3,
    },
    {
      id: 'ledger',
      label: 'รายการ Transaction',
      shortLabel: 'รายการขาย',
      icon: Table2,
      badgeCount: records.length > 0 ? records.length : undefined,
    },
    {
      id: 'unpaid',
      label: 'บิลค้างจ่าย',
      shortLabel: 'บิลค้างจ่าย',
      icon: ReceiptText,
      badgeCount:
        topCardStats.allActiveUnpaidBillCount > 0
          ? topCardStats.allActiveUnpaidBillCount
          : undefined,
    },
    {
      id: 'products',
      label: 'ตารางสินค้า',
      shortLabel: 'สินค้า',
      icon: Package,
      badgeCount: products.length > 0 ? products.length : undefined,
    },
    {
      id: 'opening',
      label: 'ยอดยกมาตั้งต้น',
      shortLabel: 'ยอดยกมา',
      icon: ArchiveRestore,
    },
    {
      id: 'monthly',
      label: 'รายงานประจำเดือน',
      shortLabel: 'ประจำเดือน',
      icon: CalendarRange,
    },
    {
      id: 'stockcount',
      label: 'ตรวจนับสินค้า',
      shortLabel: 'ตรวจนับ',
      icon: ClipboardCheck,
    },
    {
      id: 'sheets',
      label: 'เชื่อมต่อ Google Sheets',
      shortLabel: 'Sheets',
      icon: FileSpreadsheet,
    },
  ];

  const primaryNavItems = navItems.slice(0, 6);
  const utilityNavItems = navItems.slice(6);

  const globalSearchMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { products: [] as ProductItem[], records: [] as SaleRecord[] };
    const matchedProducts = products
      .filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedRecords = records
      .filter((r) =>
        `${r.productName} ${r.productCategory} ${r.saleType} ${r.note || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 5);
    return { products: matchedProducts, records: matchedRecords };
  }, [globalSearch, products, records]);

  const avatarSrc =
    !avatarFailed && user?.photoURL ? user.photoURL : MASCOT_AVATAR_SRC;

  const currentTimeDisplay = useMemo(() => {
    const now = new Date();
    return new Intl.DateTimeFormat('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(now);
  }, []);

  // Sign-In Screen when unauthenticated or token unavailable
  if (needsAuth) {
    return (
      <div className="flex min-h-screen flex-col justify-between">
        <header className="bg-[#FBF5EA]">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-3.5">
            <div className="flex items-center gap-3">
              <TinyRoseMark className="h-6 w-6 shrink-0" />
              <div>
                <div className="font-display text-xl font-bold tracking-tight text-[#4D241E]">
                  สมุดบัญชีขาย
                </div>
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9A5959]">
                  <span>Soft Spring Workspace</span>
                </div>
              </div>
            </div>
            <div className="rounded-sm px-3 py-1 text-xs font-semibold washi-tape-mint">
              GOOGLE SHEETS SYNC
            </div>
          </div>
          <div className="spring-stitch-rule w-full" />
        </header>

        <main className="mx-auto my-auto w-full max-w-5xl px-4 py-8 sm:px-6">
          <div className="paper-card overflow-hidden">
            <div className="sage-card-header flex flex-wrap items-center justify-between gap-3 px-6 py-4 sm:px-8">
              <div className="flex items-center gap-2.5">
                <TinyRoseMark className="h-5 w-5" />
                <span className="font-display text-base font-bold tracking-wide text-[#FCF8F0]">
                  สมุดบัญชีขายและคลังสินค้าออนไลน์
                </span>
              </div>
              <span className="text-xs font-medium text-[#EBF2E4]">
                ซิงค์ข้อมูลตรงกับ Google Sheets
              </span>
            </div>

            <div className="grid grid-cols-1 gap-8 px-6 py-7 lg:grid-cols-12 lg:px-8">
              <div className="lg:col-span-7">
                <div className="flex items-center gap-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-[#DDD0B8] bg-[#F6EFE1] shadow-sm">
                    {!bannerFailed ? (
                      <img
                        src={MASCOT_AVATAR_SRC}
                        alt="โลโก้ร้านค้าสมุดบัญชีขาย"
                        referrerPolicy="no-referrer"
                        onError={() => setBannerFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-[#E9EFE2]">
                        <TinyRoseMark className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#756353]">
                      ระบบบันทึกสต็อก &amp; ยอดขาย
                    </div>
                    <h1 className="mt-0.5 text-balance font-display text-2xl font-bold leading-snug text-[#4D241E] sm:text-3xl">
                      บันทึกการขายและสต็อกสินค้าบน Google Sheet
                    </h1>
                  </div>
                </div>

                <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#756353]">
                  บันทึก Transaction ขาย-รับเข้า-เบิกออก-คืนสินค้า แยกแท็บบิลค้างจ่าย รายงานประจำเดือน และตรวจนับสต็อกครบจบในไฟล์ Google Sheet เดียว
                </p>

                <div className="mt-6 flex flex-col items-start gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <GoogleSignInButton
                      onClick={() => handleLogin(false)}
                      disabled={isLoggingIn}
                      label={
                        isLoggingIn ? 'กำลังเข้าสู่ระบบ...' : 'Sign in with Google'
                      }
                    />
                    {getLastSignedInEmail() && (
                      <button
                        type="button"
                        disabled={isLoggingIn}
                        onClick={() => handleLogin(true)}
                        className="tactile-btn-cream rounded-full px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        เปลี่ยนบัญชี Google
                      </button>
                    )}
                  </div>
                  {getLastSignedInEmail() && (
                    <div className="text-xs font-medium text-[#5C433B]">
                      บัญชีที่จำไว้:{' '}
                      <span className="font-semibold text-[#546646]">
                        {getLastSignedInEmail()}
                      </span>
                    </div>
                  )}
                  {errorMessage && (
                    <div className="rounded-xl border border-[#DF8A89] bg-[#FBEAEA] px-3.5 py-2 text-xs font-medium text-[#8B2E31]">
                      {errorMessage}
                    </div>
                  )}
                  <p className="text-xs text-[#938271]">
                    เข้าสู่ระบบด้วยบัญชี Google เพื่อเปิดใช้งานข้อมูลจาก Google Sheet ที่ผูกไว้กับแอปนี้อัตโนมัติ
                  </p>
                  {DEFAULT_BOUND_SPREADSHEET_ID && (
                    <div className="rounded-xl border border-[#DFD2BC] bg-[#F6EFE1] px-3 py-1.5 text-[11px] text-[#5C433B]">
                      Sheet ที่ผูกกับแอป:{' '}
                      <code className="font-mono font-semibold text-[#4D241E]">
                        {DEFAULT_BOUND_SPREADSHEET_ID}
                      </code>
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="paper-card-soft flex h-full flex-col justify-between p-5">
                  <div>
                    <div className="mb-3 flex items-center justify-between border-b border-[#E5DAC5] pb-2.5">
                      <span className="font-display text-sm font-bold text-[#4D241E]">
                        ความสามารถของระบบ
                      </span>
                      <TinyRoseMark className="h-4 w-4" />
                    </div>
                    <div className="divide-y divide-[#E7DCC8] text-sm">
                      <div className="flex items-center justify-between gap-3 py-3">
                        <span className="font-semibold text-[#4D241E]">
                          บันทึกขาย &amp; รับเข้า
                        </span>
                        <span className="text-right text-xs text-[#756353]">
                          ปกติ โปรโมชั่น รับเข้า เบิกออก คืนสินค้า
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3">
                        <span className="font-semibold text-[#4D241E]">
                          แท็บบิลค้างจ่าย
                        </span>
                        <span className="text-right text-xs text-[#756353]">
                          ติดตามหนี้ค้างรับและกดรับชำระ
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3">
                        <span className="font-semibold text-[#4D241E]">
                          รายงานประจำเดือน
                        </span>
                        <span className="text-right text-xs text-[#756353]">
                          วันที่ 1–31 พร้อมยอดยกมา
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3">
                        <span className="font-semibold text-[#4D241E]">
                          ตรวจนับสินค้า
                        </span>
                        <span className="text-right text-xs text-[#756353]">
                          เทียบตั้งต้น นับจริง ผลต่าง
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="mt-4 flex justify-center pt-2">
                    <RoseSprigFlourish className="h-4 w-24" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>

        <footer className="border-t border-[#DDD0B8] bg-[#FBF5EA] px-6 py-3.5 text-center text-xs text-[#756353]">
          ข้อมูลการขายและสต็อกทั้งหมดถูกจัดเก็บในสเปรดชีต Google Sheets ของผู้ใช้งานโดยตรง
        </footer>
      </div>
    );
  }

  const shopTitle = connectedMetadata
    ? `${activeStoreLabel} · ${connectedMetadata.title}`
    : `${activeStoreLabel} (ยังไม่เชื่อมต่อ Google Sheet)`;

  const activeNavMeta = navItems.find((n) => n.id === activeView);

  return (
    <div className="flex min-h-screen flex-col text-[#3F2822]">
      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#3F2822]/45 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Mobile Navigation Drawer (Sage-Olive Theme) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-[#4B5B3E] bg-gradient-to-b from-[#738563] via-[#677957] to-[#586A4A] text-[#FAF5EA] transition-transform duration-200 lg:hidden ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#526344] bg-[#FBF5EA] px-5 text-[#4D241E]">
          <div className="flex items-center gap-2">
            <TinyRoseMark className="h-5 w-5" />
            <span className="font-display text-lg font-bold tracking-tight">
              สมุดบัญชีขาย
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-lg p-1.5 text-[#756353] hover:bg-[#EDE2CF]"
            aria-label="ปิดเมนู"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 divide-y divide-[#5A6C4C]/60 overflow-y-auto px-3 py-3" aria-label="เมนูหลัก">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileNavOpen(false);
                }}
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 whitespace-nowrap rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#869875] font-semibold text-[#FCF8F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'text-[#EBF2E4] hover:bg-[#7A8D69]/60'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0 text-[#F4ECDC]" />
                  <span>{item.label}</span>
                </span>
                {item.badgeCount !== undefined && (
                  <span className="font-mono-nums inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#DE8A89] px-1.5 text-[11px] font-bold text-white">
                    {formatNumber(item.badgeCount)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#4E5F41] bg-[#516244] p-4 text-xs text-[#EBF2E4]">
          <div className="truncate font-semibold text-[#FCF8F0]">
            {user?.email || user?.displayName || 'บัญชี Google'}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#7E916D] bg-[#667856] px-3 py-2 text-xs font-semibold text-[#FCF8F0] hover:bg-[#748763]"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Top Warm Parchment Header Bar */}
      <header className="sticky top-0 z-30 bg-[#FBF5EA]">
        <div className="flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-0">
          {/* Brand Zone (aligns with Sidebar width on desktop) */}
          <div
            className={`flex h-full shrink-0 items-center justify-between border-[#DDD0B8] lg:border-r lg:px-5 ${
              sidebarCollapsed ? 'lg:w-20 lg:justify-center' : 'lg:w-60'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-lg border border-[#DDD0B8] bg-[#FCF8F0] p-2 text-[#4D241E] hover:bg-[#F3E9D6] lg:hidden"
                aria-label="เปิดเมนู"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setActiveView('overview')}
                className="flex flex-col text-left whitespace-nowrap"
              >
                {sidebarCollapsed ? (
                  <TinyRoseMark className="h-7 w-7" />
                ) : (
                  <>
                    <span className="font-display text-xl font-bold leading-none tracking-tight text-[#4D241E] sm:text-2xl">
                      สมุดบัญชีขาย
                    </span>
                    <span className="mt-1 flex items-center gap-1 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#9A5959]">
                      <TinyRoseMark className="h-3 w-3 shrink-0" />
                      <span>{activeStoreLabel}</span>
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Center-Left Search Bar + Right Botanical Action Cluster & Profile */}
          <div className="flex min-w-0 flex-1 items-center justify-between gap-4 lg:px-6">
            {/* Functional Quick Search */}
            <div className="relative hidden max-w-md flex-1 md:block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#938271]" />
              <input
                type="text"
                value={globalSearch}
                onFocus={() => setGlobalSearchFocused(true)}
                onBlur={() =>
                  setTimeout(() => setGlobalSearchFocused(false), 180)
                }
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  setGlobalSearchFocused(true);
                }}
                placeholder="ค้นหาสินค้า, รายการขาย, ประเภทสินค้า..."
                aria-label="ค้นหาสินค้าหรือรายการขาย"
                className="h-10 w-full rounded-xl border border-[#DDD0B8] bg-[#F5EDE0] pl-10 pr-8 text-xs text-[#3F2822] placeholder:text-[#938271] focus:border-[#859573] focus:bg-[#FCF8F0] focus:outline-none"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#938271] hover:text-[#3F2822]"
                  aria-label="ล้างคำค้นหา"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}

              {globalSearchFocused && globalSearch.trim().length > 0 && (
                <div className="paper-card absolute left-0 right-0 top-11 z-40 max-h-80 overflow-y-auto p-2">
                  {globalSearchMatches.products.length === 0 &&
                  globalSearchMatches.records.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-[#756353]">
                      ไม่พบสินค้าหรือรายการที่ตรงกับ &quot;{globalSearch}&quot;
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {globalSearchMatches.products.length > 0 && (
                        <div>
                          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#5B6D4D]">
                            สินค้าในคลัง ({globalSearchMatches.products.length})
                          </div>
                          {globalSearchMatches.products.map((prod) => (
                            <button
                              key={`${prod.id}-${prod.rowIndex}`}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setGlobalSearch('');
                                setGlobalSearchFocused(false);
                                setActiveView('products');
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#F4ECDD]"
                            >
                              <span className="truncate font-semibold text-[#3F2822]">
                                {prod.name}
                              </span>
                              <span className="font-mono-nums shrink-0 text-[11px] text-[#756353]">
                                {prod.category} · ฿{formatCurrency(prod.unitPrice)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {globalSearchMatches.records.length > 0 && (
                        <div>
                          <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#9A4B4D]">
                            รายการ Transaction ({globalSearchMatches.records.length})
                          </div>
                          {globalSearchMatches.records.map((rec) => (
                            <button
                              key={`${rec.id}-${rec.rowIndex}`}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setGlobalSearch('');
                                setGlobalSearchFocused(false);
                                setActiveView('ledger');
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#F4ECDD]"
                            >
                              <span className="truncate font-semibold text-[#3F2822]">
                                {rec.productName || rec.productCategory}
                              </span>
                              <span className="font-mono-nums shrink-0 text-[11px] text-[#756353]">
                                {rec.saleType} · {formatNumber(rec.quantity)} ชิ้น
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Botanical Quick Actions & User Profile */}
            <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openNewSaleModal}
                  className="group flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors hover:bg-[#EFE6D5]"
                  title="บันทึก Transaction ใหม่"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#687B58] text-[#FCF8F0] shadow-xs transition-transform group-hover:scale-105">
                    <Plus className="h-4 w-4" />
                  </span>
                  <span className="hidden text-[10px] font-semibold text-[#4D241E] sm:block">
                    บันทึกขาย
                  </span>
                </button>

                {connectedMetadata && (
                  <button
                    type="button"
                    onClick={handleRefreshData}
                    disabled={isLoadingData}
                    className="group flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors hover:bg-[#EFE6D5] disabled:opacity-50"
                    title="ซิงค์ข้อมูลจาก Google Sheets"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#687B58] text-[#FCF8F0] shadow-xs transition-transform group-hover:scale-105">
                      <RefreshCw
                        className={`h-4 w-4 ${
                          isLoadingData ? 'animate-spin' : ''
                        }`}
                      />
                    </span>
                    <span className="hidden text-[10px] font-semibold text-[#4D241E] sm:block">
                      ซิงค์
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveView('sheets')}
                  className="group flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 transition-colors hover:bg-[#EFE6D5]"
                  title={
                    connectedMetadata
                      ? 'จัดการ Google Sheet'
                      : 'เชื่อมต่อ Google Sheet'
                  }
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#687B58] text-[#FCF8F0] shadow-xs transition-transform group-hover:scale-105">
                    <FileSpreadsheet className="h-4 w-4" />
                  </span>
                  <span className="hidden text-[10px] font-semibold text-[#4D241E] sm:block">
                    Sheets
                  </span>
                </button>
              </div>

              <div className="hidden h-8 w-px bg-[#DFD2BC] sm:block" />

              {/* User Profile Lockup */}
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-[#C8D4BA] bg-[#E9EFE2] shadow-xs">
                  <img
                    src={avatarSrc}
                    alt={user?.displayName || 'ผู้ใช้งานสมุดบัญชีขาย'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="hidden min-w-0 sm:block">
                  <div className="max-w-[140px] truncate text-xs font-bold text-[#4D241E]">
                    {user?.displayName || activeStoreLabel}
                  </div>
                  <div className="max-w-[140px] truncate text-[10px] text-[#756353]">
                    {user?.email || 'ผู้ดูแลคลังสินค้า'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="ออกจากระบบ"
                  aria-label="ออกจากระบบ"
                  className="rounded-lg border border-[#DDD0B8] bg-[#FCF8F0] p-2 text-[#756353] transition-colors hover:bg-[#F3E9D6] hover:text-[#4D241E]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="spring-stitch-rule w-full" />
      </header>

      {/* Main Split Workspace: Left Sage Sidebar + Right Parchment Content */}
      <div className="flex flex-1">
        {/* Desktop Persistent Sage-Olive Sidebar */}
        <aside
          className={`hidden shrink-0 flex-col justify-between border-r border-[#4C5D3F] bg-gradient-to-b from-[#738563] via-[#667856] to-[#566848] text-[#FAF5EA] transition-[width] duration-200 lg:flex ${
            sidebarCollapsed ? 'w-20' : 'w-60'
          }`}
        >
          <div className="flex flex-1 flex-col justify-between py-2">
            {/* Primary Navigation */}
            <nav className="divide-y divide-[#586A4A]/55 px-2.5" aria-label="เมนูหลัก">
              <div className="space-y-1 pb-3">
                {primaryNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveView(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`flex min-h-[42px] w-full items-center rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        sidebarCollapsed
                          ? 'justify-center'
                          : 'justify-between gap-2.5'
                      } ${
                        active
                          ? 'bg-[#869875] font-semibold text-[#FCF8F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'text-[#EBF2E4] hover:bg-[#7A8D69]/55'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-[#F6EFE1]" />
                        {!sidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {!sidebarCollapsed && item.badgeCount !== undefined && (
                        <span className="font-mono-nums inline-flex h-5 min-w-[22px] shrink-0 items-center justify-center rounded-full bg-[#DE8A89] px-1.5 text-[10px] font-bold text-white shadow-xs">
                          {formatNumber(item.badgeCount)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Utility Navigation Group */}
              <div className="space-y-1 pt-3">
                {utilityNavItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveView(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`flex min-h-[42px] w-full items-center rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                        sidebarCollapsed
                          ? 'justify-center'
                          : 'justify-between gap-2.5'
                      } ${
                        active
                          ? 'bg-[#869875] font-semibold text-[#FCF8F0] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                          : 'text-[#EBF2E4] hover:bg-[#7A8D69]/55'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-[#F6EFE1]" />
                        {!sidebarCollapsed && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* Bottom Collapse Button */}
            <div className="border-t border-[#4B5C3E] px-3 pt-3 pb-2">
              <button
                type="button"
                onClick={() => setSidebarCollapsed((v) => !v)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#E4EDE0] transition-colors hover:bg-[#7A8D69]/55 ${
                  sidebarCollapsed ? 'justify-center' : ''
                }`}
                title={sidebarCollapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'}
              >
                {sidebarCollapsed ? (
                  <ChevronsRight className="h-4 w-4 shrink-0" />
                ) : (
                  <>
                    <ChevronsLeft className="h-4 w-4 shrink-0" />
                    <span>ย่อเมนู</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <main className="w-full space-y-5 p-4 sm:p-6">
            {/* Store & Period Control Toolbar */}
            <section className="flex flex-col gap-3 rounded-xl border border-[#DDD0B8] bg-[#FCF8F0]/85 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4D241E]">
                  <Store className="h-4 w-4 text-[#5B6D4D]" />
                  <span>ร้านค้า:</span>
                </span>

                {editingHeaderStore ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draftHeaderStoreName}
                      onChange={(e) => setDraftHeaderStoreName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleRenameStore('store1', draftHeaderStoreName);
                          setEditingHeaderStore(false);
                        }
                        if (e.key === 'Escape') {
                          setEditingHeaderStore(false);
                        }
                      }}
                      className="h-8 w-44 rounded-lg border border-[#859573] bg-white px-2.5 text-xs font-bold text-[#3F2822] focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => {
                        handleRenameStore('store1', draftHeaderStoreName);
                        setEditingHeaderStore(false);
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6B7D5B] text-white hover:bg-[#5B6D4D]"
                      title="บันทึกชื่อร้าน"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[#4D241E]">
                      {storeNames.store1}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingHeaderStore(true);
                        setDraftHeaderStoreName(storeNames.store1);
                      }}
                      className="rounded-md p-1 text-[#756353] hover:bg-[#EFE7D6] hover:text-[#4D241E]"
                      title={`แก้ไขชื่อ ${storeNames.store1}`}
                      aria-label={`แก้ไขชื่อ ${storeNames.store1}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <span className="hidden text-[#C7B89E] sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="text-xs text-[#756353]">
                  {activeNavMeta?.label || 'ภาพรวม'}
                  {connectedMetadata ? ` · แท็บ ${selectedSheetTitle}` : ' · ยังไม่เชื่อมต่อ Sheet'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-[#DDD0B8] bg-[#F6EFE1] p-0.5">
                  {(
                    [
                      ['today', 'วันนี้'],
                      ['7d', '7 วัน'],
                      ['month', 'เดือนนี้'],
                      ['all', 'ทั้งหมด'],
                    ] as [DateRangeFilter, string][]
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDateRange(key)}
                      className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        dateRange === key
                          ? 'bg-[#6F8260] text-[#FCF8F0]'
                          : 'text-[#756353] hover:text-[#3F2822]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={openNewSaleModal}
                  className="tactile-btn-pink inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>บันทึก Transaction</span>
                </button>
              </div>
            </section>

            {/* 4 Prominent Botanical KPI Cards (matching reference hero 4-card strip) */}
            <section
              aria-label="สรุปตัวเลขสำคัญ"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              <div className="paper-card flex flex-col items-center justify-between px-5 pt-5 pb-3 text-center">
                <div className="font-display font-mono-nums text-3xl font-bold tracking-tight text-[#5A2721] sm:text-4xl">
                  {formatNumber(topCardStats.remainingQty)}
                </div>
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-[#5C4939]">
                  คงเหลือในสต็อก (ชิ้น)
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-[#857463]">
                  ยกมา {formatNumber(topCardStats.openingQty)} · รับเข้า +{formatNumber(topCardStats.stockInQty)}
                  {topCardStats.withdrawQty > 0
                    ? ` · เบิก -${formatNumber(topCardStats.withdrawQty)}`
                    : ''}
                </div>
                <RoseSprigFlourish className="mt-2.5 h-4 w-20" />
              </div>

              <div className="paper-card flex flex-col items-center justify-between px-5 pt-5 pb-3 text-center">
                <div className="font-display font-mono-nums text-3xl font-bold tracking-tight text-[#5A2721] sm:text-4xl">
                  {formatNumber(topCardStats.soldQty)}
                </div>
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-[#5C4939]">
                  ขายออกรวม ({topCardPeriodInfo.shortPill})
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-[#857463]">
                  ปกติ {formatNumber(topCardStats.normalSoldQty)} · โปรฯ {formatNumber(topCardStats.promoSoldQty)}
                </div>
                <RoseSprigFlourish className="mt-2.5 h-4 w-20" />
              </div>

              <div className="paper-card flex flex-col items-center justify-between px-5 pt-5 pb-3 text-center">
                <div className="font-display font-mono-nums text-3xl font-bold tracking-tight text-[#5A2721] sm:text-4xl">
                  {activeView === 'ledger'
                    ? `฿${formatCurrency(summary.grossSalesRevenue)}`
                    : `฿${formatCurrency(storefrontInventorySummary.totalValue)}`}
                </div>
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-[#5C4939]">
                  {activeView === 'ledger' ? 'ยอดขายออกรวม' : 'มูลค่าสต็อกคงเหลือ'}
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-[#857463]">
                  {formatNumber(products.length)} SKU · {formatNumber(records.length)} รายการ
                </div>
                <RoseSprigFlourish className="mt-2.5 h-4 w-20" />
              </div>

              <div className="paper-card flex flex-col items-center justify-between px-5 pt-5 pb-3 text-center">
                <div className="font-display font-mono-nums text-3xl font-bold tracking-tight text-[#5A2721] sm:text-4xl">
                  {formatNumber(topCardStats.allActiveUnpaidBillCount)}
                </div>
                <div className="mt-1 text-xs font-bold uppercase tracking-wider text-[#5C4939]">
                  บิลค้างจ่ายคงค้าง
                </div>
                <div className="font-mono-nums mt-0.5 text-[11px] text-[#857463]">
                  ค้าง {formatNumber(topCardStats.allActiveUnpaidQty)} ชิ้น · ยอดต่าง{' '}
                  {topCardStats.varianceQty > 0
                    ? `+${formatNumber(topCardStats.varianceQty)}`
                    : formatNumber(topCardStats.varianceQty)}
                </div>
                <RoseSprigFlourish className="mt-2.5 h-4 w-20" />
              </div>
            </section>

            {/* Compact 9-Piece Store Ledger Strip (clean tabular row with hairline dividers) */}
            <section
              aria-label="สรุปชิ้นสินค้า 9 ช่อง"
              className="paper-card grid grid-cols-2 divide-y divide-[#EAE0CC] overflow-hidden sm:grid-cols-3 sm:divide-x xl:grid-cols-9 xl:divide-y-0"
            >
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">ยกมา</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#4D241E]">
                  {formatNumber(topCardStats.openingQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">บิลค้าง</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#B85C5E]">
                  {formatNumber(topCardStats.unpaidQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">รับเข้า</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#4D633E]">
                  {formatNumber(topCardStats.stockInQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">ขายออก</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#8E3B3E]">
                  {formatNumber(topCardStats.soldQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="whitespace-nowrap text-[11px] font-medium text-[#756353]">ขายออก-ปกติ</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#9C494B]">
                  {formatNumber(topCardStats.normalSoldQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="whitespace-nowrap text-[11px] font-medium text-[#756353]">ขายออก-โปรฯ</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#8F6518]">
                  {formatNumber(topCardStats.promoSoldQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="whitespace-nowrap text-[11px] font-medium text-[#756353]">เบิกออก</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#4F6374]">
                  {formatNumber(topCardStats.withdrawQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">คงเหลือ</div>
                <div className="font-mono-nums mt-0.5 text-sm font-bold text-[#425B35]">
                  {formatNumber(topCardStats.remainingQty)} <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
              <div className="px-3.5 py-2.5">
                <div className="text-[11px] font-medium text-[#756353]">ยอดต่าง</div>
                <div
                  className={`font-mono-nums mt-0.5 text-sm font-bold ${
                    topCardStats.varianceQty === 0
                      ? 'text-[#756353]'
                      : topCardStats.varianceQty > 0
                        ? 'text-[#425B35]'
                        : 'text-[#A2313B]'
                  }`}
                >
                  {topCardStats.varianceQty > 0
                    ? `+${formatNumber(topCardStats.varianceQty)}`
                    : formatNumber(topCardStats.varianceQty)}{' '}
                  <span className="text-[10px] font-normal text-[#938271]">ชิ้น</span>
                </div>
              </div>
            </section>

            {/* Notice if existing Google Sheet tabs need the 'ร้านค้า (Store)' header */}
            {connectedMetadata && needsStoreColumnUpgrade && (
              <div className="flex flex-col gap-3 rounded-xl border border-[#C2CCA8] bg-[#EEF4E8] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-[#3C4F2F]">
                  <span className="font-bold">ตรวจพบไฟล์ Google Sheet เดิม:</span>{' '}
                  ต้องการเพิ่มหัวคอลัมน์ &quot;ร้านค้า (Store)&quot; ลงในแถวที่ 1 ของตารางข้อมูลในไฟล์ &quot;{connectedMetadata.title}&quot; หรือไม่?
                </div>
                <button
                  type="button"
                  onClick={handleUpgradeStoreHeaders}
                  disabled={isMutating}
                  className="tactile-btn-blue min-h-[34px] shrink-0 whitespace-nowrap rounded-lg px-4 py-1 text-xs font-semibold"
                >
                  เพิ่มคอลัมน์ &quot;ร้านค้า (Store)&quot;
                </button>
              </div>
            )}

            {/* Non-blocking Token Reconnect Banner */}
            {needsTokenReconnect && (
              <div className="flex flex-col gap-3 rounded-xl border border-[#DF8A89] bg-[#FBEAEA] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs text-[#7D2B2E]">
                  <span className="font-bold">
                    สิทธิ์เชื่อมต่อ Google Sheets ครบกำหนดเวลา:
                  </span>{' '}
                  ระบบยังล็อกอินบัญชีเดิม ({user?.email || getLastSignedInEmail() || 'Google'}) และเก็บข้อมูลที่คีย์ไว้ครบถ้วน กดปุ่มเพื่อต่ออายุสิทธิ์และซิงค์ต่อ
                </div>
                <button
                  type="button"
                  disabled={isReconnectingToken}
                  onClick={handleReconnectToken}
                  className="tactile-btn-pink min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-4 py-1.5 text-xs font-bold disabled:opacity-60"
                >
                  {isReconnectingToken
                    ? 'กำลังต่ออายุสิทธิ์...'
                    : 'ต่ออายุสิทธิ์ Google Sheets'}
                </button>
              </div>
            )}

            {/* Alerts / Notices */}
            {errorMessage && (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#DF8A89] bg-[#FBEAEA] px-4 py-3 text-xs font-medium text-[#8B2E31]">
                <span>{errorMessage}</span>
                <button
                  type="button"
                  onClick={() => setErrorMessage(null)}
                  className="shrink-0 rounded-lg p-1 text-[#8B2E31] hover:bg-[#F5D3D3]"
                  aria-label="ปิดข้อความแจ้งเตือน"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {noticeMessage && (
              <div className="flex items-center justify-between gap-4 rounded-xl border border-[#9FB68D] bg-[#EAF2E3] px-4 py-3 text-xs font-medium text-[#344B27]">
                <span>{noticeMessage}</span>
                <button
                  type="button"
                  onClick={() => setNoticeMessage(null)}
                  className="shrink-0 rounded-lg p-1 text-[#344B27] hover:bg-[#D5E6C9]"
                  aria-label="ปิดข้อความแจ้งเตือน"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Onboarding Sheet Prompt if not yet connected */}
            {!connectedMetadata && activeView !== 'sheets' && (
              <section className="paper-card overflow-hidden">
                <div className="sage-card-header flex items-center justify-between px-6 py-3">
                  <span className="font-display text-sm font-bold">
                    เชื่อมต่อ Google Sheets เพื่อเริ่มใช้งาน
                  </span>
                  <TinyRoseMark className="h-4 w-4" />
                </div>
                <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#4D241E]">
                      เชื่อมต่อ Google Sheet เพื่อเริ่มบันทึกและสรุปยอดขายของร้าน
                    </h2>
                    <p className="mt-1 text-sm text-[#756353]">
                      สร้างสเปรดชีตใหม่พร้อมหัวตารางมาตรฐาน หรือวางลิงก์ไฟล์ Google Sheets เดิมของคุณได้ทันที
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() =>
                        handleCreateNewSheet('สมุดบัญชีขาย (Sales Ledger)')
                      }
                      className="tactile-btn-pink min-h-[40px] whitespace-nowrap rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60"
                    >
                      {isMutating ? 'กำลังสร้าง...' : 'สร้าง Google Sheet ใหม่อัตโนมัติ'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveView('sheets')}
                      className="tactile-btn-blue min-h-[40px] whitespace-nowrap rounded-lg px-5 py-2 text-xs font-semibold"
                    >
                      เชื่อมต่อไฟล์ที่มีอยู่
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* View 1: Overview & Best-Selling Trends */}
            {activeView === 'overview' && (
              <div className="space-y-6">
                <TrendsCharts
                  dailyTrends={dailyTrends}
                  categoryTrends={categoryTrends}
                  bestSellerProducts={bestSellerProducts}
                  inventoryItems={storeInventory}
                  products={products}
                  recordsCount={records.length}
                  isLoading={isLoadingData}
                  onOpenNewSale={openNewSaleModal}
                />

                <BestSellersDetails
                  records={records}
                  filteredRecords={filteredByDate}
                  selectedStore={selectedStore}
                  isLoading={isLoadingData}
                />
              </div>
            )}

            {/* View 2: Full Sales Ledger Table */}
            {activeView === 'ledger' && (
              <SalesTable
                records={filteredByDate}
                selectedStore={selectedStore}
                isLoading={isLoadingData}
                onEdit={(rec) => {
                  setEditingRecord(rec);
                  setIsFormOpen(true);
                }}
                onDelete={handleRequestDeleteSale}
                onOpenNewSale={openNewSaleModal}
              />
            )}

            {/* View 2b: Standalone Unpaid Bills Tab (บิลค้างจ่าย) */}
            {activeView === 'unpaid' && (
              <UnpaidBillsPanel
                bills={unpaidBills}
                products={products}
                existingCategories={existingCategories}
                hasConnectedSheet={Boolean(connectedMetadata)}
                isLoading={isLoadingData}
                isBusy={isMutating}
                activeStoreName={storeNames.store1}
                onCreateBillsBatch={handleCreateUnpaidBillsBatch}
                onUpdateBill={handleRequestUpdateUnpaidBill}
                onMarkPaid={handleRequestMarkPaidUnpaidBill}
                onDeleteBill={handleRequestDeleteUnpaidBill}
                onGoToSheets={() => setActiveView('sheets')}
              />
            )}

            {/* View 3: Product Catalog */}
            {activeView === 'products' && (
              <ProductsManager
                products={products}
                existingCategories={existingCategories}
                selectedStore={selectedStore}
                hasConnectedSheet={Boolean(connectedMetadata)}
                isLoading={isLoadingData}
                isBusy={isMutating}
                activeWriteStoreId={writeStoreSlot}
                storeNames={storeNames}
                isViewingAllStores={false}
                onSelectWriteStore={() => {}}
                onCreateProduct={handleCreateProduct}
                onUpdateProduct={handleRequestUpdateProduct}
                onBatchUpdateMinStocks={handleBatchUpdateProductMinStocks}
                onDeleteProduct={handleRequestDeleteProduct}
                onQuickSellProduct={handleQuickSellProduct}
                onGoToSheets={() => setActiveView('sheets')}
                onGoToOpeningStock={() => setActiveView('opening')}
              />
            )}

            {/* View 3b: Opening Balance Setup Table */}
            {activeView === 'opening' && (
              <OpeningStockPanel
                products={products}
                openingStocks={openingStocks}
                existingCategories={existingCategories}
                hasConnectedSheet={Boolean(connectedMetadata)}
                isLoading={isLoadingData}
                isBusy={isMutating}
                activeWriteStoreId={writeStoreSlot}
                storeNames={storeNames}
                isViewingAllStores={false}
                onSelectWriteStore={() => {}}
                onSaveOpeningStocksBatch={handleSaveOpeningStocksBatch}
                onUpdateOpeningStock={handleRequestUpdateOpeningStock}
                onDeleteOpeningStock={handleRequestDeleteOpeningStock}
                onGoToSheets={() => setActiveView('sheets')}
              />
            )}

            {/* View 4: Monthly Product & Daily Calendar Report */}
            {activeView === 'monthly' && (
              <MonthlyReport
                records={records}
                products={products}
                openingStocks={openingStocks}
                stockCounts={stockCounts}
                selectedStore={selectedStore}
                isLoading={isLoadingData}
                activeStoreLabel={activeStoreLabel}
                onGoToOpeningStock={() => setActiveView('opening')}
              />
            )}

            {/* View 5: Daily Stock Count & Variance */}
            {activeView === 'stockcount' && (
              <StockCountPanel
                records={records}
                products={products}
                openingStocks={openingStocks}
                stockCounts={stockCounts}
                unpaidBills={unpaidBills}
                hasConnectedSheet={Boolean(connectedMetadata)}
                isLoading={isLoadingData}
                isBusy={isMutating}
                activeWriteStoreId={writeStoreSlot}
                storeNames={storeNames}
                isViewingAllStores={false}
                onSelectWriteStore={() => {}}
                onSaveStockCounts={handleSaveStockCounts}
                onDeleteStockCount={handleRequestDeleteStockCount}
                onGoToSheets={() => setActiveView('sheets')}
              />
            )}

            {/* View 6: Google Sheets Connection & Configuration */}
            {activeView === 'sheets' && (
              <SheetSetupPanel
                connectedMetadata={connectedMetadata}
                selectedSheetTitle={selectedSheetTitle}
                hasHeaders={hasHeaders}
                needsStoreColumnUpgrade={needsStoreColumnUpgrade}
                recordCount={records.length}
                productCount={products.length}
                openingStockCount={openingStocks.length}
                stockCountCount={stockCounts.length}
                unpaidBillCount={unpaidBills.length}
                isBusy={isMutating || isLoadingData}
                selectedStore={selectedStore}
                storeNames={storeNames}
                storeStats={storeStats}
                onSelectStore={handleSelectStore}
                onRenameStore={handleRenameStore}
                onCreateNewSheet={handleCreateNewSheet}
                onLookupSpreadsheet={handleLookupSpreadsheet}
                onSelectSheetTab={handleSelectSheetTab}
                onInitializeHeaders={handleInitializeHeaders}
                onUpgradeStoreHeaders={handleUpgradeStoreHeaders}
                onDisconnectSheet={handleDisconnectSheet}
                onRefreshData={handleRefreshData}
                onConnectDefaultSheet={handleConnectDefaultBoundSheet}
              />
            )}
          </main>

          {/* Quiet Soft Spring Footer (matching reference bottom bar) */}
          <footer className="border-t border-[#DDD0B8] bg-[#FBF5EA] px-5 py-3 text-xs text-[#756353]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 italic text-[#8A5253]">
                <TinyRoseMark className="h-4 w-4 shrink-0" />
                <span>{shopTitle}</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#5B6D4D]" />
                  <span>{todayDisplayLabel}</span>
                </span>
                <span className="font-mono-nums inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#5B6D4D]" />
                  <span>{currentTimeDisplay}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveView('sheets')}
                  className="font-semibold text-[#5B6D4D] hover:underline"
                >
                  ตั้งค่า Google Sheet
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Add Batch / Edit Sale Modal */}
      <SaleFormModal
        isOpen={isFormOpen}
        editingRecord={editingRecord}
        initialProduct={initialSellProduct}
        products={products}
        existingCategories={existingCategories}
        isSubmitting={isMutating}
        activeWriteStoreId={writeStoreSlot}
        storeNames={storeNames}
        isViewingAllStores={false}
        onSelectWriteStore={() => {}}
        onClose={() => {
          setIsFormOpen(false);
          setEditingRecord(null);
          setInitialSellProduct(null);
        }}
        onSubmitBatch={handleSaveSalesBatch}
        onSubmitEdit={handleSaveSaleEdit}
      />

      {/* Mandatory Confirmation Dialog for Mutating / Destructive Sheets Actions */}
      <ConfirmDialog
        state={confirmState}
        onClose={() =>
          setConfirmState((prev) => ({
            ...prev,
            isOpen: false,
          }))
        }
      />
    </div>
  );
}
