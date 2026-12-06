import { describe, expect, it } from "vitest";
import { type AnnotationRegion, DEFAULT_ANNOTATION_STYLE } from "@/components/video-editor/types";
import { GLASS_SLIDE_DISTANCE, getGlassAnimation, isGlassAnnotation } from "./glassCard";

function card(x: number, glass: "light" | "dark" | undefined = "light"): AnnotationRegion {
	return {
		id: "a",
		startMs: 1000,
		endMs: 5000,
		type: "text",
		content: "Hi",
		position: { x, y: 10 },
		size: { width: 20, height: 10 },
		style: { ...DEFAULT_ANNOTATION_STYLE, glass },
		zIndex: 1,
	};
}

describe("liquid glass pop-ups", () => {
	it("only treats text with a glass tint as glass", () => {
		expect(isGlassAnnotation(card(10))).toBe(true);
		expect(isGlassAnnotation({ ...card(10), style: { ...DEFAULT_ANNOTATION_STYLE } })).toBe(
			false,
		);
		expect(isGlassAnnotation({ ...card(10), type: "blur" })).toBe(false);
	});

	it("starts hidden and offset, then settles in place", () => {
		const start = getGlassAnimation(card(70), 1000);
		expect(start.alpha).toBe(0);
		expect(start.offsetFraction).toBeCloseTo(GLASS_SLIDE_DISTANCE);

		const settled = getGlassAnimation(card(70), 3000);
		expect(settled.alpha).toBe(1);
		expect(settled.offsetFraction).toBeCloseTo(0);
		expect(settled.scale).toBeCloseTo(1);
	});

	it("slides in from the side the card sits on", () => {
		expect(getGlassAnimation(card(5), 1000).offsetFraction).toBeLessThan(0);
		expect(getGlassAnimation(card(75), 1000).offsetFraction).toBeGreaterThan(0);
	});

	it("fades out at the end", () => {
		expect(getGlassAnimation(card(10), 5000).alpha).toBe(0);
		expect(getGlassAnimation(card(10), 4900).alpha).toBeGreaterThan(0);
	});
});
