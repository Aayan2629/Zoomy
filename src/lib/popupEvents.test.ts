import { describe, expect, it, vi } from "vitest";
import {
	ADD_POPUP_EVENT,
	requestAddPopup,
	setNextPopupDesign,
	takeNextPopupDesign,
} from "./popupEvents";

// Tests run in Node: a bare EventTarget is enough to stand in for window.
(globalThis as { window?: EventTarget }).window ??= new EventTarget();

describe("pop-up events", () => {
	it("hands the chosen design to exactly one new pop-up", () => {
		const listener = vi.fn();
		window.addEventListener(ADD_POPUP_EVENT, listener);
		requestAddPopup("figure", { figure: { rotation: 30 } });
		expect(listener).toHaveBeenCalledOnce();
		expect(takeNextPopupDesign()?.figure?.rotation).toBe(30);
		expect(takeNextPopupDesign()).toBeNull();
		window.removeEventListener(ADD_POPUP_EVENT, listener);
		setNextPopupDesign(null);
	});
});
