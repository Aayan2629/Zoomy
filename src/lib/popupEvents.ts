/**
 * Zoomy: small app-wide events so the Pop-ups tab (in the sidebar) can add or
 * jump to pop-ups without being wired through every layer of the editor.
 *
 *   Pop-ups tab  ──"zoomy:add-popup"──▶  preview panel adds at the playhead
 *   Pop-ups tab  ──"zoomy:focus-popup"─▶  preview panel seeks + selects it
 *
 * The design for the next added pop-up is handed over through
 * setNextPopupDesign(), which the add command reads exactly once.
 */
import type {
	AnnotationTextStyle,
	AnnotationType,
	FigureData,
} from "@/components/video-editor/types";
import type { PopupPreset } from "./popupPresets";

export const ADD_POPUP_EVENT = "zoomy:add-popup";
export const FOCUS_POPUP_EVENT = "zoomy:focus-popup";
export const ADD_SOUND_EVENT = "zoomy:add-sound";

export interface AddSoundDetail {
	/** File name inside public/sfx, e.g. "whoosh.wav". */
	fileName: string;
}

export interface AddPopupDetail {
	type: AnnotationType;
}

export interface FocusPopupDetail {
	id: string;
	startMs: number;
}

type NextDesign = {
	preset?: PopupPreset;
	figure?: Partial<FigureData>;
	/** Extra style on top (e.g. the user's chosen entrance animation). */
	style?: Partial<AnnotationTextStyle>;
	/** An uploaded picture for an image pop-up. */
	image?: { dataUrl: string; width: number; height: number };
};
let nextDesign: NextDesign | null = null;

/** Use this design for the very next pop-up that gets added (then forget it). */
export function setNextPopupDesign(design: NextDesign | null) {
	nextDesign = design;
}

/** Read and clear the one-off design (called by the add command). */
export function takeNextPopupDesign(): NextDesign | null {
	const design = nextDesign;
	nextDesign = null;
	return design;
}

/** Ask the editor to add a pop-up at the playhead, optionally in a design. */
export function requestAddPopup(type: AnnotationType, design?: NextDesign) {
	setNextPopupDesign(design ?? null);
	window.dispatchEvent(new CustomEvent<AddPopupDetail>(ADD_POPUP_EVENT, { detail: { type } }));
}

/** Ask the editor to jump to a pop-up and select it. */
export function requestFocusPopup(id: string, startMs: number) {
	window.dispatchEvent(
		new CustomEvent<FocusPopupDetail>(FOCUS_POPUP_EVENT, { detail: { id, startMs } }),
	);
}

/** Ask the editor to add a bundled sound effect at the playhead. */
export function requestAddSound(fileName: string) {
	window.dispatchEvent(
		new CustomEvent<AddSoundDetail>(ADD_SOUND_EVENT, { detail: { fileName } }),
	);
}
