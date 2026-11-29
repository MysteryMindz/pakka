// Visit ids: `SYN-OPD-…` / `SYN-IPD-…` in synthetic mode, without the `SYN-` prefix in real mode. Pages only
// check the shape (so a malformed URL never reaches the server); the server decides whether a visit exists
// and who may open it.
export const isVisitId = (id: string) => /^[A-Za-z0-9][A-Za-z0-9-]{2,60}$/.test(id);
export const isInpatientVisit = (id: string) => /^(SYN-)?IPD-/.test(id);
