#!/usr/bin/env python3
"""Valida un paquete de especificación spec-proyecto y calcula su trazabilidad.

Uso:
    python validate_spec.py <ruta-repo> [--carpeta docs/spec] [--matriz] [--json] [--estricto]

Comprueba:
  ERRORES  documentos obligatorios, IDs definidos dos veces, referencias a IDs inexistentes,
           dependencias circulares entre tareas.
  AVISOS   frontmatter, plantillas sin rellenar, valores de campos no válidos, RF sin historia
           o sin tareas, HU sin criterios Dado/Cuando/Entonces, tareas incompletas.
  INFO     recuento por tipo, progreso del plan, siguiente tarea, preguntas abiertas.

--matriz   escribe <carpeta>/trazabilidad.md (RF → HU → UI/API → T y estado).
--json     imprime el resultado en JSON (para dashboards, n8n, bots...).
--estricto devuelve código 1 también si hay avisos.
Código de salida: 0 sin errores, 1 con errores (o avisos con --estricto), 2 si no existe la carpeta.
Solo usa la biblioteca estándar de Python 3.8+.
"""
import argparse
import datetime
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ID_PATTERN = r"(?:OBJ|RNF|RF|HU|RN|UI|API|ADR|T|Q)-\d{3}"
ID_RE = re.compile(r"(?<![A-Za-z0-9_])(" + ID_PATTERN + r")(?!\d)")
DEF_RE = re.compile(r"^(#{1,4})\s+(" + ID_PATTERN + r")(?!\d)\s*[·:\-–—]?\s*(.*)$")
HEADING_RE = re.compile(r"^(#{1,6})\s+")
FIELD_RE = re.compile(r"^\s*[-*]\s+([^:]{2,30}?)\s*:\s*(.*)$")
FENCE_RE = re.compile(r"^\s*(```|~~~)")

REQUIRED_DOCS = [
    "README.md", "00-vision.md", "01-funcional.md", "02-no-funcional.md", "03-arquitectura.md",
    "04-modelo-datos.md", "05-api.md", "06-ui-ux.md", "07-calidad.md", "08-plan.md",
    "preguntas-abiertas.md", "glosario.md", "CHANGELOG.md",
]
GENERATED = {"trazabilidad.md"}
FRONT_KEYS = ["doc", "titulo", "proyecto", "version", "estado", "actualizado"]
DOC_STATES = {"borrador", "en revisión", "en revision", "aprobado", "no aplica"}
PRIORITIES = {"must", "should", "could", "won't", "wont"}
STATES = {
    "T": {"pendiente", "en curso", "hecha", "bloqueada", "descartada"},
    "Q": {"abierta", "resuelta"},
    "ADR": {"propuesta", "aceptada", "sustituida", "rechazada"},
    "_default": {"propuesto", "aprobado", "descartado"},
}
PLACEHOLDERS = [("[COMPLETAR", "[COMPLETAR]"), ("{{", "{{...}}"), ("<!-- guía", "comentario de guía")]
NONE_VALUES = {"", "—", "-", "–", "ninguna", "ninguno", "n/a", "no aplica"}


def prefix(id_: str) -> str:
    return id_.rsplit("-", 1)[0]


def parse_frontmatter(lines):
    if not lines or lines[0].strip() != "---":
        return None, 0
    fm = {}
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            return fm, i + 1
        if ":" in lines[i]:
            k, v = lines[i].split(":", 1)
            fm[k.strip().lower()] = v.strip()
    return None, 0


class Spec:
    def __init__(self, root: Path):
        self.root = root
        self.files = []
        self.defs = {}               # id -> dict
        self.dup_defs = defaultdict(list)
        self.refs = defaultdict(list)  # id -> [(file, line)]
        self.frontmatter = {}
        self.placeholders = {}
        self.errors, self.warnings = [], []

    def rel(self, p: Path) -> str:
        return p.relative_to(self.root).as_posix()

    def scan(self):
        for p in sorted(self.root.rglob("*.md")):
            parts = p.relative_to(self.root).parts
            if any(part.startswith("_") for part in parts) or p.name in GENERATED:
                continue
            self.files.append(p)
            self.parse_file(p)

    def parse_file(self, p: Path):
        rel = self.rel(p)
        text = p.read_text(encoding="utf-8")
        lines = text.splitlines()
        fm, start = parse_frontmatter(lines)
        self.frontmatter[rel] = fm
        estado_doc = (fm or {}).get("estado", "").lower()
        if estado_doc != "no aplica":
            counts = {label: text.count(token) for token, label in PLACEHOLDERS if text.count(token)}
            if counts:
                self.placeholders[rel] = counts

        in_fence = False
        current = None  # (id, level)
        for n, line in enumerate(lines[start:], start=start + 1):
            if FENCE_RE.match(line):
                in_fence = not in_fence
            m = None if in_fence else DEF_RE.match(line)
            h = None if in_fence else HEADING_RE.match(line)
            if m:
                level, id_, title = len(m.group(1)), m.group(2), m.group(3).strip()
                entry = {"id": id_, "tipo": prefix(id_), "titulo": title, "archivo": rel, "linea": n,
                         "campos": {}, "texto": [], "orden": len(self.defs) + len(self.dup_defs)}
                if id_ in self.defs:
                    self.dup_defs[id_].append(f"{rel}:{n}")
                else:
                    self.defs[id_] = entry
                current = (id_, level) if id_ in self.defs and self.defs[id_] is entry else None
                for other in ID_RE.findall(title):
                    if other != id_:
                        self.refs[other].append((rel, n))
                continue
            if h and current and len(h.group(1)) <= current[1]:
                current = None
            for id_ in ID_RE.findall(line):
                self.refs[id_].append((rel, n))
            if current:
                entry = self.defs[current[0]]
                entry["texto"].append(line)
                fm_ = FIELD_RE.match(line.replace("**", "").replace("__", ""))
                if fm_ and not in_fence:
                    key = fm_.group(1).strip().lower()
                    entry["campos"].setdefault(key, fm_.group(2).strip())

    # ---------- utilidades ----------
    def field(self, id_, *names):
        campos = self.defs[id_]["campos"]
        for n in names:
            if n in campos:
                return campos[n]
        return None

    def id_list(self, id_, *names):
        val = self.field(id_, *names)
        if val is None or val.strip().lower() in NONE_VALUES:
            return []
        return ID_RE.findall(val)

    def state(self, id_):
        v = self.field(id_, "estado")
        if not v:
            return None
        return re.split(r"\s*[(—–,;]\s*|\s+-\s+", v.strip().lower())[0].rstrip(".").strip()

    def of_type(self, t):
        return sorted((i for i in self.defs if self.defs[i]["tipo"] == t), key=lambda i: self.defs[i]["orden"])

    def reach(self, id_, seen=None):
        """IDs alcanzables siguiendo 'Cubre' de forma transitiva."""
        seen = set() if seen is None else seen
        for c in self.id_list(id_, "cubre") if id_ in self.defs else []:
            if c not in seen:
                seen.add(c)
                if c in self.defs:
                    self.reach(c, seen)
        return seen

    # ---------- comprobaciones ----------
    def check(self):
        for doc in REQUIRED_DOCS:
            if not (self.root / doc).exists():
                self.errors.append(f"Falta el documento obligatorio `{doc}`")

        for id_, extra in self.dup_defs.items():
            d = self.defs[id_]
            self.errors.append(f"{id_} definido más de una vez: {d['archivo']}:{d['linea']}, {', '.join(extra)}")

        for id_, locs in sorted(self.refs.items()):
            if id_ not in self.defs:
                where = ", ".join(f"{f}:{l}" for f, l in locs[:5]) + (" ..." if len(locs) > 5 else "")
                self.errors.append(f"{id_} se menciona pero no está definido ({where})")

        for rel, fm in self.frontmatter.items():
            if rel.startswith("adr/"):
                continue
            if fm is None:
                self.warnings.append(f"`{rel}` no tiene frontmatter")
                continue
            missing = [k for k in FRONT_KEYS if not fm.get(k)]
            if missing:
                self.warnings.append(f"`{rel}`: faltan campos de frontmatter: {', '.join(missing)}")
            if fm.get("estado") and fm["estado"].lower() not in DOC_STATES:
                self.warnings.append(f"`{rel}`: estado de documento no válido «{fm['estado']}»")

        for rel, counts in self.placeholders.items():
            detalle = ", ".join(f"{v}× {k}" for k, v in counts.items())
            self.warnings.append(f"`{rel}` tiene plantilla sin rellenar: {detalle}")

        for id_, d in self.defs.items():
            t = d["tipo"]
            st = self.state(id_)
            valid = STATES.get(t, STATES["_default"])
            if st and st not in valid:
                self.warnings.append(f"{id_}: estado «{st}» no válido (usa: {', '.join(sorted(valid))})")
            pr = self.field(id_, "prioridad")
            if pr and self.priority(id_) not in PRIORITIES:
                self.warnings.append(f"{id_}: prioridad «{pr}» no válida (Must, Should, Could, Won't)")

        self.check_traceability()
        self.check_tasks()

    def active(self, id_):
        return self.state(id_) not in {"descartado", "descartada", "rechazada", "sustituida"}

    def priority(self, id_):
        v = (self.field(id_, "prioridad") or "").strip().lower().replace("’", "'")
        return re.split(r"\s*[(—–,;]\s*|\s+-\s+", v)[0].strip()

    def check_traceability(self):
        hus = [h for h in self.of_type("HU") if self.active(h)]
        tasks = [t for t in self.of_type("T") if self.active(t)]
        task_reach = {t: self.reach(t) for t in tasks}
        for h in hus:
            if not self.id_list(h, "cubre"):
                self.warnings.append(f"{h}: no indica qué RF cubre (campo Cubre)")
            if "dado" not in "\n".join(self.defs[h]["texto"]).lower():
                self.warnings.append(f"{h}: sin criterios de aceptación Dado/Cuando/Entonces")
        for rf in self.of_type("RF"):
            if not self.active(rf):
                continue
            pr = self.priority(rf)
            if pr in {"won't", "wont"}:
                if any(rf in r for r in task_reach.values()):
                    self.warnings.append(f"{rf} es Won't pero tiene tareas asignadas")
                continue
            if not any(rf in self.reach(h) for h in hus):
                self.warnings.append(f"{rf}: ninguna HU lo cubre")
            if tasks and pr in {"must", "should", ""} and not any(rf in r for r in task_reach.values()):
                self.warnings.append(f"{rf} ({pr or 'sin prioridad'}): ninguna tarea lo implementa")
        if self.of_type("RF") and not tasks:
            self.warnings.append("El plan (08-plan.md) aún no tiene tareas")

    def check_tasks(self):
        tasks = self.of_type("T")
        for t in tasks:
            if not self.active(t):
                continue
            body = "\n".join(self.defs[t]["texto"])
            for campo in ("estado", "fase", "cubre"):
                if self.field(t, campo) is None:
                    self.warnings.append(f"{t}: falta el campo {campo.capitalize()}")
            if not re.search(r"^\s*[-*]\s+\[[ xX]\]", body, re.M):
                self.warnings.append(f"{t}: sin criterios de hecho (lista - [ ])")
            if self.state(t) == "hecha" and re.search(r"^\s*[-*]\s+\[ \]", body, re.M):
                self.warnings.append(f"{t}: está 'hecha' pero tiene criterios sin marcar")
            if self.state(t) == "bloqueada":
                otros = "\n".join(l for l in self.defs[t]["texto"] if not FIELD_RE.match(l.replace("**", "")))
                if not re.search(r"motivo|bloque|espera|Q-\d{3}", (self.field(t, "estado") or "") + otros, re.I):
                    self.warnings.append(f"{t}: bloqueada sin explicar el motivo")
        # ciclos de dependencias
        graph = {t: [d for d in self.id_list(t, "depende de") if d in self.defs] for t in tasks}
        color = {}

        def visit(n, path):
            color[n] = 1
            for m in graph.get(n, []):
                if color.get(m) == 1:
                    cyc = path[path.index(m):] + [m] if m in path else [n, m]
                    self.errors.append("Dependencia circular entre tareas: " + " → ".join(cyc))
                elif not color.get(m):
                    visit(m, path + [m])
            color[n] = 2

        for t in tasks:
            if not color.get(t):
                visit(t, [t])

    # ---------- resumen ----------
    def summary(self):
        counts = defaultdict(int)
        for d in self.defs.values():
            counts[d["tipo"]] += 1
        tasks = [t for t in self.of_type("T") if self.active(t)]
        by_state = defaultdict(list)
        for t in tasks:
            by_state[self.state(t) or "sin estado"].append(t)
        done = len(by_state.get("hecha", []))
        nxt = None
        for t in tasks:
            if self.state(t) == "pendiente":
                deps = self.id_list(t, "depende de")
                if all(self.state(d) in {"hecha", "descartada"} for d in deps if d in self.defs):
                    nxt = t
                    break
        en_curso = by_state.get("en curso", [])
        abiertas = [q for q in self.of_type("Q") if self.state(q) != "resuelta"]
        readme = self.frontmatter.get("README.md") or {}
        return {
            "proyecto": readme.get("proyecto"),
            "version": readme.get("version"),
            "fecha_validacion": datetime.datetime.now().isoformat(timespec="seconds"),
            "conteo": dict(sorted(counts.items())),
            "tareas": {
                "total": len(tasks),
                "por_estado": {k: v for k, v in sorted(by_state.items())},
                "progreso_pct": round(100 * done / len(tasks), 1) if tasks else 0.0,
                "en_curso": en_curso,
                "siguiente": nxt,
                "siguiente_titulo": self.defs[nxt]["titulo"] if nxt else None,
            },
            "preguntas_abiertas": [{"id": q, "titulo": self.defs[q]["titulo"]} for q in abiertas],
            "errores": self.errors,
            "avisos": self.warnings,
        }

    def matrix(self) -> str:
        tasks = [t for t in self.of_type("T") if self.active(t)]
        task_reach = {t: self.reach(t) for t in tasks}

        def related(tipo, rf):
            return [x for x in self.of_type(tipo) if self.active(x) and rf in self.reach(x)]

        def impl_state(ts, pr, activo):
            if not activo:
                return "descartado"
            if not ts:
                return "—" if pr in {"won't", "wont"} else "⚪ sin tareas"
            sts = [self.state(t) for t in ts]
            if "bloqueada" in sts:
                return "⛔ bloqueado"
            if all(s == "hecha" for s in sts):
                return "✅ hecho"
            if any(s in {"hecha", "en curso"} for s in sts):
                return "🟡 en curso"
            return "⏳ pendiente"

        out = [
            "# Matriz de trazabilidad",
            "",
            f"> Generado por `validate_spec.py --matriz` el {datetime.date.today().isoformat()}. No editar a mano.",
            "",
            "## Requisitos funcionales",
            "",
            "| RF | Título | Prioridad | HU | UI | API | Tareas | Implementación |",
            "|---|---|---|---|---|---|---|---|",
        ]
        for rf in self.of_type("RF"):
            pr = self.priority(rf)
            ts = [t for t in tasks if rf in task_reach[t]]
            out.append("| {} | {} | {} | {} | {} | {} | {} | {} |".format(
                rf, self.defs[rf]["titulo"].replace("|", "/"), self.field(rf, "prioridad") or "—",
                ", ".join(related("HU", rf)) or "—", ", ".join(related("UI", rf)) or "—",
                ", ".join(related("API", rf)) or "—", ", ".join(ts) or "—",
                impl_state(ts, pr, self.active(rf))))
        rnfs = self.of_type("RNF")
        if rnfs:
            out += ["", "## Requisitos no funcionales", "", "| RNF | Título | Tareas | Implementación |", "|---|---|---|---|"]
            for r in rnfs:
                ts = [t for t in tasks if r in task_reach[t]]
                out.append(f"| {r} | {self.defs[r]['titulo'].replace('|', '/')} | {', '.join(ts) or '—'} | "
                           f"{impl_state(ts, self.priority(r), self.active(r))} |")
        s = self.summary()["tareas"]
        out += ["", "## Progreso del plan", "",
                f"- Tareas: {s['total']} · hechas: {len(s['por_estado'].get('hecha', []))} · progreso: {s['progreso_pct']} %",
                f"- En curso: {', '.join(s['en_curso']) or '—'}",
                f"- Siguiente: {s['siguiente'] + ' · ' + s['siguiente_titulo'] if s['siguiente'] else '—'}", ""]
        return "\n".join(out)


def render_report(s, matriz_path=None) -> str:
    out = [f"# Validación de la spec · {s['proyecto'] or 'sin nombre'} v{s['version'] or '?'}", ""]
    conteo = " · ".join(f"{k}: {v}" for k, v in s["conteo"].items()) or "ningún elemento con ID todavía"
    out += [f"**Elementos:** {conteo}", ""]
    t = s["tareas"]
    if t["total"]:
        estados = ", ".join(f"{k}: {len(v)}" for k, v in t["por_estado"].items())
        out += [f"**Plan:** {t['total']} tareas ({estados}) · progreso {t['progreso_pct']} %",
                f"**Siguiente tarea:** {t['siguiente'] + ' · ' + t['siguiente_titulo'] if t['siguiente'] else '—'}", ""]
    if s["preguntas_abiertas"]:
        out += [f"**Preguntas abiertas ({len(s['preguntas_abiertas'])}):** " +
                ", ".join(q["id"] for q in s["preguntas_abiertas"]), ""]
    out += [f"## Errores ({len(s['errores'])})"] + [f"- {e}" for e in s["errores"]] + [""]
    out += [f"## Avisos ({len(s['avisos'])})"] + [f"- {w}" for w in s["avisos"]] + [""]
    if matriz_path:
        out.append(f"Matriz de trazabilidad escrita en `{matriz_path}`")
    out.append("Resultado: " + ("✅ sin errores" if not s["errores"] else "❌ hay errores que corregir"))
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description="Valida docs/spec/ de spec-proyecto")
    ap.add_argument("repo", nargs="?", default=".", help="Raíz del repositorio (por defecto, el directorio actual)")
    ap.add_argument("--carpeta", default="docs/spec")
    ap.add_argument("--matriz", action="store_true", help="Escribe trazabilidad.md")
    ap.add_argument("--json", action="store_true", help="Salida en JSON")
    ap.add_argument("--estricto", action="store_true", help="Los avisos también fallan")
    args = ap.parse_args()

    repo = Path(args.repo).expanduser().resolve()
    root = repo / args.carpeta
    if not root.is_dir():
        print(f"No existe la carpeta de spec: {root}", file=sys.stderr)
        return 2
    spec = Spec(root)
    spec.scan()
    spec.check()
    summary = spec.summary()

    matriz_path = None
    if args.matriz:
        matriz_path = root / "trazabilidad.md"
        matriz_path.write_text(spec.matrix() + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(render_report(summary, matriz_path.relative_to(repo).as_posix() if matriz_path else None))

    failed = bool(summary["errores"]) or (args.estricto and bool(summary["avisos"]))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
