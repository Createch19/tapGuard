/** Single place for card-quota maths so every surface agrees. */
export interface CardQuota {
  activeCards: number;
  maxCards: number;
  remainingSlots: number;
  /** True usage percentage, uncapped (6 of 5 = 120). */
  usagePercent: number;
  /** Bar width, capped at 100 so the bar itself never overflows. */
  barPercent: number;
  isOverLimit: boolean;
  hasFreeSlot: boolean;
}

export function cardQuota(activeCards: number, maxCards: number): CardQuota {
  const limit = Math.max(0, maxCards || 0);
  const active = Math.max(0, activeCards || 0);
  const usagePercent = limit > 0 ? Math.round((active / limit) * 100) : active > 0 ? 100 : 0;
  return {
    activeCards: active,
    maxCards: limit,
    remainingSlots: Math.max(0, limit - active),
    usagePercent,
    barPercent: Math.min(100, usagePercent),
    isOverLimit: active > limit,
    hasFreeSlot: active < limit,
  };
}
