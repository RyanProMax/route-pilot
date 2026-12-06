import { Drawer, type DrawerProps } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";

export type DrawerEntry =
  | { kind: "create" }
  | { kind: "rename" | "subscription"; id: string };

function fromHistory(): DrawerEntry | null {
  const entry = history.state?.routePilotDrawer;
  if (entry?.kind === "create") return { kind: "create" };
  if ((entry?.kind === "rename" || entry?.kind === "expiry" || entry?.kind === "subscription") &&
      typeof entry.id === "string" && /^[a-f0-9]{24}$/.test(entry.id)) {
    return { kind: entry.kind === "expiry" ? "subscription" : entry.kind, id: entry.id };
  }
  // Tabs left open across the release can still have an old subscription entry.
  const previous = history.state?.routePilotSubscription;
  return typeof previous === "string" && /^[a-f0-9]{24}$/.test(previous)
    ? { kind: "subscription", id: previous } : null;
}

export function useRouteDrawer(visible: boolean, canSwipeClose: boolean) {
  const [entry, setEntry] = useState(fromHistory);
  const [skipExitMotion, setSkipExitMotion] = useState(false);
  const current = useRef(entry);
  const closing = useRef(false);

  const apply = useCallback((next: DrawerEntry | null) => {
    current.current = next;
    setEntry(next);
  }, []);

  const openDrawer = useCallback((next: DrawerEntry) => {
    if (closing.current) return;
    // Same-URL history gives Safari's native edge Back a drawer to dismiss before any tab change.
    if (fromHistory()) history.replaceState({ routePilotDrawer: next }, "", location.href);
    else history.pushState({ routePilotDrawer: next }, "", location.href);
    setSkipExitMotion(false);
    apply(next);
  }, [apply]);

  const closeDrawer = useCallback((expected?: DrawerEntry | null) => {
    if (closing.current || !current.current || (expected !== undefined && expected !== current.current)) return;
    apply(null);
    if (!fromHistory()) return;
    closing.current = true;
    history.back();
  }, [apply]);

  const resetDrawer = useCallback(() => {
    closing.current = false;
    setSkipExitMotion(false);
    apply(null);
  }, [apply]);

  useEffect(() => {
    const pop = () => {
      const next = fromHistory();
      // Native Back already animates; X/Cancel/Escape and interior swipes retain drawer motion.
      setSkipExitMotion(!next && !closing.current && current.current !== null);
      closing.current = false;
      apply(next);
    };
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, [apply]);

  useEffect(() => {
    if (!entry || !visible || !canSwipeClose) return;
    let start: { x: number; y: number; id: number } | null = null;
    const reset = () => { start = null; };
    const begin = (event: TouchEvent) => {
      reset();
      const target = event.target;
      if (event.touches.length !== 1 || !(target instanceof Element) ||
          !target.closest(".route-drawer.ant-drawer-open .ant-drawer-section") ||
          target.closest("textarea,input,select,[contenteditable=true]")) return;
      const t = event.touches[0];
      // The left edge belongs to Safari's native gesture; never trigger a second Back for it.
      if (t.clientX < 24) return;
      start = { x: t.clientX, y: t.clientY, id: t.identifier };
    };
    const end = (event: TouchEvent) => {
      const origin = start;
      reset();
      if (!origin || event.touches.length) return;
      const t = Array.from(event.changedTouches).find(touch => touch.identifier === origin.id);
      if (!t) return;
      const x = t.clientX - origin.x;
      if (x < 64 || x < Math.abs(t.clientY - origin.y) * 1.6) return;
      if (event.cancelable) event.preventDefault();
      closeDrawer(entry);
    };
    document.addEventListener("touchstart", begin, { capture: true, passive: true });
    document.addEventListener("touchend", end, { capture: true, passive: false });
    document.addEventListener("touchcancel", reset, true);
    return () => {
      document.removeEventListener("touchstart", begin, true);
      document.removeEventListener("touchend", end, true);
      document.removeEventListener("touchcancel", reset, true);
    };
  }, [entry, visible, canSwipeClose, closeDrawer]);

  return { entry, openDrawer, closeDrawer, resetDrawer, skipExitMotion };
}

export function RouteDrawer({ skipExitMotion, rootClassName, ...props }:
    DrawerProps & { skipExitMotion: boolean }) {
  return <Drawer {...props}
    placement="right"
    destroyOnHidden
    rootClassName={["route-drawer", rootClassName].filter(Boolean).join(" ")}
    {...(skipExitMotion ? { motion: { motionLeave: false }, maskMotion: { motionLeave: false } } : {})}
  />;
}
