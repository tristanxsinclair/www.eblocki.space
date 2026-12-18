import { useCallback, useEffect, useState } from "react";
import { useAuth } from "./useAuth";
import {
  addParkingItem,
  avoidancePatterns,
  deferSingleMove,
  lockSingleMove,
  markProofWrapReviewed,
  markProofWrapShared,
  readDailyHabits,
  recordAvoidance,
  removeParkingItem,
  setDailyCapacity,
  type AvoidancePattern,
  type DailyCapacity,
  type DailyHabitState,
  type SingleMove,
} from "@/lib/eblocki/daily-habits";
import { localDayKey } from "@/lib/eblocki/local-day";

export function useDailyHabits(day = localDayKey()) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [state, setState] = useState<DailyHabitState>(() => readDailyHabits(userId));

  useEffect(() => {
    const sync = () => setState(readDailyHabits(userId));
    sync();
    window.addEventListener("eblocki:habits-changed", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("eblocki:habits-changed", sync); window.removeEventListener("storage", sync); };
  }, [userId]);

  const apply = useCallback((next: DailyHabitState) => {
    setState(next);
    return next;
  }, []);

  const lockMove = useCallback((move: SingleMove) => {
    if (!userId) return null;
    return apply(lockSingleMove(userId, day, move));
  }, [apply, day, userId]);

  const setCapacity = useCallback((capacity: DailyCapacity) => {
    if (!userId) return null;
    return apply(setDailyCapacity(userId, day, capacity));
  }, [apply, day, userId]);

  const park = useCallback((text: string) => {
    if (!userId) return null;
    return apply(addParkingItem(userId, text));
  }, [apply, userId]);

  const unpark = useCallback((itemId: string) => {
    if (!userId) return null;
    return apply(removeParkingItem(userId, itemId));
  }, [apply, userId]);

  const defer = useCallback((): { state: DailyHabitState; pattern: AvoidancePattern | null } | null => {
    if (!userId) return null;
    const result = deferSingleMove(userId, day);
    apply(result.state);
    return result;
  }, [apply, day, userId]);

  const recordTaskAvoidance = useCallback((title: string, kind: AvoidancePattern["kinds"][number]) => {
    if (!userId) return null;
    const result = recordAvoidance(userId, title, kind);
    apply(result.state);
    return result;
  }, [apply, userId]);

  const reviewWrap = useCallback(() => {
    if (!userId) return null;
    return apply(markProofWrapReviewed(userId, day));
  }, [apply, day, userId]);

  const shareWrap = useCallback(() => {
    if (!userId) return null;
    return apply(markProofWrapShared(userId, day));
  }, [apply, day, userId]);

  return {
    state,
    day,
    capacity: state.capacityByDay[day] ?? "normal",
    singleMove: state.singleMoves[day] ?? null,
    patterns: avoidancePatterns(state),
    lockMove,
    setCapacity,
    park,
    unpark,
    defer,
    recordTaskAvoidance,
    reviewWrap,
    shareWrap,
  };
}
