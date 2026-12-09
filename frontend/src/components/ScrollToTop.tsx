import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Reset the document scroll position before the browser paints a new route.
 * Without this, navigating from a long page (for example, registration) to a
 * short dashboard can leave the user scrolled past the top of the new page.
 */
export function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const scrollingElement = document.scrollingElement;
    if (scrollingElement) scrollingElement.scrollTop = 0;
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname]);

  return null;
}
