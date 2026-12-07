import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_ANNOTATION_STYLE } from "@/components/video-editor/types";
import {
	__resetPopupPresetsForTests,
	applyPopupPreset,
	BUILT_IN_PRESETS,
	deletePopupPreset,
	getDefaultPopupPreset,
	getDefaultPopupStyle,
	savePopupPreset,
	setDefaultPopupPreset,
} from "./popupPresets";

const store = new Map<string, string>();
globalThis.localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear(),
	key: () => null,
	length: 0,
} as Storage;

describe("pop-up designs", () => {
	beforeEach(() => {
		store.clear();
		__resetPopupPresetsForTests();
	});

	it("saves a design, makes it the default, and survives a reload", () => {
		const preset = savePopupPreset("Mine", {
			...DEFAULT_ANNOTATION_STYLE,
			glass: "dark",
			icon: "🔥",
		});
		setDefaultPopupPreset(preset.id);
		__resetPopupPresetsForTests(); // simulate restarting the app
		expect(getDefaultPopupStyle()).toMatchObject({ glass: "dark", icon: "🔥" });
	});

	it("clears the default when that design is deleted, and never deletes built-ins", () => {
		const preset = savePopupPreset("Temp", { ...DEFAULT_ANNOTATION_STYLE });
		setDefaultPopupPreset(preset.id);
		deletePopupPreset(preset.id);
		expect(getDefaultPopupStyle()).toBeNull();
		deletePopupPreset(BUILT_IN_PRESETS[0].id);
		setDefaultPopupPreset(BUILT_IN_PRESETS[0].id);
		expect(getDefaultPopupStyle()).toEqual(BUILT_IN_PRESETS[0].style);
	});

	it("switching designs drops settings the new design doesn't use", () => {
		const notification = BUILT_IN_PRESETS.find((p) => p.id === "builtin-notification")!;
		const caption = BUILT_IN_PRESETS.find((p) => p.id === "builtin-caption")!;
		const withIcon = applyPopupPreset({ ...DEFAULT_ANNOTATION_STYLE }, notification);
		expect(withIcon.icon).toBe("🔔");
		const switched = applyPopupPreset(withIcon, caption);
		expect(switched.icon).toBeUndefined();
		expect(switched.glass).toBeUndefined();
		expect(switched.pinToFrame).toBe(true);
	});

	it("ignores broken saved data", () => {
		store.set("zoomy.popupPresets.v1", "{not json");
		expect(getDefaultPopupStyle()).toBeNull();
	});
});

describe("apple designs", () => {
	it("ship as built-ins with a notification-shaped size", () => {
		const apple = BUILT_IN_PRESETS.find((p) => p.id === "builtin-apple-light");
		expect(apple?.style.cardLayout).toBe("apple");
		expect(apple?.style.animation).toBe("spring");
		expect(apple?.size).toEqual({ width: 30, height: 11 });
	});

	it("keep a saved design's size", () => {
		store.clear();
		__resetPopupPresetsForTests();
		const saved = savePopupPreset(
			"Wide",
			{ ...DEFAULT_ANNOTATION_STYLE },
			{ width: 40, height: 9 },
		);
		setDefaultPopupPreset(saved.id);
		__resetPopupPresetsForTests();
		expect(getDefaultPopupPreset()?.size).toEqual({ width: 40, height: 9 });
	});
});
