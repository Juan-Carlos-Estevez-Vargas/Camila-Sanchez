/**
 * Monta el reproductor de música cuando se pide (ícono ♪ de la portada o el
 * reproductor flotante). Se carga aparte: no pesa en la portada.
 */
import { lazy, Suspense } from "react";
import { PERMISSIONS } from "@/domain/permissions";
import { useAuth } from "@/state/AuthContext";
import { closeMusicHub, useMusicHubRequest } from "./musicHubStore";

const MusicHub = lazy(() => import("./MusicHub"));

export function MusicHubHost() {
  const request = useMusicHubRequest();
  const { user, policy } = useAuth();
  if (!request || !user || !policy.can(PERMISSIONS.dedicationsUse)) return null;
  return (
    <Suspense fallback={null}>
      <MusicHub key={`${request.tab}:${request.playlistId ?? ""}`} tab={request.tab} playlistId={request.playlistId} onClose={closeMusicHub} />
    </Suspense>
  );
}
