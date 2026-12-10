// files in a repository that are tracked entity files and can be shared (pushed).

// Incipits in the repository's incipits folder
export const INCIPITS_FOLDER = "incipits";

// File extensions of incipit MEI files
export const INCIPIT_FILE_EXTENSIONS = [".xml", ".mei"];

// e.g. "incipits/tt_74_expression_3_score_1.xml" or "incipits/incipit.mei"
export function isIncipitFilePath(path) {
    return typeof path === "string"
        && path.startsWith(`${INCIPITS_FOLDER}/`)
        && INCIPIT_FILE_EXTENSIONS.some(extension => path.toLowerCase().endsWith(extension));
}

// Entity files: RDF files in an entity folder (e.g. "persons/123.ttl") and incipit MEI files.
export function isTrackedFilePath(path) {
    return typeof path === "string" && path.includes("/") && (path.endsWith(".ttl") || isIncipitFilePath(path));
}
