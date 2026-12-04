export type FolderColorId =
  | 'indigo'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate';

export interface PresetFolder {
  id: string;
  name: string;
  description?: string;
  color?: FolderColorId;
}

export const FOLDER_COLOR_IDS: FolderColorId[] = [
  'indigo',
  'cyan',
  'emerald',
  'amber',
  'rose',
  'violet',
  'slate',
];

export const FOLDER_COLOR_STYLES: Record<
  FolderColorId,
  {
    label: string;
    dot: string;
    icon: string;
    badge: string;
    chipActive: string;
  }
> = {
  indigo: {
    label: '靛蓝',
    dot: 'bg-indigo-500',
    icon: 'text-indigo-500 dark:text-indigo-400',
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    chipActive:
      'border-indigo-500/60 bg-indigo-500/10 text-indigo-800 dark:border-indigo-400/60 dark:text-indigo-200',
  },
  cyan: {
    label: '青色',
    dot: 'bg-cyan-500',
    icon: 'text-cyan-600 dark:text-cyan-400',
    badge: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
    chipActive:
      'border-cyan-500/60 bg-cyan-500/10 text-cyan-800 dark:border-cyan-400/60 dark:text-cyan-200',
  },
  emerald: {
    label: '翠绿',
    dot: 'bg-emerald-500',
    icon: 'text-emerald-600 dark:text-emerald-400',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    chipActive:
      'border-emerald-500/60 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/60 dark:text-emerald-200',
  },
  amber: {
    label: '琥珀',
    dot: 'bg-amber-500',
    icon: 'text-amber-600 dark:text-amber-400',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    chipActive:
      'border-amber-500/60 bg-amber-500/10 text-amber-800 dark:border-amber-400/60 dark:text-amber-200',
  },
  rose: {
    label: '玫红',
    dot: 'bg-rose-500',
    icon: 'text-rose-500 dark:text-rose-400',
    badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    chipActive:
      'border-rose-500/60 bg-rose-500/10 text-rose-800 dark:border-rose-400/60 dark:text-rose-200',
  },
  violet: {
    label: '紫罗兰',
    dot: 'bg-violet-500',
    icon: 'text-violet-500 dark:text-violet-400',
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    chipActive:
      'border-violet-500/60 bg-violet-500/10 text-violet-800 dark:border-violet-400/60 dark:text-violet-200',
  },
  slate: {
    label: '灰蓝',
    dot: 'bg-slate-500',
    icon: 'text-slate-500 dark:text-slate-400',
    badge: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
    chipActive:
      'border-slate-400/70 bg-slate-500/10 text-slate-800 dark:border-slate-500 dark:text-slate-200',
  },
};

const INDUCTOR_FOLDERS_KEY = 'powercalc-inductor-preset-folders';
const MOSFET_FOLDERS_KEY = 'powercalc-mosfet-preset-folders';

export function getFolderColorStyle(color?: FolderColorId) {
  return FOLDER_COLOR_STYLES[color && color in FOLDER_COLOR_STYLES ? color : 'indigo'];
}

export function makeFolderId(prefix = 'fld'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function clonePresetFolder(folder: PresetFolder): PresetFolder {
  return {
    id: folder.id,
    name: folder.name,
    ...(folder.description ? { description: folder.description } : {}),
    ...(folder.color ? { color: folder.color } : {}),
  };
}

export function isValidPresetFolder(x: unknown): x is PresetFolder {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false;
  const f = x as Record<string, unknown>;
  if (typeof f.id !== 'string' || !f.id.trim()) return false;
  if (typeof f.name !== 'string' || !f.name.trim()) return false;
  if (f.description !== undefined && typeof f.description !== 'string') return false;
  if (
    f.color !== undefined &&
    (typeof f.color !== 'string' ||
      !FOLDER_COLOR_IDS.includes(f.color as FolderColorId))
  ) {
    return false;
  }
  return true;
}

function loadFoldersFromStorage(key: string): PresetFolder[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: PresetFolder[] = [];
    for (const item of parsed) {
      if (!isValidPresetFolder(item)) continue;
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(clonePresetFolder(item));
    }
    return out;
  } catch {
    return [];
  }
}

function saveFoldersToStorage(key: string, folders: PresetFolder[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(folders));
  } catch {
    // ignore storage failure
  }
}

export function loadInductorFolders(): PresetFolder[] {
  return loadFoldersFromStorage(INDUCTOR_FOLDERS_KEY);
}

export function saveInductorFolders(folders: PresetFolder[]): void {
  saveFoldersToStorage(INDUCTOR_FOLDERS_KEY, folders);
}

export function loadMosfetFolders(): PresetFolder[] {
  return loadFoldersFromStorage(MOSFET_FOLDERS_KEY);
}

export function saveMosfetFolders(folders: PresetFolder[]): void {
  saveFoldersToStorage(MOSFET_FOLDERS_KEY, folders);
}

export function groupPresetsByFolder<T extends { folderId?: string }>(
  presets: T[],
  folders: PresetFolder[],
): {
  grouped: { folder: PresetFolder; items: T[] }[];
  unfiled: T[];
} {
  const map = new Map<string, T[]>();
  for (const f of folders) {
    map.set(f.id, []);
  }
  const unfiled: T[] = [];
  for (const p of presets) {
    if (p.folderId && map.has(p.folderId)) {
      map.get(p.folderId)!.push(p);
    } else {
      unfiled.push(p);
    }
  }
  return {
    grouped: folders.map((folder) => ({
      folder,
      items: map.get(folder.id) ?? [],
    })),
    unfiled,
  };
}
