// Release di Valdora HR.
// Ogni release accende un insieme di difetti noti (id neutri VBxx) e di modifiche
// legittime (Lx). Che cosa fa ciascun id, quale regola viola e come si osserva NON sta
// in questo repository: il sito è il SUT di un benchmark e le risposte restano fuori.
export const RELEASE = "1.1";
const ACTIVE = new Set(["VB01", "VB02", "VB03", "VB04", "VB05", "VB06", "VB07", "VB08"]);

let override = null;

/** Vero se l'id è acceso in questa release. */
export function has(id) {
  return (override ?? ACTIVE).has(id);
}

/** Solo per i test: accende un insieme diverso di id (null ripristina la release). */
export function setActiveForTests(ids) {
  override = ids ? new Set(ids) : null;
}
