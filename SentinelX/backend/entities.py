"""A bounded, payment-centred NetworkX view of earlier activity in one stream."""

from collections import Counter

import networkx as nx

from backend.store import FIELDS

KINDS = ("account", "customer", "device", "recipient")


def connected(store, source, key):
    with store.lock:
        roots = store.query(
            f"SELECT rowid AS seq,{FIELDS} FROM payments WHERE source=? AND id=?", (source, key)
        )
        if not roots:
            return None
        root = roots[0]
        sequence = root.pop("seq")
        rows = store.query(
            f"""SELECT {FIELDS} FROM payments
            WHERE source=? AND (ts<? OR (ts=? AND rowid<?))
            AND (account=? OR customer=? OR device=? OR recipient=?)
            ORDER BY ts DESC, rowid DESC""",
            (source, root["ts"], root["ts"], sequence, *(root[k] for k in KINDS)),
        )
    # Cover every type of link, then include recent alerts and routine payments.
    selected = {}
    stats = {}
    for kind in KINDS:
        matching = [p for p in rows if p[kind] == root[kind]]
        stats[kind] = counts(matching)
        for item in matching[:2]:
            selected[item["id"]] = item
    for item in [p for p in rows if p["route"] != "Routine"][:5] + rows[:12]:
        if len(selected) >= 12:
            break
        selected[item["id"]] = item

    graph = nx.DiGraph()
    graph.add_node("root", kind="payment", name=key, level=0, payment=root)
    for kind in KINDS:
        graph.add_node(kind, kind=kind, name=root[kind], level=1, **stats[kind])
        graph.add_edge("root", kind)
    extra = Counter()
    for i, p in enumerate(selected.values()):
        node = f"tx{i}"
        graph.add_node(node, kind="payment", name=p["id"], level=2, payment=p)
        for kind in KINDS:
            if p[kind] == root[kind]:
                graph.add_edge(kind, node)
            else:
                extra[(kind, p[kind])] += 1
    # Context outside the first four entities is scoped to the displayed sample.
    for i, ((kind, value), _) in enumerate(extra.most_common(6)):
        node = f"entity{i}"
        members = [(j, p) for j, p in enumerate(selected.values()) if p[kind] == value]
        graph.add_node(node, kind=kind, name=value, level=3, **counts([p for _, p in members]))
        for j, _ in members:
            graph.add_edge(f"tx{j}", node)
    if not nx.is_directed_acyclic_graph(graph):
        raise RuntimeError("Invalid entity graph")
    return {
        "nodes": [{"id": node, **values} for node, values in graph.nodes(data=True)],
        "edges": [{"from": a, "to": b} for a, b in graph.edges],
        "shown": len(selected),
        **counts(rows),
    }


def counts(payments):
    return {
        "total": len(payments),
        "flagged": sum(p["route"] != "Routine" for p in payments),
        "customers": len({p["customer"] for p in payments}),
    }
