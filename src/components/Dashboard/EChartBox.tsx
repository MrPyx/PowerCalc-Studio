import { useEffect, useRef, useState } from 'react';
import type { ECElementEvent, EChartsCoreOption } from 'echarts';
import {
  ECHARTS_THEME_DARK,
  ECHARTS_THEME_LIGHT,
  echarts,
} from './echartsCore';

interface EChartBoxProps {
  option: EChartsCoreOption;
  className?: string;
  onClick?: (params: ECElementEvent) => void;
}

function readIsDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

export function EChartBox({
  option,
  className = 'h-72 w-full',
  onClick,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const optionRef = useRef(option);
  optionRef.current = option;
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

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
    instance.setOption(optionRef.current, {
      notMerge: true,
      lazyUpdate: true,
    });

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
      chartRef.current.setOption(option, {
        notMerge: true,
        lazyUpdate: true,
      });
    }
  }, [option]);

  return <div ref={containerRef} className={className} />;
}
