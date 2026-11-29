import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

interface EChartBoxProps {
  option: echarts.EChartsCoreOption;
  className?: string;
  onClick?: (params: echarts.ECElementEvent) => void;
}

export function EChartBox({ option, className = 'h-72 w-full', onClick }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = instance;
    instance.on('click', (params) => onClickRef.current?.(params));

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, []);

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
