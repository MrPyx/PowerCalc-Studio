import { useEffect, useState } from 'react';
import {
  groupPresetsByFolder,
  loadInductorFolders,
  loadMosfetFolders,
  type PresetFolder,
} from '../../presets/presetFolders';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';

interface PresetSelectOptionsProps<
  T extends { id: string; label: string; folderId?: string },
> {
  presets: T[];
  folders?: PresetFolder[];
  libraryKind?: 'mosfet' | 'inductor';
}

export function PresetSelectOptions<
  T extends { id: string; label: string; folderId?: string },
>({ presets, folders: foldersProp, libraryKind }: PresetSelectOptionsProps<T>) {
  const [internalFolders, setInternalFolders] = useState<PresetFolder[]>(() => {
    if (foldersProp !== undefined) return foldersProp;
    if (libraryKind === 'mosfet') return loadMosfetFolders();
    if (libraryKind === 'inductor') return loadInductorFolders();
    return [];
  });

  useEffect(() => {
    if (foldersProp !== undefined || !libraryKind) return;
    const sync = () => {
      setInternalFolders(
        libraryKind === 'mosfet' ? loadMosfetFolders() : loadInductorFolders(),
      );
    };
    sync();
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () =>
      window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, [foldersProp, libraryKind]);

  const folders = foldersProp ?? internalFolders;

  if (folders.length === 0) {
    return (
      <>
        {presets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </>
    );
  }

  const { grouped, unfiled } = groupPresetsByFolder(presets, folders);
  return (
    <>
      {grouped
        .filter((g) => g.items.length > 0)
        .map(({ folder, items }) => (
          <optgroup key={folder.id} label={`📁 ${folder.name}`}>
            {items.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </optgroup>
        ))}
      {unfiled.length > 0 ? (
        <optgroup label="未分类">
          {unfiled.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}
