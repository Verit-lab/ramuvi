"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { myLibraryAssets } from "@/lib/content-media";
import LibraryMaterialView from "@/components/library/LibraryMaterialView";
import { LibraryAccessError, fetchMyLibraryItem, type LibraryItemContent } from "@/lib/student-library-api";
import styles from "@/components/study/study.module.css";
import libraryStyles from "./MyLibrary.module.css";

/** Reads the FROZEN version the account saved; later editorial edits never change it. */
export default function MyLibraryItemPage({ itemId }: { itemId: string }) {
  return <div className={styles.readerView}>
    <nav className={styles.readerTopbar} aria-label="Navegação do material"><Link prefetch={false} href="/learn/library">← Minha Biblioteca</Link></nav>
    <LibraryItemReader key={itemId} itemId={itemId} />
  </div>;
}

/** A keyed reader shared by the catalogue panel and canonical direct link. */
export function LibraryItemReader({ itemId, embedded = false }: { itemId: string; embedded?: boolean }) {
  const resolveAsset = useMemo(() => myLibraryAssets(itemId), [itemId]);
  const [item, setItem] = useState<LibraryItemContent | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<LibraryAccessError | null>(null);

  useEffect(() => {
    let active = true;
    void fetchMyLibraryItem(itemId)
      .then((loaded) => { if (active) {
        if (loaded.id !== itemId) setError(new LibraryAccessError("O material recebido não corresponde à seleção.", "INVALID", 0));
        else setItem(loaded);
      } })
      .catch((caught) => { if (active) setError(caught instanceof LibraryAccessError ? caught : new LibraryAccessError("Não foi possível abrir o material.", "NETWORK", 0)); });
    return () => { active = false; };
  }, [itemId, attempt]);

  return <div className={libraryStyles.itemReader}>
    {error && <div className={styles.error} role="alert">
      <strong>{error.kind === "ACCOUNT_REQUIRED" ? "Entre com sua conta de estudante." : "Não foi possível abrir o material."}</strong>
      <p>{error.message}</p>
      {error.kind === "ACCOUNT_REQUIRED" ? <Link prefetch={false} className={styles.button} href="/learn?account=1">Entrar</Link>
        : <button type="button" className={styles.button} onClick={() => { setItem(null); setError(null); setAttempt(value => value + 1); }}>Tentar novamente</button>}
    </div>}
    {!error && !item && <div className={styles.empty} role="status">Abrindo material…</div>}
    {!error && item && <LibraryMaterialView material={item} resolveAsset={resolveAsset} embedded={embedded} />}
  </div>;
}
