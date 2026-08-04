const ADMIN_KEY = "ludu-admin-ok";

export function isAdminAuthed(): boolean {
  if (typeof window === "undefined") return false;
  if (localStorage.getItem(ADMIN_KEY) === "1") return true;
  // Migrate older session-only logins
  if (sessionStorage.getItem(ADMIN_KEY) === "1") {
    localStorage.setItem(ADMIN_KEY, "1");
    sessionStorage.removeItem(ADMIN_KEY);
    return true;
  }
  return false;
}

export function setAdminAuthed(ok: boolean): void {
  if (typeof window === "undefined") return;
  if (ok) {
    localStorage.setItem(ADMIN_KEY, "1");
    sessionStorage.removeItem(ADMIN_KEY);
  } else {
    localStorage.removeItem(ADMIN_KEY);
    sessionStorage.removeItem(ADMIN_KEY);
  }
}
