import React, { useMemo, useState } from 'react';
import {
  BestSellerProductItem,
  CategoryTrendItem,
  cleanProductName,
  compareNamesAZ,
  DailyTrendPoint,
  formatNumber,
  InventoryAsOfDateItem,
} from '../lib/analytics';
import { ProductItem } from '../types/sales';
import { TinyRoseMark } from './BotanicalFlourish';

interface TrendsChartsProps {
  dailyTrends: DailyTrendPoint[];
  categoryTrends: CategoryTrendItem[];
  bestSellerProducts: BestSellerProductItem[];
  inventoryItems: InventoryAsOfDateItem[];
  products?: ProductItem[];
  recordsCount: number;
  isLoading: boolean;
  onOpenNewSale: () => void;
}

const PREF_LOW_STOCK_THRESHOLD_KEY = 'sales_ledger_low_stock_threshold_v1';

function loadLowStockThreshold(): number {
  try {
    const raw = localStorage.getItem(PREF_LOW_STOCK_THRESHOLD_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  } catch {
    // ignore
  }
  return 5;
}

const PASTEL_BAR_COLORS = [
  '#DE8A89', // Dusty rose
  '#859573', // Sage olive
  '#D8B45A', // Warm honey
  '#7B9598', // Misty slate-sage
  '#B98389', // Muted mauve-rose
  '#9BAE84', // Soft meadow
  '#C89B6E', // Warmochre
  '#6B7D5B', // Deep olive
  '#C97170', // Terracotta rose
  '#9BA896', // Lichen green
];

export const TrendsCharts: React.FC<TrendsChartsProps> = ({
  dailyTrends,
  categoryTrends,
  bestSellerProducts,
  inventoryItems,
  products = [],
  recordsCount,
  isLoading,
  onOpenNewSale,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const [bestSellerView, setBestSellerView] = useState<'products' | 'categories'>(
    'products'
  );
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [lowStockThreshold, setLowStockThreshold] = useState<number>(
    loadLowStockThreshold
  );

  const handleThresholdChange = (rawVal: string) => {
    const parsed = Math.max(0, Math.floor(Number(rawVal) || 0));
    setLowStockThreshold(parsed);
    try {
      localStorage.setItem(PREF_LOW_STOCK_THRESHOLD_KEY, String(parsed));
    } catch {
      // ignore
    }
  };

  const minStockByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (
        typeof p.minStockQty === 'number' &&
        Number.isFinite(p.minStockQty) &&
        p.minStockQty >= 0
      ) {
        const key = cleanProductName(p.name).toLowerCase();
        if (key) {
          map.set(key, Math.floor(p.minStockQty));
        }
      }
    }
    return map;
  }, [products]);

  const lowStockItems = useMemo(() => {
    return inventoryItems
      .map((it) => {
        const customMin = minStockByProduct.get(
          cleanProductName(it.productName).toLowerCase()
        );
        const effectiveThreshold =
          customMin !== undefined ? customMin : lowStockThreshold;
        return {
          ...it,
          customMin,
          effectiveThreshold,
        };
      })
      .filter((it) => it.systemQty <= it.effectiveThreshold)
      .sort((a, b) => {
        const aHasCustom = a.customMin !== undefined ? 0 : 1;
        const bHasCustom = b.customMin !== undefined ? 0 : 1;
        if (aHasCustom !== bHasCustom) return aHasCustom - bHasCustom;
        return (
          a.systemQty - b.systemQty ||
          compareNamesAZ(a.productName, b.productName)
        );
      });
  }, [inventoryItems, minStockByProduct, lowStockThreshold]);

  const barData = useMemo(() => {
    if (bestSellerView === 'products') {
      const sorted = [...bestSellerProducts].sort(
        (a, b) => b.totalQty - a.totalQty || b.orderCount - a.orderCount
      );
      return sorted.slice(0, 10).map((item, idx) => ({
        key: item.productName,
        label: item.productName,
        subLabel: item.category,
        value: item.totalQty,
        quantity: item.totalQty,
        normalQty: item.normalQty,
        promoQty: item.promoQty,
        share: item.shareByQty,
        color: PASTEL_BAR_COLORS[idx % PASTEL_BAR_COLORS.length],
      }));
    }

    const totalCatQty = categoryTrends.reduce((s, c) => s + c.quantity, 0);
    const sorted = [...categoryTrends].sort(
      (a, b) => b.quantity - a.quantity || b.orderCount - a.orderCount
    );
    return sorted.slice(0, 10).map((item, idx) => ({
      key: item.category,
      label: item.category,
      subLabel: `${formatNumber(item.orderCount)} รายการ`,
      value: item.quantity,
      quantity: item.quantity,
      normalQty: 0,
      promoQty: 0,
      share:
        totalCatQty > 0
          ? item.quantityShare || (item.quantity / totalCatQty) * 100
          : 0,
      color: PASTEL_BAR_COLORS[idx % PASTEL_BAR_COLORS.length],
    }));
  }, [bestSellerView, bestSellerProducts, categoryTrends]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="paper-card h-[300px] animate-pulse p-6" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="paper-card h-[340px] animate-pulse p-6" />
          <div className="paper-card h-[340px] animate-pulse p-6" />
        </div>
      </div>
    );
  }

  if (recordsCount === 0 && inventoryItems.length === 0) {
    return (
      <div className="paper-card px-6 py-14 text-center">
        <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-sm px-3 py-0.5 text-[11px] font-semibold washi-tape-pink">
          <TinyRoseMark className="h-3.5 w-3.5" />
          GETTING STARTED
        </div>
        <h3 className="font-display text-lg font-bold text-[#4D241E]">
          ยังไม่มีข้อมูล Transaction สำหรับสรุปยอดและเทรนขายดี
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[#756353]">
          เมื่อคุณบันทึก Transaction (รับเข้า, ขายออก-ปกติ, ขายออก-โปรโมชั่น, เบิกออก หรือ คืนสินค้า) ระบบจะสรุปแนวโน้มและกราฟสินค้าขายดีให้อัตโนมัติ
        </p>
        <button
          type="button"
          onClick={onOpenNewSale}
          className="tactile-btn-pink mt-5 min-h-[40px] whitespace-nowrap rounded-full px-6 py-2 text-sm font-semibold"
        >
          บันทึก Transaction แรก
        </button>
      </div>
    );
  }

  // Line Trend SVG geometry
  const chartWidth = 860;
  const chartHeight = 220;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const values = dailyTrends.map((d) => d.quantity);
  const rawMax = Math.max(...values, 1);
  const yMax = rawMax * 1.15;

  const getX = (index: number) => {
    if (dailyTrends.length <= 1) return padLeft + plotW / 2;
    return padLeft + (index / (dailyTrends.length - 1)) * plotW;
  };

  const getY = (val: number) => {
    return padTop + plotH - (val / yMax) * plotH;
  };

  const points = dailyTrends.map((d, idx) => ({
    x: getX(idx),
    y: getY(d.quantity),
    data: d,
  }));

  const linePath =
    points.length > 1
      ? points
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ')
      : '';

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(
          1
        )} Z`
      : '';

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;

  // Best Sellers Bar Chart SVG geometry
  const barChartW = 640;
  const barChartH = 265;
  const bPadLeft = 48;
  const bPadRight = 16;
  const bPadTop = 28;
  const bPadBottom = 64;
  const bPlotW = barChartW - bPadLeft - bPadRight;
  const bPlotH = barChartH - bPadTop - bPadBottom;
  const barRawMax = Math.max(...barData.map((b) => b.value), 1);
  const barYMax = barRawMax * 1.18;
  const barSlotW = barData.length > 0 ? bPlotW / barData.length : bPlotW;
  const barWidth = Math.min(46, Math.max(18, barSlotW * 0.58));
  const hoveredBar = hoveredBarIdx !== null ? barData[hoveredBarIdx] : null;

  return (
    <div className="space-y-6">
      {/* Daily Outbound Sales Trend Chart */}
      <section className="paper-card overflow-hidden">
        <div className="sage-card-header flex flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <TinyRoseMark className="h-4 w-4 shrink-0" />
            <h2 className="text-sm font-bold tracking-wide text-[#FCF8F0] sm:text-base">
              แนวโน้มยอดขายออกรายวัน (ปกติ + โปรโมชั่น)
            </h2>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-[#EBF2E4]">
            <span>
              {dailyTrends.length > 0
                ? `${dailyTrends.length} วันที่มีการขายออก`
                : 'ยังไม่มีรายการขายออก'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="rounded-full bg-[#FCF8F0]/15 px-2.5 py-0.5 font-semibold text-[#FCF8F0]">
              หน่วย: จำนวนชิ้น
            </span>
          </div>
        </div>

        <div className="p-6">
          {dailyTrends.length === 0 ? (
            <div className="rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] py-10 text-center text-xs text-[#756353]">
              ยังไม่มีรายการ &quot;ขายออก-ปกติ&quot; หรือ &quot;ขายออก-โปรโมชั่น&quot; ในช่วงเวลานี้
            </div>
          ) : (
            <div className="relative">
              {hoveredPoint ? (
                <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-[#DFB4B3] bg-[#FBF0EE] px-3.5 py-2 text-xs text-[#3F2822]">
                  <span className="font-bold text-[#8E3B3E]">
                    {hoveredPoint.data.label}
                  </span>
                  <span className="font-mono-nums font-semibold text-[#A44B4C]">
                    จำนวน: {formatNumber(hoveredPoint.data.quantity)} ชิ้น
                  </span>
                  <span className="font-mono-nums text-[#756353]">
                    รายการ: {formatNumber(hoveredPoint.data.orderCount)} รายการ
                  </span>
                </div>
              ) : (
                <div className="mb-3 text-xs text-[#756353]">
                  ชี้ที่จุดบนกราฟเพื่อดูรายละเอียดยอดขายรายวัน
                </div>
              )}

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                  className="h-[220px] w-full min-w-[540px]"
                  role="img"
                  aria-label="กราฟแนวโน้มยอดขายออกรายวัน"
                >
                  <defs>
                    <linearGradient id="salesTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#DE8A89" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#DE8A89" stopOpacity="0.03" />
                    </linearGradient>
                  </defs>

                  {gridTicks.map((ratio) => {
                    const yVal = yMax * ratio;
                    const yPos = getY(yVal);
                    return (
                      <g key={ratio}>
                        <line
                          x1={padLeft}
                          y1={yPos}
                          x2={chartWidth - padRight}
                          y2={yPos}
                          stroke="#EAE0CC"
                          strokeWidth="1"
                          strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        />
                        <text
                          x={padLeft - 8}
                          y={yPos + 4}
                          textAnchor="end"
                          className="fill-[#938271] text-[10px]"
                          style={{ fontFamily: 'var(--font-mono)' }}
                        >
                          {Math.round(yVal)}
                        </text>
                      </g>
                    );
                  })}

                  {points.length > 1 ? (
                    <>
                      <path d={areaPath} fill="url(#salesTrendGrad)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#C96D70"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  ) : (
                    <rect
                      x={points[0].x - 24}
                      y={points[0].y}
                      width="48"
                      height={Math.max(2, padTop + plotH - points[0].y)}
                      rx="8"
                      fill="#DE8A89"
                      opacity="0.92"
                    />
                  )}

                  {points.map((pt, idx) => {
                    const showLabel =
                      dailyTrends.length <= 10 ||
                      idx === 0 ||
                      idx === dailyTrends.length - 1 ||
                      idx % Math.ceil(dailyTrends.length / 8) === 0;
                    const isHovered = hoveredIdx === idx;

                    return (
                      <g key={pt.data.dateKey}>
                        {isHovered && (
                          <line
                            x1={pt.x}
                            y1={padTop}
                            x2={pt.x}
                            y2={padTop + plotH}
                            stroke="#C96D70"
                            strokeWidth="1"
                            strokeDasharray="3 3"
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isHovered ? 6 : 4}
                          fill={isHovered ? '#C96D70' : '#FCF8F0'}
                          stroke="#C96D70"
                          strokeWidth="2.2"
                        />
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={18}
                          fill="transparent"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        />
                        {showLabel && (
                          <text
                            x={pt.x}
                            y={chartHeight - 10}
                            textAnchor="middle"
                            className="fill-[#756353] text-[10px]"
                          >
                            {pt.data.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Best Sellers Bar Chart & Low Stock Alert Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Best Sellers Bar Chart (7 cols) */}
        <section className="paper-card overflow-hidden lg:col-span-7">
          <div className="sage-card-header flex flex-wrap items-center justify-between gap-3 px-6 py-3.5">
            <div className="flex items-center gap-2">
              <TinyRoseMark className="h-4 w-4 shrink-0" />
              <h2 className="text-sm font-bold tracking-wide text-[#FCF8F0] sm:text-base">
                กราฟอันดับสินค้าขายดี (Best Sellers)
              </h2>
            </div>

            <div className="flex items-center gap-1 rounded-full bg-[#FCF8F0]/15 p-0.5">
              <button
                type="button"
                onClick={() => {
                  setBestSellerView('products');
                  setHoveredBarIdx(null);
                }}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  bestSellerView === 'products'
                    ? 'bg-[#FCF8F0] text-[#4D241E]'
                    : 'text-[#EBF2E4] hover:text-[#FCF8F0]'
                }`}
              >
                รายสินค้า
              </button>
              <button
                type="button"
                onClick={() => {
                  setBestSellerView('categories');
                  setHoveredBarIdx(null);
                }}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  bestSellerView === 'categories'
                    ? 'bg-[#FCF8F0] text-[#4D241E]'
                    : 'text-[#EBF2E4] hover:text-[#FCF8F0]'
                }`}
              >
                รายประเภท
              </button>
            </div>
          </div>

          <div className="p-6">
            {barData.length === 0 ? (
              <div className="py-14 text-center text-xs text-[#756353]">
                ยังไม่มีข้อมูลการขายออกในช่วงเวลานี้
              </div>
            ) : (
              <div>
                {hoveredBar ? (
                  <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-[#DFB4B3] bg-[#FBF0EE] px-3.5 py-2 text-xs text-[#3F2822]">
                    <span className="font-mono-nums rounded bg-[#F7E2E0] px-1.5 py-0.5 text-[11px] font-bold text-[#8E3B3E]">
                      #{hoveredBarIdx! + 1}
                    </span>
                    <span className="font-bold text-[#4D241E]">
                      {hoveredBar.label}
                    </span>
                    <span className="text-[#756353]">({hoveredBar.subLabel})</span>
                    <span className="font-mono-nums font-semibold text-[#A44B4C]">
                      {formatNumber(hoveredBar.quantity)} ชิ้น
                    </span>
                    {bestSellerView === 'products' && (
                      <span className="font-mono-nums text-[#756353]">
                        (ปกติ {formatNumber(hoveredBar.normalQty)} · โปรฯ{' '}
                        {formatNumber(hoveredBar.promoQty)})
                      </span>
                    )}
                    <span className="font-mono-nums text-[#756353]">
                      สัดส่วน {hoveredBar.share.toFixed(1)}%
                    </span>
                  </div>
                ) : (
                  <div className="mb-3 rounded-xl border border-[#DDD0B8] bg-[#F6EFE1] px-3.5 py-2 text-xs text-[#756353]">
                    เปรียบเทียบยอดขายออก-ปกติ และ โปรโมชั่น ({barData.length} อันดับแรก) · ชี้ที่แท่งกราฟเพื่อดูรายละเอียด
                  </div>
                )}

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${barChartW} ${barChartH}`}
                    className="h-[265px] w-full min-w-[460px]"
                    role="img"
                    aria-label="กราฟแท่งแสดงสินค้าขายดี Best Sellers"
                  >
                    {gridTicks.map((ratio) => {
                      const yVal = barYMax * ratio;
                      const yPos = bPadTop + bPlotH - (yVal / barYMax) * bPlotH;
                      return (
                        <g key={ratio}>
                          <line
                            x1={bPadLeft}
                            y1={yPos}
                            x2={barChartW - bPadRight}
                            y2={yPos}
                            stroke="#EAE0CC"
                            strokeWidth="1"
                            strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={bPadLeft - 8}
                            y={yPos + 4}
                            textAnchor="end"
                            className="fill-[#938271] text-[10px]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {Math.round(yVal)}
                          </text>
                        </g>
                      );
                    })}

                    {barData.map((item, idx) => {
                      const cx = bPadLeft + barSlotW * idx + barSlotW / 2;
                      const barH = Math.max(
                        item.value > 0 ? 4 : 0,
                        (item.value / barYMax) * bPlotH
                      );
                      const bx = cx - barWidth / 2;
                      const by = bPadTop + bPlotH - barH;
                      const isHovered = hoveredBarIdx === idx;
                      const shortLabel =
                        item.label.length > 10
                          ? `${item.label.slice(0, 9)}…`
                          : item.label;

                      return (
                        <g
                          key={item.key}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredBarIdx(idx)}
                          onMouseLeave={() => setHoveredBarIdx(null)}
                        >
                          <rect
                            x={bPadLeft + barSlotW * idx + 2}
                            y={bPadTop}
                            width={Math.max(10, barSlotW - 4)}
                            height={bPlotH}
                            rx="8"
                            fill={isHovered ? '#F6EFE1' : 'transparent'}
                          />

                          <rect
                            x={bx}
                            y={by}
                            width={barWidth}
                            height={barH}
                            rx="8"
                            fill={item.color}
                            stroke={isHovered ? '#4D241E' : '#FCF8F0'}
                            strokeWidth={isHovered ? '2' : '1.5'}
                          />

                          <text
                            x={cx}
                            y={Math.max(12, by - 6)}
                            textAnchor="middle"
                            className="fill-[#4D241E] text-[10px] font-bold"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            {formatNumber(item.value)}
                          </text>

                          <text
                            x={cx}
                            y={bPadTop + bPlotH + 16}
                            textAnchor="middle"
                            className="fill-[#3F2822] text-[10px] font-semibold"
                          >
                            {shortLabel}
                          </text>
                          <text
                            x={cx}
                            y={bPadTop + bPlotH + 30}
                            textAnchor="middle"
                            className="fill-[#938271] text-[9px]"
                            style={{ fontFamily: 'var(--font-mono)' }}
                          >
                            #{idx + 1} · {item.share.toFixed(0)}%
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Low Stock / Reorder Alert Panel (5 cols) */}
        <section className="paper-card flex flex-col overflow-hidden lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DDD0B8] bg-[#F6EFE1] px-6 py-4">
            <div>
              <div className="flex items-center gap-2">
                <TinyRoseMark className="h-4 w-4 shrink-0" />
                <h2 className="font-display text-base font-bold text-[#4D241E]">
                  สินค้าที่ใกล้หมด (ต้องสั่ง)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#756353]">
                คงเหลือ ≤ เกณฑ์รวม (
                <span className="font-mono-nums font-bold text-[#8E3B3E]">
                  {formatNumber(lowStockThreshold)}
                </span>{' '}
                ชิ้น) หรือต่ำกว่า ROP
              </p>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 rounded-full border border-[#DDD0B8] bg-[#FCF8F0] px-2.5 py-1 text-[11px] font-semibold text-[#5B4539]">
                <span>เกณฑ์ ≤</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={lowStockThreshold}
                  onChange={(e) => handleThresholdChange(e.target.value)}
                  aria-label="เกณฑ์จำนวนสินค้าที่ใกล้หมด"
                  className="font-mono-nums w-10 bg-transparent text-center font-bold text-[#8E3B3E] focus:outline-none"
                />
                <span>ชิ้น</span>
              </label>

              <span className="font-mono-nums rounded-full border border-[#DFB4B3] bg-[#F7E2E0] px-2.5 py-1 text-xs font-bold text-[#8E3B3E]">
                {formatNumber(lowStockItems.length)} รายการ
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col p-6 pt-4">
            {inventoryItems.length === 0 ? (
              <div className="py-14 text-center text-xs text-[#756353]">
                ยังไม่มีรายการสินค้าในระบบสำหรับติดตามสต็อกคงเหลือ
              </div>
            ) : lowStockItems.length === 0 ? (
              <div className="my-auto rounded-2xl border border-[#B5C6A2] bg-[#E9EFE2] px-5 py-10 text-center">
                <div className="text-sm font-bold text-[#3C5131]">
                  สต็อกสินค้าทุกรายการยังเพียงพอ
                </div>
                <p className="mt-1 text-xs text-[#546B47]">
                  ไม่มีสินค้าที่มียอดคงเหลือ ≤ เกณฑ์รวม ({formatNumber(lowStockThreshold)} ชิ้น) หรือจุดสั่งซื้อ ROP ในขณะนี้
                </p>
              </div>
            ) : (
              <>
                <div className="max-h-[290px] overflow-x-auto overflow-y-auto pr-1">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-[#FCF8F0]">
                      <tr className="border-b border-[#DDD0B8] text-xs font-semibold text-[#756353]">
                        <th className="py-2 pr-2 font-semibold">ชื่อสินค้า</th>
                        <th className="px-2 py-2 text-right font-semibold">
                          คงเหลือ
                        </th>
                        <th className="py-2 pl-2 text-right font-semibold">
                          สถานะ
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAE0CC]">
                      {lowStockItems.map((item) => {
                        const isOut = item.systemQty <= 0;
                        const hasRop = item.customMin !== undefined;
                        return (
                          <tr
                            key={`${item.productName}-${item.category}`}
                            className="hover:bg-[#F6EFE1]"
                          >
                            <td className="py-2.5 pr-2">
                              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#4D241E]">
                                <span>{item.productName}</span>
                                {hasRop && (
                                  <span className="font-mono-nums rounded-sm bg-[#F7ECC8] px-1.5 py-0.5 text-[10px] font-bold text-[#7A5616]">
                                    ROP ≤ {formatNumber(item.customMin ?? 0)}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono-nums text-[11px] text-[#756353]">
                                {item.category} · ยกมา {formatNumber(item.openingQty)} · เข้า{' '}
                                {formatNumber(item.stockInQty)} · ขาย{' '}
                                {formatNumber(item.soldQty)}
                                {item.withdrawQty > 0
                                  ? ` · เบิก ${formatNumber(item.withdrawQty)}`
                                  : ''}
                              </div>
                            </td>
                            <td
                              className={`font-mono-nums px-2 py-2.5 text-right text-sm font-bold ${
                                isOut ? 'text-[#A2313B]' : 'text-[#8F6518]'
                              }`}
                            >
                              {formatNumber(item.systemQty)} ชิ้น
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <span
                                className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  isOut
                                    ? 'bg-[#F7E2E0] text-[#8E3B3E]'
                                    : 'bg-[#F7ECC8] text-[#7A5616]'
                                }`}
                              >
                                {isOut
                                  ? 'หมดสต็อก'
                                  : hasRop
                                    ? 'ต่ำกว่า ROP · ต้องสั่ง'
                                    : 'ใกล้หมด · ต้องสั่ง'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#EAE0CC] pt-3">
                  <span className="text-[11px] text-[#756353]">
                    {formatNumber(
                      lowStockItems.filter((it) => it.systemQty <= 0).length
                    )}{' '}
                    หมดสต็อก ·{' '}
                    {formatNumber(
                      lowStockItems.filter((it) => it.systemQty > 0).length
                    )}{' '}
                    ใกล้หมด
                  </span>
                  <button
                    type="button"
                    onClick={onOpenNewSale}
                    className="tactile-btn-blue whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold"
                  >
                    บันทึกรับเข้าสินค้า
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
