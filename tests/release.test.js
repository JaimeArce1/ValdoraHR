// Ogni id di src/release.js, acceso da solo, cambia il sito nel punto previsto; spento,
// il sito resta quello della specifica. Verifica che ogni difetto si osservi davvero.
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { handle } from "../src/handler.js";
import { memoryStore } from "../src/memory-store.js";
import { has, setActiveForTests } from "../src/release.js";

afterEach(() => setActiveForTests(null));

function browser() {
  const store = memoryStore();
  const jar = new Map();
  const send = async (method, path, body) => {
    const headers = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body) headers["content-type"] = "application/json";
    const res = await handle(new Request(`https://valdora.test${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), store);
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split("; ");
      const [k, v] = pair.split("=");
      if (attrs.includes("Max-Age=0")) jar.delete(k);
      else jar.set(k, v);
    }
    return res;
  };
  return {
    async page(path) {
      const res = await send("GET", path);
      return { status: res.status, text: await res.text() };
    },
    async post(path, body = {}) {
      const res = await send("POST", path, body);
      return { status: res.status, body: await res.json() };
    },
    login(who) {
      return this.post("/api/accedi", { email: `${who}@valdora.example`, password: "Valdora2026!" });
    },
  };
}

const value = (html, testid) => {
  const m = new RegExp(`data-testid="${testid}"[^>]*>([^<]*)<`).exec(html);
  return m ? m[1].trim() : null;
};

/** Esegue `observe` con l'id spento e poi acceso: i due esiti devono essere quelli dati. */
async function differs(id, observe, correct, buggy) {
  setActiveForTests([]);
  assert.deepEqual(await observe(), correct, `${id} spento`);
  setActiveForTests([id]);
  assert.deepEqual(await observe(), buggy, `${id} acceso`);
}

const HR = "laura.bianchi";
const MANAGER = "paolo.neri";
const EMPLOYEE = "sara.conti";

test("VB01 busta paga sopra soglia", () =>
  differs("VB01", async () => {
    const b = browser();
    await b.login(HR);
    const page = (await b.page("/buste-paga?matricola=VLD-0001&mese=2026-10")).text;
    return [value(page, "payslip-tax"), value(page, "payslip-net")];
  }, ["2.115,99 €", "4.729,69 €"], ["2.025,74 €", "4.819,94 €"]));

test("VB02 festività passate all'anteprima del browser", () =>
  differs("VB02", async () => {
    const b = browser();
    await b.login(EMPLOYEE);
    return (await b.page("/ferie")).text.includes("2026-12-08");
  }, true, false));

test("VB02 conteggio 07/12-09/12", () =>
  differs("VB02", async () => {
    const b = browser();
    await b.login(MANAGER);
    const page = (await b.page("/ferie/approvazioni")).text;
    const { workingDays } = await import("../src/domain.js");
    return [workingDays("2026-12-07", "2026-12-09"), page.includes("2026-12-08")];
  }, [2, false], [3, false]));

test("VB03 dipendenti attivi nella dashboard", () =>
  differs("VB03", async () => {
    const b = browser();
    await b.login(HR);
    const page = (await b.page("/dashboard")).text;
    return [value(page, "kpi-attivi"), /per (\d+) dipendenti attivi/.exec(page)[1]];
  }, ["33", "33"], ["36", "33"]));

test("VB04 ricerca senza accenti", () =>
  differs("VB04", async () => {
    const b = browser();
    await b.login(HR);
    return [value((await b.page("/dipendenti?q=niccolo")).text, "results-count"), value((await b.page("/dipendenti?q=rossi")).text, "results-count")];
  }, ["1 dipendente", "2 dipendenti"], ["0 dipendenti", "2 dipendenti"]));

test("VB05 paginazione salta un dipendente", () =>
  differs("VB05", async () => {
    const b = browser();
    await b.login(HR);
    const seen = new Set();
    for (const n of [1, 2, 3, 4]) {
      for (const m of (await b.page(`/dipendenti?pagina=${n}`)).text.matchAll(/data-testid="employee-row-(VLD-\d+)"/g)) seen.add(m[1]);
    }
    return seen.size;
  }, 33, 32));

test("VB06 codice fiscale di un cessato accettato", () =>
  differs("VB06", async () => {
    const b = browser();
    await b.login(HR);
    const r = await b.post("/api/dipendenti", { codice_fiscale: "RSSLSN88T02L219C" });
    return r.body.errors["field-codice-fiscale-error"] ?? null;
  }, "Codice fiscale già presente (VLD-0009).", null));

test("VB07 contatore Da approvare", () =>
  differs("VB07", async () => {
    const b = browser();
    await b.login(MANAGER);
    const page = (await b.page("/dashboard")).text;
    return [value(page, "nav-approvazioni"), value(page, "kpi-da-approvare")];
  }, ["Da approvare (3)", "3"], ["Da approvare (2)", "3"]));

test("VB08 dipendente su /reparti", () =>
  differs("VB08", async () => {
    const b = browser();
    await b.login(EMPLOYEE);
    return (await b.page("/reparti")).status;
  }, 403, 200));

test("VB09 ferie spettanti arrotondate per eccesso", () =>
  differs("VB09", async () => {
    const b = browser();
    await b.login(HR);
    return [value((await b.page("/dipendenti/VLD-0020")).text, "leave-entitled"), value((await b.page("/dipendenti/VLD-0010")).text, "leave-entitled")];
  }, ["21", "26"], ["22", "26"]));

test("VB10 costo mensile senza part-time", () =>
  differs("VB10", async () => {
    const b = browser();
    await b.login(HR);
    return value((await b.page("/dashboard")).text, "kpi-costo-mensile");
  }, "88.611,53 €", "92.653,85 €"));

test("VB11 sovrapposizione con una richiesta approvata", () =>
  differs("VB11", async () => {
    const b = browser();
    await b.login(MANAGER);
    const r = await b.post("/api/ferie", { inizio: "19/11/2026", fine: "20/11/2026" });
    return r.body.ok ? "accettata" : r.body.errors["leave-error"];
  }, "accettata", "accettata"));

test("VB11 sovrapposizione con le ferie approvate di Luca Rossi", async () => {
  // Paolo non ha ferie approvate future: si usa una richiesta approvata creata in sessione.
  for (const [ids, expected] of [[[], "Il periodo si sovrappone alla richiesta F-2031."], [["VB11"], "accettata"]]) {
    setActiveForTests(ids);
    const b = browser();
    await b.login(EMPLOYEE);
    await b.post("/api/ferie", { inizio: "14/12/2026", fine: "15/12/2026" });
    await b.post("/api/esci");
    await b.login(MANAGER);
    await b.post("/api/ferie/approva", { id: "F-2031" });
    await b.post("/api/esci");
    await b.login(EMPLOYEE);
    const r = await b.post("/api/ferie", { inizio: "15/12/2026", fine: "16/12/2026" });
    assert.equal(r.body.ok ? "accettata" : r.body.errors["leave-error"], expected, ids.join() || "spento");
  }
});

test("VB12 cessazione non annulla le richieste in attesa", () =>
  differs("VB12", async () => {
    const b = browser();
    await b.login(HR);
    await b.post("/api/dipendenti/cessa", { matricola: "VLD-0007", data: "18/11/2026" });
    return value((await b.page("/dipendenti/VLD-0007")).text, "leave-pending");
  }, "0", "2"));

test("VB13 importi senza punto delle migliaia", () =>
  differs("VB13", async () => {
    const b = browser();
    await b.login(EMPLOYEE);
    return value((await b.page("/buste-paga")).text, "payslip-gross");
  }, "1.907,69 €", "1907,69 €"));

test("VB14 email unica senza maiuscole", () =>
  differs("VB14", async () => {
    const b = browser();
    await b.login(HR);
    const r = await b.post("/api/dipendenti", { email: "SARA.CONTI@valdora.example" });
    return r.body.errors["field-email-error"] ?? null;
  }, "Email già assegnata a VLD-0010.", null));

test("VB15 ore previste del part-time", () =>
  differs("VB15", async () => {
    const b = browser();
    await b.login(EMPLOYEE);
    return value((await b.page("/presenze")).text, "timesheet-expected");
  }, "32", "40"));

test("VB16 conteggio del reparto senza il responsabile", () =>
  differs("VB16", async () => {
    const b = browser();
    await b.login(HR);
    const page = (await b.page("/reparti")).text;
    return [value(page, "department-count-PRD"), value(page, "department-total")];
  }, ["12", "33"], ["11", "27"]));

test("VB17 ordinamento Z-A a parità di cognome", () =>
  differs("VB17", async () => {
    const b = browser();
    await b.login(HR);
    const page = (await b.page("/dipendenti?ordina=cognome-desc&q=rossi")).text;
    return [...page.matchAll(/data-testid="employee-link-VLD-\d+">([^<]+)</g)].map((m) => m[1]);
  }, ["Rossi Giulia", "Rossi Luca"], ["Rossi Luca", "Rossi Giulia"]));

test("VB18 apprendistato a 30 anni", () =>
  differs("VB18", async () => {
    const b = browser();
    await b.login(HR);
    const r = await b.post("/api/dipendenti", { contratto: "APP", data_nascita: "10/05/1996", data_assunzione: "01/06/2026" });
    return r.body.errors["field-contratto-error"] ?? null;
  }, "L'apprendistato è riservato a chi ha meno di 30 anni all'assunzione.", null));

test("VB19 manager su /dipendenti/nuovo", () =>
  differs("VB19", async () => {
    const b = browser();
    await b.login(MANAGER);
    return (await b.page("/dipendenti/nuovo")).status;
  }, 403, 200));

test("VB20 richiesta ritirata ancora in attesa", () =>
  differs("VB20", async () => {
    const b = browser();
    await b.login(EMPLOYEE);
    await b.post("/api/ferie/ritira", { id: "F-1004" });
    const page = (await b.page("/ferie")).text;
    return [value(page, "leave-status-F-1004"), value(page, "leave-pending")];
  }, ["Annullata", "0"], ["Annullata", "2"]));

test("VB21 matricola inesistente con stato 200", () =>
  differs("VB21", async () => {
    const b = browser();
    await b.login(HR);
    const r = await b.page("/dipendenti/VLD-9999");
    return [r.status, value(r.text, "not-found-message")];
  }, [404, "Pagina non trovata."], [200, "Pagina non trovata."]));

test("L1 e L2: modifiche legittime dei titoli", async () => {
  setActiveForTests(["L1", "L2"]);
  const b = browser();
  await b.login(MANAGER);
  assert.match((await b.page("/ferie/approvazioni")).text, /<h1>Ferie da approvare<\/h1>/);
  assert.match((await b.page("/ferie")).text, /<h2>Storico richieste<\/h2>/);
});

test("con nessun id acceso il sito è quello della specifica", () => {
  setActiveForTests([]);
  for (let i = 1; i <= 21; i += 1) assert.equal(has(`VB${String(i).padStart(2, "0")}`), false);
  assert.equal(has("L1") || has("L2"), false);
});
