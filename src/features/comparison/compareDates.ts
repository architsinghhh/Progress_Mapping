import type { SurveyMission } from '@/entities/types'
import { surveyOrthosForProject } from '@/features/comparison/orthoSource'

/** Mission indexes that have a dated survey ortho, oldest → newest. */
export function surveyCompareIndexesForProject(
  projectId: string | undefined | null,
  missions: SurveyMission[],
): number[] {
  const orthoDates = new Set(surveyOrthosForProject(projectId).map((o) => o.date))
  if (!orthoDates.size) return missions.map((_, i) => i)
  return missions
    .map((m, i) => ({ i, day: m.date.slice(0, 10) }))
    .filter(({ day }) => orthoDates.has(day))
    .map(({ i }) => i)
}

/**
 * Then = previous survey, Now = latest survey on or before the project timeline date.
 * Falls back to the timeline index when the site has no dated orthos.
 */
export function comparePairForTimeline(
  projectId: string | undefined | null,
  missions: SurveyMission[],
  activeMissionIndex: number,
): { then: number; now: number } {
  const surveys = surveyCompareIndexesForProject(projectId, missions)
  if (!surveys.length) {
    const now = Math.max(0, Math.min(activeMissionIndex, Math.max(0, missions.length - 1)))
    return { then: Math.max(0, now - 1), now }
  }
  const day = missions[activeMissionIndex]?.date.slice(0, 10) ?? ''
  const onOrBefore = surveys.filter((i) => (missions[i]?.date.slice(0, 10) ?? '') <= day)
  const now = onOrBefore.at(-1) ?? surveys[0]!
  const earlier = surveys.filter((i) => i < now)
  const then = earlier.at(-1) ?? surveys[0]!
  return { then, now }
}
