import { describe, expect, it } from "vitest";
import { computeSnap } from "./AnnotationOverlay";

const frame = { x: 0, y: 0, width: 1000, height: 600 };

describe("snap guides", () => {
	it("snaps to the frame centre when close", () => {
		const snap = computeSnap({ x: 396, y: 100, width: 200, height: 50 }, frame, []);
		expect(snap.x).toBe(400); // centre 500
		expect(snap.guidesX).toEqual([500]);
	});

	it("snaps to another pop-up's edge", () => {
		const other = { x: 300, y: 250, width: 100, height: 40 };
		const snap = computeSnap({ x: 600, y: 253, width: 120, height: 40 }, frame, [other]);
		expect(snap.y).toBe(250);
		expect(snap.guidesY).toEqual([250]);
	});

	it("leaves the box alone when nothing is near", () => {
		const snap = computeSnap({ x: 123, y: 77, width: 50, height: 50 }, frame, []);
		expect(snap).toEqual({ x: 123, y: 77, guidesX: [], guidesY: [] });
	});
});
