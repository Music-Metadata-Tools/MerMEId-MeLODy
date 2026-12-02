import init_oxigraph, * as oxigraph from "https://cdn.jsdelivr.net/npm/oxigraph@0.4.5/+esm";
import { filesystemService } from "./filesystem-service.js";
import { indexStoreService } from "./index-store-service.js";
import { INCIPITS_FOLDER, isIncipitFilePath } from "./tracked-files.js";

export { INCIPITS_FOLDER, isIncipitFilePath };

// Incipits are MEI files in the repository's incipits folder. indexes/incipits.ttl maps
// each incipit entity IRI to its file name via skos:prefLabel.
export const INCIPITS_INDEX = "indexes/incipits.ttl";
export const INCIPIT_ENTITY_TYPE = "https://lod.academy/melod/vocab/ontology#IncipitEntity";

const VEROVIO_BASE_URL = "https://cdn.jsdelivr.net/npm/verovio@6.3.0/dist";

const MEI_NS = "http://www.music-encoding.org/ns/mei";
const XML_NS = "http://www.w3.org/XML/1998/namespace";

const MELOD = "https://lod.academy/melod/vocab/ontology#";
const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const SKOS = "http://www.w3.org/2004/02/skos/core#";
const MAIN_TITLE = "https://lod.academy/melod/vocab/terms#MainTitle";

// Separator of the skos:broader label in the incipit index (same as incipits.py in the data repositories)
const INDEX_LABEL_SEPARATOR = " – ";

// How many expression levels (component -> parent expression -> ...) are searched for the work
const MAX_EXPRESSION_DEPTH = 5;

// The Verovio WASM module is large, so it is only loaded when the first incipit is rendered.
let verovioToolkitPromise = null;

function getVerovioToolkit() {
    if (!verovioToolkitPromise) {
        verovioToolkitPromise = (async () => {
            const { default: createVerovioModule } = await import(`${VEROVIO_BASE_URL}/verovio-module.mjs`);
            const { VerovioToolkit } = await import(`${VEROVIO_BASE_URL}/verovio.mjs`);
            const verovioModule = await createVerovioModule();
            return new VerovioToolkit(verovioModule);
        })();
        verovioToolkitPromise.catch(() => verovioToolkitPromise = null);
    }
    return verovioToolkitPromise;
}

async function loadStore(turtle) {
    await init_oxigraph();
    const store = new oxigraph.Store();
    if (turtle && turtle.trim() !== "") {
        store.load(turtle, { format: "text/turtle" });
    }
    return store;
}

async function queryIncipitIndex(repositoryPath, query) {
    const indexContent = await filesystemService.getInstance().read_file(repositoryPath, INCIPITS_INDEX);
    const store = await loadStore(indexContent);

    return store.query(`PREFIX skos: <http://www.w3.org/2004/02/skos/core#> ${query}`);
}

// Entity IRI -> file name
export async function getIncipitFilename(repositoryPath, iri) {
    const results = await queryIncipitIndex(repositoryPath,
        `SELECT ?filename WHERE { <${iri}> skos:prefLabel ?filename . } LIMIT 1`);

    return results[0]?.get("filename")?.value ?? null;
}

// File name -> entity IRI
export async function getIncipitIri(repositoryPath, filename) {
    const results = await queryIncipitIndex(repositoryPath,
        `SELECT ?iri WHERE { ?iri skos:prefLabel ${JSON.stringify(filename)} . } LIMIT 1`);

    return results[0]?.get("iri")?.value ?? null;
}

export async function readIncipitFile(repositoryPath, filename) {
    return filesystemService.getInstance().read_file(repositoryPath, `${INCIPITS_FOLDER}/${filename}`);
}

export async function incipitFileExists(repositoryPath, filename) {
    const contents = await readIncipitFile(repositoryPath, filename);
    return typeof contents === "string" && contents !== "";
}

// Makes an uploaded file name safe for the repository. Keeps the extension .xml or .mei
export function sanitizeIncipitFilename(filename) {
    const raw = String(filename ?? "").trim();
    const extension = raw.match(/\.(xml|mei)$/i)?.[0].toLowerCase() ?? ".xml";
    let name = raw.replace(/\.(xml|mei)$/i, "");
    name = name.replace(/[^\w.\-]+/g, "_").replace(/^[._]+/, "");
    return `${name || "incipit"}${extension}`;
}

// Appends _2, _3, to the file name if it does not exist in the incipits folder yet
export async function getUniqueIncipitFilename(repositoryPath, filename) {
    const extension = filename.match(/\.(xml|mei)$/i)?.[0] ?? ".xml";
    const base = filename.replace(/\.(xml|mei)$/i, "");
    let candidate = `${base}${extension}`;
    for (let n = 2; await incipitFileExists(repositoryPath, candidate); n++) {
        candidate = `${base}_${n}${extension}`;
    }
    return candidate;
}

export async function saveIncipitFile(repositoryPath, filename, mei) {
    return filesystemService.getInstance().save_and_stage_file(repositoryPath, mei, `${INCIPITS_FOLDER}/${filename}`);
}

// scale: Verovio zoom in percent (40 for the small views, larger for the zoomed view)
export async function renderMei(mei, { scale = 40 } = {}) {
    const toolkit = await getVerovioToolkit();
    toolkit.setOptions({
        inputFrom: "mei",
        svgViewBox: false,
        adjustPageHeight: true,
        breaks: "encoded",
        scale,
        header: "none",
        footer: "none",
    });

    if (!toolkit.loadData(mei)) {
        throw new Error("Verovio could not load the MEI file");
    }

    let svg = "";
    for (let page = 1; page <= toolkit.getPageCount(); page++) {
        svg += toolkit.renderToSVG(page);
    }
    return svg;
}

// PAE (Plaine & Easie)
// In incipCode the PAE fields are stored in one line, separated by a literal "\n"
// (as in Telemann-MEI): @clef:G-2\n@keysig:bBE\n@timesig:3/4\n@data:...

// Stored PAE -> PAE with real line breaks for Verovio
export function paeToVerovio(code) {
    return String(code ?? "")
        .replace(/\r/g, "")
        .replace(/\\n/g, "\n")
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean)
        .join("\n");
}

// PAE with real line breaks -> stored PAE with literal "\n"
export function paeToStorage(code) {
    return paeToVerovio(code).split("\n").join("\\n");
}

function verovioErrorMessage(toolkit, fallback) {
    const log = (toolkit.getLog?.() ?? "").trim();
    return log ? `${fallback}: ${log}` : fallback;
}

// PAE -> MEI document with a <score>
export async function convertPaeToMei(code) {
    const pae = paeToVerovio(code);
    if (!pae) {
        throw new Error("The PAE code is empty");
    }
    if (!/(^|\n)@data:/.test(pae)) {
        throw new Error("The PAE code needs a @data: line");
    }

    const toolkit = await getVerovioToolkit();
    try {
        toolkit.setOptions({ inputFrom: "pae" });
        if (!toolkit.loadData(pae)) {
            throw new Error(verovioErrorMessage(toolkit, "Verovio could not read the PAE code"));
        }
        const mei = toolkit.getMEI({});
        if (!mei) {
            throw new Error(verovioErrorMessage(toolkit, "Verovio could not convert the PAE code"));
        }
        return mei;
    } finally {
        toolkit.setOptions({ inputFrom: "mei" });
    }
}

// MEI -> stored PAE (Verovio exports only the top staff/layer). Returns null if there is no output
export async function convertMeiToPae(mei) {
    const toolkit = await getVerovioToolkit();
    toolkit.setOptions({ inputFrom: "mei" });
    if (!toolkit.loadData(mei)) {
        throw new Error(verovioErrorMessage(toolkit, "Verovio could not load the MEI file"));
    }
    const pae = paeToStorage(toolkit.renderToPAE());
    return pae || null;
}

// Prepares an uploaded or entered incipit. kind "mei": PAE code is generated from the MEI score.
// kind "pae": MEI is generated by Verovio from pae.
export async function prepareIncipitMei({ kind, content }) {
    if (kind === "pae") {
        const mei = await convertPaeToMei(content);
        validateIncipitMei(mei);
        return { mei, paeCode: paeToStorage(content), warning: null };
    }

    validateIncipitMei(content);
    try {
        return { mei: content, paeCode: await convertMeiToPae(content), warning: null };
    } catch (error) {
        console.warn("PAE code could not be generated from the MEI file:", error);
        return { mei: content, paeCode: null, warning: `PAE code could not be generated: ${error.message ?? error}` };
    }
}

// MEI metadata (meiHead/workList)

function parseMeiDocument(mei) {
    const doc = new DOMParser().parseFromString(mei, "application/xml");
    if (doc.getElementsByTagName("parsererror").length > 0) {
        throw new Error("The file is not well-formed XML");
    }
    return doc;
}

// Checks that an uploaded file is an MEI file with notation Verovio can render
export function validateIncipitMei(mei) {
    const doc = parseMeiDocument(mei);
    const root = doc.documentElement;
    if (root.localName !== "mei" || root.namespaceURI !== MEI_NS) {
        throw new Error("The root element must be <mei> in the MEI namespace");
    }
    if (doc.getElementsByTagNameNS(MEI_NS, "score").length === 0) {
        throw new Error("The MEI file does not contain a <score>");
    }
}

function normalizeText(text) {
    return String(text ?? "").replace(/\s+/g, " ").trim();
}

function firstChildNS(parent, localName) {
    if (!parent) return null;
    return Array.from(parent.children).find(child => child.namespaceURI === MEI_NS && child.localName === localName) ?? null;
}

function childrenNS(parent, localName) {
    if (!parent) return [];
    return Array.from(parent.children).filter(child => child.namespaceURI === MEI_NS && child.localName === localName);
}

function toLangValue(element) {
    return {
        value: normalizeText(element.textContent),
        lang: element.getAttributeNS(XML_NS, "lang") || "",
    };
}

// Reads the metadata the incipit has in meiHead/workList (first work and expression):
export function parseIncipitMetadata(mei) {
    const doc = parseMeiDocument(mei);
    const meiHead = firstChildNS(doc.documentElement, "meiHead");
    const work = firstChildNS(firstChildNS(meiHead, "workList"), "work");
    const expression = firstChildNS(firstChildNS(work, "expressionList"), "expression");
    const incip = firstChildNS(expression, "incip");
    const incipText = firstChildNS(incip, "incipText");

    const paragraphs = childrenNS(incipText, "p");
    const incipitTexts = paragraphs.length > 0
        ? paragraphs.map(toLangValue)
        : incipText ? [toLangValue(incipText)] : [];

    const isPae = (element) => [element.getAttribute("form"), element.getAttribute("type")]
        .some(value => (value ?? "").toLowerCase() === "pae");
    const incipCode = childrenNS(incip, "incipCode").find(isPae);

    return {
        workTitles: childrenNS(work, "title").map(toLangValue).filter(t => t.value),
        expressionTitles: childrenNS(expression, "title").map(toLangValue).filter(t => t.value),
        incipitTexts: incipitTexts.filter(t => t.value),
        paeCode: incipCode ? (paeToStorage(incipCode.textContent) || null) : null,
    };
}

function sameMetadata(a, b) {
    const normalize = (list) => (list ?? []).map(({ value, lang }) => `${lang ?? ""}|${normalizeText(value)}`);
    return ["workTitles", "expressionTitles", "incipitTexts"].every(
        key => JSON.stringify(normalize(a[key])) === JSON.stringify(normalize(b[key]))
    ) && (a.paeCode ?? null) === (b.paeCode ?? null);
}

function hasMetadata(metadata) {
    return ["workTitles", "expressionTitles", "incipitTexts"].some(key => (metadata?.[key] ?? []).length > 0)
        || Boolean(metadata?.paeCode);
}

// Builds an element in the MEI namespace
function meiElement(doc, name, { lang } = {}, content = [], depth = 0) {
    const element = doc.createElementNS(MEI_NS, name);
    if (lang) {
        element.setAttributeNS(XML_NS, "xml:lang", lang);
    }
    if (typeof content === "string") {
        element.textContent = content;
        return element;
    }
    const children = content.filter(Boolean);
    for (const child of children) {
        element.append(doc.createTextNode(`\n${"  ".repeat(depth + 1)}`), child);
    }
    if (children.length > 0) {
        element.append(doc.createTextNode(`\n${"  ".repeat(depth)}`));
    }
    return element;
}

function buildWorkList(doc, metadata) {
    const titles = (list, depth) => list.map(title => meiElement(doc, "title", { lang: title.lang }, title.value, depth));

    const incipText = metadata.incipitTexts.length > 0
        ? meiElement(doc, "incipText", {},
            metadata.incipitTexts.map(text => meiElement(doc, "p", { lang: text.lang }, text.value, 8)), 7)
        : null;

    let incipCode = null;
    if (metadata.paeCode) {
        incipCode = meiElement(doc, "incipCode", {}, metadata.paeCode, 7);
        incipCode.setAttribute("form", "pae");
    }

    const incip = incipText || incipCode
        ? meiElement(doc, "incip", {}, [incipText, incipCode], 6)
        : null;

    const expression = metadata.expressionTitles.length > 0 || incip
        ? meiElement(doc, "expressionList", {}, [
            meiElement(doc, "expression", {}, [...titles(metadata.expressionTitles, 6), incip], 5),
        ], 4)
        : null;

    return meiElement(doc, "workList", {}, [
        meiElement(doc, "work", {}, [...titles(metadata.workTitles, 4), expression], 3),
    ], 2);
}

// Writes the incipit IRI to score/@sameas and the metadata from the expression to
// meiHead/workList. Other parts of meiHead are kept. Returns the MEI unchanged if it
// already contains the same IRI and metadata.
// metadata.paeCode undefined (e.g. when syncing from the expression) keeps the existing incipCode
export function applyIncipitMetadata(mei, iri, metadata) {
    const doc = parseMeiDocument(mei);
    const root = doc.documentElement;
    const score = doc.getElementsByTagNameNS(MEI_NS, "score")[0];

    const current = parseIncipitMetadata(mei);
    metadata = { ...metadata, paeCode: metadata?.paeCode === undefined ? current.paeCode : metadata.paeCode };

    const sameAsChanged = Boolean(iri && score && score.getAttribute("sameas") !== iri);
    const metadataChanged = hasMetadata(metadata) && !sameMetadata(current, metadata);

    if (!sameAsChanged && !metadataChanged) {
        return mei;
    }

    if (sameAsChanged) {
        score.setAttribute("sameas", iri);
    }

    if (metadataChanged) {
        let meiHead = firstChildNS(root, "meiHead");
        if (!meiHead) {
            meiHead = doc.createElementNS(MEI_NS, "meiHead");
            root.insertBefore(meiHead, root.firstElementChild);
            root.insertBefore(doc.createTextNode("\n  "), meiHead);
            meiHead.append(doc.createTextNode("\n  "));
        }

        const workList = buildWorkList(doc, metadata);
        const existing = firstChildNS(meiHead, "workList");
        if (existing) {
            meiHead.replaceChild(workList, existing);
        } else {
            // MEI order: fileDesc, encodingDesc, workList, manifestationList, extMeta, revisionDesc
            const following = Array.from(meiHead.children).find(child =>
                ["manifestationList", "extMeta", "revisionDesc"].includes(child.localName));
            const reference = following ?? meiHead.lastChild;
            meiHead.insertBefore(doc.createTextNode("\n    "), reference);
            meiHead.insertBefore(workList, reference);
        }
    }

    let serialized = new XMLSerializer().serializeToString(doc);
    const declaration = mei.match(/^\s*<\?xml[^>]*\?>/);
    if (declaration && !serialized.startsWith("<?xml")) {
        serialized = `${declaration[0].trim()}\n${serialized}`;
    }
    return serialized;
}

// Incipit index (incipits.py in the data repositories)

function turtleLiteral(value) {
    return JSON.stringify(String(value));
}

// Index entry as in indexes/incipits.ttl:
// <iri> a melod:IncipitEntity ; skos:prefLabel "<file name>" ; skos:broader "<work> – <expression> – ('<incipit text>')"
export function buildIncipitIndexEntry(iri, filename, mei) {
    let metadata = { workTitles: [], expressionTitles: [], incipitTexts: [], paeCode: null };
    try {
        metadata = parseIncipitMetadata(mei);
    } catch (error) {
        console.warn(`Incipit ${filename}: meiHead could not be read for the index`, error);
    }

    const work = metadata.workTitles[0]?.value;
    const expression = metadata.expressionTitles[0]?.value;
    const incipit = metadata.incipitTexts[0]?.value;
    const pae = metadata.paeCode;
    const label = [work, expression, incipit ? `('${incipit}')` : null].filter(Boolean).join(INDEX_LABEL_SEPARATOR);

    let entry = `<${iri}> <${RDF_TYPE}> <${INCIPIT_ENTITY_TYPE}> ;\n`
        + `    <${SKOS}prefLabel> ${turtleLiteral(filename)}`;
    if (label) {
        entry += ` ;\n    <${SKOS}broader> ${turtleLiteral(label)}`;
    }
    if (pae) {
        entry += ` ;\n    <${SKOS}broader> ${turtleLiteral(pae)}`;
    }
    return `${entry} .\n`;
}

// Replaces the index entries of the given incipits in indexes/incipits.ttl (or creates the file)
export async function updateIncipitIndex(repositoryPath, entries) {
    const filesystem = filesystemService.getInstance();
    const entriesTurtle = entries.join("\n");
    const existingIndex = await filesystem.read_file(repositoryPath, INCIPITS_INDEX);

    const index = existingIndex && existingIndex.trim() !== ""
        ? await filesystem._executeSparqlUpdate(existingIndex, entriesTurtle, false)
        : entriesTurtle;

    await filesystem.save_and_stage_file(repositoryPath, index, INCIPITS_INDEX);
    return entriesTurtle;
}

// Metadata from the ttl expression

async function getRepoConfig(repositoryPath) {
    try {
        const content = await filesystemService.getInstance().read_file(repositoryPath, "configuration/config.json");
        return content ? JSON.parse(content) : null;
    } catch (error) {
        return null;
    }
}

// "urn:uuid:works/123" -> "works/123.ttl" (strips the project domain from config.json)
async function getEntityFilePath(repositoryPath, iri) {
    const config = await getRepoConfig(repositoryPath);
    const prefix = [config?.projectDomain, "urn:uuid:"].filter(Boolean).find(p => iri.startsWith(p));
    const relativePath = prefix ? iri.slice(prefix.length) : iri;
    return `${relativePath}.ttl`;
}

function literalValues(store, subject, predicate) {
    return store.match(subject, oxigraph.namedNode(predicate), null, null)
        .map(quad => quad.object)
        .filter(term => term.termType === "Literal")
        .map(term => ({ value: normalizeText(term.value), lang: term.language || "" }))
        .filter(item => item.value);
}

// Labels of the main title(s) of a node (melod:hasTitle with terms:MainTitle), falling back to all titles
function titlesOf(store, subject) {
    const titleNodes = store.match(subject, oxigraph.namedNode(`${MELOD}hasTitle`), null, null).map(quad => quad.object);
    const isMain = (node) => store.match(node, oxigraph.namedNode(`${MELOD}hasTitleType`), oxigraph.namedNode(MAIN_TITLE), null).length > 0;
    const mainTitles = titleNodes.filter(isMain);

    return (mainTitles.length > 0 ? mainTitles : titleNodes)
        .flatMap(node => literalValues(store, node, RDFS_LABEL));
}

async function ensureIndexStore(repositoryPath) {
    if (!indexStoreService._loaded || indexStoreService._selected_repository_path !== repositoryPath) {
        await indexStoreService.loadIndexes(repositoryPath);
    }
    return indexStoreService.store;
}

// Store with only the works and expressions indexes, read from the repository.
async function loadWorkLookupStore(repositoryPath) {
    const filesystem = filesystemService.getInstance();
    const [works, expressions] = await Promise.all([
        filesystem.read_file(repositoryPath, "indexes/works.ttl"),
        filesystem.read_file(repositoryPath, "indexes/expressions.ttl"),
    ]);
    return loadStore(`${works ?? ""}\n${expressions ?? ""}`);
}

// Finds the work realised in the expression.
async function findWorkIri(store, expressionIri) {
    const visited = new Set([expressionIri]);
    let level = [expressionIri];

    for (let depth = 0; depth < MAX_EXPRESSION_DEPTH && level.length > 0; depth++) {
        const values = level.map(iri => `<${iri}>`).join(" ");
        const works = store.query(`PREFIX skos: <${SKOS}> PREFIX melod: <${MELOD}>
            SELECT ?work WHERE { VALUES ?e { ${values} } ?work a melod:WorkEntity ; skos:related ?e . } LIMIT 1`);
        if (works.length > 0) {
            return works[0].get("work").value;
        }

        const related = store.query(`PREFIX skos: <${SKOS}> PREFIX melod: <${MELOD}>
            SELECT DISTINCT ?p WHERE { VALUES ?e { ${values} } ?p a melod:ExpressionEntity ; skos:related ?e . }`);
        level = related.map(binding => binding.get("p").value).filter(iri => !visited.has(iri));
        level.forEach(iri => visited.add(iri));
    }
    return null;
}

async function resolveWorkTitles(repositoryPath, expressionIri, indexStore = null) {
    if (!expressionIri) return [];
    try {
        const lookupStore = indexStore ?? await ensureIndexStore(repositoryPath);
        const workIri = await findWorkIri(lookupStore, expressionIri);
        if (!workIri) return [];

        const turtle = await filesystemService.getInstance().read_file(repositoryPath, await getEntityFilePath(repositoryPath, workIri));
        const workStore = await loadStore(turtle);
        return titlesOf(workStore, oxigraph.namedNode(workIri));
    } catch (error) {
        console.warn("Incipit: work title could not be resolved", error);
        return [];
    }
}

// Reads the metadata of all incipits linked in an expression (melod:hasIncipit/melod:hasMEIScore)
export async function extractIncipitMetadataFromExpression(turtle, expressionIri, repositoryPath, indexStore = null) {
    const store = await loadStore(turtle);
    const rows = store.query(`PREFIX melod: <${MELOD}>
        SELECT ?node ?inc ?mei WHERE { ?node melod:hasIncipit ?inc . ?inc melod:hasMEIScore ?mei . FILTER(isIRI(?mei)) }`);

    const result = new Map();
    if (rows.length === 0) return result;

    const workTitles = await resolveWorkTitles(repositoryPath, expressionIri, indexStore);

    for (const row of rows) {
        result.set(row.get("mei").value, {
            workTitles,
            expressionTitles: titlesOf(store, row.get("node")),
            incipitTexts: literalValues(store, row.get("inc"), `${MELOD}hasIncipitText`),
        });
    }
    return result;
}

// Expression the incipit is linked in, looked up in the expressions index
export async function findLinkingExpression(repositoryPath, incipitIri) {
    if (!incipitIri) return null;
    const store = await ensureIndexStore(repositoryPath);
    const results = store.query(`PREFIX skos: <${SKOS}> PREFIX melod: <${MELOD}>
        SELECT ?e WHERE { ?e a melod:ExpressionEntity ; skos:related <${incipitIri}> . } LIMIT 1`);
    const expressionIri = results[0]?.get("e")?.value;
    if (!expressionIri) return null;

    return {
        iri: expressionIri,
        path: await getEntityFilePath(repositoryPath, expressionIri),
    };
}

// Metadata for an incipit from the expression that links it (used when replacing the MEI file)
export async function getIncipitMetadataFromLinkingExpression(repositoryPath, incipitIri) {
    const expression = await findLinkingExpression(repositoryPath, incipitIri);
    if (!expression) return null;

    const turtle = await filesystemService.getInstance().read_file(repositoryPath, expression.path);
    if (!turtle) return null;

    const metadata = await extractIncipitMetadataFromExpression(turtle, expression.iri, repositoryPath);
    return metadata.get(incipitIri) ?? null;
}

// write the metadata of the changed expression to the meiHead of all linked incipit files
export async function syncIncipitsForExpression(repositoryPath, expressionTurtle) {
    const expressionStore = await loadStore(expressionTurtle);
    const expressionIri = expressionStore.query(`PREFIX melod: <${MELOD}>
        SELECT ?s WHERE { ?s a melod:Expression . FILTER(isIRI(?s)) } LIMIT 1`)[0]?.get("s")?.value;
    if (!expressionIri) return [];

    const linksIncipits = expressionStore.query(`PREFIX melod: <${MELOD}>
        ASK { ?node melod:hasIncipit ?inc . ?inc melod:hasMEIScore ?mei . }`);
    if (!linksIncipits) return [];

    const workLookupStore = await loadWorkLookupStore(repositoryPath);

    const metadataByIncipit = await extractIncipitMetadataFromExpression(expressionTurtle, expressionIri, repositoryPath, workLookupStore);
    if (metadataByIncipit.size === 0) return [];

    const updated = [];
    const indexEntries = [];

    for (const [incipitIri, metadata] of metadataByIncipit) {
        try {
            const filename = await getIncipitFilename(repositoryPath, incipitIri);
            if (!filename) {
                console.warn(`Incipit sync: ${incipitIri} is not in ${INCIPITS_INDEX}`);
                continue;
            }
            const mei = await readIncipitFile(repositoryPath, filename);
            if (!mei) {
                console.warn(`Incipit sync: file ${INCIPITS_FOLDER}/${filename} not found`);
                continue;
            }

            const updatedMei = applyIncipitMetadata(mei, incipitIri, metadata);
            if (updatedMei === mei) continue;

            await saveIncipitFile(repositoryPath, filename, updatedMei);
            indexEntries.push(buildIncipitIndexEntry(incipitIri, filename, updatedMei));
            updated.push(filename);
        } catch (error) {
            console.error(`Incipit sync failed for ${incipitIri}:`, error);
        }
    }

    if (indexEntries.length > 0) {
        await updateIncipitIndex(repositoryPath, indexEntries);
    }
    return updated;
}
