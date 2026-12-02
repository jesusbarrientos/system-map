/**
 * live-map — see live how the agent works, at system level (not file level).
 *
 *  - `system_live` tool (used by the agent): publishes its plan, current step and the components it touches.
 *  - Panel above the editor: current note, plan and touched components.
 *  - Auto-detection: if the repo has .agents/system-map.md with `%% path: <id> = <path/>` lines
 *    inside the mermaid block, each read/edit/write is assigned to the component that owns that path.
 *  - Terminal side pane, no browser: `node watch.mjs` in a split (see `/live side`).
 *  - /live command: opens a local viewer (127.0.0.1 only) with the Mermaid diagram and highlighted components.
 *    `/live off` stops it, `/live` again shows the URL.
 *
 * Only component names, plan text and activity messages are exposed; never commands, paths or content.
 * No npm dependencies.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { StringEnum } from "@earendil-works/pi-ai";
import { Type } from "typebox";
import { VIEWER_HTML } from "./viewer.ts";
import { findMaps } from "./maps.mjs";

type Status = "pending" | "doing" | "done" | "blocked";
type Step = { step: string; status: Status; components?: string[] };
type Touch = { ts: number; mode: "read" | "edit"; count: number };
type MapInfo = { root: string; maps: { id: string; title: string; kind: string; type: string; source: string; doc: string }[]; paths: { id: string; prefix: string }[] } | null;

const ICON: Record<Status, string> = { pending: "○", doing: "▶", done: "✔", blocked: "✖" };
const PORT_FROM = 4777;

export default function (pi: any) {
	let plan: Step[] = [];
	let focus: string[] = [];
	let note = "";
	let view = ""; // map tab the agent asked to show
	let busy = false;
	let touched: Record<string, Touch> = {};
	let log: string[] = [];
	let cwd = process.cwd();
	let mapInfo: MapInfo = null;
	let uiCtx: any = null;
	let server: http.Server | null = null;
	let port = 0;
	const clients = new Set<http.ServerResponse>();
	let timer: ReturnType<typeof setTimeout> | null = null;

	const addLog = (line: string) => {
		const t = new Date().toTimeString().slice(0, 8);
		if (log[log.length - 1]?.slice(9) === line) return;
		log.push(`${t} ${line}`);
		if (log.length > 40) log = log.slice(-40);
	};

	const snapshot = () => {
		mapInfo = findMaps(cwd);
		const profile = process.env.LIVE_MAP_LABEL ?? ""; // optional text shown next to the project name
		return { project: path.basename(cwd), profile, cwd: path.basename(cwd), dir: cwd, busy, note, plan, focus, touched, log, map: mapInfo?.maps.find((m) => m.kind === "system")?.source ?? null, doc: mapInfo?.maps.find((m) => m.kind === "system")?.doc ?? null, maps: mapInfo?.maps ?? [], view };
	};

	const render = () => {
		if (!uiCtx?.hasUI) return;
		const hasPlan = plan.length > 0;
		const comps = Object.entries(touched);
		if (!busy && !hasPlan && !note) {
			uiCtx.ui.setWidget("live-map", undefined);
			uiCtx.ui.setStatus("live-map", port ? `live :${port}` : undefined);
			return;
		}
		const lines: string[] = [];
		lines.push(`${busy ? "◉" : "○"} Live${note ? " · " + note : ""}`);
		for (const s of plan.slice(0, 7)) {
			const c = s.components?.length ? `  [${s.components.join(", ")}]` : "";
			lines.push(`  ${ICON[s.status]} ${s.step}${c}`);
		}
		if (plan.length > 7) lines.push(`  … +${plan.length - 7} steps`);
		const chips = [
			...focus.map((id) => `${id}✎`),
			...comps.filter(([id]) => !focus.includes(id)).map(([id, t]) => `${id}${t.mode === "edit" ? "✎" : "·"}`),
		];
		if (chips.length) lines.push(`  Components: ${chips.join("  ")}`);
		if (port) lines.push(`  Diagram: http://127.0.0.1:${port}`);
		uiCtx.ui.setWidget("live-map", lines);
		uiCtx.ui.setStatus("live-map", port ? `live :${port}` : undefined);
	};

	const push = () => {
		render();
		if (!clients.size || timer) return;
		timer = setTimeout(() => {
			timer = null;
			const data = `data: ${JSON.stringify(snapshot())}\n\n`;
			for (const c of clients) c.write(data);
		}, 80);
	};

	const reset = () => {
		plan = [];
		focus = [];
		note = "";
		view = "";
		touched = {};
	};

	// Rebuild the plan from the session (branches, /resume).
	const restore = (ctx: any) => {
		reset();
		try {
			for (const e of ctx.sessionManager.getBranch()) {
				if (e.type !== "message" || e.message?.role !== "toolResult" || e.message.toolName !== "system_live") continue;
				const d = e.message.details;
				if (d) ({ plan, focus, note, view } = { plan: d.plan ?? [], focus: d.focus ?? [], note: d.note ?? "", view: d.view ?? "" });
			}
		} catch {
			/* empty session */
		}
	};

	const owner = (file: string): string | null => {
		if (!mapInfo) return null;
		const abs = path.resolve(cwd, file);
		const rel = path.relative(mapInfo.root, abs).split(path.sep).join("/");
		if (rel.startsWith("..")) return null;
		let best: { id: string; len: number } | null = null;
		for (const p of mapInfo.paths) {
			const pre = p.prefix.replace(/\/$/, "");
			if ((rel === pre || rel.startsWith(pre + "/")) && (!best || pre.length > best.len)) best = { id: p.id, len: pre.length };
		}
		return best?.id ?? null;
	};

	// ---------- web viewer ----------
	const startServer = async (): Promise<number> => {
		if (server) return port;
		const srv = http.createServer((req, res) => {
			if (req.url === "/events") {
				res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
				res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
				clients.add(res);
				req.on("close", () => clients.delete(res));
				return;
			}
			if (req.url === "/state") {
				res.writeHead(200, { "Content-Type": "application/json" });
				res.end(JSON.stringify(snapshot()));
				return;
			}
			if (req.url === "/" || req.url?.startsWith("/?")) {
				res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
				res.end(VIEWER_HTML);
				return;
			}
			res.writeHead(404).end();
		});
		for (let p = PORT_FROM; p < PORT_FROM + 30; p++) {
			const ok = await new Promise<boolean>((resolve) => {
				srv.once("error", () => resolve(false));
				srv.listen(p, "127.0.0.1", () => resolve(true));
			});
			if (ok) {
				srv.unref(); // never keeps pi alive
				server = srv;
				port = p;
				return p;
			}
		}
		throw new Error("no free port for the viewer");
	};

	const stopServer = () => {
		for (const c of clients) c.end();
		clients.clear();
		server?.closeAllConnections?.();
		server?.close();
		server = null;
		port = 0;
	};

	// ---------- events ----------
	pi.on("session_start", async (_e: any, ctx: any) => {
		uiCtx = ctx;
		cwd = ctx.cwd || process.cwd();
		mapInfo = findMaps(cwd);
		restore(ctx);
		if (ctx.hasUI) await startServer().catch(() => {});
		render();
	});
	pi.on("session_shutdown", async () => {
		stopServer();
		if (timer) clearTimeout(timer);
	});
	pi.on("agent_start", async (_e: any, ctx: any) => {
		uiCtx = ctx;
		busy = true;
		touched = {};
		addLog("Agent started working");
		push();
	});
	pi.on("agent_settled", async (_e: any, ctx: any) => {
		uiCtx = ctx;
		busy = false;
		addLog("Idle");
		push();
	});
	pi.on("tool_call", async (event: any, ctx: any) => {
		uiCtx = ctx;
		const file = event.input?.path;
		if (!file || !["read", "edit", "write"].includes(event.toolName)) return;
		const id = owner(String(file));
		if (!id) return;
		const mode = event.toolName === "read" ? "read" : "edit";
		const prev = touched[id];
		touched[id] = { ts: Date.now(), mode: prev?.mode === "edit" ? "edit" : mode, count: (prev?.count ?? 0) + 1 };
		if (mode === "edit") touched[id].mode = "edit";
		addLog(`${mode === "edit" ? "Editing" : "Reading"} component "${id}"`);
		push();
	});

	// ---------- agent tool ----------
	pi.registerTool({
		name: "system_live",
		label: "Live panel",
		description:
			"Publish your plan and what you are doing to the user's live panel, in system-component language (not files). Each call replaces what you send (plan, focus, note); omitted fields are kept.",
		promptSnippet: "Publish plan / current step / touched components to the user's live panel",
		promptGuidelines: [
			"Use system_live when starting a multi-step task to publish the plan in component language (e.g. 'Payments API: confirm asynchronously'), and call it again when the step changes or the task ends.",
			"In system_live, 'components' and 'focus' use the ids from the repo's .agents/system-map.md diagram if it exists; never file names.",
			"When explaining a flow or use case that has its own map in .agents/maps/, call system_live with 'map' set to that map's id so the user's panel shows it.",
		],
		parameters: Type.Object({
			note: Type.Optional(Type.String({ description: "One sentence: what you are doing now and why" })),
			plan: Type.Optional(
				Type.Array(
					Type.Object({
						step: Type.String({ description: "Step in system language, no file names" }),
						status: StringEnum(["pending", "doing", "done", "blocked"] as const),
						components: Type.Optional(Type.Array(Type.String(), { description: "Component ids this step touches" })),
					}),
				),
			),
			focus: Type.Optional(Type.Array(Type.String(), { description: "Component ids you are modifying now" })),
			map: Type.Optional(Type.String({ description: "Id of the map tab to show in the panel: 'system' or the file name (without NN- and .md) of a map in .agents/maps/" })),
		}),
		async execute(_id: string, params: any, _signal: any, _onUpdate: any, ctx: any) {
			uiCtx = ctx;
			if (params.note !== undefined) {
				note = params.note;
				if (note) addLog(note);
			}
			if (params.plan !== undefined) {
				plan = params.plan;
				const doing = plan.find((s) => s.status === "doing");
				if (doing) addLog(`Step: ${doing.step}`);
			}
			if (params.focus !== undefined) focus = params.focus;
			if (params.map !== undefined) view = params.map;
			push();
			const done = plan.filter((s) => s.status === "done").length;
			return {
				content: [{ type: "text", text: `Panel updated (${done}/${plan.length} steps)${port ? ` · viewer at http://127.0.0.1:${port}` : ""}` }],
				details: { plan, focus, note, view },
			};
		},
	});

	// ---------- command ----------
	pi.registerCommand("live", {
		description: "Live viewer: /live opens the browser, /live side shows the panel in a terminal split, /live off stops it",
		handler: async (args: string, ctx: any) => {
			uiCtx = ctx;
			if (args.trim() === "off") {
				stopServer();
				render();
				ctx.ui.notify("Live viewer stopped", "info");
				return;
			}
			if (args.trim() === "side") {
				try {
					await startServer();
					const cmd = `node ${path.join(path.dirname(fileURLToPath(import.meta.url)), "watch.mjs")}`;
					if (process.env.TMUX) {
						execFile("tmux", ["split-window", "-h", "-l", "40%", "-c", cwd, cmd], () => {});
						ctx.ui.notify("Side panel opened in a tmux split", "info");
					} else {
						if (process.platform === "darwin") {
							const pb = execFile("pbcopy", [], () => {});
							pb.stdin?.end(cmd);
						}
						ctx.ui.notify(`Open a split (Ghostty: ⌘D) and run:\n${cmd}\n(command copied to the clipboard)`, "info");
					}
					push();
				} catch (e: any) {
					ctx.ui.notify(`Could not start the side panel: ${e.message}`, "error");
				}
				return;
			}
			try {
				const p = await startServer();
				const url = `http://127.0.0.1:${p}`;
				if (process.platform === "darwin") execFile("open", [url], () => {});
				else if (process.platform === "linux") execFile("xdg-open", [url], () => {});
				const hint = findMaps(cwd) ? "" : "\nThis repo has no .agents/system-map.md yet: ask the agent to create it (system-map skill).";
				ctx.ui.notify(`Live viewer: ${url}${hint}`, "info");
				push();
			} catch (e: any) {
				ctx.ui.notify(`Could not start the viewer: ${e.message}`, "error");
			}
		},
	});
}
