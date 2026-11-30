/**
 * Barra fija abajo mientras hay cambios sin guardar en una página larga del
 * panel (Apariencia): así «Guardar cambios» queda a la mano aunque se esté
 * editando al final (canciones, nombre de la cumpleañera, ramo…). También
 * avisa si se cierra la pestaña sin guardar.
 */
import { useEffect } from "react";
import styles from "./SaveBar.module.scss";

interface Props {
  dirty: boolean;
  busy: boolean;
  message: string;
  saveLabel: string;
  discardLabel: string;
  onSave(): void;
  onDiscard(): void;
}

export function SaveBar({ dirty, busy, message, saveLabel, discardLabel, onSave, onDiscard }: Props) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!dirty) return null;
  return (
    <div className={styles.bar} role="region" aria-label={message}>
      <p className={styles.text} role="status">{message}</p>
      <div className={styles.actions}>
        <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={onDiscard}>{discardLabel}</button>
        <button type="button" className="btn btn--sm" disabled={busy} onClick={onSave}>{saveLabel}</button>
      </div>
    </div>
  );
}
