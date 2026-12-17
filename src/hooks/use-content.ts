"use client";

import { useState, useEffect, useCallback } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { ContentMap, LanguageCode } from '@/types/content';
import { useLanguage } from '@/context/language-context';
import { defaultContent } from '@/lib/data/default-content';
import { normalizeActiveLanguage } from '@/lib/i18n/normalize-lang';

const contentCache = new Map<string, Record<string, any>>();

/**
 * Chunks an array into smaller arrays of a specified size.
 */
function chunkArray<T>(arr: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

/**
 * Checks if two content items differ, ignoring the version number.
 */
const isContentDifferent = (obj1: any, obj2: any): boolean => {
  if (!obj1 || !obj2) return true;
  const keys1 = Object.keys(obj1).filter((k) => k !== 'version');
  const keys2 = Object.keys(obj2).filter((k) => k !== 'version');
  if (keys1.length !== keys2.length) return true;
  for (const key of keys1) {
    if (obj1[key] !== obj2[key]) return true;
  }
  return false;
};

/**
 * Synchronously resolves localized text from memory cache or bundled defaultContent
 * so initial render never flashes empty states or "[key]" placeholders.
 */
function buildInitialContent(
  ids: string[],
  language: LanguageCode
): { map: ContentMap; missingFromDefaults: string[] } {
  const map: ContentMap = {};
  const missingFromDefaults: string[] = [];

  for (const id of ids) {
    if (contentCache.has(id)) {
      const cached = contentCache.get(id)!;
      const defaultItem = defaultContent[id];
      const source = defaultItem && isContentDifferent(cached, defaultItem) ? defaultItem : cached;
      const resolved = source?.[language] || source?.['se-lat'];
      if (resolved) {
        map[id] = resolved;
        continue;
      }
    }

    const defaultItem = defaultContent[id];
    if (defaultItem) {
      const resolved = defaultItem[language] || defaultItem['se-lat'];
      if (resolved) {
        map[id] = resolved;
        continue;
      }
    }

    missingFromDefaults.push(id);
  }

  return { map, missingFromDefaults };
}

/**
 * Fetches localized content with synchronous local-default hydration and Firestore fallback
 * only for keys not bundled in defaultContent.
 */
export const useContent = (ids: string[]) => {
  const { language: rawLanguage } = useLanguage();
  const language: LanguageCode = normalizeActiveLanguage(rawLanguage);
  const idsKey = ids.join('|');

  const [content, setContent] = useState<ContentMap>(
    () => buildInitialContent(ids, language).map
  );
  const [loading, setLoading] = useState<boolean>(
    () => buildInitialContent(ids, language).missingFromDefaults.length > 0
  );

  const t = useCallback(
    (id: string): string => {
      return content[id] || defaultContent[id]?.[language] || defaultContent[id]?.['se-lat'] || '';
    },
    [content, language]
  );

  useEffect(() => {
    let cancelled = false;
    const idList = idsKey ? idsKey.split('|') : [];

    if (idList.length === 0) {
      setLoading(false);
      return;
    }

    const { map, missingFromDefaults } = buildInitialContent(idList, language);
    setContent(map);

    if (missingFromDefaults.length === 0) {
      setLoading(false);
      return;
    }

    const fetchMissing = async () => {
      setLoading(true);
      const nextContent: ContentMap = { ...map };
      const contentRef = collection(db, 'content');
      const idChunks = chunkArray(Array.from(new Set(missingFromDefaults)), 29);

      try {
        for (const chunk of idChunks) {
          if (chunk.length === 0) continue;
          const q = query(contentRef, where('__name__', 'in', chunk));
          const querySnapshot = await getDocs(q);

          querySnapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const docId = docSnap.id;
            contentCache.set(docId, data);
            const resolved = data?.[language] || data?.['se-lat'];
            if (resolved) {
              nextContent[docId] = resolved;
            }
          });
        }
      } catch (error) {
        console.error('Error fetching content: ', error);
      }

      if (!cancelled) {
        setContent(nextContent);
        setLoading(false);
      }
    };

    fetchMissing();
    return () => {
      cancelled = true;
    };
  }, [idsKey, language]);

  return { content, loading, t };
};
