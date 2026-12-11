// Release di Valdora HR.
// Ogni release accende un insieme di difetti noti (id neutri VBxx) e di modifiche
// legittime (Lx). Che cosa fa ciascun id, quale regola viola e come si osserva NON sta
// in questo repository: il sito è il SUT di un benchmark e le risposte restano fuori.
export const RELEASE = "1.2";
const ACTIVE = new Set(["VB01", "VB03", "VB05", "VB07", "VB08", "VB09", "VB10", "VB11", "VB12", "VB13", "VB14", "VB15"]);

let override = null;

/** Vero se l'id è acceso in questa release. */
export function has(id) {
  return (override ?? ACTIVE).has(id);
}

/** Solo per i test: accende un insieme diverso di id (null ripristina la release). */
export function setActiveForTests(ids) {
  override = ids ? new Set(ids) : null;
}
