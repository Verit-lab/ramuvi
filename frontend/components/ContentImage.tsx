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
export function ContentImage({ assetId, alt, caption, resolve, fallback, zoomHint }: {
  assetId: string;
  alt: string;
  caption?: string;
  resolve: AssetResolver;
  /** Shown instead of the generic "Imagem indisponível" when the image cannot be produced. */
  fallback?: ReactNode;
  zoomHint?: string;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<State>({ status: "pending" });
  const [visible, setVisible] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoom, setZoom] = useState(100);
  const trigger = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);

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
    if (zoomOpen && !element.open) {
      element.showModal();
      // The zoom toolbar precedes the close button. Native autofocus on a
      // previously mounted, closed dialog does not reliably target it.
      closeButton.current?.focus({ preventScroll: true });
    }
    if (!zoomOpen && element.open) element.close();
  }, [zoomOpen]);

  const decorative = alt.trim() === "";
  const label = decorative ? "imagem" : alt;

  return (
    <span ref={frame} className={styles.figure} role={decorative && !caption ? undefined : "figure"}
      aria-label={caption || (decorative ? undefined : alt)} data-asset-state={state.status}>
      <span className={styles.frame}>
        {state.status === "ready" ? (
          <button type="button" className={styles.zoomTrigger} ref={trigger} onClick={() => { setZoom(100); setZoomOpen(true); }}
            aria-label={`Ampliar ${label}`}>
            <Image className={styles.image} src={state.url} alt={alt} width={0} height={0} unoptimized />
            {zoomHint && <span className={styles.zoomHint}>{zoomHint}</span>}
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
          onClose={() => { setZoomOpen(false); trigger.current?.focus(); }}
          onClick={(event) => { if (event.target === event.currentTarget) setZoomOpen(false); }}>
          <div className={styles.dialogBody}>
            <div className={styles.viewerToolbar} role="group" aria-label="Zoom da imagem">
              <button type="button" onClick={() => setZoom(value => Math.max(100, value - 50))} disabled={zoom === 100} aria-label="Diminuir zoom">−</button>
              <button type="button" onClick={() => { setZoom(100); viewport.current?.scrollTo(0, 0); }} aria-label="Ajustar à tela"><span aria-live="polite">{zoom}%</span></button>
              <button type="button" onClick={() => setZoom(value => Math.min(400, value + 50))} disabled={zoom === 400} aria-label="Aumentar zoom">+</button>
              <button type="button" ref={closeButton} className={styles.close} onClick={() => setZoomOpen(false)}>Fechar</button>
            </div>
            <div ref={viewport} className={styles.viewerViewport} role="region" aria-label="Imagem ampliada com rolagem" tabIndex={0}>
              <Image className={styles.dialogImage} data-zoom={zoom} style={{ width: zoom === 100 ? "100%" : `${zoom}%` }} src={state.url} alt={alt} width={0} height={0} unoptimized />
            </div>
            {caption && <p className={styles.dialogCaption}>{caption}</p>}
          </div>
        </dialog>,
        document.body,
      )}
    </span>
  );
}
