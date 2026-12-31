/* Copie de sauvegarde : un seul fichier qui contient tout (morceaux, photos, journal, lavage, bannis, favoris, réglages). */
export const BACKUP_APP = "kosse-jmets";
export function makeBackup(state, photos, now = new Date()) {
  return { app: BACKUP_APP, version: 1, made: now.toISOString(), state: JSON.parse(JSON.stringify(state)), photos: { ...photos } };
}
const DATA_URL = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
export function readBackup(obj) {
  if (!obj || typeof obj !== "object" || obj.app !== BACKUP_APP || obj.version !== 1 || !obj.state || typeof obj.state !== "object") throw new Error("pas une sauvegarde");
  const photos = {};
  if (obj.photos && typeof obj.photos === "object") for (const [id, url] of Object.entries(obj.photos)) if (/^u-[a-z0-9]{4,12}$/.test(id) && typeof url === "string" && DATA_URL.test(url)) photos[id] = url;
  return { state: obj.state, photos };
}
export const blobToDataURL = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
export function dataURLToBlob(url) {
  const [head, b64] = url.split(","), type = head.slice(5, head.indexOf(";")), bin = atob(b64), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}
