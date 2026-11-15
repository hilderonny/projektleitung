// Reine Baum- und Graphfunktionen für Arbeitspakete (ohne Datenbankzugriff).

// rows: [{id, parent_id, position}] -> Wurzeln mit children und depth
function buildTree(rows) {
  const byId = new Map(rows.map((r) => [r.id, { ...r, children: [], depth: 0 }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.parent_id ? byId.get(node.parent_id) : null;
    if (parent) parent.children.push(node);
    else roots.push(node); // auch Pakete mit archiviertem Elternpaket erscheinen oben
  }
  const cmp = (a, b) => a.position - b.position || a.id - b.id;
  const walk = (nodes, depth) => {
    nodes.sort(cmp);
    for (const n of nodes) {
      n.depth = depth;
      walk(n.children, depth + 1);
    }
  };
  walk(roots, 0);
  return roots;
}

// Tiefensuche in Anzeigereihenfolge
function flatten(roots) {
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(roots);
  return out;
}

function descendantIds(rows, id) {
  const out = new Set();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop();
    for (const r of rows) {
      if (r.parent_id === cur && !out.has(r.id)) {
        out.add(r.id);
        stack.push(r.id);
      }
    }
  }
  return out;
}

const num = (v) => (v === null || v === undefined ? 0 : Number(v));

// Summiert Aufwand und gewichteten Fortschritt von den Blättern nach oben.
// Rückgabe: Map id -> {effort_plan, effort_actual, effort_rest, progress}
function rollup(roots) {
  const result = new Map();
  const visit = (n) => {
    if (!n.children.length) {
      const agg = {
        effort_plan: n.effort_plan,
        effort_actual: n.effort_actual,
        effort_rest: n.effort_rest,
        progress: n.progress ?? 0,
      };
      result.set(n.id, agg);
      return agg;
    }
    const childAggs = n.children.map(visit);
    const sum = (k) => {
      const vals = childAggs.map((a) => a[k]).filter((v) => v !== null && v !== undefined);
      return vals.length ? vals.reduce((s, v) => s + Number(v), 0) : null;
    };
    const totalPlan = childAggs.reduce((s, a) => s + num(a.effort_plan), 0);
    const progress = totalPlan
      ? childAggs.reduce((s, a) => s + num(a.effort_plan) * a.progress, 0) / totalPlan
      : childAggs.reduce((s, a) => s + a.progress, 0) / childAggs.length;
    const agg = {
      effort_plan: sum('effort_plan'),
      effort_actual: sum('effort_actual'),
      effort_rest: sum('effort_rest'),
      progress: Math.round(progress),
    };
    result.set(n.id, agg);
    return agg;
  };
  roots.forEach(visit);
  return result;
}

// edges: [{wp_id, depends_on_id}]. Hängt a (direkt oder indirekt) von b ab?
function dependsOn(edges, a, b) {
  const seen = new Set();
  const stack = [a];
  while (stack.length) {
    const cur = stack.pop();
    for (const e of edges) {
      if (e.wp_id !== cur || seen.has(e.depends_on_id)) continue;
      if (e.depends_on_id === b) return true;
      seen.add(e.depends_on_id);
      stack.push(e.depends_on_id);
    }
  }
  return false;
}

// Würde "wpId hängt ab von dependsOnId" einen Zyklus erzeugen?
function wouldCreateCycle(edges, wpId, dependsOnId) {
  return wpId === dependsOnId || dependsOn(edges, dependsOnId, wpId);
}

module.exports = { buildTree, flatten, descendantIds, rollup, dependsOn, wouldCreateCycle };
