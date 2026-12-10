import init_oxigraph, * as oxigraph from "https://cdn.jsdelivr.net/npm/oxigraph@0.4.5/+esm";
await init_oxigraph();
import { PersonConverter } from '../modules/rdf-xml-converter/converters/person.js';
import { PlaceConverter } from '../modules/rdf-xml-converter/converters/place.js';
import { VenueConverter } from '../modules/rdf-xml-converter/converters/venue.js';
import { EventConverter } from '../modules/rdf-xml-converter/converters/event.js';
import { PerformanceEventConverter } from '../modules/rdf-xml-converter/converters/performance-event.js';
import { InstitutionConverter } from '../modules/rdf-xml-converter/converters/institution.js';
import { BibliographyConverter } from '../modules/rdf-xml-converter/converters/bibliography.js';
import { InstrumentationConverter } from '../modules/rdf-xml-converter/converters/instrumentation.js';
import { WorkConverter } from '../modules/rdf-xml-converter/converters/work.js';
import { ExpressionConverter } from '../modules/rdf-xml-converter/converters/expression.js';
import { ManifestationConverter } from '../modules/rdf-xml-converter/converters/manifestation.js';
import { ItemConverter } from '../modules/rdf-xml-converter/converters/item.js';
import { LetterConverter } from '../modules/rdf-xml-converter/converters/letter.js';
import { isIncipitFilePath, getIncipitIri, INCIPIT_ENTITY_TYPE } from '../modules/services/incipit-service.js';



// templates
const source_template = (data) =>
    `
        <manifestation>
            <identifier label=""/>
            <titleStmt>
                <title>${data.title}</title>
            </titleStmt>
            <classification>
                <termList>
                    <term>${data.classification}</term>
                </termList>
            </classification>
            <itemList>
                <item>
                    <physLoc>
                        <repository>
                            <identifier auth.uri="http://www.rism.info" auth="RISM">${data.repository}</identifier>
                        </repository>
                    </physLoc>
                </item>
            </itemList>
        </manifestation>
`;


/*
// Initialize isomorphic-git with a file system
window.fs = new LightningFS("mermeid");
window.pfs = window.fs.promises;

window.dir = "/mermeid_sample_data";

// check if dir exists
try {
await pfs.stat(dir);
} catch (error) {
await pfs.mkdir(dir);
await git.clone({
fs,
http,
dir,
corsProxy: 'https://cors.isomorphic-git.org',
url: 'https://gitlab.rlp.net/adwmainz/nfdi4culture/cdmd/mermeid-sample-data.git',
ref: 'main',
singleBranch: true,
depth: 1
});
}
let files = await pfs.readdir(dir + "/data");

// display the files
const lazyItem = document.querySelector("sl-tree-item");

for (const file of files) {
const treeItem = document.createElement("sl-tree-item");
treeItem.innerText = file;
lazyItem.append(treeItem);
}*/

/*form.addEventListener("change", (event) => {
output.classList.toggle('valid', event.detail?.valid);
output.classList.toggle('invalid', !event.detail?.valid);
output.querySelector("pre").innerText = form.serialize();

});*/

let filesystem_manager = document.querySelector("adwlm-filesystem-manager");
let entity_editor = document.querySelector("adwlm-entity-editor");

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

function convertJsonLdToXml(json_ld_contents) {
    // Subject entity: typed node that is not a blank node
    const subjectEntity = json_ld_contents.find(item =>
        {if (item['@id'] && !item['@id'].startsWith('_:') && item['http://www.w3.org/1999/02/22-rdf-syntax-ns#type']) {
                return item['@id'];
            }}
    );

    if (!subjectEntity) {
        return;
    }

    // Collect all rdf:types of the subject: a form variant adds a second type
    // (e.g. melod:Manuscript), and multi-valued properties are split into
    // separate objects with the same @id
    const subjectTypes = new Set();
    for (const item of json_ld_contents) {
        if (item['@id'] !== subjectEntity['@id']) continue;
        for (const type of [item[RDF_TYPE]].flat()) {
            if (type?.['@id']) subjectTypes.add(type['@id']);
        }
    }

    // Check entity type based only on the subject entity
    const isPersonEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Person');
    
    const isPlaceEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Place');

    const isVenueEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Venue');

    const isEventEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Event');

    const isPerformanceEventEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#PerformanceEvent');

    const isInstitutionEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Institution');

    const isBibliographyEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Bibliography');

    const isInstrumentationEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Instrumentation');

    const isWorkEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Work');

    const isExpressionEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Expression');

    const isManifestationEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Manifestation');

    const isItemEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Item');

    const isLetterEntity = subjectTypes.has('https://lod.academy/melod/vocab/ontology#Letter');

    if (isPersonEntity) {
        return PersonConverter.toXML(json_ld_contents);
    } 
    
    else if (isPlaceEntity) {
        
        return PlaceConverter.toXML(json_ld_contents);
    } 

    else if (isVenueEntity) {
        
        return VenueConverter.toXML(json_ld_contents);
    }

    else if (isEventEntity) {
        
        return EventConverter.toXML(json_ld_contents);
    }

    else if (isPerformanceEventEntity) {
        
        return PerformanceEventConverter.toXML(json_ld_contents);
    }

    else if (isInstitutionEntity) {
        
        return InstitutionConverter.toXML(json_ld_contents);
    }

    else if (isBibliographyEntity) {
        
        return BibliographyConverter.toXML(json_ld_contents);
    }

    else if (isInstrumentationEntity) {
        
        return InstrumentationConverter.toXML(json_ld_contents);
    }

    else if (isWorkEntity) {
        
        return WorkConverter.toXML(json_ld_contents);
    }

    else if (isExpressionEntity) {
        
        return ExpressionConverter.toXML(json_ld_contents);
    }

    else if (isManifestationEntity) {
        
        return ManifestationConverter.toXML(json_ld_contents);
    }

    else if (isItemEntity) {
        
        return ItemConverter.toXML(json_ld_contents);
    }

    else if (isLetterEntity) {
        
        return LetterConverter.toXML(json_ld_contents);
    }

    else {
        // Manifestation or other entity types
        let title = "";
        let classification = "";
        let repository = "";
        let persons = {};

        json_ld_contents.forEach((item) => {
            if (item.hasOwnProperty("https://mei-metadata.org/Title")) {
                title = item["https://mei-metadata.org/Title"]["@value"];
            }
            if (item.hasOwnProperty("https://mei-metadata.org/classification")) {
                let classification_iri = item["https://mei-metadata.org/classification"]["@id"];
                classification = classifications[classification_iri];
            }
            if (item.hasOwnProperty("https://mei-metadata.org/repository")) {
                let repository_iri = item["https://mei-metadata.org/repository"]["@id"];
                repository = repositories[repository_iri];
            }
            if (item.hasOwnProperty("http://xmlns.com/foaf/0.1/name")) {
                let person_name_iri = item["http://xmlns.com/foaf/0.1/name"]["@id"];
                let person_name = person_names[person_name_iri];
                let person_id = item["@id"];
                if (!persons.hasOwnProperty(person_id)) {
                    persons[person_id] = {};
                }
                persons[person_id].name = person_name;
            }
            if (item.hasOwnProperty("http://www.w3.org/ns/dcat#hadRole")) {
                let role_iri = item["http://www.w3.org/ns/dcat#hadRole"]["@id"];
                let role = roles[role_iri];
                let person_id = item["@id"];
                if (!persons.hasOwnProperty(person_id)) {
                    persons[person_id] = {};
                }
                persons[person_id].role = role;
            }
        });

        return source_template({ title, classification, repository, persons });
    }
}

document.addEventListener("adwlm-entity-editor:entity-to-save", (event) => {
    let entity_to_save = event.detail;

    // TODO: replace this with event dispatched to adwlm-entity-renderer
    let xml_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'xml-output'] fieldset pre");
    let rdf_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'rdf-output'] fieldset pre");
    let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");
    // END TODO

    let rdf_contents = entity_to_save.rdf_contents;
    let json_ld_contents = JSON.parse(entity_to_save.json_ld_contents);
    shacl_renderer.setAttribute("data-values-subject", entity_to_save.entity_iri);
    shacl_renderer.setAttribute("data-values", entity_to_save.rdf_contents);

    shacl_renderer.setAttribute("data-shapes-url", entity_to_save.shapesUrl);

    // Debug logging
    //console.log('Full JSON-LD contents:', json_ld_contents);

    let xml = convertJsonLdToXml(json_ld_contents);

    // Update displays
    xml_renderer.innerText = xml;
    rdf_renderer.innerText = rdf_contents;

    // save the file in the repository
    filesystem_manager.saveEntity(entity_to_save);
});

// QuickAdd: save new entity without switching the main editor/renderer context
document.addEventListener("adwlm-quick-add:entity-to-save", (event) => {
    let entity_to_save = event.detail;
    filesystem_manager.saveEntity(entity_to_save);
});

// Entity created together with the edited one (e.g. the item of a manuscript):
// saved after it, without switching the main editor/renderer context
document.addEventListener("adwlm-entity-editor:linked-entity-to-save", (event) => {
    filesystem_manager.saveEntity(event.detail);
});

// Clear XML and RDF renderers when a new (unsaved) entity is being created
// document.addEventListener("adwlm-entity-types-dialog:entity-to-add", () => {
//     let xml_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'xml-output'] fieldset pre");
//     let rdf_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'rdf-output'] fieldset pre");
//     let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");

//     if (xml_renderer) xml_renderer.innerText = '';
//     if (rdf_renderer) rdf_renderer.innerText = '';
//     if (shacl_renderer) {
//         shacl_renderer.removeAttribute("data-values-subject");
//         shacl_renderer.removeAttribute("data-values");
//         shacl_renderer.removeAttribute("data-shapes-url");
//     }

//     let graph_view = document.querySelector("adwlm-graph-view");
            
//     if (graph_view) {
//         graph_view.entity_to_edit = null;
//     }
// });

// TODO: move separately
const supported_ui_languages = new Set(["en", "de"]);
let ui_language = document.documentElement.lang || "en";
document.documentElement.lang = ui_language;

function normalizeUiLanguage(language) {
    return supported_ui_languages.has(language) ? language : "en";
}

let SparqlQueries = {
    "entity_type_definitions": (language) => `
        prefix melod: <https://lod.academy/melod/vocab/ontology#>
        prefix melod_ui: <https://mei-metadata.org/ui/>
        prefix schema: <https://schema.org/>
        prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        select ?entity_type ?entity_name ?entity_folder_name ?shacl_file_location
        where {
            ?entity_type a melod:Entity .
            ?entity_type rdfs:label ?entity_name .
            filter (lang(?entity_name) = '${language}')
            ?entity_type melod_ui:entity_folder_name ?entity_folder_name .
            ?entity_type melod_ui:shacl_file_location ?shacl_file_location .
        }
        order by ?entity_type
    `,
    "entity_variant_definitions": (language) => `
        prefix melod: <https://lod.academy/melod/vocab/ontology#>
        prefix melod_ui: <https://mei-metadata.org/ui/>
        prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>

        select ?variant ?variant_name ?variant_of ?shacl_file_location ?creates_linked_entity ?preselection ?order
        where {
            ?variant a melod_ui:EntityVariant ;
                melod_ui:variant_of ?variant_of ;
                melod_ui:shacl_file_location ?shacl_file_location ;
                rdfs:label ?variant_name .
            filter (lang(?variant_name) = '${language}')
            optional { ?variant melod_ui:creates_linked_entity ?creates_linked_entity }
            optional { ?variant melod_ui:preselection ?preselection }
            optional { ?variant melod_ui:order ?order }
        }
        order by ?variant_of ?order ?variant_name
    `,
    "entity_type_detection":
        `
        prefix melod: <https://lod.academy/melod/vocab/ontology#>
        prefix schema: <https://schema.org/>
        prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>

        select ?entity_iri ?entity_type
        where {
            ?entity_iri a ?entity_type .
            filter(isIRI(?entity_iri))
            filter(strstarts(str(?entity_type), "https://lod.academy/melod/vocab/ontology#"))
        }
        order by ?entity_type
    `,
};

// the name argument has to be an array, for localisation of the user interface
class EntityTypeDefinition {
    constructor(type, name, folder_name, shacl_file_location) {
        this.type = type;
        this.name = name;
        this.folder_name = folder_name;
        this.shacl_file_location = shacl_file_location;
        // form variants (melod_ui:EntityVariant), see configuration/editor-default.ttl
        this.variants = [];
    }

    toString() {
        return `type: ${this.type}, name: '${this.name}', folder_name: '${this.folder_name}', shacl_file_location: '${shacl_file_location}'`;
    }
}

class EditorConfiguration {
    constructor(entity_type_definitions) {
        this.entity_type_definitions = entity_type_definitions;
    }
}

let configuration_file = await fetch("configuration/editor-default.ttl").then(response => response.text());

const MELOD_UI = "https://mei-metadata.org/ui/";
const RDF_NS = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";

// Values of <subject> <predicate> ?o in the configuration, as terms
function configObjects(graph_store, subject, predicate) {
    // blank node labels cannot be used in a SPARQL query, so match the quads directly
    return graph_store.match(subject, oxigraph.namedNode(predicate), null, null).map(quad => quad.object);
}

function configValue(graph_store, subject, predicate) {
    return configObjects(graph_store, subject, predicate)[0]?.value ?? null;
}

// Members of an RDF list, in order
function configList(graph_store, list) {
    const members = [];
    let node = list;
    while (node && node.value !== `${RDF_NS}nil`) {
        const first = configObjects(graph_store, node, `${RDF_NS}first`)[0];
        if (first) members.push(first.value);
        node = configObjects(graph_store, node, `${RDF_NS}rest`)[0];
    }
    return members;
}

// melod_ui:fill of a variant or of a blank-node fill (nested), see editor-default.ttl
function readFillDefinitions(graph_store, subject) {
    return configObjects(graph_store, subject, `${MELOD_UI}fill`).map(fill => ({
        path: configValue(graph_store, fill, `${MELOD_UI}path`),
        value: configValue(graph_store, fill, `${MELOD_UI}value`),
        value_kind: configValue(graph_store, fill, `${MELOD_UI}value_kind`) === `${MELOD_UI}IRI` ? "iri" : "literal",
        node_class: configValue(graph_store, fill, `${MELOD_UI}node_class`),
        fills: readFillDefinitions(graph_store, fill),
    })).filter(fill => fill.path);
}

// melod_ui:Preselection, see editor-default.ttl
function readPreselectionDefinition(graph_store, preselection) {
    return {
        iri: preselection.value,
        shacl_file_location: configValue(graph_store, preselection, `${MELOD_UI}shacl_file_location`),
        target_class: configValue(graph_store, preselection, `${MELOD_UI}target_class`),
        title_pattern: configValue(graph_store, preselection, `${MELOD_UI}title_pattern`),
        allow_existing_linked: configValue(graph_store, preselection, `${MELOD_UI}allow_existing_linked`) === "true",
        fields: configObjects(graph_store, preselection, `${MELOD_UI}field`).map(field => ({
            name: configValue(graph_store, field, `${MELOD_UI}name`),
            path: configValue(graph_store, field, `${MELOD_UI}path`),
        })).filter(field => field.name && field.path),
        lookups: configObjects(graph_store, preselection, `${MELOD_UI}lookup`).map(lookup => ({
            name: configValue(graph_store, lookup, `${MELOD_UI}name`),
            from_field: configValue(graph_store, lookup, `${MELOD_UI}from_field`),
            paths: configObjects(graph_store, lookup, `${MELOD_UI}paths`).flatMap(list => configList(graph_store, list)),
        })).filter(lookup => lookup.name && lookup.from_field),
    };
}

function loadEntityTypeDefinitions(language) {
    const graph_store = new oxigraph.Store();

    graph_store.load(configuration_file, {
        format: "text/turtle",
        base_iri: null,
        to_graph_name: oxigraph.Default
    });

    const entity_type_definition_bindings = graph_store.query(SparqlQueries.entity_type_definitions(language));
    const entity_type_definitions = [];

    for (const binding of entity_type_definition_bindings) {
        let entity_type = binding.get("entity_type").value;
        let entity_name = binding.get("entity_name").value;
        let entity_folder_name = binding.get("entity_folder_name").value;
        let shacl_file_location = binding.get("shacl_file_location").value;

        let entity_type_definition = new EntityTypeDefinition(entity_type, entity_name, entity_folder_name, shacl_file_location);

        entity_type_definitions.push(entity_type_definition);
    }

    const variant_bindings = graph_store.query(SparqlQueries.entity_variant_definitions(language));
    for (const binding of variant_bindings) {
        const variant_of = binding.get("variant_of").value;
        const entity_type_definition = entity_type_definitions.find(definition => definition.type === variant_of);
        if (!entity_type_definition) {
            console.warn("Form variant for unknown entity type:", binding.get("variant").value, variant_of);
            continue;
        }

        const preselection = binding.get("preselection");
        entity_type_definition.variants.push({
            type: binding.get("variant").value,
            name: binding.get("variant_name").value,
            variant_of,
            shacl_file_location: binding.get("shacl_file_location").value,
            creates_linked_entity: binding.get("creates_linked_entity")?.value ?? null,
            preselection: preselection ? readPreselectionDefinition(graph_store, preselection) : null,
            fills: readFillDefinitions(graph_store, binding.get("variant")),
        });
    }

    graph_store.free();
    return entity_type_definitions;
}

function applyEntityTypeDefinitions(entity_type_definitions) {
    const editor_configuration = new EditorConfiguration(entity_type_definitions);
    if (entity_editor) {
        entity_editor.entity_type_definitions = editor_configuration.entity_type_definitions;
        entity_editor.ui_language = ui_language;
        entity_editor.setAttribute("data-ui-language", ui_language);
    }
    if (filesystem_manager) {
        filesystem_manager.entity_type_definitions = editor_configuration.entity_type_definitions;
    }

    // Pass entity type definitions to the graph view
    const graph_view = document.querySelector("adwlm-graph-view");
    if (graph_view) {
        graph_view.entity_type_definitions = editor_configuration.entity_type_definitions;
    }

    // Expose the same entity types as used by the "New" dialog (for QuickAdd allowlisting)
    globalThis.__MERMEID_ENTITY_TYPE_ALLOWLIST__ = [
        ...editor_configuration.entity_type_definitions.map(d => d.type),
        INCIPIT_ENTITY_TYPE,
    ];
}

function syncLanguageToComponents(language) {
    const componentSelectors = [
        "adwlm-entity-search",
        "adwlm-filesystem-manager",
        "adwlm-graph-view",
        "adwlm-entity-editor",
        "adwlm-incipit-view#incipit-preview",
    ];

    componentSelectors.forEach((selector) => {
        const component = document.querySelector(selector);
        if (!component) return;
        component.setAttribute("data-ui-language", language);
        if ("ui_language" in component) {
            component.ui_language = language;
        }
    });
}

function syncLanguageToForms(language) {
    document.documentElement.lang = language;
    syncLanguageToComponents(language);

    if (entity_editor) {
        entity_editor.ui_language = language;
    }

    window.dispatchEvent(new CustomEvent("mermeid-ui-language-changed", {
        detail: { language },
        bubbles: true,
        composed: true,
    }));
}

async function setUiLanguage(language) {
    const normalizedLanguage = normalizeUiLanguage(language);
    ui_language = normalizedLanguage;

    applyEntityTypeDefinitions(loadEntityTypeDefinitions(ui_language));
    syncLanguageToForms(ui_language);
}

window.__MERMEID_setUiLanguage = setUiLanguage;

applyEntityTypeDefinitions(loadEntityTypeDefinitions(ui_language));
syncLanguageToForms(ui_language);

// END TODO

/**
 * Builds the flat JSON-LD format expected by the converter modules from
 * an iterable of Oxigraph Quad objects (result of a CONSTRUCT query).
 * Multi-valued properties are split into separate items with the same @id,
 * matching the output format of shacl-form.serialize("application/ld+json").
 */
function constructJsonLdFromQuads(quads) {
    const items = {};
    const itemOrder = [];

    for (const quad of quads) {
        const subjectId = quad.subject.termType === 'BlankNode'
            ? `_:${quad.subject.value}`
            : quad.subject.value;

        if (!items[subjectId]) {
            items[subjectId] = { '@id': subjectId };
            itemOrder.push(subjectId);
        }

        const predicateIri = quad.predicate.value;
        const obj = quad.object;

        let value;
        if (obj.termType === 'NamedNode') {
            value = { '@id': obj.value };
        } else if (obj.termType === 'BlankNode') {
            value = { '@id': `_:${obj.value}` };
        } else if (obj.termType === 'Literal') {
            if (obj.language) {
                value = { '@value': obj.value, '@language': obj.language };
            } else if (obj.datatype && obj.datatype.value !== 'http://www.w3.org/2001/XMLSchema#string') {
                value = { '@value': obj.value, '@type': obj.datatype.value };
            } else {
                value = { '@value': obj.value };
            }
        }

        if (items[subjectId][predicateIri] !== undefined) {
            // Multi-valued property: create a new item with the same @id
            const newKey = `${subjectId}__${predicateIri}__${obj.value}`;
            if (!items[newKey]) {
                items[newKey] = { '@id': subjectId, [predicateIri]: value };
                itemOrder.push(newKey);
            }
        } else {
            items[subjectId][predicateIri] = value;
        }
    }

    return itemOrder.map(key => items[key]);
}

document.addEventListener("adwlm-filesystem-manager:entity-to-edit", async (event) => {
    let entity_to_edit = event.detail;
    let file_contents = entity_to_edit.contents;

    // Update the XML and RDF renderers
    let xml_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'xml-output'] fieldset pre");
    let rdf_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'rdf-output'] fieldset pre");

    // Incipits are MEI files, not RDF: show the MEI in the XML tab, metadata in entity editor and notation in preview.
    if (isIncipitFilePath(entity_to_edit.path)) {
        if (rdf_renderer) rdf_renderer.innerText = "";
        if (xml_renderer) xml_renderer.innerText = file_contents;

        const filename = entity_to_edit.path.slice(entity_to_edit.path.lastIndexOf("/") + 1);
        try {
            entity_to_edit.entity_iri = await getIncipitIri(entity_to_edit.repository_path, filename);
        } catch (error) {
            console.error("Failed to look up incipit IRI:", error);
        }
        entity_to_edit.entity_type = INCIPIT_ENTITY_TYPE;
        entity_to_edit.isIncipit = true;
        entity_editor.entity_to_edit = entity_to_edit;

        const graph_view = document.querySelector("adwlm-graph-view");
        if (graph_view) {
            graph_view.entity_to_edit = entity_to_edit;
        }
        return;
    }

    if (rdf_renderer) {
        rdf_renderer.innerText = entity_to_edit.rdf_output || file_contents;
    }

    let start = performance.now();

    let graph_store = new oxigraph.Store();
    graph_store.load(file_contents,
        {
            format: "text/turtle",
            base_iri: null,
            to_graph_name: oxigraph.Default
        }
    );
    let entity_type_bindings = graph_store.query(SparqlQueries.entity_type_detection);
    let entity_type_statements = [];

    // The type of a form variant (e.g. melod:Manuscript) is an additional rdf:type
    // next to the entity type: leave it out here, it is detected below
    const entity_type_definitions = entity_editor?.entity_type_definitions ?? [];
    const variant_types = new Set(entity_type_definitions.flatMap(definition => definition.variants.map(variant => variant.type)));

    for (const binding of entity_type_bindings) {
        let entity_iri = binding.get("entity_iri").value;
        let entity_type = binding.get("entity_type").value;
        if (variant_types.has(entity_type)) {
            continue;
        }
        let entity_type_statement = {
            iri: entity_iri,
            type: entity_type,
        };

        entity_type_statements.push(entity_type_statement);
    }

    let form_variant = null;
    if (entity_type_statements.length === 1) {
        const { iri, type } = entity_type_statements[0];
        const variants = entity_type_definitions.find(definition => definition.type === type)?.variants ?? [];
        if (variants.length > 0) {
            const type_bindings = graph_store.query(`select ?type where { <${iri}> a ?type }`);
            const types = new Set(Array.from(type_bindings, binding => binding.get("type").value));
            form_variant = variants.find(variant => types.has(variant.type))?.type ?? null;
        }
    }

    // Generate JSON-LD from all triples before freeing the store
    let json_ld_from_turtle = null;
    try {
        const allTriples = graph_store.query("CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }");
        json_ld_from_turtle = constructJsonLdFromQuads(allTriples);
    } catch (e) {
        console.error('Failed to construct JSON-LD from triples:', e);
    }

    graph_store.free();

    if (entity_type_statements.length !== 1) {
        alert("The selected document needs one statement with entity IRI and entity type!");

        return;
    }

    let end = performance.now();
    console.log("elapsed time for extracting entity type statement = " + (end - start) + "ms");

    // Generate and display XML from the Turtle content
    if (json_ld_from_turtle && xml_renderer) {
        let xml = convertJsonLdToXml(json_ld_from_turtle);
        if (xml) xml_renderer.innerText = xml;
    }

    // set the entity_iri and entity_type
    let entity_type_statement = entity_type_statements[0];
    entity_to_edit.entity_iri = entity_type_statement.iri;
    entity_to_edit.entity_type = entity_type_statement.type;
    entity_to_edit.form_variant = form_variant;

    entity_editor.entity_to_edit = entity_to_edit;

    // Mirror the currently edited entity to the graph view
    const graph_view = document.querySelector("adwlm-graph-view");
    if (graph_view) {
        graph_view.entity_to_edit = entity_to_edit;
    }


    //shacl_renderer.setAttribute("data-values-subject", _entity_to_edit.entity_iri);
    //shacl_renderer.setAttribute("data-values", _entity_to_edit.rdf_output);
    //shacl_renderer.setAttribute("data-shapes-url", _entity_to_edit.shapesUrl);
});
