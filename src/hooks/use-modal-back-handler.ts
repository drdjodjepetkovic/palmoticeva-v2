"use client";

import { useEffect, useRef } from 'react';

/**
 * Connects a modal/dialog open state to browser history so that iOS Safari
 * edge-swipe-back and the Android hardware/gesture Back button close the modal
 * instead of navigating away from the page or trapping the user.
 */
export function useModalBackHandler(
  isOpen: boolean,
  onClose: () => void,
  modalKey: string
) {
  const pushedRef = useRef(false);
  const closedByPopRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (isOpen && !pushedRef.current) {
      closedByPopRef.current = false;
      try {
        window.history.pushState(
          { ...(window.history.state || {}), __palmModal: modalKey },
          '',
          window.location.href
        );
        pushedRef.current = true;
      } catch {
        // Ignore SecurityError in restricted environments
      }
    }

    if (!isOpen && pushedRef.current) {
      pushedRef.current = false;
      if (!closedByPopRef.current) {
        try {
          if (window.history.state?.__palmModal === modalKey) {
            window.history.back();
          }
        } catch {
          // ignore
        }
      }
      closedByPopRef.current = false;
    }
  }, [isOpen, modalKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || !isOpen) return;

    const handlePopState = () => {
      if (pushedRef.current && window.history.state?.__palmModal !== modalKey) {
        pushedRef.current = false;
        closedByPopRef.current = true;
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isOpen, modalKey]);

  // Clean up pushed history state if the component unmounts while open
  useEffect(() => {
    return () => {
      if (typeof window === 'undefined') return;
      if (pushedRef.current && !closedByPopRef.current) {
        pushedRef.current = false;
        try {
          if (window.history.state?.__palmModal === modalKey) {
            window.history.back();
          }
        } catch {
          // ignore
        }
      }
    };
  }, [modalKey]);
}
