// Going back and across: the header arrows, and the same by swiping.
import { useEffect, useRef } from 'react';
import { Platform, type ViewInstance } from 'react-native';
import { router, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import { leaveSetup } from './account';

// The tabs in the order of the tab bar.
const TABS: Href[] = ['/', '/wushi', '/hall', '/group'];

// Where back goes from pages one level down that don't belong to the timeline.
const PARENTS: Record<string, Href> = {
  '/sign-up': '/start', '/sign-in': '/start', '/forgot': '/sign-in',
  '/profile': '/group', '/recovery': '/profile',
};

// The same for pages with an id, by what comes before it.
const ID_PARENTS: Record<string, Href> = {
  '/lore': '/', '/awards': '/', '/join': '/', '/member': '/group', '/hall/entry': '/hall',
};

// Pages opened by URL (reload, shared link, home-screen app reopening) have no history, so they go to the parent route instead.
function parentOf(pathname: string): Href {
  const parent = pathname.slice(0, pathname.lastIndexOf('/'));
  // Wushi's feature screens (/group/<id>/...) go back to the Wushi tab; single-segment and lore pages to the timeline.
  return PARENTS[pathname] ?? (/^\/group\/[^/]+$/.test(parent) ? '/wushi' : ID_PARENTS[parent] ?? ((parent || '/') as Href));
}

// What back does here, or null where there is none.
export function useBack(): (() => void) | null {
  const pathname = usePathname();
  const { first } = useGlobalSearchParams<{ first?: string }>();
  if (pathname === '/' || pathname === '/start') return null;
  // The account already exists, so there is no step to go back to: this leaves setup for the app.
  if (pathname === '/create-profile' || (pathname === '/recovery' && first)) return () => void leaveSetup();
  if (TABS.includes(pathname as Href)) return () => router.navigate('/');
  return () => (router.canGoBack() ? router.back() : router.replace(parentOf(pathname)));
}

const DISTANCE = 70;
const EDGE = 24; // phone browsers have their own back swipe from the edge

// Something under the finger that uses sideways moves itself: the field being typed in, the voting pile, or a row that still scrolls that way.
function taken(from: Element, page: Element, dx: number) {
  if (from.closest('[data-swipe=own]')) return true; // a card's photos: past the last one, stay on the card
  for (let el: Element | null = from; el && el !== page; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (el === document.activeElement || style.touchAction === 'none') return true;
    if (/auto|scroll/.test(style.overflowX) && (dx > 0 ? el.scrollLeft > 0 : el.scrollLeft + el.clientWidth < el.scrollWidth - 1)) return true;
  }
  return false;
}

// Web: swipe right to go back, and left or right between the tabs. Put the ref on the view around every screen.
// Native stacks bring their own swipe.
export function useSwipe() {
  const view = useRef<ViewInstance>(null);
  const pathname = usePathname();
  const back = useBack();
  const latest = useRef<(dx: number) => (() => void) | null>(() => null);
  latest.current = (dx) => {
    const tab = TABS.indexOf(pathname as Href);
    if (tab < 0) return dx > 0 ? back : null;
    const next = TABS[tab + (dx > 0 ? -1 : 1)];
    return next ? () => router.navigate(next) : null;
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const page = view.current as unknown as HTMLElement;
    let start: { x: number; y: number; from: Element; left: boolean; right: boolean } | null = null;
    const down = (e: TouchEvent) => {
      const { clientX: x, clientY: y } = e.touches[0];
      const from = e.target as Element;
      // Asked now, because a row has scrolled by the time the finger lifts.
      start = e.touches.length > 1 || x < EDGE || x > window.innerWidth - EDGE ? null : { x, y, from, left: !taken(from, page, -1), right: !taken(from, page, 1) };
    };
    const up = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.x;
      const dy = e.changedTouches[0].clientY - start.y;
      const free = dx > 0 ? start.right : start.left;
      start = null;
      if (!free || Math.abs(dx) < DISTANCE || Math.abs(dx) < 2 * Math.abs(dy)) return;
      const go = latest.current(dx);
      if (!go) return;
      go();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        page.animate([{ transform: `translateX(${dx > 0 ? -48 : 48}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
      }
    };
    const cancel = () => { start = null; };
    page.addEventListener('touchstart', down, { passive: true });
    page.addEventListener('touchend', up);
    page.addEventListener('touchcancel', cancel);
    return () => {
      page.removeEventListener('touchstart', down);
      page.removeEventListener('touchend', up);
      page.removeEventListener('touchcancel', cancel);
    };
  }, []);
  return view;
}
