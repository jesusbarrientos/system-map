#!/usr/bin/env node
/**
 * live-map watch — live view in a terminal side pane (no browser).
 *
 * Open a split next to pi (Ghostty: ⌘D; tmux: prefix + %) and run:  node watch.mjs
 * It connects by itself to the live-map local viewer (127.0.0.1:4777–4806). If there are several pi sessions,
 * it picks the one for the repo you run it from (same folder name). Options: --port N, --map <id> (which map; by default the one the agent asked for, else the system map)
 * No dependencies; Node standard library only.
 */
import path from "node:path";

const argv = process.argv.slice(2);
const mapArg = argv.includes("--map") ? argv[argv.indexOf("--map") + 1] : null;
const portArg = argv.includes("--port") ? Number(argv[argv.indexOf("--port") + 1]) : 0;
const want = path.basename(process.cwd());
const PORT_FROM = 4777, PORT_TO = 4806;

const S = { reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m", red: "\x1b[31m", green: "\x1b[32m", amber: "\x1b[38;5;214m", blue: "\x1b[38;5;75m", grey: "\x1b[38;5;245m" };
const out = (s) => process.stdout.write(s);

// ---- mermaid → nodes and arrows (simple flowchart) ----
function parseMap(src) {
	const nodes = new Map(); // id → {id,label,kind}
	const edges = []; // {from,to,label,dashed}
	const kindOf = (open) =>
		open.startsWith("[(") ? "db" : open.startsWith("([") ? "front" : open.startsWith("[[") ? "queue" : open.startsWith("{{") ? "orch" : open.startsWith("((") ? "actor" : open.startsWith(">") ? "ext" : "svc";
	const nodeExpr = (raw) => {
		const m = /^\s*([A-Za-z_][\w-]*)\s*(.*)$/.exec(raw);
		if (!m) return null;
		const [, id, rest] = m;
		if (rest) {
			const open = /^([\[\(\{>]+)/.exec(rest)?.[1] ?? "[";
			const label = rest.replace(/^[\[\(\{>]+/, "").replace(/[\]\)\}]+\s*$/, "").replace(/^"|"$/g, "").replace(/<br\s*\/?>/g, " ");
			nodes.set(id, { id, label, kind: kindOf(open) });
		} else if (!nodes.has(id)) nodes.set(id, { id, label: id, kind: "svc" });
		return id;
	};
	for (let line of src.split("\n")) {
		line = line.replace(/%%.*$/, "").trim();
		if (!line || /^(flowchart|graph|subgraph|end|classDef|class|style|linkStyle|direction)\b/.test(line)) continue;
		// Inline-text arrows: `A -. text .-> B`, `A -- text --> B`, `A == text ==> B`
		line = line
			.replace(/-\.\s+(.+?)\s+\.->/g, "-.->|$1|")
			.replace(/--\s+(.+?)\s+-->/g, "-->|$1|")
			.replace(/==\s+(.+?)\s+==>/g, "==>|$1|");
		const parts = line.split(/\s*(-\.+->|-{2,}>|={2,}>|-{3,})(?:\|([^|]*)\|)?\s*/);
		// parts: expr, arrow, label, expr, arrow, label, expr…
		let prev = nodeExpr(parts[0]);
		for (let i = 1; i + 2 < parts.length + 1; i += 3) {
			const arrow = parts[i], label = parts[i + 1] || "", expr = parts[i + 2];
			if (expr === undefined) break;
			const cur = nodeExpr(expr);
			if (prev && cur) edges.push({ from: prev, to: cur, label: label.trim(), dashed: arrow.startsWith("-.") });
			prev = cur;
		}
	}
	return { nodes, edges };
}

function layers({ nodes, edges }) {
	const depth = new Map();
	const incoming = new Set(edges.map((e) => e.to));
	const roots = [...nodes.keys()].filter((id) => !incoming.has(id));
	const queue = (roots.length ? roots : [...nodes.keys()].slice(0, 1)).map((id) => [id, 0]);
	while (queue.length) {
		const [id, d] = queue.shift();
		if ((depth.get(id) ?? -1) >= d || d > nodes.size) continue;
		depth.set(id, d);
		for (const e of edges) if (e.from === id) queue.push([e.to, d + 1]);
	}
	for (const id of nodes.keys()) if (!depth.has(id)) depth.set(id, 0);
	return [...nodes.keys()].sort((a, b) => depth.get(a) - depth.get(b));
}

const GLYPH = { db: "▤", front: "◖", queue: "⇉", orch: "◈", actor: "○", ext: "◇", svc: "■" };

// ---- drawing ----
const width = () => Math.max(30, process.stdout.columns || 60);
function seg(...parts) {
	// parts: [text, style]… ; clipped to the visible width
	let left = width() - 1, s = "";
	for (const [t, st] of parts) {
		if (left <= 0) break;
		const chunk = [...t].slice(0, left).join("");
		left -= [...chunk].length;
		s += (st || "") + chunk + S.reset;
	}
	return s;
}

function render(st, status) {
	const rows = process.stdout.rows || 30;
	const L = [];
	if (!st) {
		L.push(seg([status || "Looking for the live-map viewer…", S.dim]));
		L.push(seg(["In pi run /live or start a new session.", S.dim]));
	} else {
		L.push(seg([st.busy ? "● " : "○ ", st.busy ? S.green : S.grey], [st.project, S.bold], ["  " + (st.profile || ""), S.dim], [st.busy ? "  working" : "  idle", S.dim]));
		if (st.project !== want) L.push(seg(["⚠ This is the pi session of \"" + st.project + "\", not \"" + want + "\".", S.amber]));
		if (st.note) L.push(seg([st.note, ""]));
		L.push("");
		L.push(seg(["PLAN", S.grey]));
		const icon = { pending: ["○", S.grey], doing: ["▶", S.amber], done: ["✔", S.green], blocked: ["✖", S.red] };
		for (const p of st.plan || []) {
			const [i, c] = icon[p.status] || icon.pending;
			L.push(seg(["  " + i + " ", c], [p.step, p.status === "done" ? S.dim : p.status === "doing" ? S.bold : ""], [p.components?.length ? "  [" + p.components.join(", ") + "]" : "", S.dim]));
		}
		if (!(st.plan || []).length) L.push(seg(["  (no plan published)", S.dim]));
		L.push("");
		const list = st.maps?.length ? st.maps : st.map ? [{ id: "system", title: "System", source: st.map }] : [];
		const cur = list.find((m) => m.id === mapArg) || list.find((m) => m.id === st.view) || list[0];
		L.push(seg([cur ? cur.title.toUpperCase() : "SYSTEM", S.grey], [list.length > 1 ? "  (" + list.map((m) => m.id).join(" · ") + ")" : "", S.dim]));
		const now = Date.now(), hot = {};
		for (const [id, t] of Object.entries(st.touched || {})) hot[id] = now - t.ts < 45000 ? t.mode : "seen";
		for (const id of st.focus || []) hot[id] = "edit";
		if (cur) {
			const g = parseMap(cur.source);
			for (const id of layers(g)) {
				const n = g.nodes.get(id);
				const h = hot[id];
				const nameStyle = h === "edit" ? S.amber + S.bold : h === "read" ? S.blue + S.bold : h === "seen" ? S.bold : "";
				L.push(seg([" " + (GLYPH[n.kind] || "■") + " ", h === "edit" ? S.amber : h === "read" ? S.blue : S.grey], [n.label, nameStyle], ["  " + id, S.dim], [h === "edit" ? "  ✎ editing" : h === "read" ? "  · reading" : "", h === "edit" ? S.amber : S.blue]));
				for (const e of g.edges.filter((x) => x.from === id)) {
					const to = g.nodes.get(e.to);
					L.push(seg(["     " + (e.dashed ? "┄" : "─") + "▶ ", S.grey], [to ? to.label : e.to, S.dim], [e.label ? "  (" + e.label + ")" : "", S.grey]));
				}
			}
		} else {
			L.push(seg(["  This repo has no system map, so there is no diagram.", S.amber]));
			L.push(seg(["  Ask the agent: \"create the system map\"", S.dim]));
			L.push(seg(["  (creates .agents/system-map.md)", S.dim]));
			for (const [id, m] of Object.entries(hot)) L.push(seg(["  " + id, m === "edit" ? S.amber : S.blue], [m === "edit" ? "  ✎" : "  ·", S.dim]));
		}
		L.push("");
		L.push(seg(["ACTIVITY", S.grey]));
		const room = Math.max(2, rows - L.length - 1);
		for (const l of (st.log || []).slice(-room).reverse()) L.push(seg([l, S.dim]));
	}
	out("\x1b[H\x1b[2J" + L.slice(0, rows - 1).join("\n"));
}

// ---- connection ----
async function getJson(url, ms = 400) {
	const ctl = new AbortController();
	const t = setTimeout(() => ctl.abort(), ms);
	try {
		return await (await fetch(url, { signal: ctl.signal })).json();
	} catch {
		return null;
	} finally {
		clearTimeout(t);
	}
}

async function discover() {
	const ports = portArg ? [portArg] : Array.from({ length: PORT_TO - PORT_FROM + 1 }, (_, i) => PORT_FROM + i);
	const found = (await Promise.all(ports.map(async (p) => ({ p, st: await getJson(`http://127.0.0.1:${p}/state`) })))).filter((x) => x.st);
	return found.find((x) => x.st.project === want) || found[0] || null;
}

let state = null;
setInterval(() => render(state), 1000);
process.stdout.on("resize", () => render(state));
process.on("SIGINT", () => { out("\x1b[?25h\n"); process.exit(0); });
out("\x1b[?25l");

while (true) {
	render(state, "Looking for the live-map viewer…");
	const target = await discover();
	if (!target) { await new Promise((r) => setTimeout(r, 2000)); continue; }
	try {
		const res = await fetch(`http://127.0.0.1:${target.p}/events`);
		const dec = new TextDecoder();
		let buf = "";
		for await (const chunk of res.body) {
			buf += dec.decode(chunk, { stream: true });
			let i;
			while ((i = buf.indexOf("\n\n")) >= 0) {
				const msg = buf.slice(0, i);
				buf = buf.slice(i + 2);
				if (msg.startsWith("data: ")) { state = JSON.parse(msg.slice(6)); render(state); }
			}
		}
	} catch { /* retry */ }
	state = null;
	await new Promise((r) => setTimeout(r, 1500));
}
