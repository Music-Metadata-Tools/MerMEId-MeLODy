import { LitElement, html, css } from "https://cdn.jsdelivr.net/npm/lit/+esm";

const styles =
    css`
        sl-dialog {
            --width: 30vw;
        }

        :host([data-ui-language="de"]) [lang="en"] {
            display: none;
        }

        :host(:not([data-ui-language="de"])) [lang="de"] {
            display: none;
        }
`;

export default class ADWLMEntityTypesDialog extends LitElement {
    static properties = {
        ui_language: {
            type: String,
            attribute: "data-ui-language",
            reflect: true,
        },
        entity_name_tree_items: {
            type: Object,
        },
    };

    static styles = styles;

    constructor() {
        super();

        this.ui_language = document.documentElement.lang || "en";

        this.init();
    }

    _getDialogLabel() {
        return this.ui_language === "de" ? "Neue Entität" : "New entity";
    }

    render() {
        return html`
            <sl-dialog id="entity-type-dialog" label=${this._getDialogLabel()}>
                <sl-tree>${this.entity_name_tree_items}</sl-tree>
                <sl-button id="add-entity" slot="footer" variant="primary"><span lang="en">Create</span><span lang="de">Erstellen</span></sl-button>
            </sl-dialog>
        `;
    }

    firstUpdated() {
        let render_root = this.renderRoot;

        let entity_types_dialog = render_root.querySelector("sl-dialog");

        render_root.addEventListener("sl-focus", async (event) => {
            let target = event.target;
            // the blur is needed, as the action is repeated every time the browser tab regains focus
            if (target.matches("sl-button")) {
                target.blur();
            }

            if (target.matches("sl-button#add-entity")) {
                let entity_names_tree = render_root.querySelector("sl-tree");
                let selected_entry = entity_names_tree.querySelector("sl-tree-item[selected]");
                if (!selected_entry) {
                    return;
                }

                // an entity type with form variants has to be created through one of them
                if (selected_entry.hasAttribute("data-has-variants")) {
                    selected_entry.expanded = true;
                    this._showVariantHint();
                    return;
                }

                let entity_type = selected_entry.dataset.entityType;
                let variant = selected_entry.dataset.variant ?? null;

                this.dispatchEvent(new CustomEvent("adwlm-entity-types-dialog:entity-to-add", {
                    "detail": { type: entity_type, variant },
                    "bubbles": true,
                    "composed": true,
                }));

                entity_types_dialog.hide();
            }
        });
    }

    _showVariantHint() {
        const alert = document.createElement('sl-alert');
        alert.variant = 'primary';
        alert.closable = true;
        alert.duration = 4000;
        alert.innerHTML = this.ui_language === "de"
            ? `<sl-icon slot="icon" name="info-circle"></sl-icon>Bitte eine Variante auswählen.`
            : `<sl-icon slot="icon" name="info-circle"></sl-icon>Please choose a variant.`;
        document.body.append(alert);
        alert.toast();
    }

    init() { }

    show() {
        this.renderRoot.querySelector("sl-dialog").show();
    }

    hide() {
        this.renderRoot.querySelector("sl-dialog").hide();
        this.reset();
    }
}

window.customElements.define("adwlm-entity-types-dialog", ADWLMEntityTypesDialog);
