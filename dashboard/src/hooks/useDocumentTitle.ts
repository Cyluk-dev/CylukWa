import { useEffect } from 'react';

/**
 * Custom hook to set document title dynamically.
 * Automatically appends " | CylukWa" suffix.
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | CylukWa`;

    return () => {
      document.title = previousTitle;
    };
  }, [title]);
}
