import type { InputFieldSchema, TopologyPlugin } from '../../types/topology';
import type { SliderRange } from '../../utils/sliderRanges';
import { SchemaFieldRenderer } from './SchemaFieldRenderer';

interface DynamicControlPanelProps {
  plugin: TopologyPlugin;
  params: Record<string, number | string>;
  onChangeParam: (key: string, value: number | string) => void;
  onChangeParams?: (patch: Record<string, number | string | undefined>) => void;
  ranges: Record<string, SliderRange>;
  onRangeChange: (field: InputFieldSchema, min: number, max: number) => void;
}

export function DynamicControlPanel({
  plugin,
  params,
  onChangeParam,
  onChangeParams,
  ranges,
  onRangeChange,
}: DynamicControlPanelProps) {
  return (
    <div className="space-y-3">
      {plugin.groups.map((group) => {
        const fields = plugin.inputSchema.filter((f) => {
          if (f.group !== group.id) return false;
          if (f.visibleWhen) {
            const rawVal =
              params[f.visibleWhen.key] ??
              plugin.defaultParams[f.visibleWhen.key];
            if (Boolean(Number(rawVal)) !== f.visibleWhen.truthy) return false;
          }
          return true;
        });
        if (fields.length === 0) return null;

        return (
          <section
            key={group.id}
            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
          >
            <div className="mb-3 border-b border-slate-100 pb-2 dark:border-slate-800/80">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                {group.title}
              </h2>
              {group.description ? (
                <p className="mt-0.5 text-2xs text-slate-500 dark:text-slate-400">
                  {group.description}
                </p>
              ) : null}
            </div>

            <div className="space-y-3">
              {fields.map((field) => (
                <SchemaFieldRenderer
                  key={field.key}
                  field={field}
                  value={params[field.key] ?? plugin.defaultParams[field.key]}
                  onChange={onChangeParam}
                  range={ranges[field.key]}
                  onRangeChange={
                    field.type === 'number'
                      ? (lo, hi) => onRangeChange(field, lo, hi)
                      : undefined
                  }
                />
              ))}
            </div>

            {plugin.SidebarGroupFooter && onChangeParams ? (
              <plugin.SidebarGroupFooter
                groupId={group.id}
                params={params}
                ranges={ranges}
                onChangeParams={onChangeParams}
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}