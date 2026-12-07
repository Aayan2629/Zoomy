import { beforeEach, describe, expect, it } from "vitest";
import {
	__resetCustomPopupsForTests,
	DEFAULT_ENTRANCE,
	deleteCustomPopupImage,
	getEntrance,
	saveCustomPopupImage,
	setEntrance,
	sizeForImage,
} from "./customPopups";

const store = new Map<string, string>();
let full = false;
globalThis.localStorage = {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => {
		if (full) throw new Error("QuotaExceededError");
		store.set(k, v);
	},
	removeItem: (k: string) => void store.delete(k),
	clear: () => store.clear(),
	key: () => null,
	length: 0,
} as Storage;

const png = { name: "logo", dataUrl: "data:image/png;base64,AAAA", width: 400, height: 200 };

describe("make your own pop-ups", () => {
	beforeEach(() => {
		store.clear();
		full = false;
		__resetCustomPopupsForTests();
	});

	it("keeps an image's shape on a 16:9 frame", () => {
		const wide = sizeForImage(400, 200);
		expect(wide.width).toBe(25);
		expect(wide.height).toBeCloseTo(25 * 0.5 * (16 / 9));
		const tall = sizeForImage(100, 1000);
		expect(tall.height).toBe(60);
		expect(tall.width).toBeLessThan(25);
	});

	it("remembers uploads across restarts and can delete them", () => {
		expect(saveCustomPopupImage(png)).toBe(true);
		__resetCustomPopupsForTests();
		const saved = JSON.parse(store.get("zoomy.customPopups.v1") ?? "[]");
		expect(saved).toHaveLength(1);
		deleteCustomPopupImage(saved[0].id);
		expect(JSON.parse(store.get("zoomy.customPopups.v1") ?? "[]")).toHaveLength(0);
	});

	it("says so when storage is full instead of pretending it saved", () => {
		full = true;
		expect(saveCustomPopupImage(png)).toBe(false);
	});

	it("remembers the chosen entrance and ignores broken saved values", () => {
		expect(getEntrance()).toEqual(DEFAULT_ENTRANCE);
		setEntrance({ animation: "spring", from: "top" });
		__resetCustomPopupsForTests();
		expect(getEntrance()).toMatchObject({ animation: "spring", from: "top" });
		store.set("zoomy.entrance.v1", JSON.stringify({ animation: "explode" }));
		__resetCustomPopupsForTests();
		expect(getEntrance()).toEqual(DEFAULT_ENTRANCE);
	});
});
