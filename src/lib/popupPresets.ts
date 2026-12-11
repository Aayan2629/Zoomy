/**
 * Zoomy pop-up designs ("presets").
 *
 * A design is a saved set of pop-up style settings (glass, colours, font,
 * animation, icon...). Zoomy ships a few built-in designs; users can save
 * their own, delete them, and mark one as the default for new pop-ups.
 *
 * Saved designs live in localStorage on this computer, so they're shared by
 * every project. Reads/writes are wrapped in try/catch because storage can be
 * unavailable or full; the app just falls back to the built-ins.
 */
import { useSyncExternalStore } from "react";
import type { AnnotationSize, AnnotationTextStyle } from "@/components/video-editor/types";

export interface PopupPreset {
	id: string;
	name: string;
	style: Partial<AnnotationTextStyle>;
	/** Optional box size (% of the frame) the design looks best at. */
	size?: AnnotationSize;
	/** Optional sound (file in public/sfx) played when the pop-up appears. */
	sound?: string;
	builtIn?: boolean;
}

const APPLE_FONT =
	'"SF Pro Text", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, sans-serif';
const APPLE_SIZE: AnnotationSize = { width: 30, height: 11 };

const STORAGE_KEY = "zoomy.popupPresets.v1";
const DEFAULT_KEY = "zoomy.popupPresets.defaultId.v1";

export const BUILT_IN_PRESETS: PopupPreset[] = [
	{
		// Zoomy soft card: white card, big soft tinted shadow, slight tilt, elastic pop.
		id: "builtin-soft-card",
		sound: "pop.wav",
		name: "Soft card",
		builtIn: true,
		size: { width: 30, height: 20 },
		style: {
			cardLayout: "label",
			glass: "light",
			glassTintColor: "#FFFFFF",
			glassOpacity: 1,
			glassBlur: 0,
			glassRim: 0,
			glassRadius: 30,
			glassShadow: 0.8,
			glassShadowColor: "#3C3278",
			iconTileColor: "#6B5BD6",
			color: "#16161D",
			fontSize: 40,
			fontFamily: APPLE_FONT,
			fontWeight: "normal",
			textAlign: "left",
			rotation: -3,
			animation: "elastic",
			animationBounce: 0.55,
			animationMs: 420,
		},
	},
	{
		id: "builtin-soft-card-dark",
		sound: "pop.wav",
		name: "Soft card (dark)",
		builtIn: true,
		size: { width: 30, height: 20 },
		style: {
			cardLayout: "label",
			glass: "dark",
			glassTintColor: "#17171C",
			glassOpacity: 0.96,
			glassBlur: 0,
			glassRim: 0.25,
			glassRadius: 30,
			glassShadow: 0.9,
			glassShadowColor: "#000000",
			iconTileColor: "#A99BFF",
			color: "#FFFFFF",
			fontSize: 40,
			fontFamily: APPLE_FONT,
			fontWeight: "normal",
			textAlign: "left",
			rotation: -3,
			animation: "elastic",
			animationBounce: 0.55,
			animationMs: 420,
		},
	},
	{
		id: "builtin-apple-light",
		sound: "notification.wav",
		name: "Apple notification",
		builtIn: true,
		size: APPLE_SIZE,
		style: {
			cardLayout: "apple",
			glass: "light",
			glassTintColor: "#F5F5F7",
			glassOpacity: 0.62,
			glassBlur: 34,
			glassRadius: 26,
			glassRim: 0.75,
			glassShadow: 0.55,
			color: "#1D1D1F",
			icon: "💬",
			iconTileColor: "#34C759",
			timeLabel: "now",
			fontSize: 24,
			fontFamily: APPLE_FONT,
			fontWeight: "normal",
			textAlign: "left",
			animation: "spring",
			animationFrom: "top",
			animationMs: 560,
		},
	},
	{
		id: "builtin-apple-dark",
		sound: "notification.wav",
		name: "Apple notification (dark)",
		builtIn: true,
		size: APPLE_SIZE,
		style: {
			cardLayout: "apple",
			glass: "dark",
			glassTintColor: "#1C1C1E",
			glassOpacity: 0.62,
			glassBlur: 34,
			glassRadius: 26,
			glassRim: 0.6,
			glassShadow: 0.6,
			color: "#FFFFFF",
			icon: "📩",
			iconTileColor: "#0A84FF",
			timeLabel: "now",
			fontSize: 24,
			fontFamily: APPLE_FONT,
			fontWeight: "normal",
			textAlign: "left",
			animation: "spring",
			animationFrom: "top",
			animationMs: 560,
		},
	},
	{
		id: "builtin-glass-light",
		sound: "swoosh.wav",
		name: "Glass light",
		builtIn: true,
		style: { glass: "light", color: "#000000", animation: "slide", fontWeight: "bold" },
	},
	{
		id: "builtin-glass-dark",
		sound: "swoosh.wav",
		name: "Glass dark",
		builtIn: true,
		style: { glass: "dark", color: "#FFFFFF", animation: "slide", fontWeight: "bold" },
	},
	{
		id: "builtin-notification",
		sound: "chime.wav",
		name: "Notification",
		builtIn: true,
		style: {
			glass: "dark",
			color: "#FFFFFF",
			icon: "🔔",
			cardLayout: "title",
			textAlign: "left",
			fontSize: 26,
			animation: "slide",
			animationFrom: "top",
			glassRadius: 28,
		},
	},
	{
		id: "builtin-pop-badge",
		sound: "pop.wav",
		name: "Pop badge",
		builtIn: true,
		style: {
			glass: "light",
			glassTintColor: "#FFD60A",
			glassOpacity: 0.55,
			color: "#1A1A1A",
			fontWeight: "bold",
			animation: "pop",
			glassRadius: 60,
		},
	},
	{
		id: "builtin-tip",
		sound: "bubble.wav",
		name: "Tip card",
		builtIn: true,
		style: {
			glass: "light",
			glassTintColor: "#7DD3FC",
			glassOpacity: 0.35,
			color: "#0B2540",
			icon: "💡",
			cardLayout: "title",
			textAlign: "left",
			animation: "bounce",
			animationFrom: "bottom",
		},
	},
	{
		id: "builtin-success",
		name: "Success toast",
		builtIn: true,
		sound: "success.wav",
		size: { width: 26, height: 11 },
		style: {
			glass: "light",
			glassTintColor: "#34C759",
			glassOpacity: 0.32,
			color: "#06381A",
			icon: "✅",
			cardLayout: "title",
			textAlign: "left",
			fontSize: 26,
			animation: "pop",
			glassRadius: 40,
		},
	},
	{
		id: "builtin-warning",
		name: "Warning",
		builtIn: true,
		sound: "error.wav",
		size: { width: 28, height: 11 },
		style: {
			glass: "dark",
			glassTintColor: "#7A3E00",
			glassOpacity: 0.55,
			color: "#FFFFFF",
			icon: "⚠️",
			cardLayout: "title",
			textAlign: "left",
			fontSize: 26,
			animation: "bounce",
			animationFrom: "top",
		},
	},
	{
		id: "builtin-subscribe",
		name: "Subscribe",
		builtIn: true,
		sound: "pop.wav",
		size: { width: 20, height: 9 },
		style: {
			glass: "light",
			glassTintColor: "#FF0033",
			glassOpacity: 0.85,
			glassRim: 0.5,
			color: "#FFFFFF",
			icon: "🔔",
			fontWeight: "bold",
			fontSize: 30,
			animation: "pop",
			glassRadius: 80,
		},
	},
	{
		id: "builtin-shortcut",
		name: "Keyboard shortcut",
		builtIn: true,
		sound: "click.wav",
		size: { width: 16, height: 10 },
		style: {
			glass: "dark",
			glassOpacity: 0.7,
			color: "#FFFFFF",
			fontFamily: '"SF Mono", Menlo, Consolas, monospace',
			fontWeight: "bold",
			fontSize: 40,
			animation: "scale",
			glassRadius: 18,
		},
	},
	{
		id: "builtin-sticky",
		name: "Sticky note",
		builtIn: true,
		sound: "pop.wav",
		size: { width: 20, height: 20 },
		style: {
			glass: "light",
			glassTintColor: "#FFE066",
			glassOpacity: 0.95,
			glassBlur: 0,
			glassRim: 0,
			glassShadow: 0.7,
			glassRadius: 6,
			color: "#3B3200",
			icon: "📌",
			cardLayout: "title",
			textAlign: "left",
			fontFamily: '"Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive',
			fontSize: 28,
			animation: "pop",
		},
	},
	{
		id: "builtin-neon",
		name: "Neon",
		builtIn: true,
		sound: "sparkle.wav",
		style: {
			glass: "dark",
			glassTintColor: "#0B0B1A",
			glassOpacity: 0.7,
			glassRim: 1,
			color: "#00E5FF",
			fontWeight: "bold",
			fontSize: 34,
			animation: "fade",
			animationMs: 700,
		},
	},
	{
		id: "builtin-lower-third",
		name: "Lower third",
		builtIn: true,
		sound: "whoosh.wav",
		size: { width: 34, height: 12 },
		style: {
			glass: "dark",
			glassOpacity: 0.55,
			color: "#FFFFFF",
			cardLayout: "title",
			textAlign: "left",
			fontSize: 30,
			animation: "slide",
			animationFrom: "left",
			pinToFrame: true,
			glassRadius: 14,
		},
	},
	{
		id: "builtin-big-title",
		name: "Big title",
		builtIn: true,
		sound: "impact.wav",
		size: { width: 60, height: 20 },
		style: {
			glass: undefined,
			color: "#FFFFFF",
			fontWeight: "bold",
			fontSize: 72,
			animation: "scale",
			animationMs: 500,
			pinToFrame: true,
		},
	},
	{
		id: "builtin-caption",
		name: "Simple caption",
		builtIn: true,
		style: {
			glass: undefined,
			backgroundColor: "#000000",
			color: "#FFFFFF",
			animation: "fade",
			pinToFrame: true,
		},
	},
];

// ------------------------------------------------------------ storage

function readJson<T>(key: string, fallback: T): T {
	try {
		const raw = globalThis.localStorage?.getItem(key);
		return raw ? (JSON.parse(raw) as T) : fallback;
	} catch {
		return fallback;
	}
}

function writeJson(key: string, value: unknown) {
	try {
		if (value === null) globalThis.localStorage?.removeItem(key);
		else globalThis.localStorage?.setItem(key, JSON.stringify(value));
	} catch {
		// Storage unavailable or full: the change just won't persist.
	}
}

type Snapshot = { presets: PopupPreset[]; defaultId: string | null };
let snapshot: Snapshot | null = null;
const listeners = new Set<() => void>();

function load(): Snapshot {
	const saved = readJson<PopupPreset[]>(STORAGE_KEY, []);
	const custom = Array.isArray(saved)
		? saved.filter(
				(p) => p && typeof p.id === "string" && p.style && typeof p.style === "object",
			)
		: [];
	return {
		presets: [...BUILT_IN_PRESETS, ...custom.map((p) => ({ ...p, builtIn: false }))],
		defaultId: readJson<string | null>(DEFAULT_KEY, null),
	};
}

function getSnapshot(): Snapshot {
	snapshot ??= load();
	return snapshot;
}

function commit(next: Snapshot) {
	snapshot = next;
	writeJson(
		STORAGE_KEY,
		next.presets.filter((p) => !p.builtIn),
	);
	writeJson(DEFAULT_KEY, next.defaultId);
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

// ------------------------------------------------------------ public API

/** React hook: the list of designs and which one is the default. */
export function usePopupPresets(): Snapshot {
	return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Style fields that make up a "design" (the text itself is never saved). */
export function pickDesign(style: AnnotationTextStyle): Partial<AnnotationTextStyle> {
	const { ...design } = style;
	return design;
}

export function savePopupPreset(
	name: string,
	style: AnnotationTextStyle,
	size?: AnnotationSize,
): PopupPreset {
	const preset: PopupPreset = {
		id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
		name: name.trim().slice(0, 40) || "My design",
		style: pickDesign(style),
		...(size ? { size: { ...size } } : {}),
	};
	const current = getSnapshot();
	commit({ ...current, presets: [...current.presets, preset] });
	return preset;
}

export function deletePopupPreset(id: string) {
	const current = getSnapshot();
	const target = current.presets.find((p) => p.id === id);
	if (!target || target.builtIn) return;
	commit({
		presets: current.presets.filter((p) => p.id !== id),
		defaultId: current.defaultId === id ? null : current.defaultId,
	});
}

/** Mark a design as the default for new pop-ups (null = Zoomy's plain default). */
export function setDefaultPopupPreset(id: string | null) {
	commit({ ...getSnapshot(), defaultId: id });
}

/** Style to start new text pop-ups with, or null for the plain default. */
export function getDefaultPopupStyle(): Partial<AnnotationTextStyle> | null {
	return getDefaultPopupPreset()?.style ?? null;
}

/** The whole default design (style and size), or null. */
export function getDefaultPopupPreset(): PopupPreset | null {
	const { presets, defaultId } = getSnapshot();
	return presets.find((p) => p.id === defaultId) ?? null;
}

/**
 * Apply a design on top of a pop-up's style. Pop-up design fields the design
 * doesn't set are cleared, so switching designs never leaves stray settings.
 */
export function applyPopupPreset(
	current: AnnotationTextStyle,
	preset: PopupPreset,
): AnnotationTextStyle {
	const cleared: AnnotationTextStyle = {
		...current,
		glass: undefined,
		glassBlur: undefined,
		glassTintColor: undefined,
		glassOpacity: undefined,
		glassRadius: undefined,
		glassRim: undefined,
		glassShadow: undefined,
		glassShadowColor: undefined,
		animation: undefined,
		animationFrom: undefined,
		animationMs: undefined,
		animationBounce: undefined,
		hideIconTile: undefined,
		rotation: undefined,
		icon: undefined,
		cardLayout: undefined,
		iconTileColor: undefined,
		timeLabel: undefined,
		pinToFrame: undefined,
	};
	return { ...cleared, ...preset.style };
}

/** For tests: forget the cached snapshot so the next read reloads storage. */
export function __resetPopupPresetsForTests() {
	snapshot = null;
	listeners.clear();
}
