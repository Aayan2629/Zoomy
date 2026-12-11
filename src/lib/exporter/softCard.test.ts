import { describe, expect, it } from "vitest";
import { type AnnotationRegion, DEFAULT_ANNOTATION_STYLE } from "@/components/video-editor/types";
import { getPopupAnimation, isRichCard, resolveGlass } from "./glassCard";
import { splitLabelCard } from "./richCard";

function softCard(bounce = 0.55): AnnotationRegion {
	return {
		id: "s",
		startMs: 1000,
		endMs: 6000,
		type: "text",
		content: "Step\nClick Record",
		position: { x: 30, y: 30 },
		size: { width: 30, height: 20 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			glass: "light",
			glassTintColor: "#FFFFFF",
			glassOpacity: 1,
			glassShadowColor: "#3C3278",
			cardLayout: "label",
			animation: "elastic",
			animationBounce: bounce,
		},
		zIndex: 1,
	};
}

describe("soft label card", () => {
	it("splits label, title and note", () => {
		expect(splitLabelCard("Form\nCredentialling application\nTakes 2 min")).toEqual({
			label: "Form",
			title: "Credentialling application",
			note: "Takes 2 min",
		});
		expect(splitLabelCard("Just a title")).toEqual({
			label: "",
			title: "Just a title",
			note: "",
		});
	});

	it("counts as a card and gets the soft shadow", () => {
		expect(isRichCard(softCard())).toBe(true);
		const glass = resolveGlass(softCard().style);
		expect(glass?.softShadow).toBe(true);
	});

	it("elastic pop starts small, overshoots, then settles at full size", () => {
		const a = softCard();
		expect(getPopupAnimation(a, 1000).scale).toBeCloseTo(0.4, 2);
		let peak = 0;
		for (let t = 1000; t < 1600; t += 10) peak = Math.max(peak, getPopupAnimation(a, t).scale);
		expect(peak).toBeGreaterThan(1.05);
		expect(getPopupAnimation(a, 3500).scale).toBeCloseTo(1, 2);
	});

	it("zero bounce barely overshoots", () => {
		const a = softCard(0);
		let peak = 0;
		for (let t = 1000; t < 2500; t += 10) peak = Math.max(peak, getPopupAnimation(a, t).scale);
		expect(peak).toBeLessThan(1.02);
	});

	it("shrinks and fades out at the end", () => {
		const a = softCard();
		const end = getPopupAnimation(a, 5999);
		expect(end.alpha).toBeLessThan(0.1);
		expect(end.scale).toBeLessThan(0.9);
	});
});
