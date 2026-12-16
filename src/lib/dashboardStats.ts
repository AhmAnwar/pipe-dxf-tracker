import type {
  DashboardSummary,
  DxfLayer,
  PipeElement,
  StatusDefinition,
  StatusStat,
} from '../types';

export function computeDashboardSummary(
  elements: PipeElement[],
  layers: Record<string, DxfLayer>,
  statuses: StatusDefinition[],
  unitScaleToMeters: number
): DashboardSummary {
  const pipeElements = elements.filter((el) => !layers[el.layer]?.isReference);

  const countMap = new Map<string, number>();
  const lenMap = new Map<string, number>();
  for (const s of statuses) {
    countMap.set(s.id, 0);
    lenMap.set(s.id, 0);
  }

  let totalCount = 0;
  let totalLengthMeters = 0;

  const fallbackStatusId =
    statuses.find((s) => s.isDefaultUnstarted)?.id ?? statuses[0]?.id ?? 'unstarted';

  for (const el of pipeElements) {
    const lenM = el.lengthRaw * unitScaleToMeters;
    totalCount += 1;
    totalLengthMeters += lenM;
    const sid = countMap.has(el.statusId) ? el.statusId : fallbackStatusId;
    countMap.set(sid, (countMap.get(sid) ?? 0) + 1);
    lenMap.set(sid, (lenMap.get(sid) ?? 0) + lenM);
  }

  const stats: StatusStat[] = statuses.map((status) => {
    const count = countMap.get(status.id) ?? 0;
    const lengthMeters = lenMap.get(status.id) ?? 0;
    return {
      status,
      count,
      lengthMeters,
      countPercent: totalCount > 0 ? (count / totalCount) * 100 : 0,
      lengthPercent: totalLengthMeters > 0 ? (lengthMeters / totalLengthMeters) * 100 : 0,
    };
  });

  const unstartedStat = stats.find((st) => st.status.isDefaultUnstarted);
  const unstartedCount = unstartedStat?.count ?? 0;
  const unstartedLen = unstartedStat?.lengthMeters ?? 0;

  const startedCount = Math.max(0, totalCount - unstartedCount);
  const startedLengthMeters = Math.max(0, totalLengthMeters - unstartedLen);
  const startedPercent =
    totalLengthMeters > 0 ? (startedLengthMeters / totalLengthMeters) * 100 : 0;

  const completedStat = stats.find((st) => st.status.isFinalCompleted);
  const completedCount = completedStat?.count ?? 0;
  const completedLengthMeters = completedStat?.lengthMeters ?? 0;
  const completedPercent =
    totalLengthMeters > 0 ? (completedLengthMeters / totalLengthMeters) * 100 : 0;

  return {
    totalCount,
    totalLengthMeters,
    startedCount,
    startedLengthMeters,
    startedPercent,
    completedCount,
    completedLengthMeters,
    completedPercent,
    stats,
  };
}
