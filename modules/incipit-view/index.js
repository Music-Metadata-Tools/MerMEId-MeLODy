import { LitElement, html, css } from "https://cdn.jsdelivr.net/npm/lit/+esm";
import { unsafeHTML } from "https://cdn.jsdelivr.net/npm/lit/directives/unsafe-html.js/+esm";
import { parseIncipitMetadata, renderMei } from "../services/incipit-service.js";

// Read-only view of an incipit (MEI file). The metadata in meiHead is a copy of the data
// edited in the linked expression and not editable in the mei file.
class ADWLMIncipitView extends LitElement {
    static properties = {
        ui_language: { type: String, attribute: "data-ui-language", reflect: true },
        mode: { type: String, reflect: true },
        mei: { type: String },
        filename: { type: String },
        iri: { type: String },
        // undefined: still looking it up, null: no expression links this incipit
        linkedExpression: { type: Object },
        busy: { type: Boolean },
        _svg: { state: true },
        _error: { state: true },
        _zoomSvg: { state: true },
        _zoomError: { state: true },
    };

    static styles = css`
        :host {
            display: block;
        }

        :host([hidden]) {
            display: none;
        }

        :host([data-ui-language="de"]) [lang="en"] {
            display: none;
        }

        :host(:not([data-ui-language="de"])) [lang="de"] {
            display: none;
        }

        .card {
            border: 1px solid var(--sl-color-neutral-200);
            border-radius: var(--sl-border-radius-medium);
            background-color: var(--sl-color-neutral-0);
            padding: 1rem;
            margin-bottom: 1rem;
        }

        .card-header {
            display: flex;
            align-items: center;
            gap: 0.5rem;
            font-weight: var(--sl-font-weight-semibold);
            margin-bottom: 0.25rem;
        }

        .hint {
            color: var(--sl-color-neutral-600);
            font-size: var(--sl-font-size-small);
            margin-bottom: 0.75rem;
        }

        dl {
            display: grid;
            grid-template-columns: max-content 1fr;
            gap: 0.35rem 1rem;
            margin: 0 0 0.75rem 0;
        }

        dt {
            color: var(--sl-color-neutral-600);
        }

        dd {
            margin: 0;
        }

        dd.pae {
            font-family: var(--sl-font-mono);
            font-size: var(--sl-font-size-x-small);
            overflow-wrap: anywhere;
        }

        .lang {
            color: var(--sl-color-neutral-500);
            font-size: var(--sl-font-size-x-small);
            margin-left: 0.25rem;
        }

        .empty {
            color: var(--sl-color-neutral-500);
            font-style: italic;
        }

        .filename {
            font-family: var(--sl-font-mono);
            font-size: var(--sl-font-size-small);
            word-break: break-all;
            margin-bottom: 0.75rem;
        }

        .actions {
            display: flex;
            flex-wrap: wrap;
            gap: 0.5rem;
        }

        .score {
            background-color: white;
            padding: 0.5rem 0;
        }

        .score svg {
            width: 100%;
            height: auto;
        }

        .score.zoomable {
            cursor: zoom-in;
            border-radius: var(--sl-border-radius-medium);
        }

        .score.zoomable:hover,
        .score.zoomable:focus-visible {
            outline: 2px solid var(--sl-color-primary-300);
            outline-offset: 2px;
        }

        .zoom-hint {
            color: var(--sl-color-neutral-500);
            font-size: var(--sl-font-size-x-small);
            margin-top: 0.25rem;
        }

        sl-dialog::part(panel) {
            width: 90vw;
            max-width: 90vw;
        }

        .zoom-score {
            background-color: white;
            overflow: auto;
            max-height: 75vh;
        }

        .error {
            color: var(--sl-color-danger-600);
        }

        input[type="file"] {
            display: none;
        }
    `;

    constructor() {
        super();
        this.mode = "preview";
        this.ui_language = document.documentElement.lang || "en";
        this.mei = "";
        this.linkedExpression = undefined;
        this.busy = false;
        this._svg = null;
        this._error = null;
        this._zoomSvg = null;
        this._zoomError = null;
        this._renderToken = 0;
    }

    willUpdate(changed) {
        if ((changed.has("mei") || changed.has("mode")) && this.mode !== "editor") {
            this._renderScore();
        }
        if (changed.has("mei")) {
            // The zoomed notation is rendered again when the dialog is opened next time
            this._zoomSvg = null;
            this._zoomError = null;
        }
    }

    // Opens the notation enlarged in a dialog.
    async _openZoom() {
        const dialog = this.renderRoot.querySelector("sl-dialog.zoom");
        if (!dialog || !this.mei) return;
        dialog.show();

        if (this._zoomSvg) return;
        const mei = this.mei;
        try {
            const svg = await renderMei(mei, { scale: 80 });
            if (mei === this.mei) this._zoomSvg = svg;
        } catch (error) {
            console.error("Incipit zoom render error:", error);
            if (mei === this.mei) this._zoomError = error.message ?? String(error);
        }
    }

    _onScoreKeydown(event) {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            this._openZoom();
        }
    }

    _renderZoomDialog() {
        return html`
            <sl-dialog class="zoom" label=${this.filename || "Notation"}>
                ${this._zoomError
                    ? html`<div class="error">${this._zoomError}</div>`
                    : this._zoomSvg
                        ? html`<div class="zoom-score">${unsafeHTML(this._zoomSvg)}</div>`
                        : html`<sl-spinner></sl-spinner>`}
            </sl-dialog>
        `;
    }

    async _renderScore() {
        const token = ++this._renderToken;
        this._svg = null;
        this._error = null;
        if (!this.mei) return;

        try {
            const svg = await renderMei(this.mei);
            if (token === this._renderToken) this._svg = svg;
        } catch (error) {
            console.error("Incipit render error:", error);
            if (token === this._renderToken) this._error = error.message ?? String(error);
        }
    }

    _metadata() {
        try {
            return this.mei ? parseIncipitMetadata(this.mei) : null;
        } catch (error) {
            return null;
        }
    }

    _renderValues(values) {
        if (!values || values.length === 0) {
            return html`<span class="empty"><span lang="en">not specified</span><span lang="de">nicht angegeben</span></span>`;
        }
        return values.map((item, index) => html`
            ${index > 0 ? html`<br>` : ""}${item.value}${item.lang ? html`<span class="lang">@${item.lang}</span>` : ""}
        `);
    }

    _renderMetadata() {
        const metadata = this._metadata();
        return html`
            <dl>
                <dt><span lang="en">Work</span><span lang="de">Werk</span></dt>
                <dd>${this._renderValues(metadata?.workTitles)}</dd>
                <dt><span lang="en">Expression</span><span lang="de">Expression</span></dt>
                <dd>${this._renderValues(metadata?.expressionTitles)}</dd>
                <dt><span lang="en">Incipit text</span><span lang="de">Incipit-Text</span></dt>
                <dd>${this._renderValues(metadata?.incipitTexts)}</dd>
                ${metadata?.paeCode ? html`
                    <dt><span lang="en">PAE code</span><span lang="de">PAE-Code</span></dt>
                    <dd class="pae">${metadata.paeCode}</dd>
                ` : ""}
            </dl>
        `;
    }

    _renderScoreBlock() {
        if (this._error) return html`<div class="error">${this._error}</div>`;
        if (this._svg) {
            return html`
                <div class="score zoomable" role="button" tabindex="0"
                    title=${this.ui_language === "de" ? "Vergrößert anzeigen" : "Show enlarged"}
                    @click=${this._openZoom} @keydown=${this._onScoreKeydown}>
                    ${unsafeHTML(this._svg)}
                </div>
                ${this._renderZoomDialog()}
            `;
        }
        return this.mei ? html`<sl-spinner></sl-spinner>` : "";
    }

    _download() {
        if (!this.mei) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([this.mei], { type: "application/xml" }));
        link.download = this.filename || "incipit.xml";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 0);
    }

    _emit(name, detail = {}) {
        this.dispatchEvent(new CustomEvent(`adwlm-incipit-view:${name}`, { detail, bubbles: true, composed: true }));
    }

    _onReplaceFile(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) this._emit("replace", { file });
    }

    _renderEditor() {
        const lookingUp = this.linkedExpression === undefined;
        const noExpression = this.linkedExpression === null;

        return html`
            <div class="card">
                <div class="card-header">
                    <sl-icon name="lock"></sl-icon>
                    <span lang="en">Metadata</span><span lang="de">Metadaten</span>
                </div>
                <div class="hint">
                    <span lang="en">The metadata is maintained in the linked expression and copied into the MEI file when the expression is saved.</span>
                    <span lang="de">Die Metadaten werden in der verknüpften Expression gepflegt und beim Speichern der Expression in die MEI-Datei übernommen.</span>
                </div>
                <sl-button size="small" variant="primary" ?disabled=${lookingUp || noExpression || this.busy}
                    ?loading=${lookingUp} @click=${() => this._emit("open-expression")}>
                    <sl-icon name="pencil-square" slot="prefix"></sl-icon>
                    <span lang="en">Edit in Expression</span><span lang="de">In Expression bearbeiten</span>
                </sl-button>
                ${noExpression ? html`
                    <div class="hint" style="margin: 0.5rem 0 0 0;">
                        <span lang="en">No expression links this incipit yet.</span>
                        <span lang="de">Noch keine Expression verknüpft dieses Incipit.</span>
                    </div>
                ` : ""}
            </div>

            <div class="card">
                <div class="card-header">
                    <sl-icon name="file-earmark-music"></sl-icon>
                    <span lang="en">MEI file</span><span lang="de">MEI-Datei</span>
                </div>
                <div class="filename">${this.filename}</div>
                <div class="actions">
                    <sl-button size="small" ?loading=${this.busy} ?disabled=${this.busy}
                        @click=${() => this.renderRoot.querySelector("input[type=file]")?.click()}>
                        <sl-icon name="upload" slot="prefix"></sl-icon>
                        <span lang="en">Replace file (MEI/PAE)</span><span lang="de">Datei ersetzen (MEI/PAE)</span>
                    </sl-button>
                    <sl-button size="small" ?disabled=${!this.mei} @click=${this._download}>
                        <sl-icon name="download" slot="prefix"></sl-icon>
                        <span lang="en">Download</span><span lang="de">Herunterladen</span>
                    </sl-button>
                    <input type="file" accept=".xml,.mei,.txt,application/xml,text/xml,text/plain" @change=${this._onReplaceFile}>
                </div>
            </div>
        `;
    }

    render() {
        if (this.mode === "editor") {
            return this._renderEditor();
        }
        return html`
            ${this.mode === "panel" && this.filename ? html`<div class="filename">${this.filename}</div>` : ""}
            ${this._renderMetadata()}
            ${this._renderScoreBlock()}
        `;
    }
}

customElements.define("adwlm-incipit-view", ADWLMIncipitView);
