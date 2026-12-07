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

describe("pop-up design", () => {
	it("resolves glass settings with sensible defaults and custom tints", async () => {
		const { resolveGlass } = await import("./glassCard");
		expect(resolveGlass({ ...DEFAULT_ANNOTATION_STYLE })).toBeNull();
		const light = resolveGlass({ ...DEFAULT_ANNOTATION_STYLE, glass: "light" });
		expect(light?.blurPx).toBe(26);
		expect(light?.top).toMatch(/^rgba\(255,255,255,/);
		const pink = resolveGlass({
			...DEFAULT_ANNOTATION_STYLE,
			glass: "light",
			glassTintColor: "#ff00aa",
			glassBlur: 999,
			glassOpacity: 2,
		});
		expect(pink?.top).toMatch(/^rgba\(255,0,170,/);
		expect(pink?.blurPx).toBe(80); // clamped
	});

	it("only redraws per frame the pop-ups that need it", async () => {
		const { needsFrameComposite } = await import("./glassCard");
		const plain = card(10, undefined);
		plain.style = { ...DEFAULT_ANNOTATION_STYLE };
		expect(needsFrameComposite(plain)).toBe(false);
		expect(needsFrameComposite(card(10))).toBe(true);
		expect(
			needsFrameComposite({ ...plain, style: { ...plain.style, animation: "fade" } }),
		).toBe(true);
		expect(needsFrameComposite({ ...plain, style: { ...plain.style, pinToFrame: true } })).toBe(
			true,
		);
		expect(needsFrameComposite({ ...plain, style: { ...plain.style, icon: "🔔" } })).toBe(true);
	});

	it.each([
		"slide",
		"fade",
		"pop",
		"scale",
		"bounce",
		"spring",
	] as const)("%s animation starts hidden and settles fully visible", async (animation) => {
		const { getPopupAnimation } = await import("./glassCard");
		const a = card(70);
		a.style = { ...a.style, animation };
		expect(getPopupAnimation(a, 1000).alpha).toBe(0);
		const settled = getPopupAnimation(a, 3000);
		expect(settled.alpha).toBe(1);
		expect(settled.scale).toBeCloseTo(1);
		expect(settled.offsetX).toBeCloseTo(0);
		expect(settled.offsetY).toBeCloseTo(0);
		expect(getPopupAnimation(a, 5000).alpha).toBe(0);
	});

	it("respects an explicit direction", async () => {
		const { getPopupAnimation } = await import("./glassCard");
		const a = card(70);
		a.style = { ...a.style, animation: "slide", animationFrom: "top" };
		const start = getPopupAnimation(a, 1050);
		expect(start.offsetY).toBeLessThan(0);
		expect(start.offsetX).toBe(0);
	});
});

describe("apple spring", () => {
	it("drops in from the top by default", async () => {
		const { getPopupAnimation } = await import("./glassCard");
		const a = card(70);
		a.style = { ...a.style, animation: "spring" };
		const early = getPopupAnimation(a, 1060);
		expect(early.offsetY).toBeLessThan(0);
		expect(early.offsetX).toBe(0);
	});
});

describe("tilt and spin", () => {
	it("spin starts turned and small, then settles straight at full size", async () => {
		const { getPopupAnimation } = await import("./glassCard");
		const a = card(70);
		a.style = { ...a.style, animation: "spin" };
		const start = getPopupAnimation(a, 1000);
		expect(Math.abs(start.rotate)).toBeGreaterThan(90);
		expect(start.scale).toBeLessThan(0.5);
		const settled = getPopupAnimation(a, 3000);
		expect(settled.rotate).toBeCloseTo(0);
		expect(settled.scale).toBeCloseTo(1);
		expect(settled.alpha).toBe(1);
	});

	it("tilted pop-ups are redrawn per frame; arrows keep their own angle", async () => {
		const { getPopupTilt, needsFrameComposite } = await import("./glassCard");
		const plain = card(10, undefined);
		plain.style = { ...DEFAULT_ANNOTATION_STYLE, rotation: -12 };
		expect(getPopupTilt(plain)).toBe(-12);
		expect(needsFrameComposite(plain)).toBe(true);
		expect(getPopupTilt({ ...plain, type: "figure" })).toBe(0);
	});
});
