import { useEffect, useRef, useState } from 'react';
import type { ECElementEvent, EChartsCoreOption } from 'echarts';
import {
  ECHARTS_THEME_DARK,
  ECHARTS_THEME_LIGHT,
  echarts,
} from './echartsCore';

type LegendSelectedMap = Record<string, boolean>;

interface EChartBoxProps {
  option: EChartsCoreOption;
  className?: string;
  onClick?: (params: ECElementEvent) => void;
  defaultLegendSelected?: LegendSelectedMap;
  onLegendSelectChanged?: (selected: LegendSelectedMap) => void;
}

function mergeSingleLegend(
  legend: unknown,
  savedSelected: LegendSelectedMap,
): unknown {
  if (!legend || typeof legend !== 'object') return legend;
  const legObj = legend as Record<string, unknown>;
  const existing =
    legObj.selected && typeof legObj.selected === 'object'
      ? (legObj.selected as LegendSelectedMap)
      : undefined;
  return {
    ...legObj,
    selected: {
      ...existing,
      ...savedSelected,
    },
  };
}

export function applyLegendSelected(
  option: EChartsCoreOption,
  savedSelected: LegendSelectedMap,
): EChartsCoreOption {
  if (Object.keys(savedSelected).length === 0) return option;
  const opt = option as Record<string, unknown>;
  if (!opt.legend) return option;

  if (Array.isArray(opt.legend)) {
    return {
      ...option,
      legend: opt.legend.map((item) => mergeSingleLegend(item, savedSelected)),
    };
  }
  return {
    ...option,
    legend: mergeSingleLegend(opt.legend, savedSelected),
  };
}

function readIsDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

export function EChartBox({
  option,
  className = 'h-72 w-full',
  onClick,
  defaultLegendSelected,
  onLegendSelectChanged,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const optionRef = useRef(option);
  optionRef.current = option;
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  const onLegendSelectChangedRef = useRef(onLegendSelectChanged);
  onLegendSelectChangedRef.current = onLegendSelectChanged;
  const legendSelectedRef = useRef<LegendSelectedMap>(
    defaultLegendSelected ? { ...defaultLegendSelected } : {},
  );

  const [isDark, setIsDark] = useState<boolean>(readIsDark);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const observer = new MutationObserver(() => {
      setIsDark(html.classList.contains('dark'));
    });
    observer.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const themeName = isDark ? ECHARTS_THEME_DARK : ECHARTS_THEME_LIGHT;
    const instance = echarts.init(el, themeName, { renderer: 'canvas' });
    chartRef.current = instance;
    instance.on('click', (params) =>
      onClickRef.current?.(params as unknown as ECElementEvent),
    );
    instance.on('legendselectchanged', (params) => {
      const evt = params as unknown as { selected?: LegendSelectedMap };
      if (evt?.selected && typeof evt.selected === 'object') {
        legendSelectedRef.current = {
          ...legendSelectedRef.current,
          ...evt.selected,
        };
        onLegendSelectChangedRef.current?.({ ...legendSelectedRef.current });
      }
    });
    instance.setOption(
      applyLegendSelected(optionRef.current, legendSelectedRef.current),
      {
        notMerge: true,
        lazyUpdate: true,
      },
    );

    const resizeObserver = new ResizeObserver(() => {
      instance.resize();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [isDark]);

  useEffect(() => {
    if (chartRef.current) {
      chartRef.current.setOption(
        applyLegendSelected(option, legendSelectedRef.current),
        {
          notMerge: true,
          lazyUpdate: true,
        },
      );
    }
  }, [option]);

  return <div ref={containerRef} className={className} />;
}
