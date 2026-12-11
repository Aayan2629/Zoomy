/**
 * Zoomy: offer to move the app into /Applications on first launch.
 *
 * Why: people open Zoomy straight from the DMG or Downloads. From there macOS
 * treats it as a "translocated" copy at a random path, so the permission panels
 * can't find it and people end up dragging the app around by hand. If Zoomy
 * lives in /Applications, macOS lists it in Privacy & Security on its own and
 * the user only has to switch it on.
 *
 * Electron's app.moveToApplicationsFolder() does the real work: it copies the
 * app (even out of a read-only DMG), replaces an older copy, then relaunches
 * from /Applications. Think of it like a C function that never returns on
 * success, because the process quits and a new one starts.
 */
import { app, dialog } from "electron";

export type MoveToApplicationsResult = "moved" | "not-needed" | "declined" | "failed";

/** True when this launch should ask: packaged Mac build, not already in Applications. */
export function shouldOfferMoveToApplications(env: {
	platform: NodeJS.Platform;
	isPackaged: boolean;
	isInApplicationsFolder: boolean;
}): boolean {
	return env.platform === "darwin" && env.isPackaged && !env.isInApplicationsFolder;
}

export async function offerMoveToApplications(): Promise<MoveToApplicationsResult> {
	if (
		!shouldOfferMoveToApplications({
			platform: process.platform,
			isPackaged: app.isPackaged,
			isInApplicationsFolder: process.platform === "darwin" && app.isInApplicationsFolder(),
		})
	) {
		return "not-needed";
	}

	const { response } = await dialog.showMessageBox({
		type: "question",
		buttons: ["Move to Applications", "Not now"],
		defaultId: 0,
		cancelId: 1,
		message: "Move Zoomy to your Applications folder?",
		detail: "Zoomy will move itself and reopen. After that you only switch on its permissions once, with no dragging.",
	});
	if (response !== 0) return "declined";

	try {
		// Replace an older Zoomy that's already there, even if it's running.
		const moved = app.moveToApplicationsFolder({ conflictHandler: () => true });
		return moved ? "moved" : "failed";
	} catch (error) {
		dialog.showErrorBox(
			"Couldn't move Zoomy",
			`Drag Zoomy into your Applications folder instead.\n\n${String(error)}`,
		);
		return "failed";
	}
}
