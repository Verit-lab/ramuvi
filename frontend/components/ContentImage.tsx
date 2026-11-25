"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import type { AssetResolver } from "@/lib/content-media";
import styles from "./ContentImage.module.css";

type State = { status: "pending" } | { status: "ready"; url: string } | { status: "error" };

/**
 * Managed image inside rendered Markdown (v0.13.0 I3). Rendered with span-based markup
 * because Markdown places images inside paragraphs; the zoom dialog is portaled to <body>.
 * The image is fetched only near the viewport and only through the reader's resolver.
 */
export function ContentImage({ assetId, alt, caption, resolve, fallback }: {
  assetId: string;
  alt: string;
  caption?: string;
  resolve: AssetResolver;
  /** Shown instead of the generic "Imagem indisponível" when the image cannot be produced. */
  fallback?: ReactNode;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State>({ status: "pending" });
  const [visible, setVisible] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    const element = frame.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "600px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let url: string | null = null;
    resolve(assetId).then((blob) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setState({ status: "ready", url });
    }).catch(() => {
      if (active) setState({ status: "error" });
    });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [assetId, resolve, visible]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (zoomOpen && !element.open) element.showModal();
    if (!zoomOpen && element.open) element.close();
  }, [zoomOpen]);

  const decorative = alt.trim() === "";
  const label = decorative ? "imagem" : alt;

  return (
    <span ref={frame} className={styles.figure} role={decorative && !caption ? undefined : "figure"}
      aria-label={caption || (decorative ? undefined : alt)} data-asset-state={state.status}>
      <span className={styles.frame}>
        {state.status === "ready" ? (
          <button type="button" className={styles.zoomTrigger} onClick={() => setZoomOpen(true)}
            aria-label={`Ampliar ${label}`}>
            <Image className={styles.image} src={state.url} alt={alt} width={0} height={0} unoptimized />
          </button>
        ) : state.status === "error" && fallback ? (
          fallback
        ) : state.status === "error" ? (
          <span className={styles.fallback} role="img" aria-label={decorative ? "Imagem indisponível" : `Imagem indisponível: ${alt}`}>
            Imagem indisponível{decorative ? "" : `: ${alt}`}
          </span>
        ) : (
          <span className={styles.placeholder} aria-hidden="true" />
        )}
      </span>
      {caption && <span className={styles.caption}>{caption}</span>}
      {state.status === "ready" && typeof document !== "undefined" && createPortal(
        <dialog ref={dialog} className={styles.dialog} aria-label={caption || label}
          onClose={() => setZoomOpen(false)}
          onClick={(event) => { if (event.target === event.currentTarget) setZoomOpen(false); }}>
          <div className={styles.dialogBody}>
            <Image className={styles.dialogImage} src={state.url} alt={alt} width={0} height={0} unoptimized />
            {caption && <p className={styles.dialogCaption}>{caption}</p>}
            <button type="button" className={styles.close} onClick={() => setZoomOpen(false)} autoFocus>Fechar</button>
          </div>
        </dialog>,
        document.body,
      )}
    </span>
  );
}
