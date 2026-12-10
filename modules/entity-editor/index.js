import { LitElement, html, css } from "https://cdn.jsdelivr.net/npm/lit/+esm";
import "./entity-types-dialog/index.js";
import "../incipit-view/index.js";
import { filesystemService } from "../services/filesystem-service.js";
import { getProjectDomain, iriToEntityPath } from "../services/project-domain.js";
import {
    INCIPITS_FOLDER,
    INCIPITS_INDEX,
    INCIPIT_ENTITY_TYPE,
    applyIncipitMetadata,
    buildIncipitIndexEntry,
    extractIncipitMetadataFromExpression,
    findLinkingExpression,
    getIncipitFilename,
    getIncipitMetadataFromLinkingExpression,
    getUniqueIncipitFilename,
    parseIncipitMetadata,
    readIncipitFile,
    sanitizeIncipitFilename,
    saveIncipitFile,
    updateIncipitIndex,
    prepareIncipitMei,
} from "../services/incipit-service.js";
import init_oxigraph, * as oxigraph from "#oxigraph";
const oxigraphReady = init_oxigraph();

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const MELOD = "https://lod.academy/melod/vocab/ontology#";
const SKOS_PREF_LABEL = "http://www.w3.org/2004/02/skos/core#prefLabel";
const SKOS_RELATED = "http://www.w3.org/2004/02/skos/core#related";

// Turtle of all triples of a store (N-Triples, which is valid Turtle, if dump fails)
function storeToTurtle(store) {
    try {
        return store.dump({ format: "text/turtle", from_graph_name: oxigraph.defaultGraph() });
    } catch (error) {
        return store.match(null, null, null, null)
            .map(quad => `${quad.subject.toString()} ${quad.predicate.toString()} ${quad.object.toString()} .`)
            .join("\n") + "\n";
    }
}

// Escapes a string for a Turtle literal in double quotes
function turtleLiteral(value) {
    return `"${String(value)
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r")}"`;
}

// Loads Turtle into a new Oxigraph store; the caller has to free() it
function loadTurtle(turtle) {
    const store = new oxigraph.Store();
    store.load(turtle, { format: "text/turtle" });
    return store;
}

// Returns the values of <subject> <predicate> ?o
function objectValues(store, subject_iri, predicate_iri) {
    const bindings = store.query(`select ?o where { <${subject_iri}> <${predicate_iri}> ?o }`);
    return Array.from(bindings, binding => binding.get("o").value);
}

const styles =
    css`
        #add-entity::part(label),
        #save-entity::part(label),
        #delete-entity::part(label),
        #undo-changes::part(label) {
            font-size: 0.9rem;
        }

        :host {
            height: 82vh;
            background-color: #bee2f7;
        }
    
        div#container {
            min-height: 82vh;
            background-color:transparent;
            display: flex;
            flex-direction: column;
            margin-left: 0;
        }
        sl-button-group {
            background-color: white;
            padding-bottom: 5px;
        }
        .header-container h2 {
            text-align: center;
            color: var(--sl-color-primary-600);
            font-size: 1.5rem;
            margin: 0;
        }
        h2 {
            text-align: left;
            font-size: 1.5rem;
            margin: 0;
            padding-left: 1rem;
            font-weight: normal;
        }
        sl-button::part(base) {
            --sl-color-neutral-600: var(--sl-color-primary-600);
        }
        sl-button[disabled]::part(base) {
            background-color: var(--sl-color-neutral-200);
            border-color: var(--sl-color-neutral-200);
            color: var(--sl-color-neutral-400);
        }
        sl-button-group sl-button::part(prefix) {
            color: var(--sl-color-neutral-0);
            margin-right: 0.3em;
            font-size: 0.75em;
        }
        sl-button#undo-changes sl-icon::part(base) {
            font-size: 1.5rem;  // Make icon bigger
            color: var(--sl-color-neutral-0);  // Keep white color
            vertical-align: middle;  // Center align the bigger icon
        }
        .header-container {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 1rem;
        }
        
        .header-container h2 {
            margin: 0;
            text-align: left;
            flex: 0 0 auto;
        }

        .header-container h2.variant-heading {
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 0.4rem;
        }

        .header-container h2.variant-heading sl-icon {
            font-size: 1rem;
        }
        
        .iri-container sl-button::part(base) {
            font-family: monospace;
            font-size: 0.9rem;
            color: var(--sl-color-neutral-600);
            background-color: var(--sl-color-neutral-100);
            border-color: var(--sl-color-neutral-200);
            padding: 0.5rem 1rem;
        }

        .iri-container sl-button::part(base):hover {
            background-color: var(--sl-color-neutral-200);
            border-color: var(--sl-color-neutral-300);
        }

        .iri-container sl-button::part(suffix) {
            margin-left: 0.5rem;
        }

        .form-container {
            flex: 1;
            min-height: 92vh;
            height: auto;
            max-height: 112vh;
            overflow-y: auto;
            position: relative;
        }

        shacl-form {
            width: 100%;
            text-wrap: wrap;
            white-space: pre-wrap;
            padding: 1rem;
            margin: 0;
            min-height: min-content;
            box-sizing: border-box;
            overflow-y: auto;
            position: relative;
            min-height: 72vh;
            height: auto;
            max-height: 82vh;
        }
        .layout {
            display: flex;
            height: 100%;
        }

        .main {
            flex: 1;
            overflow: auto;
        }

        .entity-window {
            position: fixed;
            top: 120px;
            left: 120px;

            min-width: 300px;
            max-width: 900px;

            max-height: 80vh;
            overflow: hidden;

            background: white;
            border: 1px solid var(--sl-color-neutral-300);
            border-radius: 8px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.25);

            z-index: 3000;

            display: flex;
            flex-direction: column;

            resize: both;
        }

        .entity-window.hidden {
            display: none;
        }

        .entity-window-header {
            padding: 0.5rem 0.75rem;
            background: var(--sl-color-neutral-100);
            border-bottom: 1px solid var(--sl-color-neutral-200);

            display: flex;
            justify-content: space-between;
            align-items: center;

            cursor: move;
            user-select: none;
        }

        .entity-window-content {
            overflow: auto;
            padding: 0.5rem;
        }

        .entity-window shacl-form {
            min-height: auto;
            height: auto;
            max-height: none;
        }

        .form-container.incipit shacl-form {
            display: none;
        }

        adwlm-incipit-view[mode="editor"] {
            padding: 1rem;
        }

        .incipit-error {
            color: var(--sl-color-danger-600);
        }
    `;

export default class ADWLMEntityEditor extends LitElement {

    static properties = {
        entity_to_edit: {
            type: Object,
        },
        entity_type_definitions: {
            type: Object,
        },
        ui_language: {
            type: String,
        },
        _entity_path: {
            type: String,
        },
        _hasUnsavedChanges: {
            type: Boolean,
            state: true
        },
        _isInvalid: {
            type: Boolean,
            state: true
        },
        _skipNextUpdate: {
            type: Boolean,
            state: true
        },
        _hasUnsharedFiles: {
            type: Boolean,
            state: true
        },
        _selected_repository_path: {
        type: String,
        state: true
        },
        _cachedConfig: {
            type: Object,
            state: true
        },
        _sidePanelOpen: { 
            type: Boolean, 
            state: true 
        },
        _sidePanelEntity: {
            type: Object,
            state: true
        },
        _sidePanelIncipit: {
            type: Object,
            state: true
        },
        _incipit: {
            type: Object,
            state: true
        },
    };

    updated(changedProperties) {
        super.updated(changedProperties);

        this._applyLanguageVisibility();

        if (changedProperties.has("entity_to_edit")) {
            let entity_to_edit = this.entity_to_edit;

            if (entity_to_edit !== null && !this._skipNextUpdate) {
                // Check for unsaved changes before loading new file
                if (this._hasUnsavedChanges) {
                    // Show warning dialog
                    const dialog = document.createElement('sl-dialog');
                    dialog.label = 'Unsaved Changes';
                    dialog.innerHTML = `
                        <p>You have unsaved changes. Do you want to continue without saving?</p>
                        <sl-button slot="footer" variant="neutral" id="cancel">Cancel</sl-button>
                        <sl-button slot="footer" variant="primary" id="continue">Continue</sl-button>
                    `;

                    // Add event listener for dialog close request (x button or cancel button)
                    dialog.addEventListener('sl-request-close', (event) => {
                        this._skipNextUpdate = true;
                        const previousEntity = changedProperties.get("entity_to_edit");
                        this.entity_to_edit = previousEntity;
                        dialog.hide();
                        setTimeout(() => {
                            dialog.remove();
                            this._skipNextUpdate = false;
                        }, 100);
                    });

                    // Handle dialog buttons
                    dialog.querySelector('#cancel').addEventListener('click', () => {
                        this._skipNextUpdate = true;
                        const previousEntity = changedProperties.get("entity_to_edit");
                        this.entity_to_edit = previousEntity;
                        dialog.hide();
                        setTimeout(() => {
                            dialog.remove();
                            this._skipNextUpdate = false;
                        }, 100);
                    });

                    dialog.querySelector('#continue').addEventListener('click', () => {
                        this._loadNewEntity(entity_to_edit);
                        dialog.hide();
                        setTimeout(() => dialog.remove(), 100); // Clean up dialog after animation
                    });

                    document.body.append(dialog);
                    dialog.show();
                    return; // Stop further processing until user decides
                } else {
                    // No unsaved changes, load new entity directly
                    this._loadNewEntity(entity_to_edit);
                }
            }
        }

        if (changedProperties.has("entity_type_definitions")) {
            let entity_type_definitions = this.entity_type_definitions;

            if (entity_type_definitions !== null) {
                // set the entity type names for adwlm-entity-types-dialog
                let tree_items = [];

                for (const entity_type_definition of entity_type_definitions) {
                    let entity_type = entity_type_definition.type;
                    let entity_name = entity_type_definition.name;
                    let variants = entity_type_definition.variants ?? [];

                    if (variants.length > 0) {
                        // an entity type with form variants is created through one of its variants
                        tree_items.push(html`
                            <sl-tree-item data-entity-type="${entity_type}" data-has-variants expanded>${entity_name}
                                ${variants.map(variant => html`<sl-tree-item data-entity-type="${entity_type}" data-variant="${variant.type}">${variant.name}</sl-tree-item>`)}
                            </sl-tree-item>`);
                    } else {
                        tree_items.push(html`<sl-tree-item data-entity-type="${entity_type}">${entity_name}</sl-tree-item>`);
                    }
                }

                let entity_name_tree_dialog = this.renderRoot.querySelector("adwlm-entity-types-dialog");
                entity_name_tree_dialog.entity_name_tree_items = tree_items;
            }
        }

        if (changedProperties.has("ui_language")) {
            this._applyUiLanguageToForms();
        }

        if (changedProperties.has('_hasUnsavedChanges')) {
            this.dispatchEvent(new CustomEvent('adwlm-entity-editor:unsaved-changes', {
                detail: { hasUnsavedChanges: this._hasUnsavedChanges },
                bubbles: true,
                composed: true
            }));
        }

        if (changedProperties.has('_cachedConfig')) {
            if (this._cachedConfig != null) {
            this.dispatchEvent(new CustomEvent("adwlm-entity-editor:cached-config", {
                "detail": { datasetBaseUrl: this._cachedConfig.datasetBaseUrl , projectDomain: getProjectDomain(this._cachedConfig) },
                "bubbles": true,
                "composed": true,
            }));
        }
        }
    }

    _initPreviewLinkHandling() {
        document.addEventListener("click", async (event) => {

            const path = event.composedPath();

            // Internal entity links: class "uuid" (urn:uuid:) or projectDomain prefix
            const domain = getProjectDomain(this._cachedConfig);
            const link = path.find(el =>
                el instanceof HTMLAnchorElement
                && (el.classList.contains("uuid") || el.getAttribute("href")?.startsWith(domain))
            );

            if (!link) return;

            event.preventDefault();

            const href = link.getAttribute("href");

            if (!href) return;

            // urn:uuid: links have a leading "#"
            const iri = href.replace(/^#/, "");
            await this._openSidePanel(iri);
        });
    }

    async _openSidePanel(iri) {
        const relativePath = iriToEntityPath(iri);

        if (relativePath.startsWith(`${INCIPITS_FOLDER}/`)) {
            await this._openIncipitPanel(iri);
            return;
        }

        try {
            const filesystem = filesystemService.getInstance();

            const ttl = await filesystem.read_file(
                this._selected_repository_path,
                `${relativePath}.ttl`
            );

            let entity_type = this._detectEntityType(relativePath);
            await oxigraphReady;
            const form_variant = this._detectFormVariant(entity_type, iri, ttl);
            const shapeUrl = await this._getShapeForPath(entity_type, form_variant);

            this._sidePanelIncipit = null;
            this._sidePanelEntity = {
                values: ttl,
                subject: iri,
                relativePath,
                shapesUrl: shapeUrl,
                entity_type,
                form_variant
            };

            this._sidePanelOpen = true;

        } catch (err) {
            console.error("SidePanel load error:", err);
        }
    }

    // Incipits are MEI files in the repository's incipits folder. The entity IRI is mapped
    // to the file name via skos:prefLabel in indexes/incipits.ttl and rendered with Verovio.
    async _openIncipitPanel(subject) {
        this._sidePanelEntity = null;
        this._sidePanelIncipit = { subject, filename: null, mei: null, error: null };
        this._sidePanelOpen = true;

        try {
            const filename = await getIncipitFilename(this._selected_repository_path, subject);
            if (!filename) {
                throw new Error(`No file name found for ${subject} in ${INCIPITS_INDEX}`);
            }
            const mei = await readIncipitFile(this._selected_repository_path, filename);

            // Ignore the result if another entity was opened in the meantime
            if (this._sidePanelIncipit?.subject !== subject) return;
            this._sidePanelIncipit = { ...this._sidePanelIncipit, filename, mei };
        } catch (err) {
            console.error("Incipit load error:", err);
            if (this._sidePanelIncipit?.subject !== subject) return;
            this._sidePanelIncipit = { ...this._sidePanelIncipit, error: err.message ?? String(err) };
        }
    }

    _closeSidePanel() {
        this._sidePanelOpen = false;
        this._sidePanelEntity = null;
        this._sidePanelIncipit = null;
    }

    // Form variant (melod_ui:EntityVariant) of an entity type, or null
    _getVariantDefinition(entity_type, variant_type) {
        if (!variant_type) return null;
        return this.entity_type_definitions
            ?.find(definition => definition.type === entity_type)
            ?.variants?.find(variant => variant.type === variant_type) ?? null;
    }

    // Form variant of any entity type by its IRI, as { definition, variant }, or null
    _findVariantByType(variant_type) {
        for (const definition of this.entity_type_definitions ?? []) {
            const variant = definition.variants?.find(candidate => candidate.type === variant_type);
            if (variant) return { definition, variant };
        }
        return null;
    }

    // The form variant of an entity is stored as an additional rdf:type
    _detectFormVariant(entity_type, entity_iri, turtle) {
        const variants = this.entity_type_definitions?.find(definition => definition.type === entity_type)?.variants ?? [];
        if (variants.length === 0 || !turtle) return null;

        let store;
        try {
            store = loadTurtle(turtle);
            const types = new Set(objectValues(store, entity_iri, RDF_TYPE));
            return variants.find(variant => types.has(variant.type))?.type ?? null;
        } catch (error) {
            console.error("Failed to detect form variant:", error);
            return null;
        } finally {
            store?.free?.();
        }
    }

    async _getShapeForPath(path, variant_type = null) {
        let shacl_file_location;
        if (path === "https://lod.academy/melod/vocab/ontology#DataCatalog") {
            shacl_file_location = "configuration/dataCatalog.shacl";
        } else {
            shacl_file_location = this._getVariantDefinition(path, variant_type)?.shacl_file_location
                ?? this.entity_type_definitions.filter(definition => definition.type === path)[0]?.shacl_file_location;
        }
        if (shacl_file_location) {
            const config = this._cachedConfig || { datasetBaseUrl: null };
            console.log("Config in _getShapeForPath:", config);
    
            if (config && config.datasetBaseUrl) {
                try {
                    //return def.shacl_file_location;
                    const shaclContent = await fetch(shacl_file_location).then(res => res.text());
                    const filesystem = filesystemService.getInstance();

                    // Read all files from indexes directory
                    const indexFiles = await filesystem.read_directory_files(
                        this._selected_repository_path, 
                        'indexes'
                    );
                    
                    // Combine all index file contents
                    let combinedIndexContent = '';
                    for (const [filename, content] of Object.entries(indexFiles)) {
                        combinedIndexContent += content + '\n';
                    }
                    
                    // Replace the dataset namespace
                    //let modifiedShaclContent = shaclContent.replace(
                    //    /dataset: <[^>]+>/g,
                    //    `dataset: <${config.projectDomain}>`
                    //);

                    let modifiedShaclContent = shaclContent + combinedIndexContent;
                    
                    // Create a blob URL for the modified content
                    const blob = new Blob([modifiedShaclContent], { type: 'text/turtle' });
                    const modifiedFileUrl = URL.createObjectURL(blob);
                    return modifiedFileUrl;
                } catch (error) {
                    console.error('Failed to modify SHACL file:', error);
                    // Fallback to original file
                    return shacl_file_location;
                }
            }
        }

        

        console.warn("Kein Shape gefunden für:", path);
        return "";
    }

    _openInEditor() {
        if (!this._sidePanelEntity) return;

        const path = this._sidePanelEntity.relativePath;

        let filename = `${path}.ttl`;

        const entity = {
            contents: this._sidePanelEntity.values,
            path: `${path}.ttl`,
            entity_iri: this._sidePanelEntity.subject,
            entity_type: this._sidePanelEntity.entity_type,
            form_variant: this._sidePanelEntity.form_variant ?? null,
            shapesUrl: this._sidePanelEntity.shapesUrl
        };

        this.entity_to_edit = entity;

        window.dispatchEvent(new CustomEvent("entity-selected", {
            detail: { filename }
        }));

        this._closeSidePanel();
    }

    async _openIncipitInEditor() {
        const filename = this._sidePanelIncipit?.filename;
        if (!filename) return;

        this._closeSidePanel();
        const filesystemManager = document.querySelector("adwlm-filesystem-manager");
        await filesystemManager?.selectEntityInTree?.(`${INCIPITS_FOLDER}/${filename}`);
    }

    _detectEntityType(path) {
        for (const def of this.entity_type_definitions) {
            if (path.startsWith(def.folder_name)) {
                return def.type;
            }
        }
        if (path.startsWith("dataCatalogs/")) {
            return "https://lod.academy/melod/vocab/ontology#DataCatalog";
        }
        return null;
    }

    _initDraggableWindow() {
        const win = this.renderRoot.querySelector("#entity-window");
        const header = this.renderRoot.querySelector("#entity-window-header");

        let isDragging = false;
        let offsetX = 0;
        let offsetY = 0;

        header.addEventListener("mousedown", (e) => {
            isDragging = true;

            const rect = win.getBoundingClientRect();
            offsetX = e.clientX - rect.left;
            offsetY = e.clientY - rect.top;

            document.body.style.userSelect = "none";
        });

        document.addEventListener("mousemove", (e) => {
            if (!isDragging) return;

            win.style.left = `${e.clientX - offsetX}px`;
            win.style.top = `${e.clientY - offsetY}px`;
        });

        document.addEventListener("mouseup", () => {
            isDragging = false;
            document.body.style.userSelect = "";
        });
    }

    // Switches the renderer section between incipits and RDF entities: incipits get the incipit
    // view in the preview tab instead of the SHACL preview, and the RDF tab is disabled.
    _setRendererIncipitMode(incipit) {
        const tabGroup = document.querySelector("section#renderer sl-tab-group");
        const rdfTab = tabGroup?.querySelector("sl-tab[panel='rdf-output']");
        const shaclPreview = document.querySelector("section#renderer sl-tab-panel[name='html-output'] shacl-form");
        const incipitPreview = document.querySelector("section#renderer adwlm-incipit-view#incipit-preview");

        if (incipitPreview) {
            incipitPreview.hidden = !incipit;
            incipitPreview.mei = incipit?.mei ?? "";
            incipitPreview.filename = incipit?.filename ?? "";
            incipitPreview.iri = incipit?.iri ?? "";
        }
        if (shaclPreview) {
            shaclPreview.hidden = Boolean(incipit);
        }
        if (rdfTab) {
            rdfTab.disabled = Boolean(incipit);
            if (incipit && rdfTab.active) {
                tabGroup.show("html-output");
            }
        }
    }

    async _loadIncipit(entity_to_edit) {
        let editor = this.renderRoot.querySelector("shacl-form");
        let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");

        editor.dataset.values = "";
        editor.dataset.valuesSubject = "";
        editor.dataset.shapesUrl = "";
        shacl_renderer.setAttribute("data-values", "");
        shacl_renderer.setAttribute("data-values-subject", "");
        shacl_renderer.setAttribute("data-shapes-url", "");

        this._hasUnsavedChanges = false;
        this._entity_path = entity_to_edit.path;

        const path = entity_to_edit.path;
        const filename = path.slice(path.lastIndexOf("/") + 1);
        const iri = entity_to_edit.entity_iri ?? null;
        this._incipit = { path, filename, iri, mei: entity_to_edit.contents, linkedExpression: undefined, busy: false };
        this._setRendererIncipitMode(this._incipit);

        let linkedExpression = null;
        try {
            linkedExpression = await findLinkingExpression(this._selected_repository_path, iri);
        } catch (err) {
            console.error("Incipit: linking expression lookup failed:", err);
        }
        if (this._incipit?.path !== path) return;
        this._incipit = { ...this._incipit, linkedExpression };
    }

    async _openLinkedExpression() {
        const path = this._incipit?.linkedExpression?.path;
        if (!path) return;
        const filesystemManager = document.querySelector("adwlm-filesystem-manager");
        await filesystemManager?.selectEntityInTree?.(path);
    }

    // "Replace file" in the incipit file view: keeps IRI and file name, takes the metadata from the expression
    async _replaceIncipitFile(file) {
        const incipit = this._incipit;
        if (!incipit || !file) return;

        this._incipit = { ...incipit, busy: true };
        try {
            const kind = /\.txt$/i.test(file.name) ? "pae" : "mei";
            const prepared = await prepareIncipitMei({ kind, content: await file.text() });
            if (prepared.warning) {
                this._toast("warning", prepared.warning);
            }

            let metadata = null;
            if (incipit.iri) {
                metadata = await getIncipitMetadataFromLinkingExpression(this._selected_repository_path, incipit.iri);
            }
            metadata ??= parseIncipitMetadata(incipit.mei);

            const mei = applyIncipitMetadata(prepared.mei, incipit.iri, { ...metadata, paeCode: prepared.paeCode });
            await saveIncipitFile(this._selected_repository_path, incipit.filename, mei);
            if (incipit.iri) {
                await updateIncipitIndex(this._selected_repository_path, [buildIncipitIndexEntry(incipit.iri, incipit.filename, mei)]);
            }

            if (this._incipit?.path !== incipit.path) return;
            this._incipit = { ...this._incipit, mei, busy: false };
            this.entity_to_edit.contents = mei;
            this._setRendererIncipitMode(this._incipit);

            const xml_renderer = document.querySelector("section#renderer sl-tab-panel[name='xml-output'] fieldset pre");
            if (xml_renderer) xml_renderer.innerText = mei;

            this._notifyIncipitFilesChanged();
            this._toast("success", `${this._t("MEI file replaced", "MEI-Datei ersetzt")}: ${incipit.filename}`);
        } catch (err) {
            console.error("Incipit replace failed:", err);
            if (this._incipit?.path === incipit.path) {
                this._incipit = { ...this._incipit, busy: false };
            }
            this._toast("danger", `${this._t("MEI file could not be replaced", "MEI-Datei konnte nicht ersetzt werden")}: ${err.message ?? err}`);
        }
    }

    // Lets the filesystem manager refresh the incipits folder, the staged files and the indexes
    _notifyIncipitFilesChanged() {
        document.dispatchEvent(new CustomEvent("adwlm-entity-editor:incipit-files-changed", {
            bubbles: true,
            composed: true,
        }));
    }

    _t(en, de) {
        return this.ui_language === "de" ? de : en;
    }

    _toast(variant, message) {
        const alert = document.createElement("sl-alert");
        alert.variant = variant;
        alert.closable = true;
        alert.duration = 6000;
        const icon = document.createElement("sl-icon");
        icon.slot = "icon";
        icon.name = variant === "success" ? "check2-circle" : "exclamation-triangle";
        alert.append(icon, document.createTextNode(message));
        document.body.append(alert);
        alert.toast();
    }

    // Add new helper method to handle entity loading
    async _loadNewEntity(entity_to_edit) {
        if (entity_to_edit.isIncipit) {
            await this._loadIncipit(entity_to_edit);
            return;
        }
        this._incipit = null;
        this._setRendererIncipitMode(null);

        let editor = this.renderRoot.querySelector("shacl-form");
        let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");
        let shacl_file_location = this._get_shacl_file_location();
        // Reset unsaved changes state when loading new file
        // (a new entity filled from a preselection counts as unsaved, with or without a
        // prepared linked entity - otherwise the save button stays disabled)
        this._hasUnsavedChanges = Boolean(entity_to_edit.prefilled || entity_to_edit.pending_linked_entity
            || entity_to_edit.pending_related_entities?.length);
        // form variant of the last saved state, for undo after a variant change
        entity_to_edit.saved_form_variant = entity_to_edit.form_variant ?? null;

        // Pass the full entity path
        const config = await this._getRepoConfig();
        if (this._selected_repository_path !== 'default') {
            const workCollectionIri = this._getWorkDataCollectionIri(config);
            const manifestationCollectionIri = this._getManifestationDataCollectionIri(config);
            this._ensureWorkDataCollectionMembership(entity_to_edit, workCollectionIri);
            this._ensureManifestationDataCollectionMembership(entity_to_edit, manifestationCollectionIri);
        }

        if (config && config.datasetBaseUrl) {
            try {

                const filesystem = filesystemService.getInstance();

                // Read all files from indexes directory
                const indexFiles = await filesystem.read_directory_files(
                    this._selected_repository_path, 
                    'indexes'
                );

                // Combine all index file contents
                let combinedIndexContent = '';
                for (const [filename, content] of Object.entries(indexFiles)) {
                    combinedIndexContent += content + '\n';
                }
                
                // Read the SHACL file content
                const shaclContent = await fetch(shacl_file_location).then(res => res.text());
                
                // Replace the dataset namespace
                //let modifiedShaclContent = shaclContent.replace(
                //    /dataset: <[^>]+>/g,
                //    `dataset: <${config.datasetBaseUrl}>`
                //);

                let modifiedShaclContent = shaclContent + combinedIndexContent;

                // index entry of a linked entity that is not saved yet (see _addLinkedItem)
                if (entity_to_edit.extra_shapes_content) {
                    modifiedShaclContent += '\n' + entity_to_edit.extra_shapes_content;
                }

                // Create a blob URL for the modified content
                const blob = new Blob([modifiedShaclContent], { type: 'text/turtle' });
                const modifiedFileUrl = URL.createObjectURL(blob);

                // Use the modified file URL
                editor.setAttribute("data-language", this.ui_language);
                editor.dataset.values = entity_to_edit.contents;
                editor.dataset.valuesSubject = entity_to_edit.entity_iri;
                editor.dataset.shapesUrl = modifiedFileUrl;

                shacl_renderer.setAttribute("data-language", this.ui_language);
                shacl_renderer.setAttribute("data-values-subject", entity_to_edit.entity_iri);
                shacl_renderer.setAttribute("data-values", entity_to_edit.contents);
                shacl_renderer.setAttribute("data-shapes-url", modifiedFileUrl);
            } catch (error) {
                console.error('Failed to modify SHACL file:', error);
                // Fallback to original file
                editor.setAttribute("data-language", this.ui_language);
                editor.dataset.shapesUrl = shacl_file_location;
                shacl_renderer.setAttribute("data-language", this.ui_language);
                shacl_renderer.setAttribute("data-shapes-url", shacl_file_location);
            }
        } else {
            // Use original file if no config is found
            editor.setAttribute("data-language", this.ui_language);
            editor.dataset.shapesUrl = shacl_file_location;
            shacl_renderer.setAttribute("data-language", this.ui_language);
            shacl_renderer.setAttribute("data-shapes-url", shacl_file_location);
        }

        this.entity_to_edit.shapesUrl = editor.dataset.shapesUrl;
        
        this._entity_path = entity_to_edit.path;
    }

    static styles = styles;

    constructor() {
        super();
        this._init();
        this._sidePanelOpen = false;
        this._sidePanelEntity = null;
        this._sidePanelIncipit = null;

        // Listen for repository selection events
        document.addEventListener('adwlm-filesystem-manager:repository-selected', async (event) => {
            this._selected_repository_path = event.detail.repositoryPath;
            // Clear cached config when repository changes
            // Reset cache
            this._cachedConfig = null;
            const config = await this._getRepoConfig();
        });

        document.addEventListener('adwlm-repository-settings-dialog:config-changed', async () => {
            this._cachedConfig = null;
            await this._getRepoConfig();
        });

        document.addEventListener('adwlm-filesystem-manager:item-selected', async (event) => {
            this._selected_repository_path = event.detail.repositoryPath;
            // Clear cached config when repository changes
            this._cachedConfig = null;
        });
    }

    render() {
        return html`

            <div class="layout">

                <div class="main">
                    <div id="container">
                        <div class="header">
                            <sl-button-group>
                                <sl-button id="sync-index" variant="primary" size="small" title="Reload indexes">
                                    <sl-icon slot="suffix" name="arrow-clockwise"></sl-icon>
                                </sl-button>
                            </sl-button-group>
                            <sl-button-group>
                                <sl-button id="add-entity" variant="primary" size="small" title="Add entity">
                                    <span lang="en">New</span>
                                    <span lang="de">Neu</span>
                                    <sl-icon name="file-earmark-plus" slot="suffix"></sl-icon>
                                </sl-button>
                                <sl-button id="save-entity" variant="primary" size="small" title="Save entity" 
                                    ?disabled="${!this._hasUnsavedChanges}">
                                    ${this._hasUnsavedChanges ? html`<sl-icon name="circle-fill" slot="prefix"></sl-icon>` : ''}
                                    <span lang="en">Save</span>
                                    <span lang="de">Speichern</span>
                                    <sl-icon name="floppy" slot="suffix"></sl-icon>
                                </sl-button>
                                <sl-button id="delete-entity" variant="danger" size="small" title="Delete entity"
                                    ?disabled="${!this.entity_to_edit || this._incipit}">
                                    <span lang="en">Delete</span>
                                    <span lang="de">Löschen</span>
                                    <sl-icon name="file-earmark-minus" slot="suffix"></sl-icon>
                                </sl-button>
                                <sl-button id="undo-changes" variant="primary" size="small" ?disabled="${!this._hasUnsavedChanges}">
                                    <sl-icon slot="suffix" name="arrow-counterclockwise"></sl-icon>
                                </sl-button>
                            </sl-button-group>
                            ${this.entity_to_edit ? html`
                                <div class="header-container">
                                    ${this._renderEntityHeading()}
                                    <div class="iri-container">
                                        <sl-button id="copy-iri" variant="neutral" size="small" title="Copy entity IRI">
                                            ${this.entity_to_edit.entity_iri}
                                            <sl-icon name="clipboard" slot="suffix"></sl-icon>
                                        </sl-button>
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                        <div class="form-container ${this._incipit ? 'incipit' : ''}">
                            <shacl-form lang=${this.ui_language} data-shapes-url="" data-values-subject="" data-shape-subject="" data-collapse="close"></shacl-form>
                            ${this._incipit ? html`
                                <adwlm-incipit-view
                                    mode="editor"
                                    data-ui-language=${this.ui_language}
                                    .mei=${this._incipit.mei}
                                    .filename=${this._incipit.filename}
                                    .iri=${this._incipit.iri}
                                    .linkedExpression=${this._incipit.linkedExpression}
                                    .busy=${this._incipit.busy}
                                    @adwlm-incipit-view:open-expression=${this._openLinkedExpression}
                                    @adwlm-incipit-view:replace=${(event) => this._replaceIncipitFile(event.detail.file)}>
                                </adwlm-incipit-view>
                            ` : ''}
                        </div>
                    </div>
                </div>

                ${this._sidePanelOpen ? html`
                    <div class="side-panel-backdrop open" 
                        @click=${this._closeSidePanel}>
                    </div>
                ` : ''}

                <div class="entity-window ${this._sidePanelOpen ? '' : 'hidden'}" id="entity-window">
    
                    <div class="entity-window-header" id="entity-window-header">
                        <span>
                            ${this._sidePanelIncipit
                                ? 'Incipit'
                                : this._getEntityName(this._sidePanelEntity?.entity_type, this._sidePanelEntity?.form_variant) || 'Linked Entity'}
                        </span>

                        <div style="display:flex; gap:0.3rem;">
                            <sl-button size="small"
                                ?disabled=${this._sidePanelIncipit && !this._sidePanelIncipit.filename}
                                @click=${this._sidePanelIncipit ? this._openIncipitInEditor : this._openInEditor}>
                                <span lang="en">Edit</span>
                                <span lang="de">Bearbeiten</span>
                            </sl-button>

                            <sl-button size="small" @click=${this._closeSidePanel}>
                                ✕
                            </sl-button>
                        </div>
                    </div>

                    <div class="entity-window-content">
                        ${this._sidePanelEntity ? html`
                            <shacl-form
                                data-values=${this._sidePanelEntity.values}
                                data-values-subject=${this._sidePanelEntity.subject}
                                data-shapes-url=${this._sidePanelEntity.shapesUrl}
                                data-language=${this.ui_language}
                                data-view>
                            </shacl-form>
                        ` : ''}
                        ${this._sidePanelIncipit ? this._renderSidePanelIncipit(this._sidePanelIncipit) : ''}
                    </div>

                </div>

            </div>

            <adwlm-entity-types-dialog data-ui-language=${this.ui_language}></adwlm-entity-types-dialog>
        `;
    }

    _renderSidePanelIncipit(incipit) {
        if (incipit.error) return html`<div class="incipit-error">${incipit.error}</div>`;
        if (!incipit.mei) return html`<sl-spinner></sl-spinner>`;
        return html`
            <adwlm-incipit-view
                mode="panel"
                data-ui-language=${this.ui_language}
                .mei=${incipit.mei}
                .filename=${incipit.filename}
                .iri=${incipit.subject}>
            </adwlm-incipit-view>
        `;
    }

    // Add this helper method to the class
    // Name of the entity type, or of its form variant if there is one
    _getEntityName(entity_type, form_variant = null) {
        if (!this.entity_type_definitions) return '';
        const variant = this._getVariantDefinition(entity_type, form_variant);
        if (variant) return variant.name;
        const definition = this.entity_type_definitions.find(def => def.type === entity_type);
        return definition ? definition.name : '';
    }

    // Heading of the open entity; for an entity type with form variants a menu to set or
    // change the variant (see _changeFormVariant)
    _renderEntityHeading() {
        if (this._incipit) {
            return html`<h2>Incipit</h2>`;
        }

        const { entity_type, form_variant } = this.entity_to_edit;
        const name = this._getEntityName(entity_type, form_variant);
        const variants = this.entity_type_definitions?.find(definition => definition.type === entity_type)?.variants ?? [];
        if (variants.length === 0) {
            return html`<h2>${name}</h2>`;
        }

        const title = this.ui_language === "de" ? "Typ setzen oder ändern" : "Set or change type";
        return html`
            <sl-dropdown id="variant-dropdown" hoist>
                <h2 slot="trigger" class="variant-heading" title=${title}>
                    ${name}
                    <sl-icon name="chevron-down"></sl-icon>
                </h2>
                <sl-menu @sl-select=${(event) => this._changeFormVariant(event.detail.item.value)}>
                    ${variants.map(variant => html`
                        <sl-menu-item value=${variant.type}>
                            <sl-icon slot="prefix" name="check"
                                style="visibility: ${variant.type === form_variant ? 'visible' : 'hidden'}"></sl-icon>
                            ${variant.name}
                        </sl-menu-item>
                    `)}
                </sl-menu>
            </sl-dropdown>
        `;
    }

    _applyUiLanguageToForms() {
        const forms = [
            this.renderRoot.querySelector("shacl-form"),
            this.renderRoot.querySelector(".entity-window shacl-form"),
            document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form"),
        ].filter(Boolean);

        for (const form of forms) {
            form.setAttribute("data-language", this.ui_language);
        }
    }

    firstUpdated() {
        let render_root = this.renderRoot;
        let editor = render_root.querySelector("shacl-form");
        this.editor = editor;
        let entity_types_dialog = render_root.querySelector("adwlm-entity-types-dialog");

        editor.addEventListener("change", (event) => {
            let target = event.target;
            this._hasUnsavedChanges = true;
            if (event.detail.valid) {
                this._isInvalid = false;
            }
            else {
                this._isInvalid = true;
            }
            //console.log(editor.serialize());
        });

        // Catch quick-add events fired from within <shacl-form>'s shadow DOM (see mermeid-shacl-form theme).
        // Use event delegation on the render root so this keeps working even if <shacl-form> is re-rendered.
        render_root.addEventListener("shacl-form:quick-add", async (event) => {
            event.preventDefault?.();
            event.stopPropagation?.();
            // Remember the select (inside the form's shadow DOM) and the form the quick-add came from
            const path = event.composedPath();
            const sourceEditor = path[0];
            const sourceForm = path.find(el => el instanceof Element && el.localName === "shacl-form");
            // Incipits are MEI files, so "+" at "Incipit in MEI" uploads a file instead of opening a form
            if (event.detail?.classIri === INCIPIT_ENTITY_TYPE) {
                await this._showIncipitUploadDialog(sourceEditor, sourceForm);
                return;
            }
            await this._showQuickAddDialog(event.detail, sourceEditor, sourceForm);
        });

        // Quick Add entity was saved and indexed: append its index entries to the shapes of the
        // originating form and select the new entity in the property it was created for
        document.addEventListener("adwlm-filesystem-manager:quick-add-indexed", async (event) => {
            const pending = this._pendingQuickAdd;
            if (!pending || pending.entity_iri !== event.detail.entity_iri) return;
            this._pendingQuickAdd = null;
            await this._applyQuickAddIndex(pending, event.detail.indexContent);
        });

        render_root.addEventListener("click", (event) => {
            const target = event.target;
            if (!(target instanceof Element)) return;
            const deleteButton = target.closest("sl-button#delete-entity");
            if (!deleteButton) return;

            this.dispatchEvent(new CustomEvent("adwlm-entity-editor:entity-to-delete", {
                "bubbles": true,
                "composed": true,
            }));
        });

        /*

      setTimeout(() => {
        const form = document.getElementById("shacl-form")
        const shapes = document.getElementById("shacl-shape-input")
        const output = document.getElementById("shacl-output")
        shapes.addEventListener('change', () => {
          form.dataset['shapes'] = shapes.value
          output.querySelector("pre").innerText = ''
          output.classList.remove('valid', 'invalid')
        })
        form.addEventListener('change', (ev) => {
          output.classList.toggle('valid', ev.detail?.valid)
          output.classList.toggle('invalid', !ev.detail?.valid)
          output.querySelector("pre").innerText = form.serialize()
        })
        form.addEventListener('submit', (ev) => {
          const link = document.createElement('a')
          link.href = window.URL.createObjectURL(new Blob([form.serialize()], { type: "text/turtle" }))
          link.download = 'metadata.ttl'
          link.click()
        })
        shapes.focus()
      })
        */

        render_root.addEventListener("sl-focus", async (event) => {
            let target = event.target;
            // the blur is needed, as the action is repeated every time the browser tab regains focus
            if (target.matches("sl-button")) {
                target.blur();
            }

            if (target.matches("sl-button#copy-iri")) {
                if (this.entity_to_edit?.entity_iri) {
                    await navigator.clipboard.writeText(this.entity_to_edit.entity_iri);
                    
                    // Show success notification
                    const alert = document.createElement('sl-alert');
                    alert.variant = 'success';
                    alert.closable = true;
                    alert.duration = 3000;
                    alert.innerHTML = `
                        <sl-icon slot="icon" name="clipboard-check"></sl-icon>
                        <span lang="en">Entity IRI copied to clipboard</span>
                        <span lang="de">Entity-IRI in die Zwischenablage kopiert</span>
                    `;
                    document.body.append(alert);
                    alert.toast();
                }
            }

            if (target.matches("sl-button#add-entity")) {
                //entity_types_dialog.repository_names = await filesystem.list_repository_names();
                entity_types_dialog.show();
            }

            if (target.matches("sl-button#save-entity")) {

                if (this._isInvalid) {
                        // Show error notification
                        const alert = document.createElement('sl-alert');
                        alert.variant = 'danger';
                        alert.closable = true;
                        alert.duration = 6000;
                        alert.innerHTML = `
                            <sl-icon slot="icon" name="exclamation-triangle"></sl-icon>
                            <span lang="en">Cannot save entity. Please fill out all required fields or correct invalid fields.</span>
                            <span lang="de">Entität kann nicht gespeichert werden. Bitte füllen Sie alle Pflichtfelder aus oder korrigieren Sie ungültige Felder.</span>
                        `;
                        document.body.append(alert);
                        alert.toast();
                }
                else {
                    let rdf_output = this._ensureVariantType(editor.serialize());
                    let json_ld_output = editor.serialize("application/ld+json");
                    let entity_to_save = {
                        entity_iri: this.entity_to_edit.entity_iri,
                        rdf_contents: rdf_output,
                        json_ld_contents: json_ld_output,
                        path: this._entity_path,
                        shapesUrl: this.entity_to_edit.shapesUrl,
                    };

                    this.dispatchEvent(new CustomEvent("adwlm-entity-editor:entity-to-save", {
                        "detail": entity_to_save,
                        "bubbles": true,
                        "composed": true,
                    }));
                    // e.g. the item of a new manuscript: saved after the manifestation
                    this._saveLinkedItem(this.entity_to_edit);
                    // Remember the saved state so that "undo" resets to it
                    this.entity_to_edit.contents = rdf_output;
                    this.entity_to_edit.saved_form_variant = this.entity_to_edit.form_variant ?? null;
                    this._hasUnsavedChanges = false;
                }
            }

            if (target.matches("sl-button#sync-index")) {

                target.loading = true;
                
                // maybe change this event to a git fetch of the indexes folder of the remote repository?
                // this.dispatchEvent(new CustomEvent("adwlm-filesystem-manager:build-indexes", {
                //     bubbles: true,
                //     composed: true
                // }));

                // Uncommented because reload-indexes is started in the build-indexes
                document.dispatchEvent(new CustomEvent("adwlm-entity-search:reload-indexes", {
                    bubbles: true,
                    composed: true
                }));

                

                // Show success notification
                // Uncommented because indexes are not completely loaded at this stage
                // const alert = document.createElement('sl-alert');
                // alert.variant = 'success';
                // alert.closable = true;
                // alert.duration = 3000;
                // alert.innerHTML = `
                //     <sl-icon slot="icon" name="arrow-clockwise"></sl-icon>
                //     <span lang="en">Reloaded indexes successfully</span>
                //     <span lang="de">Indizes erfolgreich neu geladen</span>
                // `;
                // document.body.append(alert);
                // alert.toast();
                target.loading = false;
                
                if (this._hasUnsavedChanges) {
                    // Show warning dialog
                    const dialog = document.createElement('sl-dialog');
                    dialog.label = 'Unsaved Changes';
                    dialog.innerHTML = `
                        <p>You have unsaved changes. Do you want to continue without saving?</p>
                        <sl-button slot="footer" variant="neutral" id="cancel">Cancel</sl-button>
                        <sl-button slot="footer" variant="primary" id="continue">Continue</sl-button>
                    `;

                    // Add event listener for dialog close request (x button or cancel button)
                    dialog.addEventListener('sl-request-close', (event) => {
                        dialog.hide();
                        setTimeout(() => {
                            dialog.remove();
                        }, 100);
                    });

                    // Handle dialog buttons
                    dialog.querySelector('#cancel').addEventListener('click', () => {

                        dialog.hide();
                        setTimeout(() => {
                            dialog.remove();
                        }, 100);
                    });

                    dialog.querySelector('#continue').addEventListener('click', () => {
                        // Get the current editor form
                        const editor = this.renderRoot.querySelector("shacl-form");
                    
                        // Get the last saved state from the entity_to_edit
                        if (this.entity_to_edit) {
                            // Reset the form to the last saved state
                            editor.dataset.values = editor.serialize();
                            
                            // Reset unsaved changes flag
                            this._hasUnsavedChanges = false;
                        }
                        dialog.hide();
                        setTimeout(() => dialog.remove(), 100); // Clean up dialog after animation
                    });

                    document.body.append(dialog);
                    dialog.show();
                    return; // Stop further processing until user decides
                } else {
                    // No unsaved changes, reload indexes directly
                    // window.dispatchEvent(new Event('refreshOwlImports'));
                    // window.dispatchEvent(new Event('owlImportsReloaded'));
                    const editor = this.renderRoot.querySelector("shacl-form");
                    
                        // Get the last saved state from the entity_to_edit
                        if (this.entity_to_edit) {
                            // Reset the form to the last saved state
                            editor.dataset.values = editor.serialize();
                        }
                    console.log("Reloaded form");
                }
            }

            if (target.matches("sl-button#undo-changes")) {
                try {
                    // Get the current editor form
                    const editor = this.renderRoot.querySelector("shacl-form");
                    
                    // Get the last saved state from the entity_to_edit
                    if (this.entity_to_edit) {
                        const entity = this.entity_to_edit;
                        if ((entity.form_variant ?? null) !== (entity.saved_form_variant ?? null)) {
                            // the variant was changed (heading menu): back to the saved variant
                            // and its form, without the prepared changes of related entities
                            entity.form_variant = entity.saved_form_variant ?? null;
                            entity.pending_related_entities = null;
                            await this._reloadEditorForm(entity.contents);
                            this.requestUpdate();
                        } else {
                            // Reset the form to the last saved state
                            editor.dataset.values = entity.contents;
                        }
                        
                        // Reset unsaved changes flag
                        this._hasUnsavedChanges = false;
                        
                        // Show success notification
                        const alert = document.createElement('sl-alert');
                        alert.variant = 'success';
                        alert.closable = true;
                        alert.duration = 3000;
                        alert.innerHTML = `
                            <sl-icon slot="icon" name="arrow-counterclockwise"></sl-icon>
                            <span lang="en">Changes undone successfully</span>
                            <span lang="de">Änderungen erfolgreich rückgängig gemacht</span>
                        `;
                        document.body.append(alert);
                        alert.toast();
                    }
                } catch (error) {
                    console.error('Failed to undo changes:', error);
                    const alert = document.createElement('sl-alert');
                    alert.variant = 'danger';
                    alert.closable = true;
                    alert.duration = 6000;
                    alert.innerHTML = `
                        <sl-icon slot="icon" name="exclamation-triangle"></sl-icon>
                        <span lang="en">Failed to undo changes. Please try again.</span>
                        <span lang="de">Fehler beim Rückgängig machen der Änderungen. Bitte versuchen Sie es erneut.</span>
                    `;
                    document.body.append(alert);
                    alert.toast();
                }
            }
        });

        this.addEventListener("adwlm-entity-types-dialog:entity-to-add", async (event) => {
            // detail is { type, variant }; a plain type string is still accepted
            let entity_type = typeof event.detail === "string" ? event.detail : event.detail?.type;
            let variant = this._getVariantDefinition(entity_type, event.detail?.variant);

            // e.g. manuscript: ask for label, repository and shelfmark before anything is created
            let preselection = null;
            if (variant?.creates_linked_entity && variant.preselection) {
                preselection = await this._showPreselectionDialog(variant);
                if (!preselection) {
                    return;
                }
            }

            let xml_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'xml-output'] fieldset pre");
            let rdf_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'rdf-output'] fieldset pre");
            let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");

            if (xml_renderer) xml_renderer.innerText = '';
            if (rdf_renderer) rdf_renderer.innerText = '';
            if (shacl_renderer) {
                shacl_renderer.removeAttribute("data-values-subject");
                shacl_renderer.removeAttribute("data-values");
                shacl_renderer.removeAttribute("data-shapes-url");
            }

            let graph_view = document.querySelector("adwlm-graph-view");
                    
            if (graph_view) {
                graph_view.entity_to_edit = null;
            }
            
            
            let entity_type_definition = this.entity_type_definitions.filter(item => item.type === entity_type)[0];
            let { entity_iri, entity_path } = await this._mintEntity(entity_type_definition.folder_name);

            let entity_to_edit = {
                contents: "",
                path: entity_path,
                entity_iri,
                entity_type,
                form_variant: variant?.type ?? null,
                shapesUrl: "",
            };

            if (variant) {
                // the form variant is stored as an additional rdf:type
                entity_to_edit.contents = `<${entity_iri}> a <${entity_type}>, <${variant.type}> .\n`;
            }

            if (preselection) {
                await this._addLinkedItem(entity_to_edit, variant, preselection);
                entity_to_edit.prefilled = true;
            }

            // configure the editor
            this.entity_to_edit = entity_to_edit;
            if (graph_view) {
                graph_view.entity_to_edit = entity_to_edit;
            }
        });

        document.addEventListener("adwlm-filesystem-manager:clear-entity-editor", (event) => {
            let editor = this.renderRoot.querySelector("shacl-form");
            let preview = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");
            let rdf = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'rdf-output'] fieldset pre");
            let xml = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'xml-output'] fieldset pre");
            let graph_view = document.querySelector("adwlm-graph-view");
            
            if (graph_view) {
                graph_view.entity_to_edit = null;
            }
            
            editor.dataset.values = "";
            editor.dataset.valuesSubject = "";
            editor.dataset.shapesUrl = "";
            editor.dataset.shapeSubject = "";

            preview.dataset.values = "";
            preview.dataset.valuesSubject = "";
            preview.dataset.shapesUrl = "";
            preview.dataset.shapeSubject = "";

            rdf.textContent = "";
            xml.textContent = "";

            this._entity_path = null;
            this.entity_to_edit = null;
            this._incipit = null;
            this._setRendererIncipitMode(null);

            // Reset unsaved changes state when deleting file
            this._hasUnsavedChanges = false;
        });

        // A push conflict got resolved as "keep online version" - if that's
        // the file open here, it's still showing the now-discarded local
        // version.
        document.addEventListener("adwlm-filesystem-manager:file-changed-remotely", (event) => {
            if (this._entity_path === null
                || event.detail.repositoryPath !== this._selected_repository_path
                || event.detail.path !== this._entity_path) {
                return; // not the file currently open here
            }

            if (event.detail.content === null) {
                // Deleted online and accepted locally - close, like "clear-entity-editor" above.
                let editor = this.renderRoot.querySelector("shacl-form");
                editor.dataset.values = "";
                editor.dataset.valuesSubject = "";
                editor.dataset.shapesUrl = "";
                editor.dataset.shapeSubject = "";
                this._entity_path = null;
                this.entity_to_edit = null;
                this._hasUnsavedChanges = false;
                return;
            }

            // Route through the same setter used to open any file - the
            // "unsaved changes?" dialog still protects any newer edits.
            this.entity_to_edit = { ...this.entity_to_edit, contents: event.detail.content };
        });

        this._initPreviewLinkHandling();
        this._initDraggableWindow();

        // Open the side-panel preview when the graph-view requests it
        document.addEventListener("adwlm-graph-view:preview-entity", async (event) => {
            await this._openSidePanel(event.detail.iri);
        });
    }

    _init() {
        this.entity_to_edit = null;
        this.entity_type_definitions = null;
        this.ui_language = document.documentElement.lang || "en";
        this.setAttribute("data-ui-language", this.ui_language);
        this._entity_path = null;
        this._hasUnsavedChanges = false;
        this._skipNextUpdate = false;
        this._cachedConfig = null;
        this._pendingQuickAdd = null;
        this._incipit = null;
    }

    _applyLanguageVisibility() {
        const normalizedLanguage = this.ui_language === "de" ? "de" : "en";
        this.renderRoot.querySelectorAll("[lang]").forEach((element) => {
            element.hidden = element.getAttribute("lang") !== normalizedLanguage;
        });
    }

    async _applyQuickAddIndex({ entity_iri, sourceEditor, sourceForm }, indexContent) {
        if (!sourceForm?.isConnected) return;

        try {
            // toRDF() prefers editor.dataset.value over the select's value, so the new IRI
            // ends up in the serialized values even though it is not an option yet
            if (sourceEditor?.isConnected) {
                sourceEditor.dataset.value = entity_iri;
            }
            const values = sourceForm.serialize();

            // Reloading re-renders the form collapsed - restore the open/closed state once it's ready
            const openStates = this._getCollapsibleOpenStates(sourceForm);
            sourceForm.addEventListener("ready", () => {
                this._restoreCollapsibleOpenStates(sourceForm, openStates);
            }, { once: true });

            const currentShapesUrl = sourceForm.dataset.shapesUrl;
            if (currentShapesUrl) {
                const shaclContent = await fetch(currentShapesUrl).then(res => res.text());
                const blob = new Blob([shaclContent + '\n' + indexContent], { type: 'text/turtle' });
                const modifiedFileUrl = URL.createObjectURL(blob);
                sourceForm.dataset.shapesUrl = modifiedFileUrl;

                if (sourceForm === this.editor && this.entity_to_edit) {
                    this.entity_to_edit.shapesUrl = modifiedFileUrl;
                }
            }
            sourceForm.dataset.values = values;

            if (sourceForm === this.editor) {
                this._hasUnsavedChanges = true;
            }
        } catch (error) {
            console.error('QuickAdd: failed to apply new index to form:', error);
        }
    }

    // Collapsibles are matched by their position in the form; values (and thus the
    // rendered structure) are unchanged by the reload, so the order stays the same
    _getCollapsibleOpenStates(form) {
        const root = form.shadowRoot ?? form;
        return Array.from(root.querySelectorAll(".collapsible"), collapsible => collapsible.open);
    }

    _restoreCollapsibleOpenStates(form, openStates) {
        const root = form.shadowRoot ?? form;
        root.querySelectorAll(".collapsible").forEach((collapsible, index) => {
            if (index < openStates.length) {
                collapsible.open = openStates[index];
            }
        });
    }

    async _showQuickAddDialog(detail, sourceEditor = null, sourceForm = null) {
        await Promise.all([
            customElements.whenDefined('sl-dialog'),
            customElements.whenDefined('shacl-form'),
        ]);

        const classIri = typeof detail?.classIri === 'string' ? detail.classIri : null;
        if (!classIri) return;

        const baseIri = classIri.replace(/Entity$/, '');
        const typeDef = this.entity_type_definitions?.find(def => def.type === classIri)
            ?? this.entity_type_definitions?.find(def => def.type === baseIri)
            ?? null;
        if (!typeDef?.folder_name) {
            console.warn('QuickAdd: missing entity type definition for', classIri);
            document.dispatchEvent(new CustomEvent('shacl-form:quick-add-closed'));
            return;
        }

        let entity_folder_name = typeDef?.folder_name;
        const { entity_iri, entity_path } = await this._mintEntity(entity_folder_name);

        let entity_type = this._detectEntityType(entity_folder_name);

        const shapesUrl = await this._getShapeForPath(entity_type);

        const dialog = document.createElement('sl-dialog');
        dialog.label = 'Quick Add';
        dialog.style.setProperty('--width', '80vw');

        const form = document.createElement('shacl-form');
        form.style.maxHeight = '70vh';
        form.style.overflow = 'auto';
        form.setAttribute('data-language', this.ui_language);

        form.dataset.shapesUrl = shapesUrl;
        form.dataset.valuesSubject = entity_iri;
        form.dataset.values = `<${entity_iri}> a <${typeDef.type}> .\n`;

        dialog.append(form);

        const cancelButton = document.createElement('sl-button');
        cancelButton.variant = 'neutral';
        cancelButton.textContent = 'Cancel';
        cancelButton.slot = 'footer';
        cancelButton.addEventListener('click', () => dialog.hide());

        const saveButton = document.createElement('sl-button');
        saveButton.disabled = true;
        saveButton.variant = 'primary';
        saveButton.textContent = 'Save';
        saveButton.slot = 'footer';
        form.addEventListener('change', (ev) => {
            saveButton.disabled = !ev.detail.valid;
        });
        saveButton.addEventListener('click', () => {
            const rdf_output = form.serialize();
            const json_ld_output = form.serialize("application/ld+json");
            const entity_to_save = {
                entity_iri,
                rdf_contents: rdf_output,
                json_ld_contents: json_ld_output,
                path: entity_path,
                shapesUrl,
                isQuickAdd: true,
            };

            this._pendingQuickAdd = { entity_iri, sourceEditor, sourceForm };

            this.dispatchEvent(new CustomEvent("adwlm-quick-add:entity-to-save", {
                detail: entity_to_save,
                bubbles: true,
                composed: true,
            }));

            dialog.hide();
        });

        dialog.append(cancelButton, saveButton);
        dialog.addEventListener('sl-after-hide', () => {
            dialog.remove();
            document.dispatchEvent(new CustomEvent('shacl-form:quick-add-closed'));
        }, { once: true });
        document.body.append(dialog);
        dialog.show();
    }

    // New entity IRI and file path in the given folder
    async _mintEntity(entity_folder_name) {
        const config = await this._getRepoConfig().catch(() => null);
        const domain = getProjectDomain(config);
        const entity_id_prefix = config?.IDprefix?.[entity_folder_name] || '';
        const entity_id = this._generate_entity_id();

        return {
            entity_path: `${entity_folder_name}/${entity_id_prefix}${entity_id}.ttl`,
            entity_iri: `${domain}${entity_folder_name}/${entity_id_prefix}${entity_id}`,
        };
    }

    // Blob URL of a shapes file with all index files of the repository appended
    // (they provide the options of sh:class selects); the plain file if they cannot be read
    // extra_content: e.g. the provisional index entry of a linked entity (see _addLinkedItem)
    async _buildShapesUrl(shacl_file_location, extra_content = "") {
        try {
            const shaclContent = await fetch(shacl_file_location).then(res => res.text());
            const combinedIndexContent = await this._readCombinedIndexes();
            const blob = new Blob([shaclContent + '\n' + combinedIndexContent + '\n' + (extra_content ?? "")], { type: 'text/turtle' });
            return URL.createObjectURL(blob);
        } catch (error) {
            console.error('Failed to append indexes to SHACL file:', error);
            return shacl_file_location;
        }
    }

    // All index files of the repository (indexes/*.ttl) as one Turtle text
    async _readCombinedIndexes() {
        const indexFiles = await filesystemService.getInstance().read_directory_files(
            this._selected_repository_path,
            'indexes'
        );
        return Object.values(indexFiles).join('\n');
    }

    // Entities of a type in the indexes, as [{ iri, label }] sorted by label
    async _readIndexEntities(type_iri) {
        await oxigraphReady;
        let store;
        try {
            store = loadTurtle(await this._readCombinedIndexes());
            const bindings = store.query(`
                select ?iri (sample(?pref_label) as ?label) where {
                    ?iri a <${type_iri}> .
                    optional { ?iri <${SKOS_PREF_LABEL}> ?pref_label }
                }
                group by ?iri
            `);
            return Array.from(bindings, binding => ({
                iri: binding.get("iri").value,
                label: binding.get("label")?.value || binding.get("iri").value,
            })).sort((a, b) => a.label.localeCompare(b.label));
        } catch (error) {
            console.error("Failed to read index entities:", type_iri, error);
            return [];
        } finally {
            store?.free?.();
        }
    }

    // Values of the preselection fields (melod_ui:field), by name, from the serialized form
    _readPreselection(turtle, subject_iri, fields) {
        const values = {};
        let store;
        try {
            store = loadTurtle(turtle);
            for (const field of fields) {
                values[field.name] = objectValues(store, subject_iri, field.path)[0]?.trim() ?? "";
            }
        } catch (error) {
            console.error("Failed to read preselection:", error);
        } finally {
            store?.free?.();
        }
        return values;
    }

    // Value of a melod_ui:lookup: the first of the paths that the file of the entity has,
    // else the entity's label in the indexes
    async _lookupValue(entity_iri, paths) {
        if (!entity_iri) return "";
        await oxigraphReady;
        if (!this._lookupCache) this._lookupCache = new Map();
        const cache_key = `${entity_iri} ${paths.join(" ")}`;
        if (this._lookupCache.has(cache_key)) return this._lookupCache.get(cache_key);

        const filesystem = filesystemService.getInstance();
        const relative_path = iriToEntityPath(entity_iri);

        let value = "";
        let store;
        try {
            const turtle = await filesystem.read_file(this._selected_repository_path, `${relative_path}.ttl`);
            store = loadTurtle(turtle);
            for (const path of paths) {
                value = objectValues(store, entity_iri, path)[0] ?? "";
                if (value) break;
            }
        } catch (error) {
            console.warn("Could not read entity file for lookup:", entity_iri, error);
        } finally {
            store?.free?.();
        }

        if (!value) {
            // fall back to the label in the index of the entity's folder
            const folder_name = relative_path.split('/')[0];
            let index_store;
            try {
                const index = await filesystem.read_file(this._selected_repository_path, `indexes/${folder_name}.ttl`);
                index_store = loadTurtle(index);
                value = objectValues(index_store, entity_iri, SKOS_PREF_LABEL)[0] ?? "";
            } catch (error) {
                console.warn("Could not read index for lookup:", folder_name, error);
            } finally {
                index_store?.free?.();
            }
        }

        value = value.trim();
        this._lookupCache.set(cache_key, value);
        return value;
    }

    // Replaces {name} placeholders with values
    _applyPattern(pattern, values) {
        return String(pattern ?? "").replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
    }

    // Title from melod_ui:title_pattern; separators next to empty values are dropped
    _buildTitle(pattern, values) {
        return this._applyPattern(pattern, values)
            .replace(/\s+/g, " ")
            .replace(/\s+([:,;])/g, "$1")
            .replace(/^[\s:,;]+|[\s:,;]+$/g, "")
            .trim();
    }

    /**
     * Shows the preselection form (melod_ui:Preselection) of a variant with a preview of the title.
     * Resolves to the values of its fields and lookups plus title, or null when cancelled.
     */
    async _showPreselectionDialog(variant) {
        await Promise.all([
            customElements.whenDefined('sl-dialog'),
            customElements.whenDefined('shacl-form'),
        ]);

        await oxigraphReady;
        const preselection = variant.preselection;
        const shapesUrl = await this._buildShapesUrl(preselection.shacl_file_location);
        const subject_iri = 'urn:uuid:preselection';
        const de = this.ui_language === "de";

        // melod_ui:allow_existing_linked: entities of the linked variant that can be linked instead
        const linked = this._findVariantByType(variant.creates_linked_entity);
        const existing_entities = preselection.allow_existing_linked && linked
            ? await this._readIndexEntities(linked.variant.type)
            : null;

        return new Promise((resolve) => {
            let result = null;

            const dialog = document.createElement('sl-dialog');
            dialog.label = de ? `Neu: ${variant.name}` : `New: ${variant.name}`;
            dialog.style.setProperty('--width', '50vw');

            const form = document.createElement('shacl-form');
            form.style.maxHeight = '60vh';
            form.style.overflow = 'auto';
            form.setAttribute('data-language', this.ui_language);
            form.dataset.shapesUrl = shapesUrl;
            form.dataset.valuesSubject = subject_iri;
            form.dataset.values = preselection.target_class
                ? `<${subject_iri}> a <${preselection.target_class}> .\n`
                : "";

            const preview = document.createElement('p');
            preview.style.marginTop = '1rem';
            const previewLabel = document.createElement('strong');
            previewLabel.textContent = de ? 'Titel: ' : 'Title: ';
            const previewValue = document.createElement('span');
            preview.append(previewLabel, previewValue);

            // Choice: create a new linked entity or link an existing one
            let linkChoice = null;
            let existingSelect = null;
            if (existing_entities) {
                const linked_name = linked.variant.name;

                linkChoice = document.createElement('sl-radio-group');
                linkChoice.label = de ? `Beziehung zu ${linked_name}` : `Relation to ${linked_name}`;
                linkChoice.value = 'new';
                const newRadio = document.createElement('sl-radio');
                newRadio.value = 'new';
                newRadio.textContent = de ? `Neue Entität anlegen` : `Create new entity`;
                const existingRadio = document.createElement('sl-radio');
                existingRadio.value = 'existing';
                existingRadio.textContent = de ? `Verknüpfe vorhandene Entität` : `Link existing entity`;
                existingRadio.disabled = existing_entities.length === 0;
                linkChoice.append(newRadio, existingRadio);

                existingSelect = document.createElement('sl-select');
                existingSelect.placeholder = de ? `${linked_name} wählen...` : `Choose ${linked_name}...`;
                existingSelect.hoist = true;
                existingSelect.clearable = true;
                // not the hidden attribute: Shoelace sets display on :host, which overrides it
                existingSelect.style.display = 'none';
                existingSelect.style.marginTop = '0.5rem';
                existing_entities.forEach((entity, index) => {
                    const option = document.createElement('sl-option');
                    // option values must not contain spaces, so the index is used as value
                    option.value = String(index);
                    option.textContent = entity.label;
                    existingSelect.append(option);
                });

                const choiceContainer = document.createElement('div');
                choiceContainer.style.marginBottom = '1rem';
                choiceContainer.append(linkChoice, existingSelect);
                dialog.append(choiceContainer);
            }

            dialog.append(form, preview);

            const cancelButton = document.createElement('sl-button');
            cancelButton.variant = 'neutral';
            cancelButton.textContent = de ? 'Abbrechen' : 'Cancel';
            cancelButton.slot = 'footer';
            cancelButton.addEventListener('click', () => dialog.hide());

            const createButton = document.createElement('sl-button');
            createButton.disabled = true;
            createButton.variant = 'primary';
            createButton.textContent = de ? 'Anlegen' : 'Create';
            createButton.slot = 'footer';

            let current = null;
            let formValid = false;
            let updateCounter = 0;

            // IRI of the chosen existing entity, or null when a new one is created
            const getExistingLinkedIri = () => {
                if (!linkChoice || linkChoice.value !== 'existing') return null;
                return existing_entities[Number(existingSelect.value)]?.iri ?? null;
            };

            const updateCreateButton = () => {
                const linkMissing = linkChoice?.value === 'existing' && !getExistingLinkedIri();
                createButton.disabled = !formValid || !current?.title || linkMissing;
            };

            form.addEventListener('change', async (ev) => {
                const counter = ++updateCounter;
                const values = this._readPreselection(form.serialize(), subject_iri, preselection.fields);
                for (const lookup of preselection.lookups) {
                    values[lookup.name] = await this._lookupValue(values[lookup.from_field], lookup.paths);
                }
                if (counter !== updateCounter) return; // a newer change is being handled

                values.title = this._buildTitle(preselection.title_pattern, values);
                current = values;
                formValid = Boolean(ev.detail?.valid);
                previewValue.textContent = values.title;
                updateCreateButton();
            });

            linkChoice?.addEventListener('sl-change', () => {
                existingSelect.style.display = linkChoice.value === 'existing' ? '' : 'none';
                updateCreateButton();
            });
            existingSelect?.addEventListener('sl-change', updateCreateButton);

            createButton.addEventListener('click', () => {
                result = { ...current, existing_linked_iri: getExistingLinkedIri() };
                dialog.hide();
            });

            // Quick Add from within the dialog (e.g. a missing institution)
            dialog.addEventListener('shacl-form:quick-add', async (event) => {
                event.preventDefault?.();
                event.stopPropagation?.();
                const path = event.composedPath();
                const sourceForm = path.find(el => el instanceof Element && el.localName === "shacl-form");
                await this._showQuickAddDialog(event.detail, path[0], sourceForm);
            });

            dialog.append(cancelButton, createButton);
            dialog.addEventListener('sl-after-hide', (event) => {
                // nested dialogs (e.g. Quick Add) also fire sl-after-hide
                if (event.target !== dialog) return;
                dialog.remove();
                resolve(result);
            });
            document.body.append(dialog);
            dialog.show();
        });
    }

    /**
     * Turtle for the melod_ui:fill definitions of a variant (see editor-default.ttl).
     * A fill with melod_ui:value writes a literal or IRI; one with nested fills writes a
     * blank node (with melod_ui:node_class as rdf:type). Fills with empty values are left out.
     */
    _fillsToTurtle(subject, fills, values) {
        const statements = [];
        for (const fill of fills) {
            if (fill.fills.length > 0) {
                const nested = this._fillsToTurtle(null, fill.fills, values);
                if (!nested) continue;
                const node_type = fill.node_class ? `a <${fill.node_class}> ; ` : "";
                statements.push(`<${fill.path}> [ ${node_type}${nested} ]`);
                continue;
            }

            const value = this._applyPattern(fill.value, values).trim();
            if (!value) continue;
            statements.push(`<${fill.path}> ${fill.value_kind === "iri" ? `<${value}>` : turtleLiteral(value)}`);
        }

        if (statements.length === 0) return "";
        // without subject: predicate-object list for a blank node
        return subject
            ? `<${subject}> ${statements.join(" ;\n    ")} .\n`
            : statements.join(" ; ");
    }

    /**
     * Fills the new entity from the preselection and prepares the linked entity
     * (melod_ui:creates_linked_entity, saved after the edited one, see _saveLinkedItem).
     * Each of the two gets the melod_ui:fill values of its own variant; {self} is its own
     * IRI and {linked} the IRI of the other one.
     */
    async _addLinkedItem(entity_to_edit, variant, preselection) {
        const edited_iri = entity_to_edit.entity_iri;

        // an existing entity was chosen (melod_ui:allow_existing_linked): only link it
        if (preselection.existing_linked_iri) {
            entity_to_edit.contents += this._fillsToTurtle(edited_iri, variant.fills,
                { ...preselection, self: edited_iri, linked: preselection.existing_linked_iri });
            return;
        }

        const linked_variant_type = variant.creates_linked_entity;
        const linked = this._findVariantByType(linked_variant_type);
        if (!linked) {
            console.warn("No entity type found for linked variant:", linked_variant_type);
            return;
        }
        const { definition: linked_type_definition, variant: linked_variant } = linked;

        const { entity_iri: linked_iri, entity_path: linked_path } = await this._mintEntity(linked_type_definition.folder_name);

        entity_to_edit.contents += this._fillsToTurtle(edited_iri, variant.fills,
            { ...preselection, self: edited_iri, linked: linked_iri });

        // the linked entity gets its entity type and its variant as rdf:types
        let linked_contents = `<${linked_iri}> a <${linked_type_definition.type}>, <${linked_variant_type}> .\n`
            + this._fillsToTurtle(linked_iri, linked_variant.fills,
                { ...preselection, self: linked_iri, linked: edited_iri });

        // like _ensureManifestationDataCollectionMembership for manifestations opened in the editor
        if (this._isManifestationEntityType(linked_type_definition.type) && this._selected_repository_path !== 'default') {
            const config = await this._getRepoConfig().catch(() => null);
            linked_contents += `<${linked_iri}> <${MELOD}memberOfDataCollection> <${this._getManifestationDataCollectionIri(config)}> .\n`;
        }

        // Provisional index entry of the linked entity: it is saved and indexed only after the
        // edited one, but a select of the open form (e.g. lrmoo:R7_exemplifies with
        // sh:class melod:Manuscript) needs it as an option to show and keep the link
        entity_to_edit.extra_shapes_content =
            `<${linked_iri}> a <${linked_type_definition.type}Entity>, <${linked_variant_type}> ;\n`
            + `    <${SKOS_PREF_LABEL}> ${turtleLiteral(preselection.title || linked_iri)} .\n`;

        entity_to_edit.pending_linked_entity = {
            entity_iri: linked_iri,
            path: linked_path,
            rdf_contents: linked_contents,
        };
    }

    // Saves the entities prepared for the edited one, after it (saves are queued):
    // the linked entity of _addLinkedItem and the related entities of _changeFormVariant
    _saveLinkedItem(entity_to_edit) {
        if (!entity_to_edit) return;

        const pending = [
            entity_to_edit.pending_linked_entity,
            ...(entity_to_edit.pending_related_entities ?? []),
        ].filter(Boolean);

        for (const item of pending) {
            this.dispatchEvent(new CustomEvent("adwlm-entity-editor:linked-entity-to-save", {
                detail: {
                    entity_iri: item.entity_iri,
                    rdf_contents: item.rdf_contents,
                    path: item.path,
                    isQuickAdd: true,
                },
                bubbles: true,
                composed: true,
            }));
        }

        entity_to_edit.pending_linked_entity = null;
        entity_to_edit.pending_related_entities = null;
    }

    // Keeps the rdf:type of the form variant, in case the form drops it on serializing,
    // and removes the type of another variant (after the variant was changed)
    _ensureVariantType(rdf_output) {
        const variant_type = this.entity_to_edit?.form_variant;
        if (!variant_type || !this._getVariantDefinition(this.entity_to_edit.entity_type, variant_type)) {
            return rdf_output;
        }

        return this._setVariantType(rdf_output, this.entity_to_edit.entity_iri, this.entity_to_edit.entity_type, variant_type);
    }

    /**
     * Turtle with <entity_iri> a <variant_type>, and without the types of the other variants
     * of entity_type. The original text is kept when only the type has to be added.
     */
    _setVariantType(turtle, entity_iri, entity_type, variant_type) {
        const variant_types = new Set(
            (this.entity_type_definitions?.find(definition => definition.type === entity_type)?.variants ?? [])
                .map(variant => variant.type)
        );

        let store;
        try {
            store = loadTurtle(turtle);
            const types = objectValues(store, entity_iri, RDF_TYPE);
            const to_remove = types.filter(type => variant_types.has(type) && type !== variant_type);
            const has_type = types.includes(variant_type);

            if (to_remove.length === 0) {
                return has_type ? turtle : `${turtle}\n<${entity_iri}> a <${variant_type}> .\n`;
            }

            // another variant is replaced: rewrite the content
            store.update(
                to_remove.map(type => `DELETE DATA { <${entity_iri}> <${RDF_TYPE}> <${type}> } ;`).join("\n")
                + `\nINSERT DATA { <${entity_iri}> <${RDF_TYPE}> <${variant_type}> }`
            );
            return storeToTurtle(store);
        } catch (error) {
            console.error("Could not set variant type:", error);
            return `${turtle}\n<${entity_iri}> a <${variant_type}> .\n`;
        } finally {
            store?.free?.();
        }
    }

    /**
     * Variant of entity_type that belongs to variant, from melod_ui:creates_linked_entity:
     * the linked variant of variant, or a variant of entity_type that links to variant
     * (e.g. Manuscript -> ManuscriptItem, Print -> PrintItem). Null if there is none.
     */
    _getPartnerVariant(variant, entity_type) {
        const linked = this._findVariantByType(variant.creates_linked_entity);
        if (linked && linked.definition.type === entity_type) {
            return linked.variant;
        }
        return this.entity_type_definitions
            ?.find(definition => definition.type === entity_type)
            ?.variants?.find(candidate => candidate.creates_linked_entity === variant.type) ?? null;
    }

    // Reloads the shapes of the main form (e.g. after the form variant changed), keeping values
    async _reloadEditorForm(values) {
        const editor = this.editor;
        const openStates = this._getCollapsibleOpenStates(editor);
        editor.addEventListener("ready", () => {
            this._restoreCollapsibleOpenStates(editor, openStates);
        }, { once: true });

        const shacl_file_location = this._get_shacl_file_location();
        const config = await this._getRepoConfig().catch(() => null);
        // like _loadNewEntity: indexes are only appended with a datasetBaseUrl
        const shapesUrl = config?.datasetBaseUrl
            ? await this._buildShapesUrl(shacl_file_location, this.entity_to_edit.extra_shapes_content)
            : shacl_file_location;

        editor.dataset.shapesUrl = shapesUrl;
        editor.dataset.values = values;
        this.entity_to_edit.shapesUrl = shapesUrl;
    }

    // Related entities in the indexes (skos:related, both directions), as [{ iri, entity_type, label }]
    async _readRelatedEntities(entity_iri) {
        await oxigraphReady;
        let store;
        try {
            store = loadTurtle(await this._readCombinedIndexes());
            const bindings = store.query(`
                select ?iri ?type ?label where {
                    { ?iri <${SKOS_RELATED}> <${entity_iri}> } union { <${entity_iri}> <${SKOS_RELATED}> ?iri }
                    ?iri a ?type .
                    optional { ?iri <${SKOS_PREF_LABEL}> ?label }
                }
            `);

            const related = new Map();
            for (const binding of bindings) {
                const iri = binding.get("iri").value;
                // index types are "<entity type>Entity", like in _showQuickAddDialog
                const entity_type = binding.get("type").value.replace(/Entity$/, '');
                if (iri === entity_iri || related.has(iri)) continue;
                if (!this.entity_type_definitions?.some(definition => definition.type === entity_type)) continue;
                related.set(iri, { iri, entity_type, label: binding.get("label")?.value || iri });
            }
            return [...related.values()];
        } catch (error) {
            console.error("Failed to read related entities:", error);
            return [];
        } finally {
            store?.free?.();
        }
    }

    // Label of an entity in the indexes, or its IRI
    async _readIndexLabel(entity_iri) {
        await oxigraphReady;
        let store;
        try {
            store = loadTurtle(await this._readCombinedIndexes());
            return objectValues(store, entity_iri, SKOS_PREF_LABEL)[0] || entity_iri;
        } catch (error) {
            return entity_iri;
        } finally {
            store?.free?.();
        }
    }

    /**
     * Changes the form variant of the open entity (heading menu): asks for confirmation,
     * offers to set the matching variant on related entities (saved with the next save),
     * switches the form to the variant's shapes and keeps the values.
     */
    async _changeFormVariant(new_variant_type) {
        const entity = this.entity_to_edit;
        if (!entity || entity.form_variant === new_variant_type) return;

        const new_variant = this._getVariantDefinition(entity.entity_type, new_variant_type);
        if (!new_variant) return;

        const filesystem = filesystemService.getInstance();

        // related entities whose entity type has a matching variant
        const candidates = [];
        for (const related of await this._readRelatedEntities(entity.entity_iri)) {
            const partner = this._getPartnerVariant(new_variant, related.entity_type);
            if (!partner) continue;

            const path = `${iriToEntityPath(related.iri)}.ttl`;
            let contents = "";
            try {
                contents = await filesystem.read_file(this._selected_repository_path, path);
            } catch (error) {
                console.warn("Related entity file not found:", path, error);
            }
            if (!contents || contents.trim() === "") continue;

            const current_variant = this._detectFormVariant(related.entity_type, related.iri, contents);
            candidates.push({ ...related, path, contents, partner, current_variant });
        }

        const selected = await this._confirmVariantChange(entity, new_variant, candidates);
        if (!selected) return;

        // the open entity: new type, new form, values kept
        const values = this._setVariantType(this.editor.serialize(), entity.entity_iri, entity.entity_type, new_variant.type);
        entity.form_variant = new_variant.type;
        await this._reloadEditorForm(values);

        // the related entities: saved with the next save (see _saveLinkedItem)
        entity.pending_related_entities = selected.map(candidate => ({
            entity_iri: candidate.iri,
            path: candidate.path,
            rdf_contents: this._setVariantType(candidate.contents, candidate.iri, candidate.entity_type, candidate.partner.type),
        }));

        this._hasUnsavedChanges = true;
        this.requestUpdate();
    }

    /**
     * Confirmation dialog for _changeFormVariant. Resolves to the chosen related entities
     * (possibly none), or null when cancelled - then nothing is changed.
     */
    async _confirmVariantChange(entity, new_variant, candidates) {
        await customElements.whenDefined('sl-dialog');

        const de = this.ui_language === "de";
        const current_name = this._getEntityName(entity.entity_type, entity.form_variant);
        const label = await this._readIndexLabel(entity.entity_iri);
        const variantName = (related) =>
            this._getEntityName(related.entity_type, related.current_variant);

        return new Promise((resolve) => {
            let result = null;

            const dialog = document.createElement('sl-dialog');
            dialog.label = de ? 'Typ ändern' : 'Change type';
            dialog.style.setProperty('--width', '40rem');

            const question = document.createElement('p');
            question.textContent = de
                ? `Soll der Typ von „${label}“ wirklich von „${current_name}“ auf „${new_variant.name}“ geändert werden?`
                : `Do you really want to change the type of "${label}" from "${current_name}" to "${new_variant.name}"?`;
            dialog.append(question);

            if (entity.form_variant) {
                const warning = document.createElement('sl-alert');
                warning.variant = 'warning';
                warning.open = true;
                warning.innerHTML = `<sl-icon slot="icon" name="exclamation-triangle"></sl-icon>`;
                warning.append(de
                    ? `Der bisherige Typ „${current_name}“ wird entfernt. Felder, die das Formular „${new_variant.name}“ nicht kennt, gehen beim Speichern verloren.`
                    : `The current type "${current_name}" is removed. Fields that the form "${new_variant.name}" does not know are lost when saving.`);
                dialog.append(warning);
            }

            const checkboxes = [];
            const relatedHeading = document.createElement('p');
            relatedHeading.style.marginTop = '1rem';
            if (candidates.length === 0) {
                relatedHeading.textContent = de
                    ? 'Es gibt keine verbundenen Entitäten, deren Typ angepasst werden kann.'
                    : 'There are no related entities whose type can be adjusted.';
                dialog.append(relatedHeading);
            } else {
                relatedHeading.textContent = de
                    ? 'Typ der verbundenen Entitäten ebenfalls anpassen (wird beim Speichern übernommen):'
                    : 'Also adjust the type of related entities (applied when saving):';
                dialog.append(relatedHeading);

                for (const candidate of candidates) {
                    const checkbox = document.createElement('sl-checkbox');
                    const done = candidate.current_variant === candidate.partner.type;
                    checkbox.checked = !done;
                    checkbox.disabled = done;
                    checkbox.style.display = 'block';
                    checkbox.style.marginBottom = '0.5rem';
                    checkbox.textContent = `${candidate.label}: ${variantName(candidate)} → ${candidate.partner.name}`;
                    checkboxes.push({ checkbox, candidate });
                    dialog.append(checkbox);
                }
            }

            const cancelButton = document.createElement('sl-button');
            cancelButton.variant = 'neutral';
            cancelButton.textContent = de ? 'Abbrechen' : 'Cancel';
            cancelButton.slot = 'footer';
            cancelButton.addEventListener('click', () => dialog.hide());

            const confirmButton = document.createElement('sl-button');
            confirmButton.variant = 'primary';
            confirmButton.textContent = de ? 'Typ ändern' : 'Change type';
            confirmButton.slot = 'footer';
            confirmButton.addEventListener('click', () => {
                result = checkboxes
                    .filter(({ checkbox }) => checkbox.checked && !checkbox.disabled)
                    .map(({ candidate }) => candidate);
                dialog.hide();
            });

            dialog.append(cancelButton, confirmButton);
            dialog.addEventListener('sl-after-hide', (event) => {
                if (event.target !== dialog) return;
                dialog.remove();
                resolve(result);
            });
            document.body.append(dialog);
            dialog.show();
        });
    }

    // Reads the metadata the new incipit gets from the form it is linked in
    async _getIncipitMetadataFromForm(iri, sourceEditor, sourceForm) {
        const empty = { workTitles: [], expressionTitles: [], incipitTexts: [] };
        if (!sourceForm) return empty;

        const hadValue = sourceEditor && "value" in sourceEditor.dataset;
        const previousValue = sourceEditor?.dataset.value;
        let turtle = "";
        try {
            if (sourceEditor) sourceEditor.dataset.value = iri;
            turtle = sourceForm.serialize();
        } finally {
            if (sourceEditor) {
                if (hadValue) sourceEditor.dataset.value = previousValue;
                else delete sourceEditor.dataset.value;
            }
        }

        const expressionIri = sourceForm.dataset.valuesSubject || this.entity_to_edit?.entity_iri;
        const metadata = await extractIncipitMetadataFromExpression(turtle, expressionIri, this._selected_repository_path);
        return metadata.get(iri) ?? empty;
    }

    // Upload of an MEI incipit from the "+" button at "Incipit in MEI" in an expression.
    async _showIncipitUploadDialog(sourceEditor = null, sourceForm = null) {
        await customElements.whenDefined('sl-dialog');

        const closeQuickAdd = () => document.dispatchEvent(new CustomEvent('shacl-form:quick-add-closed'));
        const repositoryPath = this._selected_repository_path;

        let iri, metadata;
        try {
            const config = await this._getRepoConfig().catch(() => null);
            const domain = getProjectDomain(config);
            const idPrefix = config?.IDprefix?.[INCIPITS_FOLDER] || '';
            iri = `${domain}${INCIPITS_FOLDER}/${idPrefix}${this._generate_entity_id()}`;
            metadata = await this._getIncipitMetadataFromForm(iri, sourceEditor, sourceForm);
        } catch (err) {
            console.error('Incipit upload: metadata could not be read from the expression:', err);
            this._toast('danger', `${this._t('Incipit upload failed', 'Incipit-Upload fehlgeschlagen')}: ${err.message ?? err}`);
            closeQuickAdd();
            return;
        }

        const dialog = document.createElement('sl-dialog');
        dialog.label = this._t('Upload incipit (MEI)', 'Incipit hochladen (MEI)');
        dialog.style.setProperty('--width', '60vw');

        const intro = document.createElement('p');
        intro.style.marginTop = '0';
        intro.textContent = this._t(
            'The work title, expression title and incipit text are taken from this expression and written into the meiHead of the file. They are kept up to date when the expression is saved.',
            'Werktitel, Expression-Titel und Incipit-Text werden aus dieser Expression übernommen und in den meiHead der Datei geschrieben. Beim Speichern der Expression werden sie aktuell gehalten.'
        );

        // Source: MEI file, .txt file with PAE code, or PAE code typed in
        const ACCEPT = {
            mei: '.xml,.mei,application/xml,text/xml',
            paeFile: '.txt,text/plain',
        };

        const sourceGroup = document.createElement('sl-radio-group');
        sourceGroup.label = this._t('Source', 'Quelle');
        sourceGroup.size = 'small';
        sourceGroup.value = 'mei';
        sourceGroup.style.marginBottom = '1rem';
        for (const [value, en, de] of [
            ['mei', 'MEI file', 'MEI-Datei'],
            ['pae-file', 'PAE file (.txt)', 'PAE-Datei (.txt)'],
            ['pae-input', 'Enter PAE code', 'PAE-Code eingeben'],
        ]) {
            const radio = document.createElement('sl-radio-button');
            radio.value = value;
            radio.textContent = this._t(en, de);
            sourceGroup.append(radio);
        }

        const fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = ACCEPT.mei;
        fileInput.style.display = 'block';
        fileInput.style.marginBottom = '1rem';

        const paeInput = document.createElement('sl-textarea');
        paeInput.label = this._t('PAE code', 'PAE-Code');
        paeInput.helpText = this._t(
            'Plaine & Easie code, one field per line or separated by \\n: @clef, @keysig, @timesig and @data. The notation is generated with Verovio.',
            'Plaine & Easie Code, ein Feld pro Zeile oder getrennt durch \\n: @clef, @keysig, @timesig und @data. Die Notation wird mit Verovio erzeugt.'
        );
        paeInput.placeholder = "@clef:G-2\n@keysig:bB\n@timesig:c\n@data:''4D'BG/";
        paeInput.rows = 5;
        paeInput.resize = 'auto';
        paeInput.style.marginBottom = '1rem';
        paeInput.style.fontFamily = 'monospace';
        paeInput.style.display = 'none';

        // PAE code generated from an uploaded MEI file (read-only)
        const paeOutput = document.createElement('sl-textarea');
        paeOutput.label = this._t('Generated PAE code (written to incipCode)', 'Erzeugter PAE-Code (wird in incipCode geschrieben)');
        paeOutput.readonly = true;
        paeOutput.rows = 2;
        paeOutput.resize = 'auto';
        paeOutput.size = 'small';
        paeOutput.style.marginBottom = '1rem';
        paeOutput.style.display = 'none';

        const filenameInput = document.createElement('sl-input');
        filenameInput.label = this._t('File name in the incipits folder', 'Dateiname im Ordner incipits');
        filenameInput.size = 'small';
        filenameInput.disabled = true;
        filenameInput.style.marginBottom = '1rem';

        const error = document.createElement('div');
        error.className = 'incipit-error';
        error.style.color = 'var(--sl-color-danger-600)';
        error.style.marginBottom = '1rem';

        const preview = document.createElement('adwlm-incipit-view');
        preview.mode = 'panel';
        preview.setAttribute('data-ui-language', this.ui_language);
        preview.style.display = 'none';

        const cancelButton = document.createElement('sl-button');
        cancelButton.variant = 'neutral';
        cancelButton.textContent = this._t('Cancel', 'Abbrechen');
        cancelButton.slot = 'footer';
        cancelButton.addEventListener('click', () => dialog.hide());

        const saveButton = document.createElement('sl-button');
        saveButton.variant = 'primary';
        saveButton.disabled = true;
        saveButton.textContent = this._t('Upload', 'Hochladen');
        saveButton.slot = 'footer';

        let mei = null;
        // Discards results of conversions that were overtaken by a newer input
        let processId = 0;

        const resetResult = () => {
            processId++;
            mei = null;
            error.textContent = '';
            error.style.color = 'var(--sl-color-danger-600)';
            preview.style.display = 'none';
            paeOutput.style.display = 'none';
            paeOutput.value = '';
            saveButton.disabled = true;
        };

        // kind: "mei" or "pae"
        const processSource = async (kind, content, suggestedFilename) => {
            resetResult();
            const id = processId;
            try {
                const prepared = await prepareIncipitMei({ kind, content });
                const result = applyIncipitMetadata(prepared.mei, iri, { ...metadata, paeCode: prepared.paeCode });
                if (id !== processId) return;

                mei = result;
                if (suggestedFilename && (!filenameInput.value || filenameInput.disabled)) {
                    filenameInput.value = sanitizeIncipitFilename(suggestedFilename);
                }
                filenameInput.disabled = false;
                if (kind === 'mei' && prepared.paeCode) {
                    paeOutput.value = prepared.paeCode;
                    paeOutput.style.display = '';
                }
                if (prepared.warning) {
                    error.style.color = 'var(--sl-color-warning-700)';
                    error.textContent = prepared.warning;
                }
                preview.mei = mei;
                preview.filename = '';
                preview.style.display = '';
                saveButton.disabled = false;
            } catch (err) {
                if (id !== processId) return;
                const label = kind === 'pae'
                    ? this._t('Invalid PAE code', 'Ungültiger PAE-Code')
                    : this._t('Invalid MEI file', 'Ungültige MEI-Datei');
                error.textContent = `${label}: ${err.message ?? err}`;
            }
        };

        sourceGroup.addEventListener('sl-change', () => {
            const source = sourceGroup.value;
            resetResult();
            fileInput.value = '';
            fileInput.accept = source === 'pae-file' ? ACCEPT.paeFile : ACCEPT.mei;
            fileInput.style.display = source === 'pae-input' ? 'none' : 'block';
            paeInput.style.display = source === 'pae-input' ? '' : 'none';
            clearTimeout(paeTimer);
            filenameInput.value = '';
            clearFilenameWarning();
            filenameInput.disabled = source !== 'pae-input';
            if (source === 'pae-input' && paeInput.value.trim()) {
                processSource('pae', paeInput.value, null);
            }
        });

        fileInput.addEventListener('change', async () => {
            const file = fileInput.files?.[0];
            if (!file) {
                resetResult();
                return;
            }
            const isPae = sourceGroup.value === 'pae-file';
            // foo.txt -> foo.xml
            const suggestedFilename = isPae ? file.name.replace(/\.txt$/i, '') + '.xml' : file.name;
            filenameInput.value = '';
            processSource(isPae ? 'pae' : 'mei', await file.text(), suggestedFilename);
        });

        // Warning below the file name field when it is empty on upload
        const clearFilenameWarning = () => {
            filenameInput.helpText = '';
            filenameInput.style.removeProperty('--sl-input-help-text-color');
        };
        filenameInput.addEventListener('sl-input', () => {
            if (filenameInput.value.trim()) clearFilenameWarning();
        });

        let paeTimer = null;
        paeInput.addEventListener('sl-input', () => {
            clearTimeout(paeTimer);
            if (!paeInput.value.trim()) {
                resetResult();
                return;
            }
            paeTimer = setTimeout(() => processSource('pae', paeInput.value, null), 400);
        });

        saveButton.addEventListener('click', async () => {
            if (!mei) return;
            if (!filenameInput.value.trim()) {
                filenameInput.helpText = this._t('Please enter a file name.', 'Bitte einen Dateinamen eingeben.');
                filenameInput.style.setProperty('--sl-input-help-text-color', 'var(--sl-color-warning-700)');
                filenameInput.focus();
                return;
            }
            saveButton.loading = true;
            try {
                const filename = await getUniqueIncipitFilename(repositoryPath, sanitizeIncipitFilename(filenameInput.value));
                await saveIncipitFile(repositoryPath, filename, mei);
                const indexEntry = buildIncipitIndexEntry(iri, filename, mei);
                await updateIncipitIndex(repositoryPath, [indexEntry]);

                // Offer the new incipit in the form and select it in the field it was uploaded for
                await this._applyQuickAddIndex({ entity_iri: iri, sourceEditor, sourceForm }, indexEntry);

                this._notifyIncipitFilesChanged();
                this._toast('success', `${this._t('Incipit uploaded', 'Incipit hochgeladen')}: ${INCIPITS_FOLDER}/${filename}`);
                dialog.hide();
            } catch (err) {
                console.error('Incipit upload failed:', err);
                error.textContent = `${this._t('Upload failed', 'Upload fehlgeschlagen')}: ${err.message ?? err}`;
            } finally {
                saveButton.loading = false;
            }
        });

        dialog.append(intro, sourceGroup, fileInput, paeInput, paeOutput, filenameInput, error, preview, cancelButton, saveButton);
        dialog.addEventListener('sl-after-hide', (event) => {
            // sl-after-hide of nested Shoelace elements bubbles up to the dialog
            if (event.target !== dialog) return;
            clearTimeout(paeTimer);
            dialog.remove();
            closeQuickAdd();
        });
        document.body.append(dialog);
        dialog.show();
    }

    _generate_entity_id() {
        let array = new Uint32Array(1);
        self.crypto.getRandomValues(array);

        return array[0];
    }

    _getWorkDataCollectionIri(config) {
        const domain = getProjectDomain(config);
        return `${domain}dataCollections/works`;
    }

    _getManifestationDataCollectionIri(config) {
        const domain = getProjectDomain(config);
        return `${domain}dataCollections/manifestations`;
    }

    _isWorkEntityType(entity_type) {
        const definition = this.entity_type_definitions?.find(def => def.type === entity_type);
        return definition?.folder_name === 'works';
    }

    _isManifestationEntityType(entity_type) {
        const definition = this.entity_type_definitions?.find(def => def.type === entity_type);
        return definition?.folder_name === 'manifestations';
    }

    // Guarantees every Work references the repository's singleton "main" DataCollection
    // via melod:memberOfDataCollection, without requiring the user to assign it manually.
    _ensureWorkDataCollectionMembership(entity_to_edit, workCollectionIri) {
        if (!this._isWorkEntityType(entity_to_edit.entity_type)) {
            return;
        }

        if (entity_to_edit.contents.includes(workCollectionIri)) {
            return;
        }

        const subject = entity_to_edit.entity_iri;
        entity_to_edit.contents =
            `${entity_to_edit.contents}\n<${subject}> <https://lod.academy/melod/vocab/ontology#memberOfDataCollection> <${workCollectionIri}> .\n`;
        entity_to_edit._hasUnsavedChanges = true;
    }

    _ensureManifestationDataCollectionMembership(entity_to_edit, manifestationCollectionIri) {
        if (!this._isManifestationEntityType(entity_to_edit.entity_type)) {
            return;
        }

        if (entity_to_edit.contents.includes(manifestationCollectionIri)) {
            return;
        }

        const subject = entity_to_edit.entity_iri;
        entity_to_edit.contents =
            `${entity_to_edit.contents}\n<${subject}> <https://lod.academy/melod/vocab/ontology#memberOfDataCollection> <${manifestationCollectionIri}> .\n`;
        this._hasUnsavedChanges = true;
    }

    _get_shacl_file_location() {
        let entity_type = this.entity_to_edit.entity_type;
        let variant = this._getVariantDefinition(entity_type, this.entity_to_edit.form_variant);
        if (variant) {
            return variant.shacl_file_location;
        }

        let shacl_file_location = this.entity_type_definitions
            .filter(definition => definition.type === entity_type)[0].shacl_file_location;

        return shacl_file_location;
    }

    async _getRepoConfig() {
        // Return cached config if available
        if (this._cachedConfig && this._cachedConfig != null) {
            return this._cachedConfig;
        }

        try {
            const filesystem = filesystemService.getInstance();
            
            if (!this._selected_repository_path) {
                throw new Error('No repository selected');
            }
            
            const configPath = `${this._selected_repository_path}/configuration/config.json`;
            console.log('Reading config from:', configPath);
            
            const configContent = await filesystem.read_file(this._selected_repository_path, 'configuration/config.json');
            
            if (!configContent || configContent.trim() === '') {
                throw new Error('Config file is empty');
            }
            
            const config = JSON.parse(configContent);
            
            // Cache the successful config
            this._cachedConfig = config;
            return config;
        } catch (error) {
            console.error('Failed to read repository config:', error);
            
            // Only show alert if we haven't cached a config yet
            if (!this._cachedConfig) {
                const alert = document.createElement('sl-alert');
                alert.variant = 'warning';
                alert.closable = true;
                alert.duration = 6000;
                alert.innerHTML = `
                    <sl-icon slot="icon" name="exclamation-triangle"></sl-icon>
                    <span lang="en">Using default configuration: ${error.message}</span>
                    <span lang="de">Verwende Standardkonfiguration: ${error.message}</span>
                `;
                document.body.append(alert);
                alert.toast();
                
                // Cache the default config
                this._cachedConfig = {
                    datasetBaseUrl: 'https://adwmainz.pages.gitlab.rlp.net/nfdi4culture/cdmd/project_templates/mermeid-template/datasets/',
                    projectDomain: 'urn:uuid:'
                };
                this._selected_repository_path = 'default'
            }
            
            return this._cachedConfig;
        }
    }
}

window.customElements.define("adwlm-entity-editor", ADWLMEntityEditor);