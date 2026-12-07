import { describe, expect, it } from "vitest";
import type { FigureData } from "@/components/video-editor/types";
import { getArrowAngle, getArrowGeometry, getArrowSvgPath, isCustomArrow } from "./arrowGeometry";

const fig = (extra: Partial<FigureData> = {}): FigureData => ({
	arrowDirection: "right",
	color: "#000",
	strokeWidth: 4,
	...extra,
});

describe("custom arrows", () => {
	it("uses the classic arrows until an angle or curve is set", () => {
		expect(isCustomArrow(fig())).toBe(false);
		expect(isCustomArrow(fig({ rotation: 30 }))).toBe(true);
		expect(isCustomArrow(fig({ curve: 0.4 }))).toBe(true);
	});

	it("maps classic directions to angles and wraps custom ones", () => {
		expect(getArrowAngle(fig({ arrowDirection: "down" }))).toBe(90);
		expect(getArrowAngle(fig({ arrowDirection: "up-right" }))).toBe(315);
		expect(getArrowAngle(fig({ rotation: -30 }))).toBe(330);
		expect(getArrowAngle(fig({ rotation: 725 }))).toBe(5);
	});

	it("points the tip in the chosen direction", () => {
		const down = getArrowGeometry(fig({ rotation: 90 }));
		expect(down.end.x).toBeCloseTo(50);
		expect(down.end.y).toBeCloseTo(80);
		const thirty = getArrowGeometry(fig({ rotation: 30 }));
		const angle = (Math.atan2(thirty.end.y - 50, thirty.end.x - 50) * 180) / Math.PI;
		expect(angle).toBeCloseTo(30);
	});

	it("bends the shaft when curved and stays inside the box", () => {
		const curved = getArrowGeometry(fig({ curve: 1 }));
		expect(curved.control.y).toBeLessThan(50);
		for (const p of Object.values(curved)) {
			expect(p.x).toBeGreaterThanOrEqual(0);
			expect(p.x).toBeLessThanOrEqual(100);
			expect(p.y).toBeGreaterThanOrEqual(0);
			expect(p.y).toBeLessThanOrEqual(100);
		}
		expect(getArrowSvgPath(fig({ curve: 1 }))).toMatch(/^M [\d.]+ [\d.]+ Q /);
	});
});
