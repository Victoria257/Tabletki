import { formatEnglishUnit, getAppLanguage, tr } from '../i18n';
import { CabinetChangeEvent, CabinetChangeKind, CabinetItem } from '../types/medication';

export interface CabinetMergeChangeEntry {
  itemId: string;
  itemName: string;
  kind: 'added' | 'quantity' | 'updated' | 'disposed' | 'deleted';
  summary: string;
}

export interface CabinetSmartMergePlan {
  mergedItems: CabinetItem[];
  mergedChangelog: CabinetChangeEvent[];
  incomingChanges: CabinetMergeChangeEntry[];
  localOnlyChanges: CabinetMergeChangeEntry[];
  hasIncomingChanges: boolean;
  hasLocalOnlyChanges: boolean;
  totalIncomingCount: number;
}

const VALID_CHANGE_KINDS = new Set<CabinetChangeKind>([
  'create',
  'delta',
  'update',
  'dispose',
  'delete',
]);

function roundQty(value: number): number {
  return Math.max(0, Math.round(value * 100) / 100);
}

function roundSignedDelta(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatQuantityWithUnit(quantity: number, unit: string): string {
  const isEn = getAppLanguage() === 'en';
  const num = Number.isInteger(quantity)
    ? String(quantity)
    : isEn
    ? String(Math.round(quantity * 100) / 100)
    : String(Math.round(quantity * 100) / 100).replace('.', ',');
  const trimmedUnit = isEn ? formatEnglishUnit(quantity, unit) : unit.trim() || 'шт.';
  return `${num} ${trimmedUnit}`;
}

function formatSignedDelta(delta: number, unit: string): string {
  const abs = Math.abs(roundSignedDelta(delta));
  const formatted = formatQuantityWithUnit(abs, unit);
  return delta > 0 ? `+${formatted}` : `−${formatted}`;
}

export function sanitizeCabinetChangelog(raw: unknown): CabinetChangeEvent[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CabinetChangeEvent[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (
      typeof e.id !== 'string' ||
      !e.id.trim() ||
      typeof e.itemId !== 'string' ||
      !e.itemId.trim() ||
      typeof e.kind !== 'string' ||
      !VALID_CHANGE_KINDS.has(e.kind as CabinetChangeKind)
    ) {
      continue;
    }
    const id = e.id.trim();
    if (seen.has(id)) continue;
    seen.add(id);

    const timestamp =
      typeof e.timestamp === 'string' && e.timestamp.trim()
        ? e.timestamp.trim()
        : new Date().toISOString();

    result.push({
      id,
      itemId: e.itemId.trim(),
      itemName:
        typeof e.itemName === 'string' && e.itemName.trim()
          ? e.itemName.trim().slice(0, 120)
          : undefined,
      unit:
        typeof e.unit === 'string' && e.unit.trim()
          ? e.unit.trim().slice(0, 30)
          : undefined,
      kind: e.kind as CabinetChangeKind,
      delta:
        typeof e.delta === 'number' && Number.isFinite(e.delta)
          ? roundSignedDelta(e.delta)
          : undefined,
      quantity:
        typeof e.quantity === 'number' && Number.isFinite(e.quantity) && e.quantity >= 0
          ? roundQty(e.quantity)
          : undefined,
      disposedAt:
        typeof e.disposedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.disposedAt)
          ? e.disposedAt
          : undefined,
      timestamp,
    });
  }

  return result.sort((a, b) => a.timestamp.localeCompare(b.timestamp)).slice(-2000);
}

function normalizeNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('uk');
}

function normalizeUnitKey(unit: string): string {
  const cleaned = unit
    .trim()
    .toLocaleLowerCase('uk')
    .replace(/[.\s]+/g, '');

  if (!cleaned) return 'шт';
  if (/^(шт|штук|штука|штуки|pc|pcs|piece|pieces)$/.test(cleaned)) return 'шт';
  if (/^(табл|таблет|таблетка|таблетки|таблеток|tab|tabs|tablet|tablets)$/.test(cleaned)) return 'табл';
  if (/^(капс|капсул|капсула|капсули|cap|caps|capsule|capsules)$/.test(cleaned)) return 'капс';
  if (/^(крап|крапл|крапля|краплі|крапель|drop|drops)$/.test(cleaned)) return 'крап';
  if (/^(амп|ампул|ампула|ампули|amp|ampoule|ampoules)$/.test(cleaned)) return 'амп';
  if (/^(фл|флакон|флакони|флаконів|bottle|bottles)$/.test(cleaned)) return 'фл';
  if (/^(пакет|пакетик|пакетики|пакетиків|саше|sachet|sachets|packet|packets)$/.test(cleaned)) return 'саше';
  if (/^(уп|упак|упаков|упаковка|упаковки|упаковок|pack|packs)$/.test(cleaned)) return 'уп';
  if (/^(свіч|свічка|свічки|свічок|суп|супозиторій|supp|suppository|suppositories)$/.test(cleaned)) return 'свіч';
  if (/^(пласт|пластир|пластирі|пластирів|patch|patches)$/.test(cleaned)) return 'пласт';
  if (/^(вприск|вприскування|вприскувань|доз|доза|дози|spray|sprays|dose|doses)$/.test(cleaned)) return 'вприск';
  if (/^(нанес|нанесення|нанесень|appl|application|applications)$/.test(cleaned)) return 'нанес';
  if (/^(од|одиниця|одиниці|одиниць|unit|units)$/.test(cleaned)) return 'од';
  if (/^(мл|ml)$/.test(cleaned)) return 'мл';
  return cleaned;
}

function mergeSyncAliases(localItem: CabinetItem, incomingItem: CabinetItem): string[] | undefined {
  const aliases = new Set<string>([
    ...(localItem.syncAliases || []),
    ...(incomingItem.syncAliases || []),
  ]);
  if (incomingItem.id !== localItem.id) {
    aliases.add(incomingItem.id);
  }
  aliases.delete(localItem.id);
  const arr = Array.from(aliases).slice(-12);
  return arr.length > 0 ? arr : undefined;
}

function getItemTimestamp(item: CabinetItem): string {
  return item.updatedAt || item.createdAt || '';
}

function hasMetadataDifferences(a: CabinetItem, b: CabinetItem): boolean {
  return (
    a.name !== b.name ||
    a.purpose !== b.purpose ||
    a.unit !== b.unit ||
    a.form !== b.form ||
    a.customForm !== b.customForm ||
    a.expiryDate !== b.expiryDate ||
    a.afterOpeningValue !== b.afterOpeningValue ||
    a.afterOpeningUnit !== b.afterOpeningUnit ||
    a.openedAt !== b.openedAt ||
    a.warnings !== b.warnings ||
    a.notes !== b.notes ||
    a.category !== b.category ||
    (a.photos?.length || 0) !== (b.photos?.length || 0)
  );
}

function mergeItemMetadata(localItem: CabinetItem, incomingItem: CabinetItem): {
  merged: CabinetItem;
  incomingUpdatedMeta: boolean;
  localHasNewerMeta: boolean;
} {
  const localTs = getItemTimestamp(localItem);
  const incomingTs = getItemTimestamp(incomingItem);
  const metaDiffers = hasMetadataDifferences(localItem, incomingItem);

  const incomingWins = incomingTs > localTs;
  const primary = incomingWins ? incomingItem : localItem;
  const secondary = incomingWins ? localItem : incomingItem;

  // Preserve openedAt if one side marked it unpacked and the other didn't
  const openedAt =
    primary.openedAt && secondary.openedAt
      ? primary.openedAt <= secondary.openedAt
        ? primary.openedAt
        : secondary.openedAt
      : primary.openedAt || secondary.openedAt;

  // Preserve disposedAt if either side marked it disposed (earliest date)
  const disposedAt =
    localItem.disposedAt && incomingItem.disposedAt
      ? localItem.disposedAt <= incomingItem.disposedAt
        ? localItem.disposedAt
        : incomingItem.disposedAt
      : localItem.disposedAt || incomingItem.disposedAt;

  // Keep photos if one side has them and the other doesn't
  const photos =
    primary.photos && primary.photos.length > 0
      ? primary.photos
      : secondary.photos && secondary.photos.length > 0
      ? secondary.photos
      : [];

  const merged: CabinetItem = {
    ...primary,
    id: localItem.id,
    openedAt: primary.afterOpeningValue ? openedAt : undefined,
    disposedAt,
    photos,
    createdAt:
      localItem.createdAt <= incomingItem.createdAt
        ? localItem.createdAt
        : incomingItem.createdAt,
    updatedAt: localTs >= incomingTs ? localTs || undefined : incomingTs || undefined,
    syncAliases: mergeSyncAliases(localItem, incomingItem),
  };

  const incomingUpdatedMeta =
    metaDiffers &&
    (incomingWins ||
      (!localItem.openedAt && Boolean(incomingItem.openedAt)) ||
      (localItem.photos.length === 0 && incomingItem.photos.length > 0));

  const localHasNewerMeta =
    metaDiffers &&
    (!incomingWins && localTs > incomingTs);

  return { merged, incomingUpdatedMeta, localHasNewerMeta };
}

/**
 * Computes a deterministic, idempotent, changelog-based merge between the local
 * cabinet (Phone 2) and an incoming cabinet file (Phone 1).
 *
 * - Combines unique delta events from both phones so neither person's doses or
 *   restocks are lost.
 * - Produces a human-readable summary of incoming changes and detects whether
 *   the local phone has changes missing from the incoming file (so the UI can
 *   immediately offer to send the merged file back to Phone 1).
 */
export function computeCabinetSmartMerge(
  localItems: CabinetItem[],
  localChangelog: CabinetChangeEvent[],
  incomingItems: CabinetItem[],
  incomingChangelog: CabinetChangeEvent[]
): CabinetSmartMergePlan {
  const localById = new Map<string, CabinetItem>(localItems.map((i) => [i.id, i]));
  const incomingById = new Map<string, CabinetItem>(incomingItems.map((i) => [i.id, i]));

  const localEventIds = new Set(localChangelog.map((e) => e.id));
  const incomingEventIds = new Set(incomingChangelog.map((e) => e.id));

  // Build delete-tombstone maps (latest delete timestamp per itemId)
  const localDeletes = new Map<string, CabinetChangeEvent>();
  for (const ev of localChangelog) {
    if (ev.kind === 'delete') {
      const prev = localDeletes.get(ev.itemId);
      if (!prev || ev.timestamp > prev.timestamp) {
        localDeletes.set(ev.itemId, ev);
      }
    }
  }

  const incomingDeletes = new Map<string, CabinetChangeEvent>();
  for (const ev of incomingChangelog) {
    if (ev.kind === 'delete') {
      const prev = incomingDeletes.get(ev.itemId);
      if (!prev || ev.timestamp > prev.timestamp) {
        incomingDeletes.set(ev.itemId, ev);
      }
    }
  }

  const getLatestDeleteForIds = (
    deletesMap: Map<string, CabinetChangeEvent>,
    primaryId: string,
    aliases?: string[]
  ): CabinetChangeEvent | undefined => {
    let latest = deletesMap.get(primaryId);
    if (aliases) {
      for (const alias of aliases) {
        const cand = deletesMap.get(alias);
        if (cand && (!latest || cand.timestamp > latest.timestamp)) {
          latest = cand;
        }
      }
    }
    return latest;
  };

  // Match items:
  // 1) Exact ID match
  // 2) Durable syncAliases match (handles mutual round-trips where local & sender IDs originally differed)
  // 3) Normalized name + unit (with active/disposed parity)
  // 4) Normalized name + matching form fallback (e.g. 'табл.' vs 'шт.')
  const idRemapIncomingToLocal = new Map<string, string>();
  const matchedLocalIds = new Set<string>();

  for (const inc of incomingItems) {
    if (localById.has(inc.id)) {
      matchedLocalIds.add(inc.id);
    }
  }

  // Pass 2: match via syncAliases
  for (const inc of incomingItems) {
    if (localById.has(inc.id)) continue;
    const incAliasSet = new Set(inc.syncAliases || []);
    const aliasCandidate = localItems.find((loc) => {
      if (matchedLocalIds.has(loc.id) || incomingById.has(loc.id)) return false;
      if (loc.syncAliases?.includes(inc.id)) return true;
      if (incAliasSet.has(loc.id)) return true;
      return Boolean(loc.syncAliases?.some((a) => incAliasSet.has(a)));
    });
    if (aliasCandidate) {
      idRemapIncomingToLocal.set(inc.id, aliasCandidate.id);
      matchedLocalIds.add(aliasCandidate.id);
    }
  }

  // Pass 3: normalized name + normalized unit (requiring same disposed state)
  for (const inc of incomingItems) {
    if (localById.has(inc.id) || idRemapIncomingToLocal.has(inc.id) || localDeletes.has(inc.id)) {
      continue;
    }
    const incName = normalizeNameKey(inc.name);
    const incUnit = normalizeUnitKey(inc.unit);
    const incDisposed = Boolean(inc.disposedAt);

    const candidate = localItems.find(
      (loc) =>
        !matchedLocalIds.has(loc.id) &&
        !incomingById.has(loc.id) &&
        !incomingDeletes.has(loc.id) &&
        Boolean(loc.disposedAt) === incDisposed &&
        normalizeNameKey(loc.name) === incName &&
        normalizeUnitKey(loc.unit) === incUnit
    );
    if (candidate) {
      idRemapIncomingToLocal.set(inc.id, candidate.id);
      matchedLocalIds.add(candidate.id);
    }
  }

  // Pass 4: normalized name + same medication form (e.g. 'таблеток' vs 'шт.')
  for (const inc of incomingItems) {
    if (
      localById.has(inc.id) ||
      idRemapIncomingToLocal.has(inc.id) ||
      localDeletes.has(inc.id) ||
      !inc.form
    ) {
      continue;
    }
    const incName = normalizeNameKey(inc.name);
    const incDisposed = Boolean(inc.disposedAt);

    const candidate = localItems.find(
      (loc) =>
        !matchedLocalIds.has(loc.id) &&
        !incomingById.has(loc.id) &&
        !incomingDeletes.has(loc.id) &&
        Boolean(loc.disposedAt) === incDisposed &&
        loc.form === inc.form &&
        normalizeNameKey(loc.name) === incName
    );
    if (candidate) {
      idRemapIncomingToLocal.set(inc.id, candidate.id);
      matchedLocalIds.add(candidate.id);
    }
  }

  // Group delta events by canonical itemId
  const incomingNewDeltaByItem = new Map<string, number>();
  for (const ev of incomingChangelog) {
    if (ev.kind !== 'delta' || typeof ev.delta !== 'number') continue;
    if (localEventIds.has(ev.id)) continue;
    const canonicalId = idRemapIncomingToLocal.get(ev.itemId) || ev.itemId;
    incomingNewDeltaByItem.set(
      canonicalId,
      roundSignedDelta((incomingNewDeltaByItem.get(canonicalId) || 0) + ev.delta)
    );
  }

  const localOnlyDeltaByItem = new Map<string, number>();
  for (const ev of localChangelog) {
    if (ev.kind !== 'delta' || typeof ev.delta !== 'number') continue;
    if (incomingEventIds.has(ev.id)) continue;
    localOnlyDeltaByItem.set(
      ev.itemId,
      roundSignedDelta((localOnlyDeltaByItem.get(ev.itemId) || 0) + ev.delta)
    );
  }

  const mergedItems: CabinetItem[] = [];
  const incomingChanges: CabinetMergeChangeEntry[] = [];
  const localOnlyChanges: CabinetMergeChangeEntry[] = [];
  const processedLocalIds = new Set<string>();

  // 1. Process incoming items (matched with local or brand new from file)
  for (const inc of incomingItems) {
    const mappedLocalId = idRemapIncomingToLocal.get(inc.id) || inc.id;
    const loc = localById.get(mappedLocalId);

    if (loc) {
      processedLocalIds.add(loc.id);

      const incDelta = incomingNewDeltaByItem.get(loc.id) || 0;
      const locDelta = localOnlyDeltaByItem.get(loc.id) || 0;

      const localBase = roundQty(loc.quantity - locDelta);
      const incomingBase = roundQty(inc.quantity - incDelta);

      let mergedQty: number;
      if (Math.abs(localBase - incomingBase) <= 0.01) {
        // Exact changelog math: bases align
        mergedQty = roundQty(loc.quantity + incDelta);
      } else {
        // First sync with pre-changelog differences: take lower base + both sides' new deltas
        const effectiveBase = Math.min(localBase, incomingBase);
        mergedQty = roundQty(effectiveBase + locDelta + incDelta);
      }

      const { merged: metaMerged, incomingUpdatedMeta, localHasNewerMeta } =
        mergeItemMetadata(loc, inc);

      const finalItem: CabinetItem = {
        ...metaMerged,
        quantity: mergedQty,
      };
      mergedItems.push(finalItem);

      const qtyChangedFromLocal = Math.abs(mergedQty - loc.quantity) > 0.005;
      const qtyChangedFromIncoming = Math.abs(mergedQty - inc.quantity) > 0.005;

      if (qtyChangedFromLocal) {
        const parts: string[] = [];
        if (Math.abs(incDelta) > 0.005) {
          parts.push(
            tr(
              `з файлу ${formatSignedDelta(incDelta, finalItem.unit)}`,
              `from file ${formatSignedDelta(incDelta, finalItem.unit)}`
            )
          );
        }
        if (Math.abs(locDelta) > 0.005) {
          parts.push(
            tr(
              `ваші ${formatSignedDelta(locDelta, finalItem.unit)}`,
              `yours ${formatSignedDelta(locDelta, finalItem.unit)}`
            )
          );
        }
        const detail = parts.length > 0 ? ` (${parts.join(', ')})` : '';
        incomingChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'quantity',
          summary: `${finalItem.name}: ${formatQuantityWithUnit(loc.quantity, finalItem.unit)} → ${formatQuantityWithUnit(mergedQty, finalItem.unit)}${detail}`,
        });
      }

      if (qtyChangedFromIncoming || Math.abs(locDelta) > 0.005) {
        const reason =
          Math.abs(locDelta) > 0.005
            ? tr(
                `ваші зміни ${formatSignedDelta(locDelta, finalItem.unit)} → залишок ${formatQuantityWithUnit(mergedQty, finalItem.unit)}`,
                `your changes ${formatSignedDelta(locDelta, finalItem.unit)} → stock ${formatQuantityWithUnit(mergedQty, finalItem.unit)}`
              )
            : tr(
                `залишок ${formatQuantityWithUnit(mergedQty, finalItem.unit)} (у файлі ${formatQuantityWithUnit(inc.quantity, finalItem.unit)})`,
                `stock ${formatQuantityWithUnit(mergedQty, finalItem.unit)} (in file ${formatQuantityWithUnit(inc.quantity, finalItem.unit)})`
              );
        localOnlyChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'quantity',
          summary: `${finalItem.name}: ${reason}`,
        });
      }

      if (!loc.disposedAt && finalItem.disposedAt) {
        incomingChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'disposed',
          summary: tr(
            `${finalItem.name}: позначено як утилізований`,
            `${finalItem.name}: marked as disposed`
          ),
        });
      } else if (loc.disposedAt && !inc.disposedAt) {
        localOnlyChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'disposed',
          summary: tr(
            `${finalItem.name}: утилізовано на цьому телефоні`,
            `${finalItem.name}: disposed on this phone`
          ),
        });
      }

      if (incomingUpdatedMeta) {
        incomingChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'updated',
          summary: tr(
            `${finalItem.name}: оновлено опис, термін або фото`,
            `${finalItem.name}: updated details, expiry, or photo`
          ),
        });
      } else if (localHasNewerMeta) {
        localOnlyChanges.push({
          itemId: finalItem.id,
          itemName: finalItem.name,
          kind: 'updated',
          summary: tr(
            `${finalItem.name}: оновлено опис, термін або фото на цьому телефоні`,
            `${finalItem.name}: updated details, expiry, or photo on this phone`
          ),
        });
      }
    } else {
      // Incoming item is not currently in localItems: check if deleted locally AFTER incoming's last update
      const localDel = getLatestDeleteForIds(localDeletes, inc.id, inc.syncAliases);
      const incTs = getItemTimestamp(inc);
      if (localDel && (!incTs || localDel.timestamp >= incTs)) {
        // Local device intentionally deleted this item; keep it deleted & notify sender on sync-back
        if (!incomingEventIds.has(localDel.id)) {
          localOnlyChanges.push({
            itemId: inc.id,
            itemName: inc.name,
            kind: 'deleted',
            summary: tr(
              `${inc.name}: видалено на цьому телефоні`,
              `${inc.name}: deleted on this phone`
            ),
          });
        }
      } else {
        mergedItems.push(inc);
        incomingChanges.push({
          itemId: inc.id,
          itemName: inc.name,
          kind: 'added',
          summary: tr(
            `Новий препарат: ${inc.name} (${formatQuantityWithUnit(inc.quantity, inc.unit)})`,
            `New item: ${inc.name} (${formatQuantityWithUnit(inc.quantity, inc.unit)})`
          ),
        });
      }
    }
  }

  // 2. Process local-only items not present in incoming file
  for (const loc of localItems) {
    if (processedLocalIds.has(loc.id)) continue;

    const incDel = getLatestDeleteForIds(incomingDeletes, loc.id, loc.syncAliases);
    const locTs = getItemTimestamp(loc);

    if (incDel && !localEventIds.has(incDel.id) && (!locTs || incDel.timestamp >= locTs)) {
      // Sender intentionally deleted this item after our last local edit
      incomingChanges.push({
        itemId: loc.id,
        itemName: loc.name,
        kind: 'deleted',
        summary: tr(`Видалено у файлі: ${loc.name}`, `Deleted in file: ${loc.name}`),
      });
    } else {
      // Keep local-only item and flag so Phone 1 receives it on sync-back
      mergedItems.push(loc);
      localOnlyChanges.push({
        itemId: loc.id,
        itemName: loc.name,
        kind: 'added',
        summary: tr(
          `Новий на цьому телефоні: ${loc.name} (${formatQuantityWithUnit(loc.quantity, loc.unit)})`,
          `New on this phone: ${loc.name} (${formatQuantityWithUnit(loc.quantity, loc.unit)})`
        ),
      });
    }
  }

  // 3. Merge changelogs (deduplicated by event ID, remapping any legacy matched IDs)
  const mergedEventsMap = new Map<string, CabinetChangeEvent>();
  for (const ev of localChangelog) {
    mergedEventsMap.set(ev.id, ev);
  }
  for (const ev of incomingChangelog) {
    if (!mergedEventsMap.has(ev.id)) {
      const remappedId = idRemapIncomingToLocal.get(ev.itemId) || ev.itemId;
      mergedEventsMap.set(ev.id, remappedId === ev.itemId ? ev : { ...ev, itemId: remappedId });
    }
  }

  const mergedChangelog = Array.from(mergedEventsMap.values())
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    .slice(-2000);

  return {
    mergedItems,
    mergedChangelog,
    incomingChanges,
    localOnlyChanges,
    hasIncomingChanges: incomingChanges.length > 0,
    hasLocalOnlyChanges: localOnlyChanges.length > 0,
    totalIncomingCount: incomingItems.length,
  };
}
