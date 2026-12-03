import sys
import json
from pathlib import Path
from lxml import etree
from rdflib import Graph, Namespace, URIRef, Literal, RDF
from rdflib.namespace import SKOS, RDFS

def default_base_url():
    try:
        config = json.loads(Path("configuration/config.json").read_text(encoding="utf-8"))
        return f"{config.get('projectDomain', 'urn:uuid:')}incipits/"
    except (OSError, ValueError):
        return "urn:uuid:incipits/"

MELOD  = Namespace("https://lod.academy/melod/vocab/ontology#")
SCHEMA = Namespace("https://schema.org/")

MEI_NS  = {"mei": "http://www.music-encoding.org/ns/mei"}
BASE_URL = default_base_url()
SRC_DIR  = Path("incipits")
OUT_FILE = Path("indexes/incipits.ttl")

XP_SAMEAS = "//mei:score/@sameas"
SEPARATOR     = " – "
XP_EXPR_TITLE = "//mei:expression/mei:title"
XP_WORK_TITLE = "//mei:work/mei:title"
XP_INCIP_TEXT = "//mei:incip/mei:incipText"
XP_INCIP_CODE = "//mei:incip/mei:incipCode"
# ------------------------------------------------------------

def text_of(tree, xpath):
    nodes = tree.xpath(xpath, namespaces=MEI_NS)
    if not nodes:
        return None
    n = nodes[0]
    t = n if isinstance(n, str) else "".join(n.itertext())
    t = " ".join(t.split())
    return t or None

g = Graph()
for p, ns in [("melod", MELOD), ("skos", SKOS), ("schema", SCHEMA), ("rdfs", RDFS)]:
    g.bind(p, ns)

count = 0
for f in sorted(SRC_DIR.glob("*.xml")):
    try:
        tree = etree.parse(str(f))
    except Exception as e:
        print(f"Warning: {f.name} not readable: {e}", file=sys.stderr)
        continue

    file_url = f.name
    sameas = text_of(tree, XP_SAMEAS)
    if sameas:
        iri = URIRef(sameas.split()[0])
    else:
        print(f"Warning: {f.name} without score/@sameas, file URL as IRI", file=sys.stderr)
        iri = URIRef(BASE_URL + f.name)

    work  = text_of(tree, XP_WORK_TITLE)
    expr  = text_of(tree, XP_EXPR_TITLE)
    incip = text_of(tree, XP_INCIP_TEXT)
    code = text_of(tree, XP_INCIP_CODE)

    parts = [p for p in (work, expr, f"('{incip}')" if incip else None) if p]

    g.add((iri, RDF.type, MELOD.IncipitEntity))
    g.add((iri, SKOS.prefLabel, Literal(file_url)))
    if parts:
        g.add((iri, SKOS.broader, Literal(SEPARATOR.join(parts))))
    if code:
        g.add((iri, SKOS.broader, Literal(code)))
    count += 1

g.serialize(destination=OUT_FILE, format="turtle")
print(f"Wrote {count} incipits to {OUT_FILE}")