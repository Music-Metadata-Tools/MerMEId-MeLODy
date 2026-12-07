import { LitElement, html, css } from "https://cdn.jsdelivr.net/npm/lit/+esm";
import "./entity-types-dialog/index.js";
import { filesystemService } from "../services/filesystem-service.js";
import init_oxigraph, * as oxigraph from "#oxigraph";
await init_oxigraph();

const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
const MELOD = "https://lod.academy/melod/vocab/ontology#";
const CIDOC = "http://www.cidoc-crm.org/cidoc-crm/";
const LRMOO = "http://iflastandards.info/ns/lrm/lrmoo/";
const SKOS_PREF_LABEL = "http://www.w3.org/2004/02/skos/core#prefLabel";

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
            max-width: 600px;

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
                "detail": { datasetBaseUrl: this._cachedConfig.datasetBaseUrl , projectDomain: this._cachedConfig.projectDomain },
                "bubbles": true,
                "composed": true,
            }));
        }
        }
    }

    _initPreviewLinkHandling() {
        document.addEventListener("click", async (event) => {

            const path = event.composedPath();

            const link = path.find(el => 
                el instanceof HTMLAnchorElement && el.classList.contains("uuid")
            );

            if (!link) return;

            event.preventDefault();

            const href = link.getAttribute("href");

            if (!href) return;

            // dein # Fix
            const clean = href.replace(/^#?urn:uuid:/, "");

            await this._openSidePanel(clean);
        });
    }

    async _openSidePanel(relativePath) {
        try {
            const filesystem = filesystemService.getInstance();

            const ttl = await filesystem.read_file(
                this._selected_repository_path,
                `${relativePath}.ttl`
            );

            const subject = `urn:uuid:${relativePath}`;
            let entity_type = this._detectEntityType(relativePath);
            const form_variant = this._detectFormVariant(entity_type, subject, ttl);
            const shapeUrl = await this._getShapeForPath(entity_type, form_variant);

            this._sidePanelEntity = {
                values: ttl,
                subject,
                shapesUrl: shapeUrl,
                entity_type,
                form_variant
            };

            this._sidePanelOpen = true;

        } catch (err) {
            console.error("SidePanel load error:", err);
        }
    }

    _closeSidePanel() {
        this._sidePanelOpen = false;
        this._sidePanelEntity = null;
    }

    // Form variant (melod_ui:EntityVariant) of an entity type, or null
    _getVariantDefinition(entity_type, variant_type) {
        if (!variant_type) return null;
        return this.entity_type_definitions
            ?.find(definition => definition.type === entity_type)
            ?.variants?.find(variant => variant.type === variant_type) ?? null;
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

        const path = this._sidePanelEntity.subject.replace("urn:uuid:", "");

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

    // Add new helper method to handle entity loading
    async _loadNewEntity(entity_to_edit) {
        let editor = this.renderRoot.querySelector("shacl-form");
        let shacl_renderer = document.querySelector("section#renderer sl-tab-group sl-tab-panel[name = 'html-output'] fieldset shacl-form");
        let shacl_file_location = this._get_shacl_file_location();
        // Reset unsaved changes state when loading new file
        // (a new manuscript with its prepared item counts as unsaved)
        this._hasUnsavedChanges = Boolean(entity_to_edit.pending_linked_item);
        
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
        
        // Listen for repository selection events
        document.addEventListener('adwlm-filesystem-manager:repository-selected', async (event) => {
            this._selected_repository_path = event.detail.repositoryPath;
            // Clear cached config when repository changes
            // Reset cache
            this._cachedConfig = null;
            const config = await this._getRepoConfig();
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
                                    ?disabled="${!this.entity_to_edit}">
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
                                    <h2>
                                        ${this._getEntityName(this.entity_to_edit.entity_type)}
                                    </h2>
                                    <div class="iri-container">
                                        <sl-button id="copy-iri" variant="neutral" size="small" title="Copy entity IRI">
                                            ${this.entity_to_edit.entity_iri}
                                            <sl-icon name="clipboard" slot="suffix"></sl-icon>
                                        </sl-button>
                                    </div>
                                </div>
                            ` : ''}
                        </div>
                        <div class="form-container">
                            <shacl-form lang=${this.ui_language} data-shapes-url="" data-values-subject="" data-shape-subject="" data-collapse="close"></shacl-form>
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
                            ${this._getEntityName(this._sidePanelEntity?.entity_type) || 'Linked Entity'}
                        </span>

                        <div style="display:flex; gap:0.3rem;">
                            <sl-button size="small" @click=${this._openInEditor}>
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
                    </div>

                </div>

            </div>

            <adwlm-entity-types-dialog data-ui-language=${this.ui_language}></adwlm-entity-types-dialog>
        `;
    }

    // Add this helper method to the class
    _getEntityName(entity_type) {
        if (!this.entity_type_definitions) return '';
        const definition = this.entity_type_definitions.find(def => def.type === entity_type);
        return definition ? definition.name : '';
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
                        // Reset the form to the last saved state
                        editor.dataset.values = this.entity_to_edit.contents;
                        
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
            if (variant?.creates_linked_item) {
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
            await this._openSidePanel(event.detail.relativePath);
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
        const domain = config?.projectDomain ?? 'urn:uuid:';
        const entity_id_prefix = config?.IDprefix?.[entity_folder_name] || '';
        const entity_id = this._generate_entity_id();

        return {
            entity_path: `${entity_folder_name}/${entity_id_prefix}${entity_id}.ttl`,
            entity_iri: `${domain}${entity_folder_name}/${entity_id_prefix}${entity_id}`,
        };
    }

    // Blob URL of a shapes file with all index files of the repository appended
    // (they provide the options of sh:class selects); the plain file if they cannot be read
    async _buildShapesUrl(shacl_file_location) {
        try {
            const shaclContent = await fetch(shacl_file_location).then(res => res.text());
            const indexFiles = await filesystemService.getInstance().read_directory_files(
                this._selected_repository_path,
                'indexes'
            );
            const combinedIndexContent = Object.values(indexFiles).join('\n');
            const blob = new Blob([shaclContent + '\n' + combinedIndexContent], { type: 'text/turtle' });
            return URL.createObjectURL(blob);
        } catch (error) {
            console.error('Failed to append indexes to SHACL file:', error);
            return shacl_file_location;
        }
    }

    // Reads label, repository and shelfmark from the serialized preselection form
    _readPreselection(turtle, subject_iri) {
        let store;
        try {
            store = loadTurtle(turtle);
            return {
                label: objectValues(store, subject_iri, RDFS_LABEL)[0]?.trim() ?? "",
                institution_iri: objectValues(store, subject_iri, `${CIDOC}P50_has_current_keeper`)[0] ?? null,
                shelfmark: objectValues(store, subject_iri, `${MELOD}hasShelfmark`)[0]?.trim() ?? "",
            };
        } catch (error) {
            console.error("Failed to read preselection:", error);
            return { label: "", institution_iri: null, shelfmark: "" };
        } finally {
            store?.free?.();
        }
    }

    // Siglum of an institution: melod:hasSiglum, else melod:hasAbbreviation, else its index label
    async _getInstitutionSiglum(institution_iri) {
        if (!institution_iri) return "";
        if (!this._siglumCache) this._siglumCache = new Map();
        if (this._siglumCache.has(institution_iri)) return this._siglumCache.get(institution_iri);

        const filesystem = filesystemService.getInstance();
        const config = await this._getRepoConfig().catch(() => null);
        const domain = config?.projectDomain ?? 'urn:uuid:';
        const relative_path = institution_iri.startsWith(domain)
            ? institution_iri.slice(domain.length)
            : institution_iri.split('/').slice(-2).join('/');

        let siglum = "";
        let store;
        try {
            const turtle = await filesystem.read_file(this._selected_repository_path, `${relative_path}.ttl`);
            store = loadTurtle(turtle);
            siglum = objectValues(store, institution_iri, `${MELOD}hasSiglum`)[0]
                ?? objectValues(store, institution_iri, `${MELOD}hasAbbreviation`)[0]
                ?? "";
        } catch (error) {
            console.warn("Could not read institution file for siglum:", institution_iri, error);
        } finally {
            store?.free?.();
        }

        if (!siglum) {
            // fall back to the label in indexes/institutions.ttl ("<siglum> (<name>)")
            let index_store;
            try {
                const index = await filesystem.read_file(this._selected_repository_path, 'indexes/institutions.ttl');
                index_store = loadTurtle(index);
                siglum = objectValues(index_store, institution_iri, SKOS_PREF_LABEL)[0] ?? "";
            } catch (error) {
                console.warn("Could not read institutions index:", error);
            } finally {
                index_store?.free?.();
            }
        }

        siglum = siglum.trim();
        this._siglumCache.set(institution_iri, siglum);
        return siglum;
    }

    // Title from melod_ui:title_pattern, e.g. "{label}: {siglum} {shelfmark}";
    // separators next to empty values are dropped
    _buildTitle(pattern, values) {
        let title = (pattern || "{label}: {siglum} {shelfmark}")
            .replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");

        return title
            .replace(/\s+/g, " ")
            .replace(/\s+([:,;])/g, "$1")
            .replace(/^[\s:,;]+|[\s:,;]+$/g, "")
            .trim();
    }

    /**
     * Shows the preselection form of a variant (e.g. manuscript) with a preview of the title.
     * Resolves to { label, institution_iri, shelfmark, siglum, title }, or null when cancelled.
     */
    async _showPreselectionDialog(variant) {
        await Promise.all([
            customElements.whenDefined('sl-dialog'),
            customElements.whenDefined('shacl-form'),
        ]);

        const shapesUrl = await this._buildShapesUrl(variant.preselection_shacl_file_location);
        const subject_iri = 'urn:uuid:preselection';
        const de = this.ui_language === "de";

        return new Promise((resolve) => {
            let result = null;

            const dialog = document.createElement('sl-dialog');
            dialog.label = de ? `Neue ${variant.name}` : `New ${variant.name}`;
            dialog.style.setProperty('--width', '50vw');

            const form = document.createElement('shacl-form');
            form.style.maxHeight = '60vh';
            form.style.overflow = 'auto';
            form.setAttribute('data-language', this.ui_language);
            form.dataset.shapesUrl = shapesUrl;
            form.dataset.valuesSubject = subject_iri;
            form.dataset.values = `<${subject_iri}> a <${MELOD}ManuscriptPreselection> .\n`;

            const preview = document.createElement('p');
            preview.style.marginTop = '1rem';
            const previewLabel = document.createElement('strong');
            previewLabel.textContent = de ? 'Titel: ' : 'Title: ';
            const previewValue = document.createElement('span');
            preview.append(previewLabel, previewValue);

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
            let updateCounter = 0;
            form.addEventListener('change', async (ev) => {
                const counter = ++updateCounter;
                const values = this._readPreselection(form.serialize(), subject_iri);
                const siglum = await this._getInstitutionSiglum(values.institution_iri);
                if (counter !== updateCounter) return; // a newer change is being handled

                const title = this._buildTitle(variant.title_pattern, { ...values, siglum });
                current = { ...values, siglum, title };
                previewValue.textContent = title;
                createButton.disabled = !ev.detail?.valid || !title;
            });

            createButton.addEventListener('click', () => {
                result = current;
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
     * Sets the preselected title on the new manifestation and prepares its item
     * (saved together with the manifestation, see _saveLinkedItem).
     */
    async _addLinkedItem(entity_to_edit, variant, preselection) {
        const item_variant_type = variant.creates_linked_item;
        const item_type_definition = this.entity_type_definitions
            .find(definition => definition.variants?.some(item_variant => item_variant.type === item_variant_type))
            ?? this.entity_type_definitions.find(definition => definition.type === `${MELOD}Item`);
        if (!item_type_definition) {
            console.warn("No entity type found for linked item variant:", item_variant_type);
            return;
        }

        const manifestation_iri = entity_to_edit.entity_iri;
        const title = turtleLiteral(preselection.title);

        entity_to_edit.contents +=
            `<${manifestation_iri}> <${MELOD}hasTitle> [ a <${MELOD}Title> ; <${RDFS_LABEL}> ${title} ] .\n`;

        const { entity_iri: item_iri, entity_path: item_path } = await this._mintEntity(item_type_definition.folder_name);
        const item_types = [item_type_definition.type];
        if (item_type_definition.variants?.some(item_variant => item_variant.type === item_variant_type)) {
            item_types.push(item_variant_type);
        }

        let item_contents = `<${item_iri}> a ${item_types.map(type => `<${type}>`).join(", ")} ;\n`
            + `    <${RDFS_LABEL}> ${title} ;\n`;
        if (preselection.institution_iri) {
            item_contents += `    <${CIDOC}P50_has_current_keeper> <${preselection.institution_iri}> ;\n`;
        }
        if (preselection.shelfmark) {
            item_contents += `    <${MELOD}hasShelfmark> ${turtleLiteral(preselection.shelfmark)} ;\n`;
        }
        item_contents += `    <${LRMOO}R7_exemplifies> <${manifestation_iri}> .\n`;

        entity_to_edit.pending_linked_item = {
            entity_iri: item_iri,
            path: item_path,
            rdf_contents: item_contents,
        };
    }

    // Saves the item prepared by _addLinkedItem, after the manifestation (saves are queued)
    _saveLinkedItem(entity_to_edit) {
        const item = entity_to_edit?.pending_linked_item;
        if (!item) return;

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

        entity_to_edit.pending_linked_item = null;
    }

    // Keeps the rdf:type of the form variant, in case the form drops it on serializing
    _ensureVariantType(rdf_output) {
        const variant_type = this.entity_to_edit?.form_variant;
        if (!variant_type || !this._getVariantDefinition(this.entity_to_edit.entity_type, variant_type)) {
            return rdf_output;
        }

        const entity_iri = this.entity_to_edit.entity_iri;
        let has_type = false;
        let store;
        try {
            store = loadTurtle(rdf_output);
            has_type = objectValues(store, entity_iri, RDF_TYPE).includes(variant_type);
        } catch (error) {
            console.warn("Could not check variant type:", error);
        } finally {
            store?.free?.();
        }

        return has_type ? rdf_output : `${rdf_output}\n<${entity_iri}> a <${variant_type}> .\n`;
    }

    _generate_entity_id() {
        let array = new Uint32Array(1);
        self.crypto.getRandomValues(array);

        return array[0];
    }

    _getWorkDataCollectionIri(config) {
        const domain = config?.projectDomain ?? 'urn:uuid:';
        return `${domain}dataCollections/works`;
    }

    _getManifestationDataCollectionIri(config) {
        const domain = config?.projectDomain ?? 'urn:uuid:';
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