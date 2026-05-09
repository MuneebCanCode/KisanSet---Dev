"use client";

import type { WeatherSnapshot } from "@/lib/types";

interface WeatherHistoryChartProps {
  snapshots: WeatherSnapshot[];
  thresholdMm?: number | null;
  thresholdLabel?: string;
  height?: number;
}

/**
 * SVG-based rainfall chart with optional threshold reference line.
 * Renders rainfall readings over time as an area chart.
 */
export default function WeatherHistoryChart({
  snapshots,
  thresholdMm,
  thresholdLabel = "Threshold",
  height = 200,
}: WeatherHistoryChartProps) {
  const rainfallData = snapshots
    .filter((s) => s.metric_type === "rainfall" && s.status === "valid")
    .sort(
      (a, b) =>
        new Date(a.observation_timestamp).getTime() -
        new Date(b.observation_timestamp).getTime()
    );

  if (rainfallData.length === 0) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-white/10 bg-white/5"
        style={{ height }}
      >
        <p className="text-sm text-gray-500">No rainfall data available</p>
      </div>
    );
  }

  const padding = { top: 20, right: 16, bottom: 40, left: 48 };
  const width = 600;
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const values = rainfallData.map((s) => s.value);
  const maxVal = Math.max(
    ...values,
    thresholdMm ?? 0,
    1 // avoid zero range
  ) * 1.15;
  const minTime = new Date(rainfallData[0].observation_timestamp).getTime();
  const maxTime = new Date(
    rainfallData[rainfallData.length - 1].observation_timestamp
  ).getTime();
  const timeRange = maxTime - minTime || 1;

  function xPos(timestamp: string): number {
    const t = new Date(timestamp).getTime();
    return padding.left + ((t - minTime) / timeRange) * chartW;
  }

  function yPos(val: number): number {
    return padding.top + chartH - (val / maxVal) * chartH;
  }

  // Build line path
  const linePath = rainfallData
    .map((s, i) => {
      const x = xPos(s.observation_timestamp);
      const y = yPos(s.value);
      return `${i === 0 ? "M" : "L"} ${x} ${y}`;
    })
    .join(" ");

  // Build area path (line + close to bottom)
  const areaPath = `${linePath} L ${xPos(rainfallData[rainfallData.length - 1].observation_timestamp)} ${padding.top + chartH} L ${xPos(rainfallData[0].observation_timestamp)} ${padding.top + chartH} Z`;

  // Y-axis ticks
  const yTicks = 5;
  const yTickValues = Array.from({ length: yTicks + 1 }, (_, i) =>
    Number(((maxVal / yTicks) * i).toFixed(1))
  );

  // X-axis labels (show ~5 dates)
  const xLabelCount = Math.min(5, rainfallData.length);
  const xLabelIndices = Array.from({ length: xLabelCount }, (_, i) =>
    Math.floor((i / (xLabelCount - 1 || 1)) * (rainfallData.length - 1))
  );

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-3">
      <h4 className="mb-2 text-sm font-medium text-white">
        Rainfall History
      </h4>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        {/* Grid lines */}
        {yTickValues.map((val) => (
          <line
            key={val}
            x1={padding.left}
            y1={yPos(val)}
            x2={width - padding.right}
            y2={yPos(val)}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={1}
          />
        ))}

        {/* Y-axis labels */}
        {yTickValues.map((val) => (
          <text
            key={`label-${val}`}
            x={padding.left - 6}
            y={yPos(val) + 4}
            textAnchor="end"
            className="fill-gray-500"
            fontSize={10}
          >
            {val}
          </text>
        ))}

        {/* X-axis labels */}
        {xLabelIndices.map((idx) => {
          const s = rainfallData[idx];
          const date = new Date(s.observation_timestamp);
          const label = `${date.getMonth() + 1}/${date.getDate()}`;
          return (
            <text
              key={`x-${idx}`}
              x={xPos(s.observation_timestamp)}
              y={height - 6}
              textAnchor="middle"
              className="fill-gray-500"
              fontSize={10}
            >
              {label}
            </text>
          );
        })}

        {/* Area fill */}
        <path d={areaPath} fill="rgba(16,185,129,0.15)" />

        {/* Line */}
        <path
          d={linePath}
          fill="none"
          stroke="#10B981"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Threshold reference line */}
        {thresholdMm != null && thresholdMm <= maxVal && (
          <>
            <line
              x1={padding.left}
              y1={yPos(thresholdMm)}
              x2={width - padding.right}
              y2={yPos(thresholdMm)}
              stroke="#EF4444"
              strokeWidth={1.5}
              strokeDasharray="6 3"
            />
            <text
              x={width - padding.right + 4}
              y={yPos(thresholdMm) + 4}
              className="fill-red-400"
              fontSize={10}
            >
              {thresholdLabel}
            </text>
          </>
        )}

        {/* Data points */}
        {rainfallData.map((s, i) => (
          <circle
            key={i}
            cx={xPos(s.observation_timestamp)}
            cy={yPos(s.value)}
            r={rainfallData.length > 30 ? 1.5 : 3}
            fill="#10B981"
          />
        ))}

        {/* Y-axis label */}
        <text
          x={12}
          y={padding.top + chartH / 2}
          textAnchor="middle"
          className="fill-gray-500"
          fontSize={10}
          transform={`rotate(-90, 12, ${padding.top + chartH / 2})`}
        >
          Rainfall (mm)
        </text>
      </svg>
    </div>
  );
}
